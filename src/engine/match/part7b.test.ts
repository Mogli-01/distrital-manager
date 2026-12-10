import { describe, expect, it } from 'vitest';
import { generateSquad } from '../playerGenerator';
import { radarAxes } from '../overall';
import { teamFromSquad } from './calibrate';
import { createMatch, stepMatch } from './engine';
import { isImportant, kickoffFrame, minuteReplay } from './replay';

const team = (id: string) =>
  teamFromSquad(id, generateSquad({ clubId: id, divisionLevel: 5, reputation: 35, seasonEndYear: 2027 }));
const home = team('casa');
const away = team('fora');

describe('repetição em 2D', () => {
  it('cada minuto mostra todos os eventos, por ordem, com todos os jogadores no campo', () => {
    for (const seed of [1, 2, 3]) {
      const m = createMatch({ home, away, knockout: seed === 3 }, seed);
      expect(kickoffFrame(m).players).toHaveLength(22);
      while (!m.finished) {
        const from = m.events.length;
        stepMatch(m);
        const keys = minuteReplay(m, from, 'full');
        const shown = keys.flatMap((k) => (k.event === undefined ? [] : [k.event]));
        expect(shown).toEqual(m.events.slice(from).map((_, i) => from + i));
        for (const k of keys) {
          expect(k.ms).toBeGreaterThan(0);
          expect(k.ball.x).toBeGreaterThanOrEqual(0);
          expect(k.ball.x).toBeLessThanOrEqual(100);
          expect(k.players.length).toBeGreaterThan(14);
        }
      }
    }
  });

  it('num golo a bola acaba dentro da baliza certa', () => {
    let goals = 0;
    for (let seed = 0; seed < 20; seed++) {
      const m = createMatch({ home, away }, seed);
      while (!m.finished) {
        const from = m.events.length;
        stepMatch(m);
        for (const k of minuteReplay(m, from, 'key').filter((x) => x.fx === 'goal')) {
          goals++;
          expect(k.ball.x).toBe(k.side === 'home' ? 100 : 0);
        }
      }
    }
    expect(goals).toBeGreaterThan(20);
  });

  it('no modo só lances, os minutos sem lances importantes ficam vazios', () => {
    const m = createMatch({ home, away }, 5);
    let empty = 0;
    while (!m.finished) {
      const from = m.events.length;
      stepMatch(m);
      const important = m.events.slice(from).some(isImportant);
      expect(minuteReplay(m, from, 'key').length > 0).toBe(important);
      if (!important) empty++;
    }
    expect(empty).toBeGreaterThan(50);
  });
});

describe('radar', () => {
  it('tem seis eixos, diferentes para o guarda-redes', () => {
    const p = home.lineup[5]!.player;
    const axes = radarAxes(p.position, (k) => p.attributes[k]);
    expect(axes).toHaveLength(6);
    expect(axes.every((a) => a.value >= 1 && a.value <= 20)).toBe(true);
    expect(radarAxes('GR', () => 10)[0]!.label).toBe('Reflexos');
  });
});
