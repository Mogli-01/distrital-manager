// Rivalidades: as da lista, as do mesmo concelho e, entre clubes fictícios, alguns vizinhos.

import type { Club } from '../../data/schemas';
import { hashString } from '../rng';
import type { GameState, RivalryLevel } from './types';

/** Concelho do clube: "Alfarim (Sesimbra)" e "Sesimbra" são do mesmo. */
export const municipality = (club: Club): string => /\(([^)]+)\)/.exec(club.town)?.[1] ?? club.town;

export const RIVALRY_LABELS: Record<RivalryLevel, string> = { 0: '', 1: 'Jogo de vizinhos', 2: 'Dérbi', 3: 'Dérbi quente' };

/** Intensidade da rivalidade (0 = nenhuma, 3 = máxima). */
export function rivalryBetween(state: GameState, a: string, b: string): RivalryLevel {
  const listed = state.rivalries.find((r) => r.clubs.includes(a) && r.clubs.includes(b));
  if (listed) return listed.intensity;
  const x = state.clubs[a];
  const y = state.clubs[b];
  if (!x || !y || x.association !== y.association) return 0;
  if (municipality(x) === municipality(y)) return 2;
  // Clubes fictícios da mesma divisão: cada um tem, em média, dois vizinhos de quem não gosta.
  if (a.startsWith('gen-') && b.startsWith('gen-') && x.divisionId === y.divisionId) {
    const h = hashString([a, b].sort().join('|'));
    if (h % 8 === 0) return h % 3 === 0 ? 2 : 1;
  }
  return 0;
}

/** Relação com outro clube (-100 a 100): as provocações azedam-na. */
export const relationWith = (state: GameState, clubId: string): number => state.press.relations[clubId] ?? 0;

/** Daqui para baixo, qualquer jogo entre os dois é tenso. */
export const BAD_BLOOD = -30;
