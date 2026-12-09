// Textos em PT-PT para posições, atributos e estados.

import type { AttributeKey, Position } from '../engine/constants';

export const POSITION_NAMES: Record<Position, string> = {
  GR: 'Guarda-redes',
  DC: 'Defesa central',
  DE: 'Defesa esquerdo',
  DD: 'Defesa direito',
  MDC: 'Médio defensivo',
  MC: 'Médio centro',
  ME: 'Médio esquerdo',
  MD: 'Médio direito',
  MO: 'Médio ofensivo',
  EE: 'Extremo esquerdo',
  ED: 'Extremo direito',
  PL: 'Ponta de lança',
};

export type PositionGroup = 'gk' | 'def' | 'mid' | 'att';

export const GROUP_OF: Record<Position, PositionGroup> = {
  GR: 'gk',
  DC: 'def', DE: 'def', DD: 'def',
  MDC: 'mid', MC: 'mid', ME: 'mid', MD: 'mid', MO: 'mid',
  EE: 'att', ED: 'att', PL: 'att',
};

export const GROUP_NAMES: Record<PositionGroup, string> = {
  gk: 'Guarda-redes',
  def: 'Defesas',
  mid: 'Médios',
  att: 'Avançados',
};

export const ATTRIBUTE_NAMES: Record<AttributeKey, string> = {
  passing: 'Passe',
  shooting: 'Remate',
  dribbling: 'Drible',
  heading: 'Cabeceamento',
  tackling: 'Desarme',
  crossing: 'Cruzamento',
  decisions: 'Decisões',
  positioning: 'Posicionamento',
  teamwork: 'Trabalho de equipa',
  composure: 'Compostura',
  pace: 'Velocidade',
  stamina: 'Resistência',
  strength: 'Força',
  reflexes: 'Reflexos',
  aerial: 'Jogo aéreo',
  oneOnOne: 'Um para um',
};

export const ATTRIBUTE_GROUP_NAMES = {
  technical: 'Técnicos',
  mental: 'Mentais',
  physical: 'Físicos',
  goalkeeping: 'Guarda-redes',
} as const;

export const FOOT_NAMES = { left: 'Esquerdo', right: 'Direito', both: 'Ambos' } as const;
