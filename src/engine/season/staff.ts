// Equipa técnica do clube: adjunto, treinador de guarda-redes, preparador
// físico e observador-chefe. Cada um tem uma qualidade (1-20) e um salário.

import { randomName } from '../playerGenerator';
import { createRng, deriveSeed } from '../rng';
import { edge } from './coachProfile';
import { revenueOf } from './economy';
import { expense, levelOfClub } from './finance';
import { addMessage } from './inbox';
import type { GameState, StaffMember, StaffRole } from './types';

export const STAFF_ROLES: readonly StaffRole[] = ['assistant', 'goalkeeping', 'fitness', 'scout'];
export const STAFF_LABELS: Record<StaffRole, string> = {
  assistant: 'Adjunto',
  goalkeeping: 'Treinador de guarda-redes',
  fitness: 'Preparador físico',
  scout: 'Observador-chefe',
};
export const STAFF_HINTS: Record<StaffRole, string> = {
  assistant: 'Melhora os treinos e os relatórios, e substitui-te quando estás no curso.',
  goalkeeping: 'Os guarda-redes jovens crescem mais.',
  fitness: 'Menos lesões nos treinos e recuperação mais rápida.',
  scout: 'As observações de jogadores ficam prontas mais cedo.',
};

/** Salário mensal de um técnico de qualidade 10, por nível da divisão. */
const STAFF_WAGE: Record<number, number> = { 1: 8000, 2: 1800, 3: 700, 4: 300, 5: 60, 6: 40, 7: 20 };
/** Parte da receita mensal que a direção deixa gastar na equipa técnica. */
const STAFF_SHARE = 0.12;

const norm = (level: number) => Math.min(15, 5 + (7 - level) * 1.4);

/** Qualidade de quem ocupa o cargo (0 = ninguém). */
export const staffAbility = (state: GameState, role: StaffRole): number => state.career.staff[role]?.ability ?? 0;

export const staffCost = (state: GameState): number =>
  STAFF_ROLES.reduce((sum, r) => sum + (state.career.staff[r]?.wage ?? 0), 0);

export function staffBudget(state: GameState): number {
  const club = state.clubs[state.userClubId]!;
  return Math.round((revenueOf(levelOfClub(state, club.id), club.reputation) * STAFF_SHARE) / 12);
}

function member(state: GameState, role: StaffRole, key: string, spread: number): StaffMember {
  const level = levelOfClub(state, state.userClubId);
  const rng = createRng(deriveSeed(state.seed, `staff:${key}`));
  const ability = Math.round(Math.min(20, Math.max(2, norm(level) + spread + rng.next() * 3 - 1.5)));
  const wage = Math.max(10, Math.round(((STAFF_WAGE[level] ?? 60) * Math.pow(ability / 10, 1.5)) / 10) * 10);
  return { id: key, name: randomName(rng), role, ability, wage };
}

/** Adjunto que já estava no clube quando o treinador chega. */
export function startingStaff(state: GameState): Record<StaffRole, StaffMember | null> {
  const assistant = member(state, 'assistant', `${state.userClubId}:assistant:${state.season.year}:casa`, -1);
  return { assistant, goalkeeping: null, fitness: null, scout: null };
}

/** Candidatos a um cargo: mudam a cada meia época. */
export function staffCandidates(state: GameState, role: StaffRole): StaffMember[] {
  const month = Number((state.season.date || '0000-07').slice(5, 7));
  const half = month >= 7 ? 1 : 2;
  const current = state.career.staff[role]?.id;
  return [-2, 1, 4]
    .map((spread, i) => member(state, role, `${state.userClubId}:${role}:${state.season.year}:${half}:${i}`, spread))
    .filter((m) => m.id !== current);
}

/** Indemnização de quem é dispensado: dois meses de salário. */
export const severance = (m: StaffMember) => m.wage * 2;

export function hireStaff(state: GameState, role: StaffRole, id: string): void {
  const chosen = staffCandidates(state, role).find((m) => m.id === id);
  if (!chosen) throw new Error('Este técnico já não está disponível.');
  const current = state.career.staff[role];
  if (staffCost(state) - (current?.wage ?? 0) + chosen.wage > staffBudget(state)) {
    throw new Error('A direção não autoriza: passa o orçamento da equipa técnica.');
  }
  if (current) expense(state, state.userClubId, 'staff', severance(current));
  state.career.staff[role] = chosen;
  addMessage(state, 'board', `${chosen.name} entra na equipa técnica`, {
    body: `${STAFF_LABELS[role]}, qualidade ${chosen.ability}. Salário: ${chosen.wage.toLocaleString('pt-PT')} €/mês.`,
  });
}

export function fireStaff(state: GameState, role: StaffRole): void {
  const current = state.career.staff[role];
  if (!current) throw new Error('Este cargo está vago.');
  expense(state, state.userClubId, 'staff', severance(current));
  state.career.staff[role] = null;
}

// ---------------------------------------------------------------- efeitos

/** Multiplicador da evolução nos treinos desta semana. No curso, manda o adjunto. */
export function trainingQuality(state: GameState): number {
  const assistant = staffAbility(state, 'assistant');
  const normal = 0.97 + assistant * 0.005;
  return state.career.course ? normal * (0.75 + assistant * 0.0125) : normal;
}

export const injuryFactor = (state: GameState): number => 1 - staffAbility(state, 'fitness') * 0.025;
/** Condição física extra por dia de jogos. */
export const extraRecovery = (state: GameState): number => Math.round(staffAbility(state, 'fitness') * 0.2);
export const scoutingDaysFactor = (state: GameState): number => 1 - staffAbility(state, 'scout') * 0.025;

/** Evolução de um jogador do clube: jovens (treinador) e guarda-redes (técnico próprio). */
export function growthFactor(state: GameState, age: number, goalkeeper: boolean): number {
  const youth = age <= 21 ? 1 + edge(state.career.profile, 'youth') * 0.02 : 1;
  return youth * (goalkeeper ? 1 + staffAbility(state, 'goalkeeping') * 0.02 : 1);
}
