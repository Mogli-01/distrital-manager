import type { Position } from '../constants';
import type { Formation, Tactic } from './types';

/** Lugares de cada formação, do guarda-redes para a frente. */
export const FORMATION_SLOTS: Record<Formation, readonly Position[]> = {
  '4-4-2': ['GR', 'DE', 'DC', 'DC', 'DD', 'ME', 'MC', 'MC', 'MD', 'PL', 'PL'],
  '4-3-3': ['GR', 'DE', 'DC', 'DC', 'DD', 'MC', 'MDC', 'MC', 'EE', 'PL', 'ED'],
  '4-2-3-1': ['GR', 'DE', 'DC', 'DC', 'DD', 'MDC', 'MDC', 'EE', 'MO', 'ED', 'PL'],
  '3-5-2': ['GR', 'DC', 'DC', 'DC', 'ME', 'MC', 'MDC', 'MC', 'MD', 'PL', 'PL'],
  '5-3-2': ['GR', 'DE', 'DC', 'DC', 'DC', 'DD', 'MC', 'MDC', 'MC', 'PL', 'PL'],
};

export const DEFAULT_TACTIC: Tactic = {
  formation: '4-4-2',
  mentality: 0,
  pressing: 0,
  tempo: 0,
  width: 0,
};

export interface SectorShare {
  def: number;
  mid: number;
  att: number;
}

/** Quanto cada lugar contribui para defesa, meio-campo e ataque. */
export const SECTOR_SHARE: Record<Position, SectorShare> = {
  GR: { def: 0, mid: 0, att: 0 },
  DC: { def: 1, mid: 0, att: 0 },
  DE: { def: 0.7, mid: 0.2, att: 0.1 },
  DD: { def: 0.7, mid: 0.2, att: 0.1 },
  MDC: { def: 0.45, mid: 0.55, att: 0 },
  MC: { def: 0.1, mid: 0.8, att: 0.1 },
  ME: { def: 0.1, mid: 0.6, att: 0.3 },
  MD: { def: 0.1, mid: 0.6, att: 0.3 },
  MO: { def: 0, mid: 0.5, att: 0.5 },
  EE: { def: 0, mid: 0.3, att: 0.7 },
  ED: { def: 0, mid: 0.3, att: 0.7 },
  PL: { def: 0, mid: 0, att: 1 },
};

export interface TacticModifiers {
  att: number;
  mid: number;
  def: number;
  /** Multiplicador da probabilidade de criar uma oportunidade. */
  chance: number;
  /** Multiplicador do cansaço. */
  fatigue: number;
  /** Multiplicador das faltas cometidas. */
  fouls: number;
  /** Multiplicador dos cantos ganhos. */
  corners: number;
}

/**
 * Cada opção tem vantagens e custos:
 * - mentalidade ofensiva: mais ataque, menos defesa;
 * - pressão alta: ganha meio-campo e recupera bolas, mas cansa e faz mais faltas;
 * - ritmo alto: mais oportunidades, mas perde posse e cansa;
 * - largura: mais cantos e ataque pelas alas, mas abre espaços atrás.
 */
export function tacticModifiers(t: Tactic): TacticModifiers {
  return {
    att: 1 + 0.08 * t.mentality + 0.03 * t.width,
    def: 1 - 0.06 * t.mentality + 0.02 * t.pressing - 0.025 * t.width,
    mid: 1 + 0.05 * t.pressing - 0.03 * t.tempo,
    chance: 1 + 0.14 * t.tempo + 0.04 * t.mentality,
    fatigue: 1 + 0.35 * t.pressing + 0.15 * t.tempo,
    fouls: 1 + 0.25 * t.pressing,
    corners: 1 + 0.3 * t.width,
  };
}

export const MENTALITY_LABELS: Record<Tactic['mentality'], string> = {
  [-2]: 'Muito defensiva',
  [-1]: 'Defensiva',
  0: 'Equilibrada',
  1: 'Ofensiva',
  2: 'Muito ofensiva',
};

export const LEVEL_LABELS = {
  pressing: { [-1]: 'Baixa', 0: 'Normal', 1: 'Alta' },
  tempo: { [-1]: 'Lento', 0: 'Normal', 1: 'Rápido' },
  width: { [-1]: 'Estreito', 0: 'Normal', 1: 'Largo' },
} as const;
