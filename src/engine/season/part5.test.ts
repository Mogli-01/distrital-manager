import { describe, expect, it } from 'vitest';
import { loadBundledLeague } from '../../data/bundled';
import { parseSave } from '../../data/saveFile';
import type { Player } from '../../data/schemas';
import { ATTRIBUTE_GROUPS } from '../constants';
import { simulateMatch } from '../match/engine';
import { overallFor } from '../overall';
import { createRng } from '../rng';
import { assistantLineup, opponentReport } from './assistant';
import {
  developPlayer,
  growthRate,
  NEUTRAL_TRAINING,
  retireChance,
  trainingEffect,
  youthIntakeCount,
} from './development';
import {
  buildMatchInput,
  clubPlayers,
  MAX_SQUAD,
  newGame,
  playRestOfSeason,
  playRound,
  promoteJunior,
  releaseJunior,
  startNextSeason,
  teamInput,
  userFixture,
} from './game';
import { addMessage, MAX_MESSAGES } from './inbox';
import { saveTacticSlot, setSlotRole, MAX_SAVED_TACTICS } from './lineupEdit';
import { answerTalk, applyMatchMorale, BENCH_STREAK_TALK, keyPlayers, updateDressingRoom } from './morale';
import { MIGRATIONS, serializeGame } from './save';
import { divisionQuality } from './stats';
import { applyTrainingWeek } from './training';
import type { GameState } from './types';
import type { MatchOutput } from '../match/types';

const fresh = (seed = 1, club = 'grandolense'): GameState =>
  newGame({ world: loadBundledLeague(), userClubId: club, managerName: 'Teste', seed });

const squad = (state: GameState) => clubPlayers(state, state.userClubId);
const ovr = (p: Player) => overallFor(p.attributes, p.position);
const fullSeason = { apps: 30, rating: 7.2, rounds: 30 };

/** Saída de jogo mínima para testar a moral. */
function fakeOutput(home: number, away: number, ratings: Record<string, number>): MatchOutput {
  return {
    homeGoals: home,
    awayGoals: away,
    events: [],
    ratings,
    fitness: {},
  } as unknown as MatchOutput;
}

