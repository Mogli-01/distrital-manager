import { describe, expect, it } from 'vitest';
import { generateSquad } from '../playerGenerator';
import { teamFromSquad } from './calibrate';
import { knockoutWinner, simulateMatch } from './engine';
import { quickMatch } from './quick';

const team = (id: string, level = 5) =>
  ({ ...teamFromSquad(id, generateSquad({ clubId: id, divisionLevel: level, reputation: 40, seasonEndYear: 2027 })), clubId: id });

describe('eliminatórias (prolongamento e penáltis)', () => {
  const home = team('casa');
  const away = team('fora');

  it('um empate aos 90 leva a prolongamento e, se preciso, a penáltis; há sempre vencedor', () => {
    let extra = 0;
    let shootouts = 0;
    for (let seed = 0; seed < 150; seed++) {
      const out = simulateMatch({ home, away, knockout: true }, seed);
      if (out.extraTime) {
        extra++;
        expect(out.events.some((e) => e.type === 'extraTime')).toBe(true);
        expect(out.events.some((e) => e.minute > 90)).toBe(true);
      }
      if (out.homeGoals === out.awayGoals) {
        shootouts++;
        expect(out.extraTime).toBe(true);
        expect(out.penalties).toBeDefined();
        expect(out.penalties!.home).not.toBe(out.penalties!.away);
      }
      expect(['home', 'away']).toContain(knockoutWinner(out));
    }
    expect(extra).toBeGreaterThan(15);
    expect(shootouts).toBeGreaterThan(3);
  });

  it('num jogo normal não há prolongamento', () => {
    for (let seed = 0; seed < 60; seed++) {
      const out = simulateMatch({ home, away }, seed);
      expect(out.extraTime).toBeUndefined();
      expect(out.penalties).toBeUndefined();
    }
  });
});

describe('simulação rápida', () => {
  const run = (h: number, a: number, n = 4000, knockout = false) => {
    let goals = 0;
    let homeWins = 0;
    let draws = 0;
    for (let i = 0; i < n; i++) {
      const r = quickMatch(h, a, i, knockout);
      goals += r.homeGoals + r.awayGoals;
      if (r.homeGoals > r.awayGoals) homeWins++;
      else if (r.homeGoals === r.awayGoals) draws++;
      if (knockout) expect(['home', 'away']).toContain(knockoutWinner(r));
    }
    return { goals: goals / n, home: homeWins / n, draw: draws / n };
  };

  it('equipas iguais: golos, vantagem de casa e empates realistas', () => {
    const r = run(45, 45);
    expect(r.goals).toBeGreaterThan(2.3);
    expect(r.goals).toBeLessThan(3);
    expect(r.home).toBeGreaterThan(0.4);
    expect(r.home).toBeLessThan(0.5);
    expect(r.draw).toBeGreaterThan(0.2);
    expect(r.draw).toBeLessThan(0.3);
  });

  it('a equipa muito mais forte ganha quase sempre, mas não sempre', () => {
    const r = run(55, 40);
    expect(r.home).toBeGreaterThan(0.65);
    expect(r.home).toBeLessThan(0.9);
  });

  it('é determinística e as eliminatórias têm sempre vencedor', () => {
    expect(quickMatch(50, 48, 7, true)).toEqual(quickMatch(50, 48, 7, true));
    run(45, 45, 500, true);
  });
});
