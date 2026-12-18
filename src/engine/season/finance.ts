// Finanças: saldo de todos os clubes, contas mensais do clube do jogador,
// bilheteira, quotas, patrocínios, prémios, salários, deslocações e manutenção.

import { deriveSeed, createRng } from '../rng';
import {
  attendanceBase,
  maintenancePerSeat,
  revenueOf,
  roundMoney,
  scoutWage,
  ticketPrice,
  travelCost,
} from './economy';
import { crowdFactor, membersFactor, TICKETS } from './fans';
import { rivalryBetween } from './rivalry';
import type { CompetitionState, ExpenseKey, GameState, IncomeKey, MonthLedger, StoredResult } from './types';

export const MAX_LEDGER_MONTHS = 24;
/** Meses de época com bilheteira (agosto a maio). */
const MATCH_MONTHS = new Set([1, 2, 3, 4, 5, 8, 9, 10, 11, 12]);

export const monthOf = (date: string) => date.slice(0, 7);
export function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export const levelOfClub = (state: GameState, clubId: string) =>
  state.divisions[state.clubs[clubId]?.divisionId ?? '']?.level ?? 5;

export const clubRevenue = (state: GameState, clubId: string) =>
  revenueOf(levelOfClub(state, clubId), state.clubs[clubId]?.reputation ?? 50);

export function emptyFinance(): GameState['finance'] {
  return { balances: {}, ledger: [], budget: { wageMonthly: 0, transfer: 0 }, lastMonth: '', negativeMonths: 0 };
}

/** Saldos iniciais (uma parte da receita anual) para quem ainda não tem. */
export function initBalances(state: GameState): void {
  for (const id of Object.keys(state.clubs)) {
    state.finance.balances[id] ??= roundMoney(clubRevenue(state, id) * 0.2);
  }
}

/** Mês atual do jogo (antes do 1.º jogo da época é julho). */
export const currentMonth = (state: GameState) =>
  state.season.date ? monthOf(state.season.date) : `${state.season.year}-07`;

function ledgerFor(state: GameState, month: string): MonthLedger {
  let entry = state.finance.ledger.find((l) => l.month === month);
  if (!entry) {
    entry = { month, income: {}, expense: {} };
    state.finance.ledger.push(entry);
    state.finance.ledger.sort((a, b) => a.month.localeCompare(b.month));
    if (state.finance.ledger.length > MAX_LEDGER_MONTHS) state.finance.ledger.shift();
  }
  return entry;
}

/** Entrada de dinheiro num clube (fica nas contas do mês se for o do jogador). */
export function income(state: GameState, clubId: string, key: IncomeKey, amount: number, month = currentMonth(state)): void {
  if (!state.clubs[clubId] || amount === 0) return;
  state.finance.balances[clubId] = (state.finance.balances[clubId] ?? 0) + amount;
  if (clubId === state.userClubId) {
    const l = ledgerFor(state, month);
    l.income[key] = (l.income[key] ?? 0) + amount;
  }
}

export function expense(state: GameState, clubId: string, key: ExpenseKey, amount: number, month = currentMonth(state)): void {
  if (!state.clubs[clubId] || amount === 0) return;
  state.finance.balances[clubId] = (state.finance.balances[clubId] ?? 0) - amount;
  if (clubId === state.userClubId) {
    const l = ledgerFor(state, month);
    l.expense[key] = (l.expense[key] ?? 0) + amount;
  }
}

// ---------------------------------------------------------------- dias de jogo

/** Assistência num jogo em casa: nível, reputação, adversário e lotação. */
export function attendance(state: GameState, homeId: string, awayId: string, seed: number): number {
  const home = state.clubs[homeId]!;
  const away = state.clubs[awayId];
  const level = levelOfClub(state, homeId);
  const rival = away ? Math.max(1, (away.reputation - home.reputation) / 40 + 1) : 1;
  const noise = 0.85 + createRng(deriveSeed(seed, 'gate')).next() * 0.3;
  const people = attendanceBase(level) * (0.5 + home.reputation / 100) * Math.min(2, rival) * noise;
  // Os dérbis enchem; em casa do jogador conta o humor dos adeptos e o preço dos bilhetes.
  const derby = 1 + 0.2 * rivalryBetween(state, homeId, awayId);
  const fans = homeId === state.userClubId ? crowdFactor(state) : 1;
  return Math.round(Math.min(home.capacity, people * derby * fans));
}

