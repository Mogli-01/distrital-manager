import { describe, expect, it } from 'vitest';
import { bundledFiles, loadBundledLeague, loadBundledWorld } from '../../data/bundled';
import { loadWorld, type World } from '../../data/loader';
import { parseSave } from '../../data/saveFile';
import { PyramidFileSchema } from '../../data/schemas';
import pyramidJson from '../../data/pyramid/piramide-2026-27.json';
import { ATTRIBUTE_KEYS } from '../constants';
import { cupDates, matchDates, sundaysAfter, weekdayOf } from './calendar';
import { knockoutRounds, seriesOf, stageOf } from './competitions';
import {
  advanceToUserMatch,
  jobOffers,
  newGame,
  playDay,
  playRestOfSeason,
  startNextSeason,
  userFixture,
} from './game';
import { clubStrength, detailedDivisions } from './pyramid';
import { serializeGame } from './save';
import type { GameState } from './types';

let cached: World | undefined;
const world = () => (cached ??= loadBundledWorld());
const pyramidGame = (club = 'grandolense', seed = 1): GameState =>
  newGame({ world: world(), userClubId: club, managerName: 'Teste', seed });

const countsOk = (state: GameState) => {
  for (const d of Object.values(state.divisions)) {
    const n = Object.values(state.clubs).filter((c) => c.divisionId === d.id).length;
    expect(n, d.name).toBe(d.teamCount);
  }
};

/** Deixa o plantel do jogador muito forte (para testar subidas). */
function boostUser(state: GameState) {
  for (const p of Object.values(state.players)) {
    if (p.clubId !== state.userClubId) continue;
    for (const k of ATTRIBUTE_KEYS) p.attributes[k] = 19;
  }
}

describe('pirâmide em JSON', () => {
  it('o ficheiro da pirâmide passa no schema e marca os valores de exemplo', () => {
    const r = PyramidFileSchema.safeParse(pyramidJson);
    expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
    const p = PyramidFileSchema.parse(pyramidJson);
    expect(p.associations).toHaveLength(22);
    expect(p.divisions.find((d) => d.id === 'campeonato-de-portugal')).toMatchObject({ series: 4, relegateToAssociation: true });
    expect(p.divisions.every((d) => d.toConfirm.length > 0)).toBe(true);
    // Cada associação tem uma divisão distrital ligada ao Campeonato de Portugal.
    for (const a of p.associations) {
      expect(p.divisions.some((d) => d.association === a.name && d.divisionAbove === 'campeonato-de-portugal'), a.name).toBe(true);
    }
  });

  it('erros na pirâmide são explicados em português', () => {
    const bad = structuredClone(pyramidJson) as { divisions: { id: string; series?: number; divisionAbove?: string | null }[] };
    bad.divisions[0]!.divisionAbove = 'nao-existe';
    bad.divisions[2]!.series = 3;
    const r = PyramidFileSchema.safeParse(bad);
    expect(r.success).toBe(false);
    const messages = r.error!.issues.map((i) => i.message).join(' | ');
    expect(messages).toMatch(/A divisão nao-existe não existe/);
    expect(messages).toMatch(/não se dividem em 3 séries/);
    expect(() => loadWorld({ ...bundledFiles(), pyramid: { season: 1 } })).toThrow(/Ficheiro da pirâmide inválido/);
  });

  it('o mundo fica completo: cada divisão com as suas equipas e nomes únicos', () => {
    const w = world();
    expect(w.warnings).toEqual([]);
    for (const d of w.divisions) expect(w.clubs.filter((c) => c.divisionId === d.id), d.name).toHaveLength(d.teamCount);
    expect(new Set(w.clubs.map((c) => c.id)).size).toBe(w.clubs.length);
    expect(new Set(w.clubs.map((c) => c.name)).size).toBe(w.clubs.length);
    expect(w.clubs.find((c) => c.id === 'grandolense')?.divisionId).toBe('af-setubal-1div');
    expect(loadBundledWorld()).toEqual(w);
  });
});

describe('calendário', () => {
  it('ligas ao domingo, taças à quarta, fases de subida depois das ligas', () => {
    for (const d of matchDates(2026, 34)) expect(weekdayOf(d)).toBe(0);
    const national = cupDates(2026, 9, 0);
    const distrital = cupDates(2026, 6, 1);
    for (const d of [...national, ...distrital]) expect(weekdayOf(d)).toBe(3);
    expect(national.filter((d) => distrital.includes(d))).toEqual([]);
    const after = sundaysAfter('2027-05-23', 3);
    expect(after[0]! > '2027-05-23').toBe(true);
    expect(after.every((d) => weekdayOf(d) === 0)).toBe(true);
  });

  it('número de eliminatórias com entradas em várias rondas', () => {
    expect(knockoutRounds({ '1': Array(16).fill('x') }, 1)).toBe(4);
    expect(knockoutRounds({ '1': Array(8).fill('x') }, 2)).toBe(2);
    expect(knockoutRounds({ '1': Array(10).fill('x'), '3': Array(6).fill('x') }, 1)).toBeGreaterThanOrEqual(4);
  });
});

