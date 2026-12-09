// Evolução dos jogadores no fim da época (determinística):
// - até aos 23 anos crescem em direção ao potencial (minutos, notas e treino);
// - dos 24 aos 29 ficam estáveis;
// - a partir dos 30 os atributos físicos caem;
// - reformas a partir dos 34 anos (todos até aos 38).

import type { Player } from '../../data/schemas';
import {
  ATTRIBUTE_GROUPS,
  ATTRIBUTE_KEYS,
  ATTRIBUTE_MAX,
  ATTRIBUTE_MIN,
  POSITION_WEIGHTS,
  type AttributeKey,
} from '../constants';
import { overallFor } from '../overall';
import type { Rng } from '../rng';
import type { TrainingLog } from './types';

export const YOUTH_MAX_AGE = 23;
export const DECLINE_AGE = 30;
export const RETIRE_MIN_AGE = 34;
export const RETIRE_MAX_AGE = 38;

/** Efeito do treino numa época: multiplicador de crescimento e peso de cada foco. */
export interface TrainingEffect {
  growth: number;
  physical: number;
  technical: number;
  tactical: number;
}

export const NEUTRAL_TRAINING: TrainingEffect = { growth: 1, physical: 1 / 3, technical: 1 / 3, tactical: 1 / 3 };

export function trainingEffect(log: TrainingLog | undefined): TrainingEffect {
  if (!log || log.weeks === 0) return NEUTRAL_TRAINING;
  const focused = log.physical + log.technical + log.tactical;
  return {
    growth: log.growth / log.weeks,
    physical: focused > 0 ? log.physical / focused : 1 / 3,
    technical: focused > 0 ? log.technical / focused : 1 / 3,
    tactical: focused > 0 ? log.tactical / focused : 1 / 3,
  };
}

export interface SeasonPlay {
  /** Jogos em que participou. */
  apps: number;
  /** Nota média (null se não jogou). */
  rating: number | null;
  /** Jornadas da época (para saber que parte dos jogos fez). */
  rounds: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const groupOf = (key: AttributeKey): keyof typeof ATTRIBUTE_GROUPS =>
  (Object.keys(ATTRIBUTE_GROUPS) as (keyof typeof ATTRIBUTE_GROUPS)[]).find((g) =>
    (ATTRIBUTE_GROUPS[g] as readonly string[]).includes(key),
  )!;

/** Peso de um atributo a subir: o que conta na posição, puxado pelo foco do treino. */
function growthWeight(p: Player, key: AttributeKey, t: TrainingEffect): number {
  const pos = POSITION_WEIGHTS[p.position][key] ?? 0;
  if (p.position !== 'GR' && groupOf(key) === 'goalkeeping') return 0;
  const group = groupOf(key);
  const focus =
    group === 'physical' ? t.physical : group === 'technical' ? t.technical : group === 'mental' ? t.tactical : 1 / 3;
  return (0.15 + pos) * (0.5 + 1.5 * focus);
}

/** Quanto do caminho até ao potencial um jovem faz numa época. */
export function growthRate(play: SeasonPlay, t: TrainingEffect): number {
  const share = play.rounds > 0 ? Math.min(1, play.apps / (play.rounds * 0.6)) : 0;
  const minutes = 0.6 + 0.7 * share;
  const form = play.rating === null ? 0.9 : clamp(1 + (play.rating - 6.5) * 0.3, 0.75, 1.3);
  return 0.3 * minutes * form * t.growth;
}

/** Sobe atributos (+1 de cada vez) até o geral chegar ao alvo. */
function grow(p: Player, target: number, t: TrainingEffect, rng: Rng): void {
  for (let i = 0; i < 200 && overallFor(p.attributes, p.position) < target; i++) {
    const options = ATTRIBUTE_KEYS.filter((k) => p.attributes[k] < ATTRIBUTE_MAX).map((k) => ({
      value: k,
      weight: growthWeight(p, k, t),
    }));
    const usable = options.filter((o) => o.weight > 0);
    if (usable.length === 0) return;
    const key = rng.weighted(usable);
    p.attributes[key]++;
  }
}

/**
 * Evolui um jogador no fim da época (antes de fazer anos). Altera o jogador e
 * devolve a variação do geral.
 */
export function developPlayer(p: Player, play: SeasonPlay, t: TrainingEffect, rng: Rng): number {
  const before = overallFor(p.attributes, p.position);
  if (p.age <= YOUTH_MAX_AGE) {
    const gap = Math.max(0, p.potential - before);
    const gain = Math.max(0, Math.round(gap * growthRate(play, t) + (rng.next() - 0.5)));
    if (gain > 0) grow(p, Math.min(p.potential, before + gain), t, rng);
  } else if (p.age >= DECLINE_AGE) {
    const maxDrop = Math.max(1, Math.floor((p.age - DECLINE_AGE + 2) / 2));
    // Treino físico atrasa a queda.
    const keep = t.physical > 0.5 ? 0.3 : 0;
    for (const key of ATTRIBUTE_GROUPS.physical) {
      if (rng.next() < keep) continue;
      p.attributes[key] = clamp(p.attributes[key] - rng.int(0, maxDrop), ATTRIBUTE_MIN, ATTRIBUTE_MAX);
    }
  }
  const after = overallFor(p.attributes, p.position);
  // Depois dos 23 o potencial é o que o jogador já é.
  p.potential = p.age > YOUTH_MAX_AGE ? after : Math.max(after, p.potential);
  return after - before;
}

/** Probabilidade de se reformar no fim da época, com a idade que tem. */
export function retireChance(age: number): number {
  if (age < RETIRE_MIN_AGE) return 0;
  if (age >= RETIRE_MAX_AGE) return 1;
  return [0.15, 0.3, 0.5, 0.75][age - RETIRE_MIN_AGE]!;
}

/** Jovens que chegam da formação num ano: 3 a 6, mais num clube com reputação alta. */
export function youthIntakeCount(reputation: number, hash: number): number {
  return clamp(3 + Math.floor(reputation / 34) + (hash % 2), 3, 6);
}
