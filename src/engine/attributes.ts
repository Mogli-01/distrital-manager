// Estimativa de atributos para jogadores reais e gerados.
// Os valores são estimativas do jogo, nunca dados reais.

import {
  ATTRIBUTE_GROUPS,
  ATTRIBUTE_KEYS,
  ATTRIBUTE_MAX,
  ATTRIBUTE_MIN,
  LEVEL_BASE,
  POSITION_WEIGHTS,
  type AttributeKey,
  type Attributes,
  type Position,
} from './constants';
import { overallFor } from './overall';
import { createRng, hashString, type Rng } from './rng';

export interface EstimateInput {
  /** Id estável do jogador: dá a seed, por isso o mesmo jogador tem sempre os mesmos atributos. */
  playerId: string;
  position: Position;
  age: number;
  divisionLevel: number;
  /** Reputação do clube (1-100). */
  clubReputation: number;
}

export interface Estimate {
  attributes: Attributes;
  potential: number;
}

const GK_KEYS: readonly AttributeKey[] = ATTRIBUTE_GROUPS.goalkeeping;
const PHYSICAL_KEYS: readonly AttributeKey[] = ATTRIBUTE_GROUPS.physical;
const MENTAL_KEYS: readonly AttributeKey[] = ATTRIBUTE_GROUPS.mental;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function levelBase(level: number): number {
  return LEVEL_BASE[level] ?? LEVEL_BASE[7]!;
}

/** Ruído aproximadamente normal, centrado em 0, entre -amp e +amp. */
function noise(rng: Rng, amp: number): number {
  return (rng.next() + rng.next() - 1) * amp;
}

/** Diferença do atributo em relação à base, conforme a posição. */
function positionOffset(position: Position, key: AttributeKey): number {
  const isGk = position === 'GR';
  const isGkKey = GK_KEYS.includes(key);
  if (isGk !== isGkKey && key !== 'positioning' && key !== 'decisions' && key !== 'composure' && key !== 'passing') {
    // Guarda-redes a rematar ou jogador de campo a defender na baliza.
    return isGkKey ? -6 : -3.5;
  }
  const weight = POSITION_WEIGHTS[position][key] ?? 0;
  return weight > 0 ? weight * 0.7 : -1.5;
}

/** Efeito da idade: jovens ainda a crescer, veteranos a perder físico, mental melhora com os anos. */
function ageOffset(age: number, key: AttributeKey): number {
  let offset = 0;
  if (age < 22) offset -= (22 - age) * 0.55;
  if (PHYSICAL_KEYS.includes(key) && age > 29) offset -= (age - 29) * 0.45;
  if (MENTAL_KEYS.includes(key) && age > 21) offset += Math.min(1.5, (age - 21) * 0.15);
  return offset;
}

export function estimateAttributes(input: EstimateInput): Estimate {
  const rng = createRng(hashString(`attr:${input.playerId}`));
  const base = levelBase(input.divisionLevel) + (clamp(input.clubReputation, 1, 100) - 50) / 25;
  const talent = noise(rng, 1.5);

  const attributes = {} as Attributes;
  for (const key of ATTRIBUTE_KEYS) {
    const raw = base + talent + positionOffset(input.position, key) + ageOffset(input.age, key) + noise(rng, 2.5);
    attributes[key] = clamp(Math.round(raw), ATTRIBUTE_MIN, ATTRIBUTE_MAX);
  }

  const overall = overallFor(attributes, input.position);
  const yearsToGrow = Math.max(0, 24 - input.age);
  const growth = yearsToGrow * rng.int(1, 3) + rng.int(0, 2);
  const potential = clamp(overall + growth, overall, 100);

  return { attributes, potential };
}
