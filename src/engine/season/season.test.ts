import { describe, expect, it } from 'vitest';
import { loadBundledLeague } from '../../data/bundled';
import { parseSave } from '../../data/saveFile';
import { buildFixtures, matchDates, roundRobinPairs } from './calendar';
import { MIN_SQUAD, newGame, playRestOfSeason, playRound, standings, startNextSeason, userFixture } from './game';
import { migrateSave, SAVE_VERSION, SaveError, serializeGame } from './save';
import { computeStandings } from './standings';
import type { GameState } from './types';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `c${i + 1}`);
const fresh = (seed = 1, club = 'grandolense'): GameState =>
  newGame({ world: loadBundledLeague(), userClubId: club, managerName: 'Teste', seed });

describe('calendário', () => {
  for (const n of [16, 18, 15]) {
    it(`${n} equipas: cada par joga exatamente duas vezes, uma em casa de cada`, () => {
      const rounds = roundRobinPairs(ids(n));
      const count = new Map<string, number>();
      for (const pairs of rounds) for (const [h, a] of pairs) count.set(`${h}>${a}`, (count.get(`${h}>${a}`) ?? 0) + 1);
      for (const a of ids(n)) {
        for (const b of ids(n)) {
          if (a !== b) expect(count.get(`${a}>${b}`), `${a} vs ${b}`).toBe(1);
        }
      }
    });
  }

  it('ninguém joga duas vezes na mesma jornada e há 30 jornadas com 16 equipas', () => {
    const rounds = roundRobinPairs(ids(16));
    expect(rounds).toHaveLength(30);
    for (const pairs of rounds) {
      const teams = pairs.flat();
      expect(new Set(teams).size).toBe(teams.length);
      expect(pairs).toHaveLength(8);
    }
  });

  it('casa e fora alternam: nunca mais de 3 jogos seguidos em casa ou fora', () => {
    const rounds = roundRobinPairs(ids(16));
    for (const t of ids(16)) {
      const seq = rounds.map((pairs) => (pairs.some(([h]) => h === t) ? 'C' : 'F')).join('');
      expect(seq).not.toMatch(/CCCC|FFFF/);
    }
  });

  it('datas ao domingo, de setembro a maio, uma por jornada', () => {
    const dates = matchDates(2026, 30);
    expect(dates).toHaveLength(30);
    expect(dates[0]! >= '2026-09-01').toBe(true);
    expect(dates.at(-1)! <= '2027-05-31').toBe(true);
    for (const d of dates) expect(new Date(`${d}T12:00:00Z`).getUTCDay()).toBe(0);
    const fixtures = buildFixtures('div', 2026, ids(16));
    expect(fixtures).toHaveLength(240);
    expect(new Set(fixtures.map((f) => f.id)).size).toBe(240);
  });
});

describe('classificação', () => {
  const fx = (id: string, round: number, h: string, a: string) => ({ id, round, homeClubId: h, awayClubId: a, date: '2026-09-06' });

  it('ordena por pontos, depois diferença de golos, depois golos marcados', () => {
    const fixtures = [fx('1', 1, 'a', 'b'), fx('2', 1, 'c', 'd'), fx('3', 2, 'a', 'c'), fx('4', 2, 'b', 'd')];
    const results = {
      '1': { homeGoals: 3, awayGoals: 0 }, // a vence
      '2': { homeGoals: 1, awayGoals: 0 }, // c vence
      '3': { homeGoals: 1, awayGoals: 1 },
      '4': { homeGoals: 4, awayGoals: 4 },
    };
    const table = computeStandings(['a', 'b', 'c', 'd'], fixtures, results);
    // b e d: 1 ponto e 4 golos marcados cada; d tem melhor diferença de golos (-1 contra -3).
    expect(table.map((r) => r.clubId)).toEqual(['a', 'c', 'd', 'b']);
    expect(table[0]).toMatchObject({ points: 4, won: 1, drawn: 1, goalsFor: 4, goalsAgainst: 1 });
    expect(table[0]!.form).toEqual(['V', 'E']);
  });

  it('com tudo igual, desempata pelo confronto direto', () => {
    // a e b: mesmos pontos, diferença e golos; a ganhou a b no confronto direto.
    const fixtures = [fx('1', 1, 'a', 'b'), fx('2', 2, 'c', 'a'), fx('3', 2, 'b', 'c')];
    const results = {
      '1': { homeGoals: 1, awayGoals: 0 },
      '2': { homeGoals: 1, awayGoals: 0 },
      '3': { homeGoals: 1, awayGoals: 0 },
    };
    const table = computeStandings(['a', 'b', 'c'], fixtures, results, { a: 'A', b: 'B', c: 'C' });
    expect(table.map((r) => r.clubId)).toEqual(['a', 'b', 'c']);
    // Sem confronto direto decisivo, fica por ordem alfabética do nome.
    const t2 = computeStandings(['z', 'y'], [], {}, { z: 'Zeta', y: 'Ypsilon' });
    expect(t2.map((r) => r.clubId)).toEqual(['y', 'z']);
  });

  it('a forma guarda só os últimos 5 jogos', () => {
    const fixtures = Array.from({ length: 7 }, (_, i) => fx(String(i), i + 1, 'a', 'b'));
    const results = Object.fromEntries(fixtures.map((f, i) => [f.id, { homeGoals: i % 2, awayGoals: 0 }]));
    expect(computeStandings(['a', 'b'], fixtures, results)[0]!.form).toHaveLength(5);
  });
});