describe('evolução dos jogadores', () => {
  const youngster = (state: GameState) => {
    const p = structuredClone(squad(state).find((x) => x.age <= 20)!);
    p.potential = Math.min(100, ovr(p) + 15);
    return p;
  };

  it('um jovem com minutos cresce, sem passar o potencial', () => {
    const p = youngster(fresh());
    const before = ovr(p);
    const delta = developPlayer(p, fullSeason, NEUTRAL_TRAINING, createRng(1));
    expect(delta).toBeGreaterThanOrEqual(3);
    expect(ovr(p)).toBe(before + delta);
    expect(ovr(p)).toBeLessThanOrEqual(p.potential);
  });

  it('jogar, ter boas notas e treinar forte fazem crescer mais', () => {
    const bench = { apps: 0, rating: null, rounds: 30 };
    expect(growthRate(fullSeason, NEUTRAL_TRAINING)).toBeGreaterThan(growthRate(bench, NEUTRAL_TRAINING));
    expect(growthRate({ ...fullSeason, rating: 7.8 }, NEUTRAL_TRAINING)).toBeGreaterThan(growthRate({ ...fullSeason, rating: 5.8 }, NEUTRAL_TRAINING));
    const hard = trainingEffect({ weeks: 10, growth: 12, physical: 0, technical: 10, tactical: 0 });
    expect(growthRate(fullSeason, hard)).toBeGreaterThan(growthRate(fullSeason, NEUTRAL_TRAINING));
  });

  it('o foco do treino puxa os atributos desse grupo', () => {
    const state = fresh();
    const gains = { physical: 0, technical: 0 };
    for (const focus of ['physical', 'technical'] as const) {
      const t = trainingEffect({ weeks: 30, growth: 30, physical: focus === 'physical' ? 30 : 0, technical: focus === 'technical' ? 30 : 0, tactical: 0 });
      for (let seed = 0; seed < 20; seed++) {
        const p = youngster(state);
        const before = { ...p.attributes };
        developPlayer(p, fullSeason, t, createRng(seed));
        for (const k of ATTRIBUTE_GROUPS[focus]) gains[focus] += p.attributes[k] - before[k];
      }
    }
    // Cada foco faz subir mais o seu grupo do que o outro foco faria.
    const state2 = fresh();
    const p = youngster(state2);
    const before = { ...p.attributes };
    developPlayer(p, fullSeason, trainingEffect({ weeks: 30, growth: 30, physical: 0, technical: 30, tactical: 0 }), createRng(3));
    const physicalWithTechnical = ATTRIBUTE_GROUPS.physical.reduce((s, k) => s + p.attributes[k] - before[k], 0);
    expect(gains.physical / 20).toBeGreaterThan(physicalWithTechnical);
    expect(gains.technical).toBeGreaterThan(0);
  });

  it('dos 24 aos 29 fica estável; a partir dos 30 o físico cai', () => {
    const state = fresh();
    const base = squad(state)[0]!;
    const mid = { ...structuredClone(base), age: 26 };
    const before = structuredClone(mid.attributes);
    expect(developPlayer(mid, fullSeason, NEUTRAL_TRAINING, createRng(2))).toBe(0);
    expect(mid.attributes).toEqual(before);

    let physicalLoss = 0;
    for (let seed = 0; seed < 30; seed++) {
      const old = { ...structuredClone(base), age: 33 };
      const b = structuredClone(old.attributes);
      developPlayer(old, fullSeason, NEUTRAL_TRAINING, createRng(seed));
      for (const k of ATTRIBUTE_GROUPS.physical) physicalLoss += b[k] - old.attributes[k];
      for (const k of ATTRIBUTE_GROUPS.technical) expect(old.attributes[k]).toBe(b[k]);
    }
    expect(physicalLoss).toBeGreaterThan(30);
  });

  it('reformas entre os 34 e os 38 anos', () => {
    expect(retireChance(33)).toBe(0);
    expect(retireChance(34)).toBeGreaterThan(0);
    expect(retireChance(38)).toBe(1);
    const state = fresh(4);
    const vet = squad(state).find((p) => p.position !== 'GR')!;
    vet.age = 38;
    playRestOfSeason(state);
    startNextSeason(state);
    expect(state.players[vet.id]).toBeUndefined();
    expect(Object.values(state.players).every((p) => p.age <= 39)).toBe(true);
    expect(state.inbox.some((m) => m.title.includes('Retiram-se') && m.title.includes(vet.name))).toBe(true);
  });

  it('10 épocas: a qualidade média da liga mantém-se (sem inflação)', () => {
    const state = fresh(2026);
    const divisionId = state.clubs[state.userClubId]!.divisionId;
    const start = divisionQuality(state, divisionId);
    const youngGood = squad(state).filter((p) => p.age <= 20).map((p) => ({ id: p.id, ovr: ovr(p) }));
    const vets = Object.values(state.players).filter((p) => p.age >= 31 && p.age <= 32).map((p) => ({ id: p.id, ovr: ovr(p) }));
    const qualities: number[] = [];
    for (let i = 0; i < 10; i++) {
      // Este teste é sobre a evolução: a direção não despede o treinador.
      // …e renova os contratos de todo o plantel (senão os jovens saem em fim de contrato).
      state.board.confidence = 100;
      for (const p of squad(state)) p.contract.expires = '2099-06-30';
      playRestOfSeason(state);
      startNextSeason(state);
      qualities.push(divisionQuality(state, divisionId));
      if (i === 2) {
        // Ao fim de 3 épocas: os jovens evoluíram e os veteranos caíram.
        // Desde a Parte 7 há transferências: um jogador pode ter mudado de clube ou ficado livre.
        const find = (id: string) => state.players[id] ?? state.market.freeAgents[id];
        const grown = youngGood.filter((y) => find(y.id) && ovr(find(y.id)!) - y.ovr >= 3);
        expect(grown.length).toBeGreaterThan(0);
        const declined = vets.filter((v) => state.players[v.id] && ovr(state.players[v.id]!) < v.ovr);
        expect(declined.length).toBeGreaterThan(vets.filter((v) => state.players[v.id]).length / 2);
      }
    }
    for (const q of qualities) expect(Math.abs(q - start)).toBeLessThan(3);
  }, 60_000);
});

describe('treino', () => {
  it('intensidade alta cansa mais e conta para a evolução', () => {
    const a = fresh(3);
    const b = fresh(3);
    a.training = { focus: 'physical', intensity: 'high' };
    b.training = { focus: 'physical', intensity: 'low' };
    applyTrainingWeek(a);
    applyTrainingWeek(b);
    const fit = (s: GameState) => squad(s).reduce((t, p) => t + p.fitness, 0);
    expect(fit(a)).toBeLessThan(fit(b));
    expect(a.trainingLog).toMatchObject({ weeks: 1, physical: 1 });
    expect(a.trainingLog.growth).toBeGreaterThan(b.trainingLog.growth);
  });

  it('treino intenso dá mais lesões no treino (determinístico)', () => {
    const count = (intensity: 'high' | 'low') => {
      let n = 0;
      for (let seed = 0; seed < 15; seed++) {
        const s = fresh(seed);
        s.training = { focus: 'technical', intensity };
        for (let w = 0; w < 10; w++) {
          n += applyTrainingWeek(s).length;
          s.season.nextRound++;
        }
      }
      return n;
    };
    expect(count('high')).toBeGreaterThan(count('low'));
    expect(count('high')).toBe(count('high'));
  });
});