describe('época da pirâmide inteira', () => {
  const state = pyramidGame('grandolense', 3);
  const t0 = performance.now();
  playRestOfSeason(state);
  const seconds = (performance.now() - t0) / 1000;

  it('séries por divisão e zona do jogador lance a lance', () => {
    expect(seriesOf(state, 'campeonato-de-portugal')).toHaveLength(4);
    expect(seriesOf(state, 'liga-3')).toHaveLength(2);
    for (const s of seriesOf(state, 'campeonato-de-portugal')) expect(s.clubIds).toHaveLength(14);
    const zone = detailedDivisions(state);
    expect([...zone].sort()).toEqual(['af-setubal-1div', 'af-setubal-2div', 'campeonato-de-portugal']);
    expect(state.season.competitions.find((c) => c.id === 'af-setubal-1div')!.detailed).toBe(true);
    expect(state.season.competitions.find((c) => c.id === 'liga-portugal')!.detailed).toBe(false);
    // Os clubes longe do jogador não têm plantel (simulação rápida).
    const withPlayers = new Set(Object.values(state.players).map((p) => p.clubId));
    expect(withPlayers.size).toBeLessThan(90);
  });

  it('nenhum clube joga duas vezes no mesmo dia e todas as provas acabam', () => {
    const seen = new Set<string>();
    for (const comp of state.season.competitions) {
      for (const f of comp.fixtures) {
        expect(comp.results[f.id], f.id).toBeDefined();
        for (const id of [f.homeClubId, f.awayClubId]) {
          const key = `${f.date}:${id}`;
          expect(seen.has(key), key).toBe(false);
          seen.add(key);
        }
      }
    }
    expect(state.season.finished).toBe(true);
  });

  it('Taça de Portugal: entradas por nível, prolongamento/penáltis e um vencedor', () => {
    const cup = state.season.competitions.find((c) => c.id === 'taca-de-portugal')!;
    const ko = cup.knockout!;
    expect(ko.winners).toHaveLength(1);
    const ligaClub = Object.values(state.clubs).find((c) => c.divisionId === 'liga-portugal')!;
    expect(ko.entries['4']).toContain(ligaClub.id);
    expect(cup.fixtures.filter((f) => f.round < 4).some((f) => [f.homeClubId, f.awayClubId].includes(ligaClub.id))).toBe(false);
    for (const f of cup.fixtures) {
      const r = cup.results[f.id]!;
      if (r.homeGoals === r.awayGoals) expect(r.penalties).toBeDefined();
    }
    // Cada associação tem a sua taça distrital.
    expect(state.season.competitions.filter((c) => c.id.startsWith('taca-distrital-'))).toHaveLength(22);
  });

  it('fases de subida: grupo na Liga 3 e playoff no Campeonato de Portugal', () => {
    const l3 = stageOf(state, 'liga-3')!;
    expect(l3.clubIds).toHaveLength(8);
    expect(l3.knockout).toBeUndefined();
    const cdp = stageOf(state, 'campeonato-de-portugal')!;
    expect(cdp.clubIds).toHaveLength(8);
    expect(cdp.knockout!.winners).toHaveLength(2);
    const lastLeague = Math.max(...seriesOf(state, 'liga-3').flatMap((c) => c.fixtures.map((f) => Date.parse(f.date))));
    expect(Math.min(...l3.fixtures.map((f) => Date.parse(f.date)))).toBeGreaterThan(lastLeague);
  });

  it('a época simula depressa', () => {
    // No PC demora ~2 s; o limite deixa margem para um telemóvel médio.
    // Com todos os ficheiros de teste a correr ao mesmo tempo chega aos 10 s.
    expect(seconds).toBeLessThan(15);
  });

  it('gravar e carregar no meio da época dá o mesmo jogo', () => {
    const g = pyramidGame('grandolense', 5);
    for (let i = 0; i < 6; i++) playDay(g);
    const loaded = parseSave(serializeGame(g));
    expect(loaded).toEqual(g);
    playDay(g);
    playDay(loaded);
    expect(loaded).toEqual(g);
  });
});