describe('época', () => {
  it('uma época inteira simula sem erros e todos jogam 30 jogos', () => {
    const state = fresh(3);
    playRestOfSeason(state);
    expect(state.season.finished).toBe(true);
    const table = standings(state, 'af-setubal-1div');
    expect(table).toHaveLength(16);
    for (const r of table) expect(r.played).toBe(30);
    const totalPts = table.reduce((s, r) => s + r.points, 0);
    expect(totalPts).toBeGreaterThan(240 * 2);
    expect(totalPts).toBeLessThanOrEqual(240 * 3);
    expect(Object.keys(state.season.competitions[0]!.teamOfRound)).toHaveLength(30);
  });

  it('é determinística: mesma seed, mesma época', () => {
    const a = fresh(11);
    const b = fresh(11);
    playRestOfSeason(a);
    playRestOfSeason(b);
    expect(a).toEqual(b);
  });

  it('o jogo do clube do jogador pode vir de fora (jogo ao vivo)', () => {
    const state = fresh(5);
    const setup = userFixture(state)!;
    expect(setup).toBeDefined();
    const homeIsUser = setup.fixture.homeClubId === state.userClubId;
    const fake = { homeGoals: homeIsUser ? 7 : 0, awayGoals: homeIsUser ? 0 : 7, events: [], stats: {} as never, ratings: {}, shots: [], fitness: {} };
    playRound(state, fake);
    expect(state.season.competitions[0]!.results[setup.fixture.id]).toEqual({ homeGoals: fake.homeGoals, awayGoals: fake.awayGoals });
  });

  it('lesões e castigos tiram jogadores das escalações e vão sendo cumpridos', () => {
    const state = fresh(21);
    playRestOfSeason(state);
    const banned = Object.values(state.seasonStats).filter((s) => s.reds > 0 || s.yellows >= 5).length;
    expect(banned).toBeGreaterThan(0);
    // No fim da época ninguém fica com castigos negativos.
    for (const s of Object.values(state.status)) {
      expect(s.injury).toBeGreaterThanOrEqual(0);
      expect(s.suspension).toBeGreaterThanOrEqual(0);
    }
  });

  it('3 épocas: subidas e descidas certas e a divisão fica sempre com 16 equipas', () => {
    // Com esta seed o clube do jogador fica 3 épocas na mesma divisão.
    const state = fresh(4);
    for (let i = 0; i < 3; i++) {
      playRestOfSeason(state);
      const before = standings(state, 'af-setubal-1div').map((r) => r.clubId);
      const summary = startNextSeason(state);
      const af = summary.divisions.find((d) => d.divisionId === 'af-setubal-1div')!;
      expect(af.promoted).toEqual(before.slice(0, 1));
      expect(af.relegated).toEqual(before.slice(-2));
      for (const id of [...af.promoted, ...af.relegated]) {
        if (state.clubs[id]) expect(state.clubs[id]!.divisionId).not.toBe('af-setubal-1div');
      }
      for (const comp of state.season.competitions) {
        expect(comp.clubIds).toHaveLength(state.divisions[comp.divisionId!]!.teamCount);
      }
      expect(state.clubs[state.userClubId]).toBeDefined();
    }
    expect(state.history).toHaveLength(3);
    expect(state.season.year).toBe(2029);
  });

  it('se o clube do jogador sobe, cria a divisão acima com clubes genéricos', () => {
    const state = fresh(7);
    playRestOfSeason(state);
    // Força o clube do jogador a ser campeão.
    const comp = state.season.competitions[0]!;
    for (const f of comp.fixtures) {
      if (f.homeClubId === state.userClubId) comp.results[f.id] = { homeGoals: 5, awayGoals: 0 };
      if (f.awayClubId === state.userClubId) comp.results[f.id] = { homeGoals: 0, awayGoals: 5 };
    }
    startNextSeason(state);
    const div = state.divisions[state.clubs[state.userClubId]!.divisionId]!;
    expect(div.level).toBe(4);
    expect(div.name).toBe('Campeonato de Portugal');
    expect(state.season.competitions).toHaveLength(2);
    const mine = state.season.competitions.find((c) => c.divisionId === div.id)!;
    expect(mine.clubIds).toHaveLength(16);
    expect(state.inbox.some((m) => /SUBIDA/.test(m.title))).toBe(true);
  });

  it('se o clube do jogador desce, cria a divisão abaixo e continua a jogar', () => {
    const state = fresh(8);
    playRestOfSeason(state);
    const comp = state.season.competitions[0]!;
    for (const f of comp.fixtures) {
      if (f.homeClubId === state.userClubId) comp.results[f.id] = { homeGoals: 0, awayGoals: 6 };
      if (f.awayClubId === state.userClubId) comp.results[f.id] = { homeGoals: 6, awayGoals: 0 };
    }
    startNextSeason(state);
    const div = state.divisions[state.clubs[state.userClubId]!.divisionId]!;
    expect(div.id).toBe('af-setubal-2div');
    expect(div.level).toBe(6);
    expect(state.divisions['af-setubal-1div']!.divisionBelow).toBe('af-setubal-2div');
    playRestOfSeason(state);
    expect(standings(state, div.id)).toHaveLength(16);
    startNextSeason(state);
  });

  it('no fim da época os jogadores ficam um ano mais velhos e chegam jovens', () => {
    const state = fresh(9);
    const someone = Object.values(state.players).find((p) => p.clubId === 'barreirense')!;
    const ageBefore = someone.age;
    playRestOfSeason(state);
    startNextSeason(state);
    if (state.players[someone.id]) expect(state.players[someone.id]!.age).toBe(ageBefore + 1);
    const after = Object.values(state.players).filter((p) => p.clubId === 'barreirense');
    expect(after.some((p) => p.id.includes('-y2028-'))).toBe(true);
    expect(after.length).toBeGreaterThanOrEqual(MIN_SQUAD);
  });
});