/** Prémio por passar uma eliminatória (Taça de Portugal muito maior que as distritais). */
export function cupPrize(comp: CompetitionState, round: number): number {
  if (comp.kind !== 'cup') return 0;
  if (comp.id.startsWith('taca-distrital')) return 150 * round;
  return Math.min(500_000, 1000 * Math.pow(2, round - 1));
}

const winnerOf = (r: StoredResult): 'home' | 'away' =>
  r.homeGoals !== r.awayGoals ? (r.homeGoals > r.awayGoals ? 'home' : 'away') : (r.penalties?.home ?? 0) > (r.penalties?.away ?? 0) ? 'home' : 'away';

/** Dinheiro de um jogo: bilheteira e deslocação do jogador, prémios das taças. */
export function matchMoney(
  state: GameState,
  comp: CompetitionState,
  fixture: { homeClubId: string; awayClubId: string; round: number },
  result: StoredResult,
  seed: number,
): void {
  const { homeClubId, awayClubId } = fixture;
  if (comp.knockout) {
    const winner = winnerOf(result) === 'home' ? homeClubId : awayClubId;
    income(state, winner, 'prizes', cupPrize(comp, fixture.round));
  }
  if (homeClubId === state.userClubId) {
    const people = attendance(state, homeClubId, awayClubId, seed);
    income(state, homeClubId, 'gate', Math.round(people * ticketPrice(levelOfClub(state, homeClubId)) * TICKETS[state.fans.ticket].price));
  }
  if (awayClubId === state.userClubId) expense(state, awayClubId, 'travel', travelCost(levelOfClub(state, awayClubId)));
}

// ---------------------------------------------------------------- fim do mês

/** Salários mensais pagos pelo clube (com empréstimos). */
export function wageBill(state: GameState, clubId: string): number {
  let total = 0;
  for (const p of Object.values(state.players)) {
    if (p.clubId === clubId) total += p.contract.wage * (p.loan ? p.loan.wageShare : 1);
    else if (p.loan?.fromClubId === clubId) total += p.contract.wage * (1 - p.loan.wageShare);
  }
  return Math.round(total);
}

/** Salários de todos os clubes com plantel, de uma vez (mais rápido). */
function wageBills(state: GameState): Map<string, number> {
  const bills = new Map<string, number>();
  const add = (id: string, v: number) => bills.set(id, (bills.get(id) ?? 0) + v);
  for (const p of Object.values(state.players)) {
    add(p.clubId, p.contract.wage * (p.loan ? p.loan.wageShare : 1));
    if (p.loan) add(p.loan.fromClubId, p.contract.wage * (1 - p.loan.wageShare));
  }
  return bills;
}

/** Um clube pequeno com um estádio grande só mantém a parte que usa: no máximo 40% da receita do mês. */
const MAX_MAINTENANCE_SHARE = 0.4;

export function maintenanceCost(capacity: number, level: number, yearlyRevenue: number): number {
  return Math.round(Math.min(capacity * maintenancePerSeat(level), (yearlyRevenue / 12) * MAX_MAINTENANCE_SHARE));
}

/**
 * Fecha um mês para todos os clubes. O clube do jogador tem contas detalhadas;
 * os outros usam estimativas pela receita da divisão (sem plantel, também os salários).
 */
