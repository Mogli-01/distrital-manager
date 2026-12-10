// Estatísticas da época: marcadores, assistências, cartões, notas.

import { overallFor } from '../overall';
import { standingsOf } from './competitions';
import type { CompetitionState, GameState } from './types';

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

/**
 * Qualidade média de uma divisão: média do geral dos `perClub` melhores de cada
 * clube (o que conta para jogar). Serve para ver se há inflação de atributos.
 */
export function divisionQuality(state: GameState, divisionId: string, perClub = 16): number {
  const clubs = Object.values(state.clubs).filter((c) => c.divisionId === divisionId);
  if (clubs.length === 0) return 0;
  let sum = 0;
  let n = 0;
  for (const club of clubs) {
    const best = Object.values(state.players)
      .filter((p) => p.clubId === club.id)
      .map((p) => overallFor(p.attributes, p.position))
      .sort((a, b) => b - a)
      .slice(0, perClub);
    for (const o of best) {
      sum += o;
      n++;
    }
  }
  return n > 0 ? Math.round((sum / n) * 10) / 10 : 0;
}

/** Lugar de um clube na tabela no fim de cada jornada já jogada de uma liga. */
export function positionHistory(state: GameState, comp: CompetitionState, clubId: string): number[] {
  const rounds = [...new Set(comp.fixtures.map((f) => f.round))].sort((a, b) => a - b);
  const out: number[] = [];
  for (const round of rounds) {
    const inRound = comp.fixtures.filter((f) => f.round === round);
    if (!inRound.some((f) => comp.results[f.id])) break;
    const fixtures = comp.fixtures.filter((f) => f.round <= round);
    const place = standingsOf(state, { ...comp, fixtures }).findIndex((r) => r.clubId === clubId);
    if (place < 0) return [];
    out.push(place + 1);
  }
  return out;
}
