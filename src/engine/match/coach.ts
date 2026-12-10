// IA do treinador: formação conforme o plantel e o rival, e mudanças durante o jogo.

import type { Player } from '../../data/schemas';
import { autoPickLineup, slotValue } from './lineup';
import { FORMATIONS, type Formation, type Mentality, type Tactic } from './types';

/** Formação que melhor aproveita o plantel (o 4-4-2 ganha os empates). */
export function preferredFormation(squad: readonly Player[]): Formation {
  let best: Formation = '4-4-2';
  let bestValue = -Infinity;
  for (const f of FORMATIONS) {
    const value = autoPickLineup(squad, f).reduce((a, l) => a + slotValue(l.player, l.slot), 0);
    if (value > bestValue + 0.5) {
      best = f;
      bestValue = value;
    }
  }
  return best;
}

/** Tática para um jogo: fecha-se contra um rival muito mais forte, arrisca contra um mais fraco. */
export function matchPlan(base: Tactic, own: number, rival: number, atHome: boolean): Tactic {
  const ratio = (own / Math.max(1, rival)) * (atHome ? 1.04 : 0.96);
  if (ratio < 0.85) return { ...base, formation: '5-3-2', mentality: -1, tempo: -1 };
  if (ratio < 0.92) return { ...base, mentality: -1 };
  if (ratio > 1.12) return { ...base, mentality: 1, pressing: 1 };
  return { ...base };
}

export interface CoachView {
  minute: number;
  /** Golos da equipa menos os do rival. */
  diff: number;
  men: number;
  rivalMen: number;
  /** 0 (cauteloso) a 1 (atrevido). */
  boldness: number;
}

const clampM = (m: number) => Math.max(-2, Math.min(2, m)) as Mentality;

/** O que o treinador da IA quer nesta altura do jogo, a partir da tática com que começou. */
export function coachTactic(base: Tactic, v: CoachView): Tactic {
  const t: Tactic = { ...base };
  // Um treinador atrevido arrisca uns minutos mais cedo e defende-se mais tarde.
  const chase = v.minute + (v.boldness - 0.5) * 10;
  const protect = v.minute - (v.boldness - 0.5) * 10;
  if (v.diff <= -3) {
    // Goleada: já só quer que não piore.
    if (chase >= 65) t.mentality = clampM(Math.min(base.mentality, -1));
    return t;
  }
  if (v.diff < 0) {
    if (chase >= 55) t.mentality = clampM(base.mentality + 1);
    if (chase >= 70) {
      t.mentality = 2;
      t.tempo = 1;
    }
    if (chase >= 80) {
      t.pressing = 1;
      t.formation = '4-3-3';
    }
    return t;
  }
  let m: number = base.mentality;
  if (v.men < v.rivalMen) m -= 1;
  if (v.men > v.rivalMen && v.diff === 0 && chase >= 55) m += 1;
  if (v.diff > 0 && protect >= (v.diff === 1 ? 75 : 65)) {
    m -= 1;
    t.tempo = -1;
  }
  if (v.diff === 1 && protect >= 82) {
    m -= 1;
    if (v.boldness < 0.5) t.formation = '5-3-2';
  }
  t.mentality = clampM(m);
  return t;
}

export const sameTactic = (a: Tactic, b: Tactic) =>
  a.formation === b.formation && a.mentality === b.mentality && a.pressing === b.pressing && a.tempo === b.tempo && a.width === b.width;