describe('moral e conversas', () => {
  it('vitórias e minutos sobem a moral; banco e derrotas descem', () => {
    const state = fresh(5);
    const [home, away] = [state.userClubId, Object.keys(state.clubs).find((id) => id !== state.userClubId)!];
    const homeSquad = squad(state);
    for (const p of [...homeSquad, ...clubPlayers(state, away)]) p.morale = 65;
    const important = [...keyPlayers(state, home)];
    const played = important.slice(0, 10);
    const benched = important[10]!;
    applyMatchMorale(state, home, away, fakeOutput(3, 0, Object.fromEntries(played.map((id) => [id, 7]))));
    expect(state.players[played[0]!]!.morale).toBeGreaterThan(65);
    expect(state.players[benched]!.morale).toBeLessThan(state.players[played[0]!]!.morale);
    const loser = clubPlayers(state, away)[0]!;
    expect(loser.morale).toBeLessThan(65);
  });

  it('um jogador importante no banco pede conversa e a resposta mexe na moral', () => {
    const state = fresh(6);
    const important = [...keyPlayers(state, state.userClubId)];
    const benched = important[0]!;
    const out = fakeOutput(1, 1, Object.fromEntries(important.slice(1).map((id) => [id, 6.5])));
    for (let i = 0; i < BENCH_STREAK_TALK; i++) {
      updateDressingRoom(state, out);
      state.season.nextRound++;
    }
    const request = state.inbox.find((m) => m.talk?.playerId === benched);
    expect(request).toBeDefined();
    expect(request!.talk!.answer).toBeNull();

    const before = state.players[benched]!.morale;
    answerTalk(state, request!.id, 0);
    expect(state.players[benched]!.morale).toBe(Math.min(100, before + 10));
    expect(state.dressing.promises[benched]).toBeDefined();
    expect(() => answerTalk(state, request!.id, 1)).toThrow();

    // Promessa não cumprida: mais 3 jogos no banco.
    const afterTalk = state.players[benched]!.morale;
    for (let i = 0; i < 3; i++) {
      updateDressingRoom(state, out);
      state.season.nextRound++;
    }
    expect(state.dressing.promises[benched]).toBeUndefined();
    expect(state.players[benched]!.morale).toBeLessThan(afterTalk);
  });

  it('a resposta "há outros à tua frente" irrita um dos melhores do plantel', () => {
    const state = fresh(6);
    const star = [...keyPlayers(state, state.userClubId)][0]!;
    const m = addMessage(state, 'player', 'teste', { talk: { playerId: star, answer: null } });
    const before = state.players[star]!.morale;
    answerTalk(state, m.id, 2);
    expect(state.players[star]!.morale).toBeLessThan(before);
  });
});

