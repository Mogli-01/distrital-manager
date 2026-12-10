import { describe, expect, it } from 'vitest';
import { generateSquad } from '../playerGenerator';
import { levelProfile, teamFromSquad } from './calibrate';
import { coachTactic, matchPlan } from './coach';
import { createMatch, finishMatch, liveTeam, simulateMatch, stepMatch } from './engine';
import { shotMap } from './pitch';
import { DEFAULT_TACTIC } from './tactics';
import type { MatchContext, MatchInput, TeamInput } from './types';

const squads = new Map<string, TeamInput>();
const team = (id: string, level = 5, reputation = 35): TeamInput => {
  const key = `${id}-${level}-${reputation}`;
  if (!squads.has(key)) squads.set(key, teamFromSquad(id, generateSquad({ clubId: id, divisionLevel: level, reputation, seasonEndYear: 2027 })));
  return { ...squads.get(key)! };
};
const input = (ctx?: Partial<MatchContext>): MatchInput => ({
  home: team('casa'),
  away: team('fora'),
  ...(ctx
    ? { context: { referee: 'X', strictness: 1, weather: 'sun', pitch: 'grass', tension: 0, attendance: 100, crowd: 1, ...ctx } }
    : {}),
});
const many = (n: number, make: () => MatchInput) => Array.from({ length: n }, (_, i) => simulateMatch(make(), 500 + i));

describe('bola e jogadores no campo', () => {
  const outs = many(60, input);

  it('cada evento traz a bola, a zona e as posições de quem está em campo', () => {
    for (const e of outs.flatMap((o) => o.events)) {
      expect(e.ball.x).toBeGreaterThanOrEqual(0);
      expect(e.ball.x).toBeLessThanOrEqual(100);
      expect([0, 1, 2, 3, 4, 5]).toContain(e.zone.col);
      expect([0, 1, 2, 3]).toContain(e.zone.row);
      expect(e.positions.length).toBeGreaterThan(14);
      expect(e.positions.length).toBeLessThanOrEqual(22);
      expect(e.positions.every((p) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100)).toBe(true);
    }
    expect(outs[0]!.events[0]!.positions).toHaveLength(22);
  });

  it('os golos da casa são junto à baliza da direita e os de fora à da esquerda', () => {
    for (const e of outs.flatMap((o) => o.events).filter((x) => x.type === 'goal')) {
      if (e.side === 'home') expect(e.ball.x).toBeGreaterThan(65);
      else expect(e.ball.x).toBeLessThan(35);
    }
  });

  it('há jogadas com vários toques antes do remate', () => {
    const plays = outs.flatMap((o) => o.events).filter((e) => e.type === 'goal' && e.play);
    expect(plays.some((e) => e.play!.length >= 3)).toBe(true);
    expect(plays.every((e) => e.play!.at(-1)!.action === 'shot')).toBe(true);
  });

  it('aparecem todos os tipos de golo, e o autogolo é de quem defende', () => {
    const all = many(700, input);
    const goals = all.flatMap((o) => o.events).filter((e) => e.type === 'goal');
    expect(new Set(goals.map((g) => g.goalType))).toEqual(
      new Set(['openPlay', 'counter', 'setPiece', 'header', 'penalty', 'ownGoal']),
    );
    const homeIds = new Set(team('casa').lineup.map((l) => l.player.id).concat(team('casa').bench.map((p) => p.id)));
    for (const g of goals) expect(homeIds.has(g.playerId!)).toBe((g.side === 'home') !== (g.goalType === 'ownGoal'));
  });
});

describe('estatísticas', () => {
  const outs = many(200, input);

  it('remates, xG, passes e duelos batem certo', () => {
    for (const o of outs) {
      for (const side of ['home', 'away'] as const) {
        const st = o.stats[side];
        const mine = o.shots.filter((x) => x.side === side);
        expect(mine).toHaveLength(st.shots);
        expect(Math.abs(mine.reduce((a, x) => a + x.xg, 0) - st.xg)).toBeLessThan(0.2);
        expect(st.passesCompleted).toBeLessThanOrEqual(st.passes);
        const cells = shotMap(o.shots, side).flat();
        expect(cells.reduce((a, c) => a + c.shots, 0)).toBe(st.shots);
      }
      expect(o.stats.home.duelsWon + o.stats.away.duelsWon).toBe(o.stats.home.duels);
    }
  });

  it('o xG médio anda perto dos golos', () => {
    const goals = outs.reduce((a, o) => a + o.homeGoals + o.awayGoals, 0);
    const xg = outs.reduce((a, o) => a + o.stats.home.xg + o.stats.away.xg, 0);
    expect(xg / goals).toBeGreaterThan(0.8);
    expect(xg / goals).toBeLessThan(1.35);
  });
});

