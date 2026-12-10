// Adeptos: o humor (0-100) reage a resultados, dérbis, vendas e bilhetes, e mexe na
// assistência, nas quotas e na direção.

import type { Player } from '../../data/schemas';
import { overallFor } from '../overall';
import { addMessage } from './inbox';
import type { FansState, GameState, RivalryLevel, TicketPolicy } from './types';

export const START_MOOD = 50;
export const emptyFans = (): FansState => ({ mood: START_MOOD, ticket: 'normal' });

/** Efeito do preço dos bilhetes: preço, assistência e humor por jogo em casa. */
export const TICKETS: Record<TicketPolicy, { label: string; price: number; people: number; mood: number }> = {
  low: { label: 'Barato', price: 0.7, people: 1.2, mood: 0.6 },
  normal: { label: 'Normal', price: 1, people: 1, mood: 0 },
  high: { label: 'Caro', price: 1.35, people: 0.8, mood: -1 },
};

export function changeMood(state: GameState, delta: number): void {
  state.fans.mood = Math.round(Math.min(100, Math.max(0, state.fans.mood + delta)) * 10) / 10;
}

export function moodLabel(mood: number): string {
  if (mood >= 80) return 'Eufóricos';
  if (mood >= 60) return 'Contentes';
  if (mood >= 40) return 'Tranquilos';
  if (mood >= 20) return 'Impacientes';
  return 'Revoltados';
}

/** Depois de cada jogo. Um dérbi pesa mais. */
export function fansAfterMatch(state: GameState, gf: number, ga: number, rivalry: RivalryLevel, atHome: boolean): void {
  const diff = gf - ga;
  let d = diff > 0 ? 2.5 : diff < 0 ? -2.5 : -0.3;
  if (Math.abs(diff) >= 3) d += Math.sign(diff) * 1.5;
  if (rivalry > 0) d *= 1 + rivalry * 0.5;
  if (atHome) d += TICKETS[state.fans.ticket].mood;
  // Com o tempo tudo se esquece: volta devagar ao normal.
  d += (START_MOOD - state.fans.mood) * 0.03;
  changeMood(state, d);
}

/** Jogador querido: muitos jogos ou golos pelo clube, ou um dos três melhores do plantel. */
export function isFanFavourite(state: GameState, p: Player): boolean {
  const record = state.clubHistory[state.userClubId]?.players[p.id];
  if (record && (record.apps >= 30 || record.goals >= 12)) return true;
  const overall = overallFor(p.attributes, p.position);
  const better = Object.values(state.players).filter(
    (x) => x.clubId === state.userClubId && x.id !== p.id && overallFor(x.attributes, x.position) > overall,
  );
  return better.length < 3;
}

/** Chamar antes de vender, emprestar ou dispensar um jogador do clube do jogador. */
export function fansOnExit(state: GameState, p: Player): void {
  if (!isFanFavourite(state, p)) return;
  changeMood(state, -6);
  addMessage(state, 'press', `Adeptos não gostam da saída de ${p.name}`, {
    body: `${p.name} era dos mais queridos da bancada. O humor dos adeptos piorou.`,
  });
}

/** Multiplica a assistência em casa (1 com o humor normal). */
export const crowdFactor = (state: GameState): number => (0.75 + state.fans.mood / 200) * TICKETS[state.fans.ticket].people;

/** Multiplica as quotas dos sócios (1 com o humor normal). */
export const membersFactor = (state: GameState): number => 0.8 + state.fans.mood / 250;

export function setTicketPolicy(state: GameState, policy: TicketPolicy): void {
  state.fans.ticket = policy;
}