export function closeMonth(state: GameState, month: string): void {
  const m = Number(month.slice(5, 7));
  const inSeason = MATCH_MONTHS.has(m);
  const bills = wageBills(state);
  for (const club of Object.values(state.clubs)) {
    const id = club.id;
    const level = levelOfClub(state, id);
    const revenue = revenueOf(level, club.reputation);
    const user = id === state.userClubId;
    income(state, id, 'members', Math.round(((revenue * 0.15) / 12) * (user ? membersFactor(state) : 1)), month);
    income(state, id, 'sponsors', Math.round((revenue * 0.45) / 12), month);
    if (!user && inSeason) income(state, id, 'gate', Math.round((revenue * 0.25) / 10), month);
    const wages = bills.get(id) ?? Math.round((revenue * aiWageRatio(state, id, revenue)) / 12);
    expense(state, id, 'wages', wages, month);
    expense(state, id, 'maintenance', maintenanceCost(club.capacity, level, revenue), month);
    if (!user && inSeason) expense(state, id, 'travel', Math.round((revenue * 0.04) / 10), month);
    if (user && state.scouting.scouts > 0) expense(state, id, 'scouting', state.scouting.scouts * scoutWage(level), month);
  }
  const balance = state.finance.balances[state.userClubId] ?? 0;
  state.finance.negativeMonths = balance < 0 ? state.finance.negativeMonths + 1 : 0;
  state.finance.lastMonth = month;
}

/** Parte da receita que um clube sem plantel gasta em salários (gasta mais quando tem folga). */
function aiWageRatio(state: GameState, clubId: string, revenue: number): number {
  const balance = state.finance.balances[clubId] ?? 0;
  return Math.min(1.0, Math.max(0.5, 0.7 + ((balance - revenue * 0.2) / revenue) * 0.3));
}

/** Fecha todos os meses que já passaram até à data de hoje. Devolve os meses fechados. */
export function closeMonthsUntil(state: GameState, date: string): string[] {
  const closed: string[] = [];
  const target = monthOf(date);
  if (!state.finance.lastMonth) state.finance.lastMonth = monthOf(`${state.season.year}-06-01`);
  for (let m = nextMonth(state.finance.lastMonth); m < target; m = nextMonth(m)) {
    closeMonth(state, m);
    closed.push(m);
  }
  return closed;
}

// ---------------------------------------------------------------- fim de época

/**
 * Parte da receita de uma divisão que vai para prémios. Nas ligas profissionais
 * há direitos de TV; nos distritais o prémio é simbólico.
 */
const PRIZE_SHARE: Record<number, number> = { 1: 0.15, 2: 0.12, 3: 0.08, 4: 0.06 };
export const prizeShare = (level: number): number => PRIZE_SHARE[level] ?? 0.04;

/** Prémios da liga pela classificação (o campeão recebe mais). */
export function leaguePrizes(state: GameState, comps: readonly CompetitionState[], tables: Map<string, string[]>): void {
  for (const comp of comps) {
    if (comp.kind !== 'league' || !comp.divisionId) continue;
    const rows = tables.get(comp.id) ?? [];
    const level = state.divisions[comp.divisionId]?.level ?? 5;
    const pool = revenueOf(level, 50) * prizeShare(level);
    rows.forEach((clubId, i) => {
      const share = 1.6 - (1.2 * i) / Math.max(1, rows.length - 1);
      income(state, clubId, 'prizes', roundMoney(pool * share));
    });
  }
}

/**
 * Gestão dos clubes da IA no fim da época: quem tem dinheiro a mais investe
 * (fica com uma parte), quem está em dívida recebe ajuda dos sócios. Evita saldos infinitos.
 */
export function settleAiBalances(state: GameState): void {
  for (const club of Object.values(state.clubs)) {
    if (club.id === state.userClubId) continue;
    const revenue = clubRevenue(state, club.id);
    const b = state.finance.balances[club.id] ?? 0;
    const target = revenue * 0.2;
    // Quem desceu não fica a viver do dinheiro da divisão de cima.
    const next = Math.min(b + (target - b) * 0.4, revenue * 3);
    state.finance.balances[club.id] = roundMoney(next);
  }
}

/** Orçamento da direção para a época: salários por mês e verba para transferências. */
export function setBudget(state: GameState): void {
  const id = state.userClubId;
  const revenue = clubRevenue(state, id);
  const balance = state.finance.balances[id] ?? 0;
  const current = wageBill(state, id);
  const base = (revenue * 0.75) / 12 + (balance > 0 ? (balance * 0.2) / 12 : (balance * 0.5) / 12);
  state.finance.budget = {
    wageMonthly: roundMoney(Math.max(current, base)),
    transfer: roundMoney(Math.max(0, balance * 0.4)),
  };
}
