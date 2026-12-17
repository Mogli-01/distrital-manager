// Junta as peças da imersão depois de cada jogo do clube do jogador.

import type { MatchOutput } from '../match/types';
import { recordMatch } from './clubHistory';
import { careerMatch } from './career';
import { fansAfterMatch } from './fans';
import { attendance } from './finance';
import { conferenceAftermath, pressAfterMatch, pushRun } from './press';
import { rivalryBetween } from './rivalry';
import type { FixtureSetup, GameState, StoredResult } from './types';

export function userMatchAftermath(state: GameState, setup: FixtureSetup, result: StoredResult, output: MatchOutput | null): void {
  const { homeClubId, awayClubId, date } = setup.fixture;
  const atHome = homeClubId === state.userClubId;
  const rivalId = atHome ? awayClubId : homeClubId;
  const [gf, ga] = atHome ? [result.homeGoals, result.awayGoals] : [result.awayGoals, result.homeGoals];
  const rivalry = rivalryBetween(state, homeClubId, awayClubId);
  // Antes de mexer no humor, para contar as mesmas pessoas que a bilheteira.
  const people = attendance(state, homeClubId, awayClubId, setup.seed);
  pushRun(state, gf, ga);
  recordMatch(state, { rivalId, gf, ga, atHome, people, date, output });
  careerMatch(state, {
    gf,
    ga,
    league: !setup.knockout,
    rivalry,
    atHome,
    full: people >= (state.clubs[homeClubId]?.capacity ?? Infinity) * 0.98,
    output,
  });
  fansAfterMatch(state, gf, ga, rivalry, atHome);
  conferenceAftermath(state, setup, gf, ga);
  pressAfterMatch(state, { setup, rivalId, rivalry, gf, ga, atHome, output });
}
