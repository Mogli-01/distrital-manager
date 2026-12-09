// Constantes do jogo. TypeScript puro: sem React, DOM nem Math.random.

export const POSITIONS = [
  'GR', 'DC', 'DE', 'DD', 'MDC', 'MC', 'ME', 'MD', 'MO', 'EE', 'ED', 'PL',
] as const;
export type Position = (typeof POSITIONS)[number];

export const ATTRIBUTE_GROUPS = {
  technical: ['passing', 'shooting', 'dribbling', 'heading', 'tackling', 'crossing'],
  mental: ['decisions', 'positioning', 'teamwork', 'composure'],
  physical: ['pace', 'stamina', 'strength'],
  goalkeeping: ['reflexes', 'aerial', 'oneOnOne'],
} as const;

export const ATTRIBUTE_KEYS = [
  ...ATTRIBUTE_GROUPS.technical,
  ...ATTRIBUTE_GROUPS.mental,
  ...ATTRIBUTE_GROUPS.physical,
  ...ATTRIBUTE_GROUPS.goalkeeping,
] as const;
export type AttributeKey = (typeof ATTRIBUTE_KEYS)[number];
export type Attributes = Record<AttributeKey, number>;

export const ATTRIBUTE_MIN = 1;
export const ATTRIBUTE_MAX = 20;

/** Peso de cada atributo no geral de cada posição (0 = não conta). */
export const POSITION_WEIGHTS: Record<Position, Partial<Record<AttributeKey, number>>> = {
  GR: { reflexes: 4, aerial: 3, oneOnOne: 3, positioning: 2, composure: 1, decisions: 1, passing: 0.5 },
  DC: { tackling: 3, heading: 3, positioning: 3, strength: 2, pace: 1, decisions: 1, composure: 1, passing: 1 },
  DE: { tackling: 2, pace: 2, crossing: 2, stamina: 2, positioning: 2, passing: 1, dribbling: 1, teamwork: 1 },
  DD: { tackling: 2, pace: 2, crossing: 2, stamina: 2, positioning: 2, passing: 1, dribbling: 1, teamwork: 1 },
  MDC: { tackling: 3, positioning: 2, passing: 2, teamwork: 2, decisions: 2, stamina: 1, strength: 1 },
  MC: { passing: 3, decisions: 2, teamwork: 2, stamina: 2, dribbling: 1, tackling: 1, composure: 1, shooting: 1 },
  ME: { crossing: 3, pace: 2, dribbling: 2, stamina: 2, passing: 1, teamwork: 1 },
  MD: { crossing: 3, pace: 2, dribbling: 2, stamina: 2, passing: 1, teamwork: 1 },
  MO: { passing: 3, dribbling: 2, decisions: 2, composure: 2, shooting: 2 },
  EE: { pace: 3, dribbling: 3, crossing: 2, shooting: 1, decisions: 1 },
  ED: { pace: 3, dribbling: 3, crossing: 2, shooting: 1, decisions: 1 },
  PL: { shooting: 4, composure: 2, heading: 2, positioning: 2, pace: 1, strength: 1, dribbling: 1 },
};

/** Nível base dos atributos (escala 1-20) por nível da divisão (1 = Liga). */
export const LEVEL_BASE: Record<number, number> = {
  1: 14, 2: 12.5, 3: 11, 4: 10, 5: 8.5, 6: 7.5, 7: 6.5,
};
