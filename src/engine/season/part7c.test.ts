import { describe, expect, it } from 'vitest';
import { loadBundledLeague } from '../../data/bundled';
import { parseSave } from '../../data/saveFile';
import { createMatch, stepMatch } from '../match/engine';
import { createRng } from '../rng';
import { historyOf, recordGraduate, recordMatch, seasonAwards } from './clubHistory';
import { crowdFactor, fansAfterMatch, fansOnExit, setTicketPolicy } from './fans';
import { attendance } from './finance';
import { buildMatchInput, competitionOf, newGame, playDay, startNextSeason, userFixture } from './game';
import { applyMatchMorale } from './morale';
import { answerConference, conferenceAftermath, conferenceQuestions, pressAfterMatch, pushRun } from './press';
import { matchContext } from './matchday';
import { rivalryBetween } from './rivalry';
import { serializeGame } from './save';
import type { FixtureSetup, GameState } from './types';

const league = (seed = 1) => newGame({ world: loadBundledLeague(), userClubId: 'grandolense', managerName: 'Teste', seed });
const setup = (home: string, away: string): FixtureSetup => ({
  fixture: { id: 'x-1', round: 1, date: '2026-10-04', homeClubId: home, awayClubId: away },
  compId: 'af-setubal-1div',
  divisionId: 'af-setubal-1div',
  seed: 9,
  knockout: false,
});
const finishSeason = (s: GameState) => {
  while (!s.season.finished) {
    s.board.confidence = 80;
    s.finance.negativeMonths = 0;
    playDay(s);
  }
};

describe('rivalidades', () => {
  it('lê a lista nos dois sentidos, junta os do mesmo concelho e ignora os outros', () => {
    const s = league();
    expect(rivalryBetween(s, 'grandolense', 'uniao-santiago')).toBe(3);
    expect(rivalryBetween(s, 'uniao-santiago', 'grandolense')).toBe(3);
    expect(rivalryBetween(s, 'charneca-caparica', 'cova-da-piedade')).toBe(2);
    expect(rivalryBetween(s, 'grandolense', 'montijo')).toBe(0);
  });

  it('um dérbi tem mais público e mais tensão, e o relato fala disso', () => {
    const s = league();
    const derby = matchContext(s, setup('grandolense', 'uniao-santiago'));
    const normal = matchContext(s, setup('grandolense', 'montijo'));
    expect(derby.tension).toBe(2);
    expect(normal.tension).toBe(0);
    const crowdWithout = attendance({ ...s, rivalries: [] }, 'grandolense', 'uniao-santiago', 9);
    expect(attendance(s, 'grandolense', 'uniao-santiago', 9)).toBeGreaterThan(crowdWithout);
    const m = createMatch(buildMatchInput(s, setup('grandolense', 'uniao-santiago')), 9);
    stepMatch(m);
    expect(m.events[0]!.text).toContain(derby.attendance.toLocaleString('pt-PT'));
  });

  it('ganhar um dérbi dá o dobro da moral', () => {
    const gain = (rival: string) => {
      const s = league();
      const p = Object.values(s.players).find((x) => x.clubId === 'grandolense')!;
      p.morale = 65;
      const out = { homeGoals: 1, awayGoals: 0, ratings: { [p.id]: 6.5 } } as unknown as Parameters<typeof applyMatchMorale>[3];
      applyMatchMorale(s, 'grandolense', rival, out);
      return p.morale - 65;
    };
    expect(gain('montijo')).toBe(4);
    expect(gain('uniao-santiago')).toBe(7);
  });

  it('as frases do ambiente não mudam o jogo', () => {
    const play = (rivalry: 0 | 3) => {
      const s = league();
      const input = buildMatchInput(s, setup('grandolense', 'montijo'));
      const m = createMatch({ ...input, context: { ...input.context!, rivalry } }, 4);
      while (!m.finished) stepMatch(m);
      return m.events.map((e) => `${e.minute}${e.type}${e.playerId}`);
    };
    expect(play(0)).toEqual(play(3));
  });
});

describe('adeptos', () => {
  it('o humor sobe com vitórias, mais ainda num dérbi, e fica entre 0 e 100', () => {
    const after = (gf: number, ga: number, rivalry: 0 | 3, n = 1) => {
      const s = league();
      for (let i = 0; i < n; i++) fansAfterMatch(s, gf, ga, rivalry, false);
      return s.fans.mood;
    };
    expect(after(1, 0, 0)).toBeGreaterThan(50);
    expect(after(1, 0, 3)).toBeGreaterThan(after(1, 0, 0));
    expect(after(0, 1, 0)).toBeLessThan(50);
    expect(after(5, 0, 3, 100)).toBeLessThanOrEqual(100);
    expect(after(0, 5, 3, 100)).toBeGreaterThanOrEqual(0);
  });

  it('humor e bilhetes mexem na assistência; vender um ídolo irrita', () => {
    const s = league();
    expect(crowdFactor(s)).toBe(1);
    setTicketPolicy(s, 'high');
    expect(crowdFactor(s)).toBeLessThan(1);
    s.fans = { mood: 90, ticket: 'normal' };
    expect(crowdFactor(s)).toBeGreaterThan(1.1);
    const idol = Object.values(s.players).find((p) => p.clubId === 'grandolense')!;
    historyOf(s).players[idol.id] = { name: idol.name, apps: 40, goals: 3 };
    fansOnExit(s, idol);
    expect(s.fans.mood).toBe(84);
  });
});

