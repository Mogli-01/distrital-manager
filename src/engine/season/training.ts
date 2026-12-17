// Treino semanal do clube do jogador: foco e intensidade.
// Mais intensidade = mais evolução, mais cansaço e mais risco de lesão.

import { createRng, deriveSeed } from '../rng';
import { injuryFactor, trainingQuality } from './staff';
import type { GameState, Training, TrainingFocus, TrainingIntensity, TrainingLog } from './types';

export const DEFAULT_TRAINING: Training = { focus: 'technical', intensity: 'normal' };

export const EMPTY_TRAINING_LOG: TrainingLog = { weeks: 0, growth: 0, physical: 0, technical: 0, tactical: 0 };

export const FOCUS_LABELS: Record<TrainingFocus, string> = {
  physical: 'Físico',
  technical: 'Técnico',
  tactical: 'Tático',
  rest: 'Descanso',
};

export const INTENSITY_LABELS: Record<TrainingIntensity, string> = {
  low: 'Leve',
  normal: 'Normal',
  high: 'Intenso',
};

interface IntensityEffect {
  growth: number;
  /** Condição física extra (além da recuperação normal da semana). */
  fitness: number;
  /** Probabilidade de lesão no treino, por jogador e por semana. */
  injury: number;
}

const INTENSITY: Record<TrainingIntensity, IntensityEffect> = {
  low: { growth: 0.85, fitness: 5, injury: 0.001 },
  normal: { growth: 1, fitness: 0, injury: 0.003 },
  high: { growth: 1.2, fitness: -8, injury: 0.009 },
};

const REST: IntensityEffect = { growth: 0.5, fitness: 12, injury: 0 };

export function trainingWeekEffect(t: Training): IntensityEffect {
  return t.focus === 'rest' ? REST : INTENSITY[t.intensity];
}

/** Texto curto com o efeito do treino escolhido. */
export function describeTraining(t: Training): string {
  const e = trainingWeekEffect(t);
  if (t.focus === 'rest') return 'Recuperação máxima, mas os jovens quase não evoluem.';
  const growth = e.growth > 1 ? 'mais evolução' : e.growth < 1 ? 'menos evolução' : 'evolução normal';
  const tired = e.fitness < 0 ? 'mais cansaço' : e.fitness > 0 ? 'mais frescura' : 'cansaço normal';
  const risk = e.injury >= 0.008 ? 'risco de lesão alto' : e.injury <= 0.001 ? 'risco de lesão baixo' : 'risco de lesão normal';
  return `${growth[0]!.toUpperCase()}${growth.slice(1)}, ${tired}, ${risk}.`;
}

export interface TrainingInjury {
  playerId: string;
  rounds: number;
}

/**
 * Uma semana de treino do clube do jogador: condição física, registo para a
 * evolução e lesões no treino (determinísticas). Devolve os lesionados.
 */
export function applyTrainingWeek(state: GameState): TrainingInjury[] {
  const t = state.training;
  const e = trainingWeekEffect(t);
  const log = state.trainingLog;
  log.weeks++;
  log.growth += e.growth * trainingQuality(state);
  if (t.focus !== 'rest') log[t.focus]++;

  const safety = injuryFactor(state);
  const injured: TrainingInjury[] = [];
  for (const p of Object.values(state.players)) {
    if (p.clubId !== state.userClubId) continue;
    p.fitness = Math.max(0, Math.min(100, p.fitness + e.fitness));
    const status = state.status[p.id];
    if (!status || status.injury > 0 || e.injury === 0) continue;
    const rng = createRng(deriveSeed(state.season.seed, `train-${state.season.nextRound}-${p.id}`));
    if (rng.next() < e.injury * safety) {
      const rounds = rng.int(1, 3);
      status.injury = rounds;
      injured.push({ playerId: p.id, rounds });
    }
  }
  return injured;
}