describe('formação (juniores)', () => {
  it('chegam 3 a 6 jovens por ano aos juniores, fora do plantel', () => {
    expect(youthIntakeCount(1, 0)).toBe(3);
    expect(youthIntakeCount(100, 1)).toBe(6);
    const state = fresh(7);
    const before = squad(state).length;
    playRestOfSeason(state);
    startNextSeason(state);
    const juniors = Object.values(state.juniors).filter((j) => j.id.includes('-y'));
    expect(juniors.length).toBeGreaterThanOrEqual(3);
    expect(juniors.length).toBeLessThanOrEqual(6);
    for (const j of juniors) expect(state.players[j.id]).toBeUndefined();
    expect(squad(state).length).toBeLessThanOrEqual(Math.max(before, 18));

    const [a, b] = juniors;
    promoteJunior(state, a!.id);
    expect(state.players[a!.id]?.clubId).toBe(state.userClubId);
    expect(state.juniors[a!.id]).toBeUndefined();
    releaseJunior(state, b!.id);
    expect(state.juniors[b!.id]).toBeUndefined();
    expect(state.players[b!.id]).toBeUndefined();
  });

  it('há uma equipa de juniores completa desde o início em todos os clubes da I Divisão de Setúbal', () => {
    const world = loadBundledLeague();
    expect(world.clubs).toHaveLength(16);
    for (const club of world.clubs) {
      const state = newGame({ world, userClubId: club.id, managerName: 'T', seed: 3 });
      const juniors = Object.values(state.juniors);
      expect(juniors.length).toBeGreaterThanOrEqual(18);
      expect(juniors.filter((j) => j.position === 'GR').length).toBeGreaterThanOrEqual(2);
      expect(new Set(juniors.map((j) => j.id)).size).toBe(juniors.length);
      const real = juniors.filter((j) => j.origin === 'real');
      expect(real).toHaveLength(world.juniorsByClub[club.id]?.length ?? 0);
      for (const [i, j] of real.entries()) {
        const entry = world.juniorsByClub[club.id]![i]!;
        expect(j.name).toBe(entry.name);
        expect(j.position).toBe(entry.position);
        expect(!!j.ageEstimated).toBe(entry.age === undefined);
        if (entry.age !== undefined) expect(j.age).toBe(entry.age);
      }
      const numbers = [...juniors, ...squad(state)].map((j) => j.number);
      expect(new Set(numbers).size).toBe(numbers.length);
      for (const j of juniors) {
        expect(j.clubId).toBe(club.id);
        expect(j.age).toBeGreaterThanOrEqual(16);
        expect(j.age).toBeLessThanOrEqual(19);
      }
    }
  });

  it('a idade estimada mantém-se ao subir aos seniores e recarregar a carreira', () => {
    const state = fresh(3, 'barreirense');
    const junior = Object.values(state.juniors).find((p) => p.ageEstimated)!;
    expect(junior.age).toBeLessThanOrEqual(18);
    promoteJunior(state, junior.id);
    const loaded = parseSave(serializeGame(state));
    expect(loaded.players[junior.id]).toMatchObject({ name: junior.name, age: junior.age, ageEstimated: true });
    expect(loaded.juniors[junior.id]).toBeUndefined();
  });

  it('gravações da versão 8 sem juniores recebem a equipa; quem já tem juniores fica igual', () => {
    const state = fresh(3);
    const raw = JSON.parse(serializeGame(state));
    expect(parseSave(JSON.stringify({ ...raw, version: 8, juniors: {} })).juniors).toEqual(raw.juniors);
    const one = Object.fromEntries(Object.entries(raw.juniors).slice(0, 1));
    expect(Object.keys(parseSave(JSON.stringify({ ...raw, version: 8, juniors: one })).juniors)).toHaveLength(1);
    expect(Object.keys(parseSave(JSON.stringify({ ...raw, juniors: {} })).juniors)).toHaveLength(0);
  });

  it('a reputação do clube melhora a qualidade dos jovens', () => {
    const state = fresh(8);
    playRestOfSeason(state);
    startNextSeason(state);
    const avg = (clubId: string) => {
      const ys = Object.values(state.players).filter((p) => p.clubId === clubId && p.id.includes('-y'));
      return ys.length ? ys.reduce((s, p) => s + p.potential, 0) / ys.length : null;
    };
    const clubs = Object.values(state.clubs).filter((c) => c.id !== state.userClubId).sort((x, y) => y.reputation - x.reputation);
    const top = avg(clubs[0]!.id);
    const bottom = avg(clubs[clubs.length - 1]!.id);
    if (top !== null && bottom !== null) expect(top).toBeGreaterThan(bottom);
  });

  it('o plantel nunca passa do máximo com juniores promovidos', () => {
    const state = fresh(9);
    playRestOfSeason(state);
    startNextSeason(state);
    for (const j of Object.values(state.juniors)) {
      if (squad(state).length >= MAX_SQUAD) {
        expect(() => promoteJunior(state, j.id)).toThrow();
        break;
      }
      promoteJunior(state, j.id);
    }
    expect(squad(state).length).toBeLessThanOrEqual(MAX_SQUAD);
  });
});