describe('gravação', () => {
  it('gravar e carregar devolve exatamente o mesmo estado', () => {
    const state = fresh(4);
    for (let i = 0; i < 5; i++) playRound(state);
    const loaded = parseSave(serializeGame(state));
    expect(loaded).toEqual(state);
    // E continua a jogar igual depois de carregado.
    playRound(state);
    playRound(loaded);
    expect(loaded).toEqual(state);
  });

  it('rejeita ficheiros inválidos com mensagens em PT-PT', () => {
    expect(() => parseSave('isto não é json')).toThrow(/JSON/);
    expect(() => parseSave('{"foo": 1}')).toThrow(/versão/);
    expect(() => parseSave(JSON.stringify({ version: SAVE_VERSION + 1 }))).toThrow(/mais recente/);
    const state = fresh(4);
    const broken = JSON.parse(serializeGame(state));
    broken.season.nextRound = 0;
    expect(() => parseSave(JSON.stringify(broken))).toThrow(SaveError);
  });

  it('as migrações correm por ordem até à versão atual', () => {
    const migrations = {
      0: (s: Record<string, unknown>) => ({ ...s, managerName: s.coach, coach: undefined }),
      1: (s: Record<string, unknown>) => ({ ...s, news: [] }),
    };
    const out = migrateSave({ version: 0, coach: 'Zé' }, migrations, 2);
    expect(out).toMatchObject({ version: 2, managerName: 'Zé', news: [] });
    expect(() => migrateSave({ version: 0 }, {}, 1)).toThrow(/converter/);
  });
});
