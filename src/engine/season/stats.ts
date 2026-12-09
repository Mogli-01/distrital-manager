// Estatísticas da época: marcadores, assistências, cartões, notas.

import type { GameState } from './types';

export interface PlayerStatLine {
  playerId: string;
  name: string;
  clubId: string;
  clubName: string;
  value: number;
}

type Metric = 'goals' | 'assists' | 'cards' | 'rating';

/** Top de uma estatística, opcionalmente só de uma divisão. `minApps` aplica-se à nota média. */
export function leaders(state: GameState, metric: Metric, opts: { divisionId?: string; limit?: number; minApps?: number } = {}): PlayerStatLine[] {
  const { divisionId, limit = 10, minApps = 5 } = opts;
  const lines: PlayerStatLine[] = [];
  for (const [id, s] of Object.entries(state.seasonStats)) {
    const club = state.clubs[s.clubId];
    if (divisionId && club?.divisionId !== divisionId) continue;
    const value =
      metric === 'goals' ? s.goals
        : metric === 'assists' ? s.assists
          : metric === 'cards' ? s.yellows + 3 * s.reds
            : s.apps >= minApps ? Math.round((s.ratingSum / s.apps) * 100) / 100 : 0;
    if (value <= 0) continue;
    lines.push({
      playerId: id,
      name: state.players[id]?.name ?? id,
      clubId: s.clubId,
      clubName: club?.shortName ?? s.clubId,
      value,
    });
  }
  return lines.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'pt')).slice(0, limit);
}

export function averageRating(state: GameState, playerId: string): number | null {
  const s = state.seasonStats[playerId];
  return s && s.apps > 0 ? Math.round((s.ratingSum / s.apps) * 10) / 10 : null;
}
