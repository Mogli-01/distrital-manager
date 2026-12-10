import { describe, expect, it } from 'vitest';
import { loadBundledLeague } from '../../data/bundled';
import { parseSave } from '../../data/saveFile';
import { FORMATION_SLOTS } from '../match/tactics';
import { createMatch, finishMatch, liveTeam, stepMatch } from '../match/engine';
import {
  buildMatchInput,
  newGame,
  playRestOfSeason,
  playRound,
  startNextSeason,
  userFixture,
  WEEKLY_RECOVERY,
} from './game';
import { currentUserLineup, lineupForFormation, swapInLineup, teamSheet } from './lineupEdit';
import { objectiveFor, objectiveMet } from './objectives';
import { serializeGame } from './save';
import type { GameState } from './types';

const fresh = (seed = 1, club = 'grandolense'): GameState =>
  newGame({ world: loadBundledLeague(), userClubId: club, managerName: 'Teste', seed });

describe('onze do jogador', () => {
  it('sem escolhas, a ficha é o melhor onze e 7 suplentes', () => {
    const state = fresh();
    const sheet = teamSheet(state, state.userClubId);
    expect(sheet.lineup).toHaveLength(11);
    expect(sheet.bench).toHaveLength(7);
    expect(sheet.lineup.map((l) => l.slot)).toEqual([...FORMATION_SLOTS['4-4-2']]);
  });

  it('trocar um titular com um suplente muda o onze usado no jogo', () => {
    const state = fresh();
    const before = currentUserLineup(state);
    const benchId = before.bench[2]!;
    const starterId = before.slots[9]!;
    state.userLineup = swapInLineup(state, { kind: 'slot', index: 9 }, { kind: 'bench', index: 2 });
    const sheet = teamSheet(state, state.userClubId);
    expect(sheet.lineup[9]!.player.id).toBe(benchId);
    expect(sheet.bench.map((p) => p.id)).toContain(starterId);
    const setup = userFixture(state)!;
    const input = buildMatchInput(state, setup);
    const mine = setup.fixture.homeClubId === state.userClubId ? input.home : input.away;
    expect(mine.lineup.map((l) => l.player.id)).toContain(benchId);
  });

  it('um jogador de fora pode entrar para um lugar do onze', () => {
    const state = fresh();
    const l = currentUserLineup(state);
    const used = new Set([...l.slots, ...l.bench]);
    const outsider = Object.values(state.players).find((p) => p.clubId === state.userClubId && !used.has(p.id))!;
    state.userLineup = swapInLineup(state, { kind: 'slot', index: 0 }, { kind: 'reserve', playerId: outsider.id });
    expect(teamSheet(state, state.userClubId).lineup[0]!.player.id).toBe(outsider.id);
  });

  it('um titular lesionado é substituído automaticamente', () => {
    const state = fresh();
    state.userLineup = currentUserLineup(state);
    const hurt = state.userLineup.slots[5]!;
    state.status[hurt]!.injury = 3;
    const sheet = teamSheet(state, state.userClubId);
    expect(sheet.lineup).toHaveLength(11);
    expect(sheet.lineup.map((l) => l.player.id)).not.toContain(hurt);
    expect(sheet.replaced).toEqual([hurt]);
  });

  it('mudar de formação mantém os mesmos 11', () => {
    const state = fresh();
    const before = new Set(currentUserLineup(state).slots);
    const after = lineupForFormation(state, '4-3-3');
    expect(new Set(after.slots)).toEqual(before);
  });
});

describe('condição física', () => {
  it('quem joga cansa-se e recupera durante a semana', () => {
    const state = fresh(2);
    const played = playRound(state);
    const mine = played.find((m) => m.setup.fixture.homeClubId === state.userClubId || m.setup.fixture.awayClubId === state.userClubId)!;
    const [id, end] = Object.entries(mine.output!.fitness).sort((a, b) => a[1] - b[1])[0]!;
    expect(end).toBeLessThan(100);
    expect(state.players[id]!.fitness).toBe(Math.min(100, end + WEEKLY_RECOVERY));
  });
});

describe('objetivos da direção', () => {
  it('o clube mais reputado luta pela subida e o menos reputado pela manutenção', () => {
    const world = loadBundledLeague();
    const byRep = [...world.clubs].sort((a, b) => b.reputation - a.reputation);
    expect(objectiveFor(world.clubs, world.divisions[0]!, byRep[0]!.id)).toBe('promotion');
    expect(objectiveFor(world.clubs, world.divisions[0]!, byRep.at(-1)!.id)).toBe('survive');
  });

  it('avalia o objetivo pela posição final', () => {
    const d = loadBundledLeague().divisions[0]!;
    expect(objectiveMet('promotion', 2, 16, d, 2)).toBe(true);
    expect(objectiveMet('promotion', 3, 16, d, 2)).toBe(false);
    expect(objectiveMet('topHalf', 8, 16, d, 2)).toBe(true);
    expect(objectiveMet('survive', 15, 16, d, 2)).toBe(false);
  });

  it('o resumo da época diz se o objetivo foi cumprido', () => {
    const state = fresh(3);
    playRestOfSeason(state);
    const summary = startNextSeason(state);
    expect(summary.user.objective).toBeDefined();
    expect(typeof summary.user.objectiveMet).toBe('boolean');
  });
});

describe('jogo ao vivo', () => {
  it('jogar minuto a minuto com uma substituição dá um resultado aceite pela jornada', () => {
    const state = fresh(4);
    const setup = userFixture(state)!;
    const side = setup.fixture.homeClubId === state.userClubId ? 'home' : 'away';
    const match = createMatch(buildMatchInput(state, setup), setup.seed);
    for (let i = 0; i < 60; i++) stepMatch(match);
    const view = liveTeam(match, side);
    const out = view.onPitch.find((p) => p.slot !== 'GR')!;
    stepMatch(match, [{ type: 'substitution', side, outId: out.player.id, inId: view.bench[0]!.id }]);
    const output = finishMatch(match);
    playRound(state, output);
    expect(state.season.competitions[0]!.results[setup.fixture.id]).toEqual({
      homeGoals: output.homeGoals,
      awayGoals: output.awayGoals,
    });
    expect(state.seasonStats[view.bench[0]!.id]?.apps).toBe(1);
  });
});

describe('gravação v2', () => {
  it('uma gravação da versão 1 é migrada e carrega', () => {
    const state = fresh(5);
    const v1 = JSON.parse(serializeGame(state));
    v1.version = 1;
    delete v1.userLineup;
    delete v1.season.objective;
    const loaded = parseSave(JSON.stringify(v1));
    expect(loaded.userLineup).toBeNull();
    expect(loaded.season.objective).toBe('topHalf');
    playRound(loaded);
  });

  it('o onze escolhido sobrevive a gravar e carregar', () => {
    const state = fresh(6);
    state.userLineup = swapInLineup(state, { kind: 'slot', index: 3 }, { kind: 'bench', index: 0 });
    expect(parseSave(serializeGame(state)).userLineup).toEqual(state.userLineup);
  });
});
