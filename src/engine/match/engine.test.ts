import { describe, expect, it } from 'vitest';
import { generateSquad } from '../playerGenerator';
import { teamFromSquad } from './calibrate';
import { createMatch, finishMatch, MAX_SUBS, simulateMatch, stepMatch, totalSteps } from './engine';
import { assignSlots, autoPickLineup } from './lineup';
import { FORMATION_SLOTS } from './tactics';
import { FORMATIONS, type MatchInput, type TeamInput } from './types';

const team = (id: string, level = 5, reputation = 35): TeamInput =>
  teamFromSquad(id, generateSquad({ clubId: id, divisionLevel: level, reputation, seasonEndYear: 2027 }));

const input = (): MatchInput => ({ home: team('casa'), away: team('fora') });

describe('determinismo', () => {
  it('mesma seed + mesmo input = exatamente o mesmo output', () => {
    expect(simulateMatch(input(), 42)).toEqual(simulateMatch(input(), 42));
  });

  it('seeds diferentes dão jogos diferentes', () => {
    const a = simulateMatch(input(), 1);
    const b = simulateMatch(input(), 2);
    expect(a.events).not.toEqual(b.events);
  });

  it('stepMatch minuto a minuto dá o mesmo resultado que simulateMatch', () => {
    for (const seed of [3, 17, 99, 2024]) {
      const state = createMatch(input(), seed);
      const stepped = [];
      while (!state.finished) stepped.push(...stepMatch(state));
      const out = finishMatch(state);
      expect(out).toEqual(simulateMatch(input(), seed));
      expect(stepped).toEqual(out.events);
    }
  });

  it('não usa Math.random', () => {
    const original = Math.random;
    Math.random = () => {
      throw new Error('Math.random não pode ser usado no motor');
    };
    try {
      expect(() => simulateMatch(input(), 7)).not.toThrow();
    } finally {
      Math.random = original;
    }
  });
});

describe('jogo', () => {
  const out = simulateMatch(input(), 123);

  it('começa com apito inicial, tem intervalo e acaba com apito final', () => {
    expect(out.events[0]!.type).toBe('kickoff');
    expect(out.events.filter((e) => e.type === 'halftime')).toHaveLength(1);
    expect(out.events.at(-1)!.type).toBe('fulltime');
  });

  it('o resultado bate com os golos dos eventos e das estatísticas', () => {
    const goals = (side: string) => out.events.filter((e) => e.type === 'goal' && e.side === side).length;
    expect(out.homeGoals).toBe(goals('home'));
    expect(out.awayGoals).toBe(goals('away'));
    expect(out.stats.home.goals).toBe(out.homeGoals);
    expect(out.stats.home.possession + out.stats.away.possession).toBe(100);
    expect(out.stats.home.shotsOnTarget).toBeLessThanOrEqual(out.stats.home.shots);
  });

  it('os minutos dos eventos nunca andam para trás', () => {
    const t = out.events.map((e) => e.minute + e.extra / 100);
    for (let i = 1; i < t.length; i++) expect(t[i]!).toBeGreaterThanOrEqual(t[i - 1]!);
  });

  it('todos os eventos têm texto em português', () => {
    for (const e of out.events) expect(e.text.length).toBeGreaterThan(3);
    expect(out.events.some((e) => /GOLO|Apito|árbitro|Bola a rolar/.test(e.text))).toBe(true);
  });

  it('dá nota de 1 a 10 a quem jogou', () => {
    const ratings = Object.values(out.ratings);
    expect(ratings.length).toBeGreaterThanOrEqual(22);
    for (const r of ratings) {
      expect(r).toBeGreaterThanOrEqual(1);
      expect(r).toBeLessThanOrEqual(10);
    }
  });

  it('nunca há mais de 5 substituições por equipa', () => {
    for (let seed = 0; seed < 200; seed++) {
      const o = simulateMatch(input(), seed);
      for (const side of ['home', 'away']) {
        const subs = o.events.filter((e) => e.type === 'substitution' && e.side === side).length;
        expect(subs).toBeLessThanOrEqual(MAX_SUBS);
      }
    }
  });
});