describe('táticas avançadas', () => {
  it('a função escolhida chega ao jogo; funções inválidas são ignoradas', () => {
    const state = fresh(10);
    state.userLineup = setSlotRole(state, 9, 'targetMan'); // PL no 4-4-2
    expect(teamInput(state, state.userClubId).lineup[9]!.role).toBe('targetMan');
    state.userLineup = setSlotRole(state, 9, 'anchor'); // não serve para PL
    expect(teamInput(state, state.userClubId).lineup[9]!.role).toBe('completeForward');
  });

  it('o marcador de penáltis escolhido bate os penáltis', () => {
    const state = fresh(11);
    const lineup = teamInput(state, state.userClubId).lineup;
    const taker = lineup.find((l) => l.slot === 'DC')!.player;
    state.setPieces = { penalties: taker.id, captain: taker.id };
    const setup = userFixture(state)!;
    const side = setup.fixture.homeClubId === state.userClubId ? 'home' : 'away';
    let penalties = 0;
    let byTaker = 0;
    for (let seed = 0; seed < 400; seed++) {
      const out = simulateMatch(buildMatchInput(state, setup), seed);
      const pens = out.events.filter((e) => e.side === side && (e.type === 'goal' || e.type === 'penaltyMiss') && /pen[aá]lti/i.test(e.text));
      for (const e of pens) {
        penalties++;
        if (e.playerId === taker.id) byTaker++;
      }
    }
    // Só não é ele quando já saiu do campo (substituído, lesionado ou expulso).
    expect(penalties).toBeGreaterThan(5);
    expect(byTaker / penalties).toBeGreaterThan(0.75);
  });

  it('guarda até 3 táticas', () => {
    const state = fresh(12);
    state.userLineup = setSlotRole(state, 9, 'pressingForward');
    for (let i = 0; i < MAX_SAVED_TACTICS; i++) state.savedTactics = saveTacticSlot(state, i, `T${i}`);
    expect(state.savedTactics).toHaveLength(3);
    expect(state.savedTactics[0]!.roles[9]).toBe('pressingForward');
    expect(() => saveTacticSlot(state, 3, 'x')).toThrow();
  });
});

describe('adjunto e caixa de mensagens', () => {
  it('relatório do próximo adversário', () => {
    const state = fresh(13);
    for (let i = 0; i < 6; i++) playRound(state);
    const r = opponentReport(state)!;
    const setup = userFixture(state)!;
    expect([setup.fixture.homeClubId, setup.fixture.awayClubId]).toContain(r.clubId);
    expect(r.clubId).not.toBe(state.userClubId);
    expect(r.form.length).toBeGreaterThan(0);
    expect(r.form.length).toBeLessThanOrEqual(5);
    expect(r.danger?.player.clubId).toBe(r.clubId);
    expect(r.advice.length).toBeGreaterThan(0);
  });

  it('o onze do adjunto é o melhor disponível', () => {
    const state = fresh(14);
    const l = assistantLineup(state);
    expect(l.slots.filter(Boolean)).toHaveLength(11);
    expect(new Set(l.slots).size).toBe(11);
  });

  it('a caixa tem limite, mas não perde conversas por responder', () => {
    const state = fresh(15);
    const talk = addMessage(state, 'player', 'conversa', { talk: { playerId: squad(state)[0]!.id, answer: null } });
    for (let i = 0; i < MAX_MESSAGES + 20; i++) addMessage(state, 'league', `n${i}`);
    expect(state.inbox).toHaveLength(MAX_MESSAGES);
    expect(state.inbox.some((m) => m.id === talk.id)).toBe(true);
  });

  it('uma época gera mensagens da direção, do adjunto e da liga', () => {
    const state = fresh(16);
    playRestOfSeason(state);
    startNextSeason(state);
    const from = new Set(state.inbox.map((m) => m.from));
    for (const s of ['board', 'assistant', 'league'] as const) expect(from.has(s)).toBe(true);
  });
});

describe('gravação v3', () => {
  it('converte uma gravação v2 (notícias passam a mensagens)', () => {
    const state = fresh(17);
    const v3 = JSON.parse(serializeGame(state));
    const { inbox: _i, nextMessageId: _n, setPieces: _s, savedTactics: _t, training: _tr, trainingLog: _l, juniors: _j, dressing: _d, progress: _p, ...rest } = v3;
    const v2 = { ...rest, version: 2, news: ['Notícia antiga', 'Outra'] };
    const migrated = MIGRATIONS[2]!(v2);
    expect(migrated).toMatchObject({ juniors: {}, savedTactics: [], nextMessageId: 3 });
    const loaded = parseSave(JSON.stringify(v2));
    expect(loaded.inbox.map((m) => m.title)).toEqual(['Notícia antiga', 'Outra']);
    expect(loaded.training).toEqual({ focus: 'technical', intensity: 'normal' });
  });

  it('o estado novo grava e carrega igual, com juniores e conversas', () => {
    const state = fresh(18);
    playRestOfSeason(state);
    startNextSeason(state);
    state.userLineup = setSlotRole(state, 9, 'targetMan');
    state.savedTactics = saveTacticSlot(state, 0, 'Ataque');
    const json = serializeGame(state);
    expect(JSON.parse(JSON.stringify(parseSave(json)))).toEqual(JSON.parse(json));
  });

  it('a mesma seed dá a mesma evolução', () => {
    const run = () => {
      const s = fresh(19);
      playRestOfSeason(s);
      startNextSeason(s);
      return serializeGame(s);
    };
    expect(run()).toBe(run());
  });
});
