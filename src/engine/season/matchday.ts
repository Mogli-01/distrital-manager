// Dia de jogo: contexto (árbitro, clima, piso, tensão e público), forma recente
// dos jogadores e plano de jogo dos adversários.

import { matchPlan, preferredFormation } from '../match/coach';
import { DEFAULT_TACTIC } from '../match/tactics';
import type { MatchContext, Pitch, Tactic, Weather } from '../match/types';
import { overallFor } from '../overall';
import { createRng, deriveSeed, hashString } from '../rng';
import { compById, standingsOf } from './competitions';
import { attendanceBase } from './economy';
import { attendance, levelOfClub } from './finance';
import { clubSquad, squadIndex, type SquadIndex } from './lineupEdit';
import { BAD_BLOOD, relationWith, rivalryBetween } from './rivalry';
import type { FixtureSetup, GameState } from './types';

/** Jogos que contam para a forma recente. */
export const FORM_MATCHES = 5;
/** Nota de um jogo normal. */
const FORM_NEUTRAL = 6.4;

// ---------------------------------------------------------------- forma

export function addFormRating(state: GameState, playerId: string, rating: number): void {
  state.form[playerId] = [...(state.form[playerId] ?? []), rating].slice(-FORM_MATCHES);
}

/** Forma recente, de -1 (péssima) a 1 (excelente); com poucos jogos conta menos. */
export function formValue(ratings: readonly number[] | undefined): number {
  if (!ratings || ratings.length === 0) return 0;
  const avg = ratings.reduce((a, r) => a + r, 0) / ratings.length;
  return Math.min(1, Math.max(-1, ((avg - FORM_NEUTRAL) / 1.2) * (ratings.length / FORM_MATCHES)));
}

export function formLabel(ratings: readonly number[] | undefined): string {
  const v = formValue(ratings);
  return v >= 0.6 ? 'Excelente' : v >= 0.2 ? 'Boa' : v > -0.2 ? 'Normal' : v > -0.6 ? 'Fraca' : 'Muito fraca';
}

/** Deita fora a forma de quem já não existe no mundo. */
export function pruneForm(state: GameState): void {
  for (const id of Object.keys(state.form)) if (!state.players[id]) delete state.form[id];
}

// ---------------------------------------------------------------- estádio, árbitro e clima

/** Piso do estádio: o do clube, se estiver indicado; senão, uma estimativa fixa pela divisão. */
export function pitchOf(state: GameState, clubId: string): Pitch {
  const own = state.clubs[clubId]?.pitch;
  if (own) return own;
  const level = levelOfClub(state, clubId);
  const roll = (hashString(`pitch:${clubId}`) % 1000) / 1000;
  const dirt = level >= 7 ? 0.2 : level === 6 ? 0.12 : level === 5 ? 0.04 : 0;
  const synthetic = level >= 5 ? 0.5 : level === 4 ? 0.2 : 0;
  return roll < dirt ? 'dirt' : roll < dirt + synthetic ? 'synthetic' : 'grass';
}

const FIRST = ['Rui', 'Paulo', 'Nuno', 'Carlos', 'Tiago', 'Hugo', 'Sérgio', 'Vasco', 'Bruno', 'Ricardo'];
const LAST = ['Salgueiro', 'Marmelo', 'Pacheco', 'Quintas', 'Barroso', 'Faria', 'Veloso', 'Lameira'];
const REFEREES = FIRST.length * LAST.length;

/** Árbitro (fictício): cada um tem sempre o mesmo rigor ao longo da carreira. */
export function refereeOf(gameSeed: number, matchSeed: number): { referee: string; strictness: number } {
  const n = deriveSeed(matchSeed, 'referee') % REFEREES;
  const strictness = 0.7 + 0.6 * createRng(deriveSeed(gameSeed, `referee-${n}`)).next();
  return {
    referee: `${FIRST[n % FIRST.length]} ${LAST[Math.floor(n / FIRST.length)]}`,
    strictness: Math.round(strictness * 100) / 100,
  };
}

export function weatherOf(date: string, matchSeed: number): Weather {
  const month = Number(date.slice(5, 7));
  const winter = month >= 10 || month <= 3;
  return createRng(deriveSeed(matchSeed, 'weather')).weighted<Weather>(
    winter
      ? [{ value: 'sun', weight: 28 }, { value: 'clouds', weight: 30 }, { value: 'rain', weight: 30 }, { value: 'wind', weight: 12 }]
      : [{ value: 'sun', weight: 62 }, { value: 'clouds', weight: 22 }, { value: 'rain', weight: 7 }, { value: 'wind', weight: 9 }],
  );
}

/** 2 = dérbi; 1 = vizinhos, má relação, final ou jogo do topo da tabela; 0 = normal. */
export function tensionOf(state: GameState, setup: FixtureSetup): 0 | 1 | 2 {
  const { homeClubId, awayClubId } = setup.fixture;
  const rivalry = rivalryBetween(state, homeClubId, awayClubId);
  if (rivalry >= 2) return 2;
  const other = homeClubId === state.userClubId ? awayClubId : homeClubId;
  const mine = homeClubId === state.userClubId || awayClubId === state.userClubId;
  if (rivalry === 1 || (mine && relationWith(state, other) <= BAD_BLOOD)) return 1;
  const comp = compById(state, setup.compId);
  if (!comp) return 0;
  if (comp.knockout) return comp.knockout.alive.length === 2 ? 1 : 0;
  const table = standingsOf(state, comp);
  const top = table.slice(0, 3);
  const started = top.length === 3 && top.every((r) => r.played >= 5);
  return started && [homeClubId, awayClubId].every((id) => top.some((r) => r.clubId === id)) ? 1 : 0;
}

export function matchContext(state: GameState, setup: FixtureSetup): MatchContext {
  const { homeClubId, awayClubId, date } = setup.fixture;
  const people = attendance(state, homeClubId, awayClubId, setup.seed);
  return {
    ...refereeOf(state.seed, setup.seed),
    weather: weatherOf(date, setup.seed),
    pitch: pitchOf(state, homeClubId),
    tension: tensionOf(state, setup),
    rivalry: rivalryBetween(state, homeClubId, awayClubId),
    attendance: people,
    crowd: people / attendanceBase(levelOfClub(state, homeClubId)),
  };
}

// ---------------------------------------------------------------- adversários

/** Os treinadores da IA escolhem a formação que melhor aproveita o plantel. */
export function chooseAiFormations(state: GameState): void {
  for (const [clubId, squad] of squadIndex(state)) {
    if (clubId === state.userClubId || squad.length < 11) continue;
    state.tactics[clubId] = { ...(state.tactics[clubId] ?? DEFAULT_TACTIC), formation: preferredFormation(squad) };
  }
}

/** Média dos 11 melhores do plantel. */
function squadLevel(state: GameState, clubId: string, index?: SquadIndex): number {
  const best = clubSquad(state, clubId, index)
    .map((p) => overallFor(p.attributes, p.position))
    .sort((a, b) => b - a)
    .slice(0, 11);
  return best.reduce((a, v) => a + v, 0) / Math.max(1, best.length);
}

/** Tática de um clube para um jogo. A do jogador é a que ele escolheu; a IA adapta-se ao rival. */
export function plannedTactic(state: GameState, clubId: string, rivalId: string, atHome: boolean, index?: SquadIndex): Tactic {
  const base = state.tactics[clubId] ?? DEFAULT_TACTIC;
  if (clubId === state.userClubId) return { ...base };
  return matchPlan(base, squadLevel(state, clubId, index), squadLevel(state, rivalId, index), atHome);
}