describe('treinador da IA', () => {
  const view = { men: 11, rivalMen: 11, boldness: 0.5 };

  it('arrisca a perder e fecha-se a ganhar', () => {
    expect(coachTactic(DEFAULT_TACTIC, { ...view, minute: 75, diff: -1 }).mentality).toBe(2);
    expect(coachTactic(DEFAULT_TACTIC, { ...view, minute: 80, diff: 1 }).mentality).toBeLessThan(0);
    expect(coachTactic(DEFAULT_TACTIC, { ...view, minute: 50, diff: 0 })).toEqual(DEFAULT_TACTIC);
    expect(coachTactic(DEFAULT_TACTIC, { ...view, minute: 60, diff: 0, men: 10 }).mentality).toBe(-1);
  });

  it('adapta o plano ao rival', () => {
    expect(matchPlan(DEFAULT_TACTIC, 40, 55, false).formation).toBe('5-3-2');
    expect(matchPlan(DEFAULT_TACTIC, 60, 45, true).mentality).toBe(1);
    expect(matchPlan(DEFAULT_TACTIC, 50, 50, true)).toEqual(DEFAULT_TACTIC);
  });

  it('muda mesmo de tática a meio do jogo, e só quem é da IA', () => {
    let changed = 0;
    for (let i = 0; i < 100; i++) {
      const out = simulateMatch({ home: team('casa'), away: { ...team('fora'), aiCoach: true } }, i);
      const tactics = out.events.filter((e) => e.type === 'tactic');
      expect(tactics.every((e) => e.side === 'away')).toBe(true);
      if (tactics.length > 0) changed++;
    }
    expect(changed).toBeGreaterThan(50);
  });
});

describe('contexto, forma e craques', () => {
  const sum = (outs: ReturnType<typeof many>, f: (o: (typeof outs)[number]) => number) => outs.reduce((a, o) => a + f(o), 0);
  const cards = (o: ReturnType<typeof simulateMatch>) => o.stats.home.yellows + o.stats.away.yellows;

  it('um árbitro rigoroso e um dérbi dão mais cartões', () => {
    const soft = sum(many(300, () => input({ strictness: 0.7 })), cards);
    const hard = sum(many(300, () => input({ strictness: 1.3 })), cards);
    const derby = sum(many(300, () => input({ strictness: 1.3, tension: 2 })), cards);
    expect(hard).toBeGreaterThan(soft * 1.3);
    expect(derby).toBeGreaterThan(hard);
  });

  it('chuva num pelado dá mais passes falhados', () => {
    const acc = (outs: ReturnType<typeof many>) =>
      sum(outs, (o) => o.stats.home.passesCompleted) / sum(outs, (o) => o.stats.home.passes);
    expect(acc(many(200, () => input({ weather: 'rain', pitch: 'dirt' })))).toBeLessThan(acc(many(200, () => input({}))) - 0.02);
  });

  it('mais público ajuda a equipa da casa', () => {
    const wins = (crowd: number) => many(1500, () => input({ crowd })).filter((o) => o.homeGoals > o.awayGoals).length;
    expect(wins(2)).toBeGreaterThan(wins(0));
  });

  it('a boa forma ajuda', () => {
    const form = (v: number) => Object.fromEntries(team('casa').lineup.map((l) => [l.player.id, v]));
    const gd = (v: number) =>
      sum(many(1000, () => ({ ...input(), home: { ...team('casa'), form: form(v) } })), (o) => o.homeGoals - o.awayGoals);
    expect(gd(1)).toBeGreaterThan(gd(-1));
  });
});

describe('lesão sem substituições automáticas', () => {
  it('a equipa fica com menos um e o treinador pode escolher quem entra', () => {
    for (let seed = 0; seed < 400; seed++) {
      const m = createMatch({ home: { ...team('casa'), autoSubs: false }, away: team('fora') }, seed);
      while (!m.finished && liveTeam(m, 'home').hurt.length === 0) stepMatch(m);
      if (m.finished) continue;
      const view = liveTeam(m, 'home');
      const before = view.onPitch.length;
      stepMatch(m, [{ type: 'substitution', side: 'home', outId: view.hurt[0]!.player.id, inId: view.bench.at(-1)!.id }]);
      expect(liveTeam(m, 'home').onPitch.some((op) => op.player.id === view.bench.at(-1)!.id)).toBe(true);
      expect(liveTeam(m, 'home').onPitch.length).toBeGreaterThanOrEqual(before);
      finishMatch(m);
      return;
    }
    throw new Error('nenhuma lesão em 400 jogos');
  });
});

describe('perfil das divisões', () => {
  const liga = levelProfile(1);
  const distrital = levelProfile(6);

  it('distrital: 2,7 a 3,2 golos por jogo', () => {
    expect(distrital.goals).toBeGreaterThanOrEqual(2.7);
    expect(distrital.goals).toBeLessThanOrEqual(3.2);
  });

  it('na distrital há mais erros e a posse do mais forte é menos dominante', () => {
    expect(distrital.passAccuracy).toBeLessThan(liga.passAccuracy - 0.02);
    expect(distrital.possessionGap).toBeLessThan(liga.possessionGap);
  });
});
