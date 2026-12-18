// Economia: tabelas por nível de divisão, valor de mercado e salários.
// Nos distritais os valores são pequenos (muitos jogadores quase não recebem);
// na Liga são muito maiores. Tudo estimado pelo jogo.

import type { Player } from '../../data/schemas';
import { levelBase } from '../attributes';
import { overallFor } from '../overall';
import { WAGE_RANGE } from '../playerGenerator';

const pick = <T,>(table: Record<number, T>, level: number): T => table[level] ?? table[Math.min(7, Math.max(1, level))] ?? table[7]!;

/** Receita anual de referência de um clube médio da divisão. */
export const LEVEL_REVENUE: Record<number, number> = {
  1: 20_000_000, 2: 3_000_000, 3: 800_000, 4: 350_000, 5: 60_000, 6: 30_000, 7: 15_000,
};
/** Assistência média de um clube médio. */
export const LEVEL_ATTENDANCE: Record<number, number> = { 1: 18000, 2: 3500, 3: 1200, 4: 500, 5: 170, 6: 100, 7: 60 };
/** Preço médio do bilhete. */
export const TICKET_PRICE: Record<number, number> = { 1: 18, 2: 9, 3: 7, 4: 6, 5: 4, 6: 3, 7: 2 };
/** Custo de cada deslocação (jogo fora). */
export const TRAVEL_COST: Record<number, number> = { 1: 15000, 2: 6000, 3: 4000, 4: 2500, 5: 150, 6: 80, 7: 50 };
/** Manutenção mensal por lugar do estádio. */
export const MAINTENANCE_PER_SEAT: Record<number, number> = { 1: 2, 2: 1, 3: 0.6, 4: 0.4, 5: 0.25, 6: 0.15, 7: 0.1 };
/** Custo de uma observação e salário mensal de um observador. */
export const SCOUT_FEE: Record<number, number> = { 1: 4000, 2: 1500, 3: 600, 4: 300, 5: 50, 6: 30, 7: 20 };
export const SCOUT_WAGE: Record<number, number> = { 1: 6000, 2: 2500, 3: 1200, 4: 600, 5: 100, 6: 60, 7: 40 };
/** Valor de mercado de um jogador "normal" da divisão. */
const VALUE_BASE: Record<number, number> = { 1: 1_500_000, 2: 250_000, 3: 60_000, 4: 20_000, 5: 3_000, 6: 1_000, 7: 500 };

export const revenueOf = (level: number, reputation: number) =>
  pick(LEVEL_REVENUE, level) * Math.pow(Math.max(10, reputation) / 50, 1.2);
export const attendanceBase = (level: number) => pick(LEVEL_ATTENDANCE, level);
export const ticketPrice = (level: number) => pick(TICKET_PRICE, level);
export const travelCost = (level: number) => pick(TRAVEL_COST, level);
export const maintenancePerSeat = (level: number) => pick(MAINTENANCE_PER_SEAT, level);
export const scoutFee = (level: number) => pick(SCOUT_FEE, level);
export const scoutWage = (level: number) => pick(SCOUT_WAGE, level);
export const wageRange = (level: number): [number, number] => pick(WAGE_RANGE, level);
/** Teto de salário por divisão (o mercado nunca paga mais do que isto). */
export const wageCap = (level: number) => wageRange(level)[1] * 1.5;

/** Geral de um jogador "normal" da divisão (a mesma escala da força das equipas). */
export const levelNorm = (level: number) => 5 * levelBase(level) + 10;

const moneyStep = (v: number) => (v >= 1_000_000 ? 50_000 : v >= 100_000 ? 5_000 : v >= 10_000 ? 500 : v >= 1_000 ? 100 : 10);

function roundMoney(v: number): number {
  const step = moneyStep(v);
  return Math.max(0, Math.round(v / step) * step);
}

/** Arredonda para cima (um pedido arredondado nunca fica abaixo do que se quer). */
export function roundMoneyUp(v: number): number {
  const step = moneyStep(v);
  return Math.max(0, Math.ceil(v / step) * step);
}

/** Anos de contrato que faltam no fim da época que termina em `seasonEndYear`. */
export function yearsLeft(p: Player, seasonEndYear: number): number {
  return Math.max(0, Number(p.contract.expires.slice(0, 4)) - seasonEndYear);
}

function ageFactor(age: number): number {
  if (age <= 20) return 1.4;
  if (age <= 23) return 1.25;
  if (age <= 28) return 1;
  if (age <= 30) return 0.75;
  if (age <= 32) return 0.5;
  return 0.25;
}

/** Valor de mercado: idade, geral, potencial, divisão e contrato. */
export function marketValue(p: Player, level: number, seasonEndYear: number): number {
  const overall = overallFor(p.attributes, p.position);
  const quality = Math.pow(2, (overall - levelNorm(level)) / 5);
  const potential = p.age <= 23 ? 1 + Math.max(0, p.potential - overall) / 40 : 1;
  const years = yearsLeft(p, seasonEndYear);
  const contract = years === 0 ? 0.4 : years === 1 ? 0.8 : 1;
  return roundMoney(pick(VALUE_BASE, level) * quality * ageFactor(p.age) * potential * contract);
}

/** Salário mensal justo para o jogador numa divisão deste nível. */
export function fairWage(p: Player, level: number): number {
  const [min, max] = wageRange(level);
  const overall = overallFor(p.attributes, p.position);
  const q = Math.min(1, Math.max(0, (overall - (levelNorm(level) - 12)) / 24));
  const v = min + (max - min) * q * q;
  return Math.round(v / (max >= 1000 ? 50 : 10)) * (max >= 1000 ? 50 : 10);
}

/** Cláusula de rescisão por defeito: quatro vezes o valor. */
export const defaultClause = (value: number) => roundMoney(Math.max(1000, value * 4));

export { roundMoney };
