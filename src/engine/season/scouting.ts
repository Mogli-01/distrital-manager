// Prospeção: os atributos dos jogadores de fora aparecem como intervalos
// (ex.: passe 9-13) até serem observados. Observar custa dinheiro e tempo.

import type { Player } from '../../data/schemas';
import { ATTRIBUTE_MAX, ATTRIBUTE_MIN, type AttributeKey } from '../constants';
import { overallFor } from '../overall';
import { hashString } from '../rng';
import { scoutFee, scoutWage } from './economy';
import { expense, levelOfClub } from './finance';
import { addMessage } from './inbox';
import { scoutingDaysFactor } from './staff';
import type { GameState, ScoutingState } from './types';

export const MAX_SCOUTS = 3;
/** Observações em simultâneo por observador. */
export const ASSIGNMENTS_PER_SCOUT = 2;
/** Dias para observar (menos se o jogador for da mesma associação). */
export const SCOUT_DAYS = 14;
export const SCOUT_DAYS_NEAR = 8;
/** Conhecimento dos jogadores da mesma divisão (já os viste jogar). */
export const SAME_DIVISION_KNOWLEDGE = 0.4;

export const emptyScouting = (): ScoutingState => ({ known: {}, scouts: 1, assignments: [] });

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Quanto se sabe de um jogador (1 = tudo). */
export function knowledgeOf(state: GameState, p: Player): number {
  if (p.clubId === state.userClubId || p.loan?.fromClubId === state.userClubId) return 1;
  const known = state.scouting.known[p.id] ?? 0;
  const userDivision = state.clubs[state.userClubId]?.divisionId;
  const base = state.clubs[p.clubId]?.divisionId === userDivision ? SAME_DIVISION_KNOWLEDGE : 0;
  return Math.max(known, base);
}

/** Intervalo que contém o valor verdadeiro, deslocado de forma fixa por jogador (não revela o centro). */
function range(value: number, width: number, key: string, min: number, max: number): [number, number] {
  if (width <= 0) return [value, value];
  const below = hashString(key) % (width + 1);
  let lo = value - below;
  let hi = lo + width;
  if (lo < min) [lo, hi] = [min, min + width];
  if (hi > max) [lo, hi] = [max - width, max];
  return [Math.max(min, lo), Math.min(max, hi)];
}

export function attributeRange(state: GameState, p: Player, key: AttributeKey): [number, number] {
  const width = Math.round((1 - knowledgeOf(state, p)) * 6);
  return range(p.attributes[key], width, `${p.id}:${key}`, ATTRIBUTE_MIN, ATTRIBUTE_MAX);
}

export function overallRange(state: GameState, p: Player): [number, number] {
  const width = Math.round((1 - knowledgeOf(state, p)) * 14);
  return range(overallFor(p.attributes, p.position), width, `${p.id}:geral`, 1, 100);
}

export function potentialRange(state: GameState, p: Player): [number, number] {
  const width = Math.round((1 - knowledgeOf(state, p)) * 20);
  return range(p.potential, width, `${p.id}:potencial`, 1, 100);
}

export const rangeText = ([lo, hi]: [number, number]) => (lo === hi ? String(lo) : `${lo}-${hi}`);

const today = (state: GameState) => state.season.date || `${state.season.year}-07-01`;

export function scoutCapacity(state: GameState): number {
  return state.scouting.scouts * ASSIGNMENTS_PER_SCOUT;
}

/** Manda observar um jogador: paga a observação e fica pronto daqui a uns dias. */
export function startScouting(state: GameState, p: Player): string {
  if (knowledgeOf(state, p) >= 1) throw new Error(`${p.name} já está observado.`);
  if (state.scouting.assignments.some((a) => a.playerId === p.id)) throw new Error(`${p.name} já está a ser observado.`);
  if (state.scouting.scouts === 0) throw new Error('Não tens observadores. Contrata um em Prospeção.');
  if (state.scouting.assignments.length >= scoutCapacity(state)) {
    throw new Error('Os teus observadores estão todos ocupados.');
  }
  const level = levelOfClub(state, state.userClubId);
  expense(state, state.userClubId, 'scouting', scoutFee(level));
  const near = state.clubs[p.clubId]?.association === state.clubs[state.userClubId]?.association;
  const ready = addDays(today(state), Math.round((near ? SCOUT_DAYS_NEAR : SCOUT_DAYS) * scoutingDaysFactor(state)));
  state.scouting.assignments.push({ playerId: p.id, ready });
  return ready;
}

/** Observações prontas até à data: o jogador fica conhecido e chega um relatório. */
export function completeScouting(state: GameState, date: string, find: (id: string) => Player | undefined): void {
  const done = state.scouting.assignments.filter((a) => a.ready <= date);
  if (done.length === 0) return;
  state.scouting.assignments = state.scouting.assignments.filter((a) => a.ready > date);
  for (const a of done) {
    state.scouting.known[a.playerId] = 1;
    const p = find(a.playerId);
    if (!p) continue;
    const overall = overallFor(p.attributes, p.position);
    const room = p.potential - overall;
    const outlook = p.age <= 23 && room >= 10 ? 'pode crescer muito' : p.age <= 25 && room >= 4 ? 'ainda pode melhorar' : 'está perto do seu máximo';
    addMessage(state, 'assistant', `Relatório de observação: ${p.name}`, {
      body: `${p.position}, ${p.age} anos, geral ${overall}. Na nossa opinião ${outlook} (potencial ${p.potential}).`,
    });
  }
}

export function hireScout(state: GameState): void {
  if (state.scouting.scouts >= MAX_SCOUTS) throw new Error(`Já tens ${MAX_SCOUTS} observadores.`);
  state.scouting.scouts++;
}

export function fireScout(state: GameState): void {
  if (state.scouting.scouts === 0) throw new Error('Não tens observadores.');
  state.scouting.scouts--;
  const extra = state.scouting.assignments.length - scoutCapacity(state);
  if (extra > 0) state.scouting.assignments.splice(-extra);
}

export const scoutMonthlyCost = (state: GameState) => scoutWage(levelOfClub(state, state.userClubId));
export const scoutVisitCost = (state: GameState) => scoutFee(levelOfClub(state, state.userClubId));
