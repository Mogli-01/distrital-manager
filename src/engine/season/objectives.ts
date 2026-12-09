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

export function objectiveFor(clubs: readonly Club[], division: Division, clubId: string): Objective {
  const rank = reputationRank(clubs, clubId);
  const n = clubs.length;
  if (rank <= Math.max(1, division.promotionSpots) + 1) return division.promotionSpots > 0 ? 'promotion' : 'title';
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
    // Lutar pela subida: subir ou ficar a um lugar da subida.
    case 'promotion':
      return position <= division.promotionSpots + 1;
    case 'topHalf':
      return position <= Math.ceil(teams / 2);
    case 'survive':
      return position <= teams - relegationSpots;
  }
}
