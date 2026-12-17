// Equipa de juniores com que o treinador começa num clube.

import { generateJuniorTeam } from '../playerGenerator';
import { levelOfClub } from './finance';
import type { GameState } from './types';

/** Cria a equipa de juniores do clube do jogador, se ainda não houver nenhum júnior. */
export function fillJuniors(state: GameState): void {
  if (Object.keys(state.juniors).length > 0) return;
  const club = state.clubs[state.userClubId]!;
  const taken = new Set(Object.values(state.players).filter((p) => p.clubId === club.id).map((p) => p.number));
  const ctx = {
    clubId: club.id,
    divisionLevel: levelOfClub(state, club.id),
    reputation: club.reputation,
    seasonEndYear: state.season.year + 1,
  };
  // Quem já subiu ao plantel nesta época não aparece outra vez.
  for (const p of generateJuniorTeam(ctx, taken, state.seed)) if (!state.players[p.id]) state.juniors[p.id] = p;
}