describe('intervenções', () => {
  it('substituição a meio do jogo: o suplente entra e passa a ter nota', () => {
    const inp = input();
    inp.home.autoSubs = false;
    const state = createMatch(inp, 55);
    for (let i = 0; i < 50; i++) stepMatch(state);
    const outId = inp.home.lineup[10]!.player.id;
    const inId = inp.home.bench.find((p) => p.position !== 'GR')!.id;
    const events = stepMatch(state, [{ type: 'substitution', side: 'home', outId, inId }]);
    expect(events.some((e) => e.type === 'substitution' && e.playerId === outId && e.secondPlayerId === inId)).toBe(true);
    const out = finishMatch(state);
    expect(out.ratings[inId]).toBeDefined();
  });

  it('substituição inválida é rejeitada', () => {
    const inp = input();
    const state = createMatch(inp, 5);
    expect(() =>
      stepMatch(state, [{ type: 'substitution', side: 'home', outId: 'nao-existe', inId: inp.home.bench[0]!.id }]),
    ).toThrow();
  });

  it('mudança de tática a meio altera o jogo e continua determinística', () => {
    const run = () => {
      const inp = input();
      const state = createMatch(inp, 77);
      for (let i = 0; i < 46; i++) stepMatch(state);
      stepMatch(state, [{ type: 'tactic', side: 'home', tactic: { ...inp.home.tactic, formation: '4-3-3', mentality: 2 } }]);
      return finishMatch(state);
    };
    expect(run()).toEqual(run());
    expect(run().events.some((e) => e.type === 'tactic')).toBe(true);
  });

  it('o jogo dura 90 minutos mais compensação', () => {
    const state = createMatch(input(), 9);
    expect(totalSteps(state)).toBeGreaterThanOrEqual(91);
    expect(totalSteps(state)).toBeLessThanOrEqual(98);
  });
});

describe('táticas e onze', () => {
  it('o onze automático tem 11 jogadores diferentes e um GR na baliza, em todas as formações', () => {
    const squad = generateSquad({ clubId: 'x', divisionLevel: 5, reputation: 40, seasonEndYear: 2027 });
    for (const f of FORMATIONS) {
      const lineup = autoPickLineup(squad, f);
      expect(lineup).toHaveLength(11);
      expect(new Set(lineup.map((l) => l.player.id)).size).toBe(11);
      expect(lineup.map((l) => l.slot).sort()).toEqual([...FORMATION_SLOTS[f]].sort());
      expect(lineup.find((l) => l.slot === 'GR')!.player.position).toBe('GR');
    }
  });

  it('assignSlots com 10 jogadores ocupa 10 lugares', () => {
    const squad = generateSquad({ clubId: 'y', divisionLevel: 5, reputation: 40, seasonEndYear: 2027 }).slice(0, 10);
    expect(assignSlots(squad, FORMATION_SLOTS['4-4-2'])).toHaveLength(10);
  });

  it('pressão alta cansa mais e faz mais faltas', () => {
    const fouls = { alta: 0, baixa: 0 };
    for (let seed = 0; seed < 400; seed++) {
      for (const [label, pressing] of [['alta', 1], ['baixa', -1]] as const) {
        const inp = input();
        inp.home.tactic = { ...inp.home.tactic, pressing };
        fouls[label] += simulateMatch(inp, seed).stats.home.fouls;
      }
    }
    expect(fouls.alta).toBeGreaterThan(fouls.baixa * 1.2);
  });

  it('mentalidade ofensiva marca mais e sofre mais do que a defensiva', () => {
    const totals = { ofensiva: { gf: 0, ga: 0 }, defensiva: { gf: 0, ga: 0 } };
    for (let seed = 0; seed < 1500; seed++) {
      for (const [label, mentality] of [['ofensiva', 2], ['defensiva', -2]] as const) {
        const inp = input();
        inp.home.tactic = { ...inp.home.tactic, mentality };
        const o = simulateMatch(inp, seed);
        totals[label].gf += o.homeGoals;
        totals[label].ga += o.awayGoals;
      }
    }
    expect(totals.ofensiva.gf).toBeGreaterThan(totals.defensiva.gf);
    expect(totals.ofensiva.ga).toBeGreaterThan(totals.defensiva.ga);
  }, 30_000);
});