describe('imprensa', () => {
  it('humor e notícias iguais com a mesma seed', () => {
    const run = () => {
      const s = league(5);
      for (let i = 0; i < 12; i++) playDay(s);
      return { fans: s.fans, press: s.press, news: s.inbox.filter((m) => m.from === 'press'), history: s.clubHistory };
    };
    const a = run();
    expect(a).toEqual(run());
    expect(a.news.length).toBeGreaterThan(2);
  });

  it('nenhuma notícia se repete duas jornadas seguidas', () => {
    const s = league();
    const rng = createRng(3);
    let last = { kind: '', title: '' };
    for (let i = 0; i < 400; i++) {
      const [gf, ga] = [rng.int(0, 6), rng.int(0, 6)];
      pushRun(s, gf, ga);
      const before = s.nextMessageId;
      const st = setup('grandolense', 'montijo');
      pressAfterMatch(s, { setup: { ...st, fixture: { ...st.fixture, id: `j${i}` } }, rivalId: 'montijo', rivalry: i % 3 === 0 ? 3 : 0, gf, ga, atHome: true, output: null });
      if (s.nextMessageId === before) {
        last = { kind: '', title: '' };
        continue;
      }
      expect(s.press.lastKind).not.toBe(last.kind);
      expect(s.press.lastTitle).not.toBe(last.title);
      expect(`${s.inbox[0]!.title}${s.inbox[0]!.body}`).not.toMatch(/[{}]|undefined/);
      last = { kind: s.press.lastKind, title: s.press.lastTitle };
    }
  });

  it('a conferência mexe na moral e na relação, só uma vez por jogo', () => {
    const s = league();
    const st = setup('grandolense', 'uniao-santiago');
    expect(new Set(conferenceQuestions(s, st)).size).toBe(3);
    const mine = () => Object.values(s.players).filter((p) => p.clubId === 'grandolense').reduce((a, p) => a + p.morale, 0);
    const before = mine();
    answerConference(s, st, [2, 2, 2]);
    expect(mine()).toBeGreaterThan(before);
    expect(s.press.relations['uniao-santiago']).toBe(-36);
    expect(() => answerConference(s, st, [0, 0, 0])).toThrow(/Já deste/);
    const mood = s.fans.mood;
    conferenceAftermath(s, st, 0, 1);
    expect(s.fans.mood).toBeLessThan(mood);
    s.rivalries = [];
    expect(matchContext(s, st).tension).toBe(1);
  });
});

describe('história do clube', () => {
  it('guarda recordes e a estreia de quem veio da formação', () => {
    const s = league();
    const p = Object.values(s.players).find((x) => x.clubId === 'grandolense')!;
    recordGraduate(s, p.id);
    const base = { rivalId: 'montijo', atHome: true, date: '2026-10-04', output: { ratings: { [p.id]: 7 }, events: [] } as never };
    recordMatch(s, { ...base, gf: 2, ga: 0, people: 100 });
    recordMatch(s, { ...base, gf: 5, ga: 0, people: 80 });
    recordMatch(s, { ...base, gf: 1, ga: 0, people: 120 });
    const h = historyOf(s);
    expect(h.bestWin).toMatchObject({ gf: 5, ga: 0 });
    expect(h.topCrowd?.people).toBe(120);
    expect(h.players[p.id]).toMatchObject({ apps: 3, goals: 0 });
    expect(h.timeline.filter((t) => t.icon === '🌱')).toHaveLength(1);
  });

  it('ao fim de uma época há prémios, recordes, linha do tempo e a gravação carrega igual', () => {
    const s = league(2);
    finishSeason(s);
    const comp = competitionOf(s, s.userClubId)!;
    const awards = seasonAwards(s, comp.clubIds, 30)!;
    expect(awards.team).toHaveLength(11);
    expect(awards.team[0]!.position).toBe('GR');
    expect(userFixture(s)).toBeUndefined();
    const summary = startNextSeason(s);
    expect(summary.awards).toEqual(awards);
    const h = historyOf(s);
    expect(h.bestWin).not.toBeNull();
    expect(Object.keys(h.players).length).toBeGreaterThan(11);
    expect(h.timeline.length).toBeGreaterThanOrEqual(2);
    expect(parseSave(serializeGame(s))).toEqual(JSON.parse(serializeGame(s)));
  });

  it('uma gravação da versão 6 carrega e ganha rivalidades', () => {
    const { fans: _f, press: _p, rivalries: _r, clubHistory: _h, ...old } = league();
    const s = parseSave(JSON.stringify({ ...old, version: 6 }));
    expect(s.fans.mood).toBe(50);
    expect(rivalryBetween(s, 'grandolense', 'uniao-santiago')).toBe(3);
  });
});
