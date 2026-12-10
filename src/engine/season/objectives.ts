// Objetivo da direção: depende da reputação do clube comparada com a dos rivais.

import type { Club, Division } from '../../data/schemas';
import type { Objective } from './types';

export const OBJECTIVE_LABELS: Record<Objective, string> = {
  title: 'Ser campeão',
  promotion: 'Lutar pela subida',
  topHalf: 'Ficar na primeira metade',
  survive: 'Evitar a descida',
};

/** Lugar na divisão pela reputação (1 = mais reputado). */
function reputationRank(clubs: readonly Club[], clubId: string): number {
  const sorted = [...clubs].sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
  return sorted.findIndex((c) => c.id === clubId) + 1;
}

/** Quantos clubes sobem no total (diretamente em cada série e pela fase de subida). */
export function totalPromotions(division: Division): number {
  return division.promotionSpots * Math.max(1, division.series ?? 1) + (division.promotionStage?.promoted ?? 0);
}

/** Lugares da série que sobem ou dão acesso à fase de subida. */
export function promotionPlaces(division: Division): number {
  return division.promotionSpots + (division.promotionStage?.fromEachSeries ?? 0);
}

export function objectiveFor(clubs: readonly Club[], division: Division, clubId: string): Objective {
  const rank = reputationRank(clubs, clubId);
  const n = clubs.length;
  const up = totalPromotions(division);
  if (rank <= Math.max(1, up) + 1) return up > 0 ? 'promotion' : 'title';
  if (rank <= Math.ceil(n / 2)) return 'topHalf';
  return 'survive';
}

/** O objetivo foi cumprido com esta posição final? */
export function objectiveMet(
  objective: Objective,
  position: number,
  teams: number,
  division: Division,
  relegationSpots: number,
): boolean {
  switch (objective) {
    case 'title':
      return position === 1;
    // Lutar pela subida: subir (ou chegar à fase de subida) ou ficar a um lugar disso.
    case 'promotion':
      return position <= promotionPlaces(division) + 1;
    case 'topHalf':
      return position <= Math.ceil(teams / 2);
    case 'survive':
      return position <= teams - relegationSpots;
  }
}