describe('várias épocas', () => {
  it('5 épocas sem erros e com o número certo de equipas em todas as divisões', () => {
    const state = pyramidGame('grandolense', 7);
    countsOk(state);
    for (let i = 0; i < 5; i++) {
      // Sem ninguém a orientar, a equipa pode falhar o objetivo: o treinador fica no cargo.
      state.board.confidence = 100;
      playRestOfSeason(state);
      const summary = startNextSeason(state);
      countsOk(state);
      expect(state.clubs[state.userClubId]).toBeDefined();
      expect(summary.champions!.some((c) => c.competition === 'Taça de Portugal')).toBe(true);
    }
    expect(state.season.year).toBe(2031);
    expect(state.history).toHaveLength(5);
  }, 120_000);

  it('subidas e descidas seguem as regras: o campeão distrital sobe ao Campeonato de Portugal', () => {
    const state = pyramidGame('grandolense', 9);
    playRestOfSeason(state);
    const cdpSeries = seriesOf(state, 'campeonato-de-portugal');
    const before = Object.fromEntries(Object.values(state.clubs).map((c) => [c.id, c.divisionId]));
    startNextSeason(state);
    // Quem desce do Campeonato de Portugal vai para a I Divisão da sua associação.
    const fromCdp = cdpSeries.flatMap((s) => s.clubIds).filter((id) => state.clubs[id] && state.clubs[id]!.divisionId !== 'campeonato-de-portugal');
    for (const id of fromCdp) {
      const club = state.clubs[id]!;
      const div = state.divisions[club.divisionId]!;
      if (div.level === 5) expect(div.association).toBe(club.association);
    }
    const setubalUp = Object.keys(before).filter(
      (id) => before[id] === 'af-setubal-1div' && state.clubs[id]?.divisionId === 'campeonato-de-portugal',
    );
    expect(setubalUp.length).toBeGreaterThanOrEqual(1);
  }, 60_000);

  it('um clube distrital forte sobe divisão a divisão até ao Campeonato de Portugal', () => {
    const start = world().clubs.find((c) => c.divisionId === 'af-setubal-2div')!;
    const state = pyramidGame(start.id, 11);
    const levels: number[] = [state.divisions[state.clubs[start.id]!.divisionId]!.level];
    for (let i = 0; i < 3 && levels.at(-1)! > 4; i++) {
      boostUser(state);
      playRestOfSeason(state);
      const summary = startNextSeason(state);
      expect(summary.user.promoted).toBe(true);
      levels.push(state.divisions[state.clubs[start.id]!.divisionId]!.level);
    }
    expect(levels).toEqual([6, 5, 4]);
    expect(state.inbox.some((m) => /SUBIDA/.test(m.title))).toBe(true);
    // Na nova divisão joga numa série lance a lance.
    const comp = state.season.competitions.find((c) => c.kind === 'league' && c.clubIds.includes(start.id))!;
    expect(comp.detailed).toBe(true);
    expect(comp.divisionId).toBe('campeonato-de-portugal');
  }, 120_000);
});

describe('dias de jogo', () => {
  it('avança até ao próximo jogo do jogador sem o jogar', () => {
    const state = pyramidGame('grandolense', 12);
    advanceToUserMatch(state);
    const setup = userFixture(state)!;
    expect(setup).toBeDefined();
    playDay(state);
    const comp = state.season.competitions.find((c) => c.id === setup.compId)!;
    expect(comp.results[setup.fixture.id]).toBeDefined();
  });

  it('força de clubes sem plantel fica perto da dos plantéis gerados', () => {
    const state = pyramidGame('grandolense', 1);
    const liga = Object.values(state.clubs).find((c) => c.divisionId === 'liga-portugal')!;
    const distrital = Object.values(state.clubs).find((c) => c.divisionId === 'af-porto-1div')!;
    expect(clubStrength(state, liga.id)).toBeGreaterThan(clubStrength(state, distrital.id) + 15);
  });
});

describe('começar desempregado', () => {
  it('recebe 3 ofertas de clubes pequenos dos distritais, de associações diferentes', () => {
    const offers = jobOffers(world(), 42);
    expect(offers).toHaveLength(3);
    expect(new Set(offers.map((c) => c.id)).size).toBe(3);
    expect(new Set(offers.map((c) => c.association)).size).toBe(3);
    const levels = offers.map((c) => world().divisions.find((d) => d.id === c.divisionId)!.level);
    expect(levels.every((l) => l >= 5)).toBe(true);
    const median = [...world().clubs].sort((a, b) => a.reputation - b.reputation)[Math.floor(world().clubs.length / 2)]!;
    expect(offers.every((c) => c.reputation <= median.reputation)).toBe(true);
    expect(jobOffers(world(), 42)).toEqual(offers);
  });
});

describe('gravações antigas', () => {
  it('uma gravação da versão 3 é convertida e continua a jogar', () => {
    const state = newGame({ world: loadBundledLeague(), userClubId: 'grandolense', managerName: 'Teste', seed: 2 });
    for (let i = 0; i < 3; i++) playDay(state);
    const v3 = JSON.parse(serializeGame(state)) as Record<string, unknown> & { season: Record<string, unknown> };
    v3.version = 3;
    delete v3.associations;
    delete v3.cups;
    delete v3.season.date;
    delete v3.season.reviewDone;
    v3.season.competitions = (v3.season.competitions as Record<string, unknown>[]).map((c) => {
      const { id: _id, name: _name, kind: _kind, series: _series, detailed: _detailed, ...rest } = c;
      return rest;
    });
    const loaded = parseSave(JSON.stringify(v3));
    expect(loaded.season.date).toBe(state.season.date);
    expect(loaded.season.competitions[0]!.id).toBe('af-setubal-1div');
    playRestOfSeason(loaded);
    startNextSeason(loaded);
  });
});
