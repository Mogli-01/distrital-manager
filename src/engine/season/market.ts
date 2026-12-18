// Mercado de transferências: janelas, jogadores livres, pesquisa, propostas
// (valor, empréstimo, troca), negociação de contrato e clubes da IA.

import type { Player } from '../../data/schemas';
import type { Position } from '../constants';
import { overallFor } from '../overall';
import { generateFreeAgents } from '../playerGenerator';
import { createRng, deriveSeed, hashString } from '../rng';
import { defaultClause, fairWage, marketValue, roundMoney, roundMoneyUp, wageCap, yearsLeft } from './economy';
import { expense, income, levelOfClub, wageBill } from './finance';
import { careerSigning } from './career';
import { edge } from './coachProfile';
import { fansOnExit } from './fans';
import { addMessage } from './inbox';
import { cleanSetPieces } from './lineupEdit';
import { clubsWithSquads } from './pyramid';
import { knowledgeOf, overallRange } from './scouting';
import type { ContractTerms, Deal, DealKind, GameState, MarketState } from './types';

/** "Clube" dos jogadores sem contrato. */
export const FREE_CLUB = 'livre';
export const MAX_SQUAD_MARKET = 30;
export const MIN_SQUAD_MARKET = 16;
export const MAX_NEGOTIATION_ROUNDS = 3;
export const FREE_AGENT_POOL = 60;

export const emptyMarket = (): MarketState => ({ freeAgents: {}, deal: null, incoming: [], nextOfferId: 1, history: [] });

const today = (state: GameState) => state.season.date || `${state.season.year}-07-01`;
const seasonEnd = (state: GameState) => `${state.season.year + 1}-06-30`;
const seasonEndYear = (state: GameState) => state.season.year + 1;

/** Janela aberta: verão (julho-agosto) e inverno (janeiro). */
export function windowOpen(state: GameState, date = today(state)): boolean {
  const m = Number(date.slice(5, 7));
  return m === 7 || m === 8 || m === 1;
}

export function windowLabel(state: GameState): string {
  const m = Number(today(state).slice(5, 7));
  if (m === 7 || m === 8) return 'Janela de verão aberta (até 31 de agosto)';
  if (m === 1) return 'Janela de inverno aberta (até 31 de janeiro)';
  return m < 7 && m > 1 ? 'Mercado fechado até julho (só jogadores livres)' : 'Mercado fechado até janeiro (só jogadores livres)';
}

// ---------------------------------------------------------------- consultas

export function findPlayer(state: GameState, id: string): Player | undefined {
  return state.players[id] ?? state.market.freeAgents[id];
}

const userLevel = (state: GameState) => levelOfClub(state, state.userClubId);
const levelOf = (state: GameState, p: Player) => (p.clubId === FREE_CLUB ? userLevel(state) : levelOfClub(state, p.clubId));

export function valueOf(state: GameState, p: Player): number {
  return marketValue(p, levelOf(state, p), seasonEndYear(state));
}

/** Quanto o clube pede pelo jogador: mais pelos titulares, menos se estiver na lista. */
export function askingPrice(state: GameState, p: Player): number {
  if (p.clubId === FREE_CLUB) return 0;
  const value = valueOf(state, p);
  const squad = Object.values(state.players)
    .filter((x) => x.clubId === p.clubId)
    .map((x) => overallFor(x.attributes, x.position))
    .sort((a, b) => b - a);
  const rank = squad.indexOf(overallFor(p.attributes, p.position));
  const key = rank >= 0 && rank < 11 ? 1.4 : 1.1;
  const factor = p.listed ? 0.8 : key;
  const clause = p.contract.releaseClause;
  const price = roundMoney(value * factor * bargain(state));
  return clause !== undefined ? Math.min(price, clause) : price;
}

export interface MarketFilters {
  /** Parte do nome (sem ligar a acentos nem maiúsculas). */
  name?: string;
  position?: Position | null;
  minAge?: number;
  maxAge?: number;
  /** Geral mínimo (pelo que se sabe: conta o máximo do intervalo). */
  minOverall?: number;
  maxPrice?: number | null;
  /** Só livres, só emprestáveis… */
  onlyFree?: boolean;
  onlyListed?: boolean;
}

export interface MarketRow {
  player: Player;
  clubName: string;
  overall: [number, number];
  value: number;
  price: number;
  known: number;
}

/** Pesquisa de jogadores de outros clubes (com plantel) e livres. */
/** Minúsculas e sem acentos, para pesquisar nomes. */
export const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function searchPlayers(state: GameState, f: MarketFilters = {}, limit = 60): MarketRow[] {
  const pool = [
    ...Object.values(state.market.freeAgents),
    ...(f.onlyFree ? [] : Object.values(state.players).filter((p) => p.clubId !== state.userClubId && !p.loan)),
  ];
  const rows: MarketRow[] = [];
  const query = fold(f.name ?? '').trim();
  for (const p of pool) {
    if (query && !fold(p.name).includes(query)) continue;
    if (f.position && p.position !== f.position && !p.secondaryPositions.includes(f.position)) continue;
    if (f.minAge !== undefined && p.age < f.minAge) continue;
    if (f.maxAge !== undefined && p.age > f.maxAge) continue;
    if (f.onlyListed && !p.listed && p.clubId !== FREE_CLUB) continue;
    const overall = overallRange(state, p);
    if (f.minOverall !== undefined && overall[1] < f.minOverall) continue;
    const price = askingPrice(state, p);
    if (f.maxPrice != null && price > f.maxPrice) continue;
    rows.push({
      player: p,
      clubName: p.clubId === FREE_CLUB ? 'Sem clube' : (state.clubs[p.clubId]?.name ?? p.clubId),
      overall,
      value: valueOf(state, p),
      price,
      known: knowledgeOf(state, p),
    });
  }
  rows.sort((a, b) => b.overall[0] + b.overall[1] - (a.overall[0] + a.overall[1]) || a.player.id.localeCompare(b.player.id));
  return rows.slice(0, limit);
}

// ---------------------------------------------------------------- propostas do jogador

export interface OfferInput {
  kind: Exclude<DealKind, 'free' | 'renewal'>;
  fee: number;
  /** Empréstimo: parte do salário (0-1) que o clube do jogador paga. */
  wageShare?: number;
  swapPlayerId?: string | null;
}

export type ClubAnswer =
  | { status: 'accepted'; deal: Deal }
  | { status: 'counter'; fee: number; message: string }
  | { status: 'rejected'; message: string };

const userSquadSize = (state: GameState) =>
  Object.values(state.players).filter((p) => p.clubId === state.userClubId).length;

function newDeal(playerId: string, kind: DealKind, fee: number, wageShare = 1, swap: string | null = null): Deal {
  return { playerId, kind, fee, wageShare, swapPlayerId: swap, rounds: 0, ask: null };
}

/** Proposta a outro clube (ou abordagem a um livre). O clube aceita, recusa ou contrapropõe. */
export function makeOffer(state: GameState, playerId: string, offer: OfferInput): ClubAnswer {
  const p = findPlayer(state, playerId);
  if (!p || p.clubId === state.userClubId) throw new Error('Jogador não encontrado.');
  if (state.market.deal) throw new Error('Já tens uma negociação em curso. Acaba-a primeiro.');
  if (userSquadSize(state) >= MAX_SQUAD_MARKET) throw new Error(`O plantel já tem ${MAX_SQUAD_MARKET} jogadores.`);
  if (p.clubId === FREE_CLUB) {
    state.market.deal = newDeal(p.id, 'free', 0);
    return { status: 'accepted', deal: state.market.deal };
  }
  if (!windowOpen(state)) throw new Error('O mercado está fechado. Só podes contratar jogadores livres.');
  const fee = Math.max(0, Math.round(offer.fee));
  const balance = state.finance.balances[state.userClubId] ?? 0;
  if (fee > state.finance.budget.transfer || fee > Math.max(0, balance)) {
    return { status: 'rejected', message: 'A direção não autoriza: o valor passa o orçamento para transferências.' };
  }
  const price = askingPrice(state, p);
  const club = state.clubs[p.clubId]?.name ?? 'O clube';

  if (offer.kind === 'loan') {
    const share = Math.min(1, Math.max(0, offer.wageShare ?? 1));
    const rank = squadRank(state, p);
    if (rank < 11 && !p.listed) return { status: 'rejected', message: `${club} não empresta um titular.` };
    if (share < 0.5) return { status: 'rejected', message: `${club} quer que pagues pelo menos metade do salário.` };
    state.market.deal = newDeal(p.id, 'loan', fee, share);
    return { status: 'accepted', deal: state.market.deal };
  }

  let offered = fee;
  let swapId: string | null = null;
  if (offer.kind === 'swap') {
    const swap = offer.swapPlayerId ? state.players[offer.swapPlayerId] : undefined;
    if (!swap || swap.clubId !== state.userClubId || swap.loan) throw new Error('Escolhe um jogador do teu plantel para a troca.');
    swapId = swap.id;
    offered += valueOf(state, swap) * 0.9;
  }
  if (offered >= price) {
    state.market.deal = newDeal(p.id, offer.kind, fee, 1, swapId);
    return { status: 'accepted', deal: state.market.deal };
  }
  if (offered >= price * 0.7) {
    // Arredondado para cima: aceitar a contraproposta tem de chegar ao preço.
    const counter = roundMoneyUp(price - (offered - fee));
    return { status: 'counter', fee: counter, message: `${club} pede ${counter.toLocaleString('pt-PT')} €.` };
  }
  return { status: 'rejected', message: `${club} acha a proposta muito baixa.` };
}

function squadRank(state: GameState, p: Player): number {
  const squad = Object.values(state.players)
    .filter((x) => x.clubId === p.clubId)
    .sort((a, b) => overallFor(b.attributes, b.position) - overallFor(a.attributes, a.position) || a.id.localeCompare(b.id));
  return squad.findIndex((x) => x.id === p.id);
}

export function cancelDeal(state: GameState): void {
  state.market.deal = null;
}

// ---------------------------------------------------------------- negociação de contrato

/** Um bom negociador consegue preços e salários mais baixos. */
const bargain = (state: GameState) => 1 - edge(state.career.profile, 'negotiation') * 0.01;

/** O que o jogador quer ganhar no clube do jogador. */
export function contractDemand(state: GameState, p: Player, kind: DealKind): ContractTerms {
  const level = userLevel(state);
  const fair = fairWage(p, level);
  const fromLevel = levelOf(state, p);
  // Descer de divisão custa: pede mais. Renovar sai mais barato.
  const drop = kind === 'renewal' ? 1 : fromLevel < level ? 1.25 : 1.05;
  const base = Math.max(fair, Math.round(p.contract.wage * (kind === 'renewal' ? 1.05 : 1.1)));
  const wage = Math.min(wageCap(level), Math.round(base * drop * bargain(state)));
  const value = marketValue(p, level, seasonEndYear(state) + 2);
  return {
    wage: Math.min(Math.floor(wageCap(level)), roundWage(wage)),
    years: p.age >= 31 ? 1 : p.age >= 28 ? 2 : 3,
    signingBonus: roundMoney(wage * (kind === 'free' ? 3 : 1)),
    releaseClause: defaultClause(value),
  };
}

const roundWage = (w: number) => (w >= 1000 ? Math.round(w / 50) * 50 : Math.round(w / 10) * 10);

export type PlayerAnswer =
  | { status: 'signed'; player: Player }
  | { status: 'counter'; ask: ContractTerms; message: string }
  | { status: 'rejected'; message: string };

/** Pontuação da proposta face ao que o jogador quer (1 = aceita). */
function contractScore(offer: ContractTerms, want: ContractTerms): number {
  const wage = want.wage > 0 ? offer.wage / want.wage : offer.wage >= 0 ? 1 : 0;
  const bonus = want.signingBonus > 0 ? Math.min(1.5, offer.signingBonus / want.signingBonus) : 1;
  const years = 1 - Math.abs(offer.years - want.years) * 0.04;
  const clause = offer.releaseClause >= want.releaseClause ? 1 : 0.97 + (0.03 * offer.releaseClause) / Math.max(1, want.releaseClause);
  return wage * 0.8 + bonus * 0.2 + (years - 1) + (clause - 1);
}

/** Inicia a renovação de contrato de um jogador do clube. */
export function startRenewal(state: GameState, playerId: string): ContractTerms {
  const p = state.players[playerId];
  if (!p || p.clubId !== state.userClubId || p.loan) throw new Error('Só podes renovar jogadores teus.');
  if (state.market.deal) throw new Error('Já tens uma negociação em curso. Acaba-a primeiro.');
  state.market.deal = newDeal(p.id, 'renewal', 0);
  return contractDemand(state, p, 'renewal');
}

/** Proposta de contrato ao jogador da negociação em curso. */
export function offerContract(state: GameState, terms: ContractTerms): PlayerAnswer {
  const deal = state.market.deal;
  if (!deal) throw new Error('Não há nenhuma negociação em curso.');
  const p = findPlayer(state, deal.playerId);
  if (!p) {
    state.market.deal = null;
    throw new Error('O jogador já não está disponível.');
  }
  const t: ContractTerms = {
    wage: Math.max(0, Math.round(terms.wage)),
    years: Math.min(5, Math.max(1, Math.round(terms.years))),
    signingBonus: Math.max(0, Math.round(terms.signingBonus)),
    releaseClause: Math.max(0, Math.round(terms.releaseClause)),
  };
  const level = userLevel(state);
  if (t.wage > wageCap(level)) return { status: 'rejected', message: `A direção não paga mais de ${wageCap(level).toLocaleString('pt-PT')} €/mês nesta divisão.` };
  const currentWage = deal.kind === 'renewal' ? p.contract.wage : 0;
  if (wageBill(state, state.userClubId) - currentWage + t.wage > state.finance.budget.wageMonthly) {
    return { status: 'rejected', message: 'A direção não autoriza: o salário passa o orçamento salarial.' };
  }
  const cost = t.signingBonus + (deal.kind === 'renewal' ? 0 : deal.fee);
  if (cost > Math.max(0, state.finance.balances[state.userClubId] ?? 0)) {
    return { status: 'rejected', message: 'Não há dinheiro em caixa para isto.' };
  }
  const want = deal.ask ?? contractDemand(state, p, deal.kind);
  deal.rounds++;
  const score = contractScore(t, want);
  if (score >= 0.98) return { status: 'signed', player: completeDeal(state, deal, t) };
  if (deal.rounds >= MAX_NEGOTIATION_ROUNDS || score < 0.6) {
    state.market.deal = null;
    return { status: 'rejected', message: `${p.name} não aceita e encerra as negociações.` };
  }
  // Contraproposta: cede um pouco em cada ronda.
  const give = 0.06 * deal.rounds;
  deal.ask = {
    wage: Math.min(Math.floor(wageCap(level)), roundWage(Math.max(t.wage, want.wage * (1 - give)))),
    years: want.years,
    signingBonus: roundMoney(Math.max(t.signingBonus, want.signingBonus * (1 - give))),
    releaseClause: want.releaseClause,
  };
  return {
    status: 'counter',
    ask: deal.ask,
    message: `${p.name} pede ${deal.ask.wage.toLocaleString('pt-PT')} €/mês e ${deal.ask.signingBonus.toLocaleString('pt-PT')} € de prémio de assinatura.`,
  };
}

function freeShirt(state: GameState, clubId: string, wanted: number): number {
  const taken = new Set(Object.values(state.players).filter((p) => p.clubId === clubId).map((p) => p.number));
  if (!taken.has(wanted)) return wanted;
  for (let n = 2; n <= 99; n++) if (!taken.has(n)) return n;
  return wanted;
}

function record(state: GameState, p: Player, from: string | null, to: string | null, fee: number, kind: DealKind | 'release') {
  state.market.history.push({ date: today(state), playerName: p.name, fromClubId: from, toClubId: to, fee, kind });
  if (state.market.history.length > 80) state.market.history.shift();
}

/** Muda um jogador de clube (com contrato novo ou o mesmo). Clubes sem plantel: sai do jogo. */
export function movePlayer(state: GameState, p: Player, toClubId: string): void {
  if (p.clubId === state.userClubId && toClubId !== state.userClubId) leaveUserClub(state, p.id);
  delete state.market.freeAgents[p.id];
  delete p.listed;
  state.market.incoming = state.market.incoming.filter((o) => o.playerId !== p.id);
  if (toClubId === FREE_CLUB) {
    delete state.players[p.id];
    delete state.status[p.id];
    p.clubId = FREE_CLUB;
    delete p.loan;
    state.market.freeAgents[p.id] = p;
    return;
  }
  if (toClubId !== state.userClubId && !clubsWithSquads(state).has(toClubId)) {
    delete state.players[p.id];
    delete state.status[p.id];
    return;
  }
  p.number = freeShirt(state, toClubId, p.number);
  p.clubId = toClubId;
  state.players[p.id] = p;
  state.status[p.id] ??= { injury: 0, suspension: 0, yellows: 0 };
}

/** Tira o jogador do onze, dos suplentes e das bolas paradas do clube do jogador. */
function leaveUserClub(state: GameState, id: string) {
  const lineup = state.userLineup;
  if (lineup) {
    lineup.slots = lineup.slots.map((x) => (x === id ? null : x));
    lineup.bench = lineup.bench.filter((x) => x !== id);
  }
  const sp = state.setPieces;
  state.setPieces = cleanSetPieces({ ...state, players: { ...state.players, [id]: { ...state.players[id]!, clubId: FREE_CLUB } } }, sp);
}

function completeDeal(state: GameState, deal: Deal, t: ContractTerms): Player {
  const p = findPlayer(state, deal.playerId)!;
  const user = state.userClubId;
  const contract = {
    wage: t.wage,
    expires: `${seasonEndYear(state) + t.years - 1}-06-30`,
    releaseClause: t.releaseClause,
  };
  if (deal.kind === 'renewal') {
    p.contract = contract;
    expense(state, user, 'bonuses', t.signingBonus);
    addMessage(state, 'assistant', `${p.name} renovou até ${contract.expires.slice(0, 4)}`);
  } else {
    const from = p.clubId === FREE_CLUB ? null : p.clubId;
    if (from) {
      expense(state, user, 'transfers', deal.fee);
      income(state, from, 'sales', deal.fee);
    }
    expense(state, user, 'bonuses', t.signingBonus);
    if (deal.swapPlayerId) {
      const swap = state.players[deal.swapPlayerId];
      if (swap && from) {
        fansOnExit(state, swap);
        record(state, swap, user, from, 0, 'swap');
        movePlayer(state, swap, from);
      }
    }
    record(state, p, from, user, deal.fee, deal.kind);
    p.contract = contract;
    movePlayer(state, p, user);
    state.scouting.known[p.id] = 1;
    careerSigning(state);
    addMessage(state, 'board', `${p.name} assinou pelo clube`, {
      body: deal.fee > 0 ? `Custou ${deal.fee.toLocaleString('pt-PT')} €. Salário: ${t.wage.toLocaleString('pt-PT')} €/mês.` : `Salário: ${t.wage.toLocaleString('pt-PT')} €/mês.`,
    });
  }
  state.market.deal = null;
  return p;
}

/** Empréstimo aceite pelo clube: o jogador vem com o contrato que tem. */
export function completeLoan(state: GameState): Player {
  const deal = state.market.deal;
  if (!deal || deal.kind !== 'loan') throw new Error('Não há nenhum empréstimo por fechar.');
  const p = state.players[deal.playerId];
  if (!p) throw new Error('Jogador não encontrado.');
  const extra = p.contract.wage * deal.wageShare;
  if (wageBill(state, state.userClubId) + extra > state.finance.budget.wageMonthly) {
    state.market.deal = null;
    throw new Error('A direção não autoriza: o salário passa o orçamento salarial.');
  }
  const from = p.clubId;
  if (deal.fee > 0) {
    expense(state, state.userClubId, 'transfers', deal.fee);
    income(state, from, 'sales', deal.fee);
  }
  record(state, p, from, state.userClubId, deal.fee, 'loan');
  movePlayer(state, p, state.userClubId);
  p.loan = { fromClubId: from, until: seasonEnd(state), wageShare: deal.wageShare };
  state.scouting.known[p.id] = 1;
  state.market.deal = null;
  careerSigning(state);
  addMessage(state, 'board', `${p.name} chega por empréstimo`, {
    body: `Até ao fim da época. Pagamos ${Math.round(deal.wageShare * 100)}% do salário.`,
  });
  return p;
}

// ---------------------------------------------------------------- jogadores do clube

export function setListed(state: GameState, playerId: string, listed: boolean): void {
  const p = state.players[playerId];
  if (!p || p.clubId !== state.userClubId || p.loan) throw new Error('Só podes pôr à venda jogadores teus.');
  if (listed) p.listed = true;
  else delete p.listed;
}

/** Rescinde o contrato: paga metade do que falta e o jogador fica livre. */
export function releaseCost(state: GameState, p: Player): number {
  const months = Math.max(1, yearsLeft(p, seasonEndYear(state)) * 12 + 12 - monthsIntoSeason(state));
  return roundMoney(p.contract.wage * months * 0.5);
}

function monthsIntoSeason(state: GameState): number {
  const m = Number(today(state).slice(5, 7));
  return m >= 7 ? m - 7 : m + 5;
}

export function releasePlayer(state: GameState, playerId: string): number {
  const p = state.players[playerId];
  if (!p || p.clubId !== state.userClubId || p.loan) throw new Error('Só podes dispensar jogadores teus.');
  if (userSquadSize(state) <= MIN_SQUAD_MARKET) throw new Error(`O plantel precisa de pelo menos ${MIN_SQUAD_MARKET} jogadores.`);
  const cost = releaseCost(state, p);
  expense(state, state.userClubId, 'wages', cost);
  fansOnExit(state, p);
  record(state, p, state.userClubId, null, cost, 'release');
  movePlayer(state, p, FREE_CLUB);
  return cost;
}

/** Empresta um jogador teu a um clube da IA com plantel (de nível igual ou abaixo). */
export function loanOut(state: GameState, playerId: string): string {
  const p = state.players[playerId];
  if (!p || p.clubId !== state.userClubId || p.loan) throw new Error('Só podes emprestar jogadores teus.');
  if (!windowOpen(state)) throw new Error('O mercado está fechado.');
  if (userSquadSize(state) <= MIN_SQUAD_MARKET) throw new Error(`O plantel precisa de pelo menos ${MIN_SQUAD_MARKET} jogadores.`);
  const level = userLevel(state);
  const withSquad = clubsWithSquads(state);
  const candidates = Object.values(state.clubs)
    .filter((c) => c.id !== state.userClubId && withSquad.has(c.id) && levelOfClub(state, c.id) >= level)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (candidates.length === 0) throw new Error('Nenhum clube quer este jogador por empréstimo.');
  const rng = createRng(deriveSeed(state.seed, `loan-out:${p.id}:${today(state)}`));
  const club = candidates[rng.int(0, candidates.length - 1)]!;
  const share = [0.5, 0.75, 1][rng.int(0, 2)]!;
  fansOnExit(state, p);
  record(state, p, state.userClubId, club.id, 0, 'loan');
  const from = state.userClubId;
  movePlayer(state, p, club.id);
  p.loan = { fromClubId: from, until: seasonEnd(state), wageShare: share };
  addMessage(state, 'board', `${p.name} emprestado ao ${club.name}`, {
    body: `Até ao fim da época. O ${club.name} paga ${Math.round(share * 100)}% do salário.`,
  });
  return club.id;
}

// ---------------------------------------------------------------- propostas da IA

/** Propostas de clubes da IA pelos jogadores do clube do jogador (durante as janelas). */
export function aiOffersForUser(state: GameState, date: string): void {
  if (!windowOpen(state, date)) return;
  const rng = createRng(deriveSeed(state.seed, `ai-offers:${date}`));
  const level = userLevel(state);
  const buyers = Object.values(state.clubs)
    .filter((c) => c.id !== state.userClubId && levelOfClub(state, c.id) <= level)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (buyers.length === 0) return;
  const mine = Object.values(state.players)
    .filter((p) => p.clubId === state.userClubId && !p.loan)
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const p of mine) {
    if (state.market.incoming.some((o) => o.playerId === p.id && o.status === 'open')) continue;
    const chance = (p.listed ? 0.25 : 0.015) * (p.age <= 27 ? 1.3 : 0.8);
    if (rng.next() >= chance) continue;
    const buyer = buyers[rng.int(0, buyers.length - 1)]!;
    const value = valueOf(state, p);
    const fee = roundMoney(value * (0.7 + rng.next() * 0.6) * (p.listed ? 0.9 : 1.1));
    if (fee <= 0) continue;
    state.market.incoming.push({ id: state.market.nextOfferId++, playerId: p.id, fromClubId: buyer.id, fee, date, status: 'open' });
    addMessage(state, 'board', `Proposta do ${buyer.name} por ${p.name}`, {
      body: `Oferecem ${fee.toLocaleString('pt-PT')} € (valor estimado: ${value.toLocaleString('pt-PT')} €). Responde no Mercado.`,
    });
  }
}

export function answerIncoming(state: GameState, offerId: number, accept: boolean): void {
  const offer = state.market.incoming.find((o) => o.id === offerId && o.status === 'open');
  if (!offer) throw new Error('Esta proposta já não está disponível.');
  const p = state.players[offer.playerId];
  if (!accept || !p || p.clubId !== state.userClubId) {
    offer.status = 'rejected';
    return;
  }
  if (userSquadSize(state) <= MIN_SQUAD_MARKET) throw new Error(`O plantel precisa de pelo menos ${MIN_SQUAD_MARKET} jogadores.`);
  offer.status = 'accepted';
  income(state, state.userClubId, 'sales', offer.fee);
  expense(state, offer.fromClubId, 'transfers', offer.fee);
  fansOnExit(state, p);
  record(state, p, state.userClubId, offer.fromClubId, offer.fee, 'transfer');
  const buyer = state.clubs[offer.fromClubId];
  movePlayer(state, p, offer.fromClubId);
  if (buyer && p.clubId === buyer.id) p.contract = { ...p.contract, wage: Math.min(wageCap(levelOfClub(state, buyer.id)), Math.max(p.contract.wage, fairWage(p, levelOfClub(state, buyer.id)))) };
  addMessage(state, 'board', `${p.name} vendido ao ${buyer?.name ?? 'outro clube'}`, {
    body: `Recebemos ${offer.fee.toLocaleString('pt-PT')} €.`,
  });
}

/** Propostas por responder caducam quando a janela fecha. */
export function expireIncoming(state: GameState, date: string): void {
  if (windowOpen(state, date)) return;
  for (const o of state.market.incoming) if (o.status === 'open') o.status = 'rejected';
  state.market.incoming = state.market.incoming.filter((o) => o.status === 'open' || o.date >= addMonths(date, -2));
}

function addMonths(date: string, n: number): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

/**
 * Mercado entre clubes da IA (uma vez por mês de janela): clubes de cima
 * compram os melhores de baixo; clubes com plantel curto contratam livres.
 */
export function aiMarketMonth(state: GameState, month: string): void {
  const rng = createRng(deriveSeed(state.seed, `ai-market:${month}`));
  const withSquad = [...clubsWithSquads(state)].filter((id) => id !== state.userClubId && state.clubs[id]).sort();
  const deals = Math.ceil(withSquad.length / 4);
  for (let i = 0; i < deals && withSquad.length > 1; i++) {
    const buyer = withSquad[rng.int(0, withSquad.length - 1)]!;
    const seller = withSquad[rng.int(0, withSquad.length - 1)]!;
    if (buyer === seller || levelOfClub(state, buyer) > levelOfClub(state, seller)) continue;
    const squad = Object.values(state.players)
      .filter((p) => p.clubId === seller && !p.loan)
      .sort((a, b) => overallFor(b.attributes, b.position) - overallFor(a.attributes, a.position) || a.id.localeCompare(b.id));
    if (squad.length <= MIN_SQUAD_MARKET + 2) continue;
    const p = squad[rng.int(0, Math.min(4, squad.length - 1))]!;
    const fee = askingPrice(state, p);
    const balance = state.finance.balances[buyer] ?? 0;
    if (fee > balance * 0.5) continue;
    expense(state, buyer, 'transfers', fee);
    income(state, seller, 'sales', fee);
    record(state, p, seller, buyer, fee, 'transfer');
    movePlayer(state, p, buyer);
    const lvl = levelOfClub(state, buyer);
    p.contract = { ...p.contract, wage: Math.min(wageCap(lvl), Math.max(p.contract.wage, fairWage(p, lvl))) };
  }
  // Clubes com plantel curto vão buscar livres.
  for (const id of withSquad) {
    const size = Object.values(state.players).filter((p) => p.clubId === id).length;
    if (size >= MIN_SQUAD_MARKET + 4) continue;
    const lvl = levelOfClub(state, id);
    const free = Object.values(state.market.freeAgents).sort(
      (a, b) => overallFor(b.attributes, b.position) - overallFor(a.attributes, a.position) || a.id.localeCompare(b.id),
    );
    const p = free.find((x) => x.contract.wage <= wageCap(lvl));
    if (!p) continue;
    p.contract = { wage: fairWage(p, lvl), expires: `${seasonEndYear(state) + 1}-06-30` };
    record(state, p, null, id, 0, 'free');
    movePlayer(state, p, id);
  }
}

// ---------------------------------------------------------------- fim de época

/** Os emprestados voltam ao clube de origem. */
export function returnLoans(state: GameState): string[] {
  const back: string[] = [];
  for (const p of Object.values(state.players)) {
    if (!p.loan) continue;
    const from = p.loan.fromClubId;
    delete p.loan;
    if (from === state.userClubId || p.clubId === state.userClubId) back.push(p.name);
    if (state.clubs[from]) movePlayer(state, p, from);
    else movePlayer(state, p, FREE_CLUB);
  }
  return back;
}

/**
 * Contratos que acabam: os clubes da IA renovam a maioria; os do jogador saem
 * se não renovaram. Os que saem ficam livres.
 */
export function expireContracts(state: GameState): string[] {
  const end = seasonEnd(state);
  const userLeft: string[] = [];
  const rng = createRng(deriveSeed(state.seed, `contracts:${state.season.year}`));
  for (const p of Object.values(state.players).sort((a, b) => a.id.localeCompare(b.id))) {
    if (p.contract.expires > end) continue;
    const user = p.clubId === state.userClubId;
    const r = rng.next();
    if (!user && r < (p.age <= 23 ? 0.85 : p.age >= 32 ? 0.5 : 0.7)) {
      const lvl = levelOfClub(state, p.clubId);
      p.contract = { wage: fairWage(p, lvl), expires: `${state.season.year + 2 + rng.int(0, 2)}-06-30` };
      continue;
    }
    if (user) userLeft.push(p.name);
    record(state, p, p.clubId, null, 0, 'release');
    movePlayer(state, p, FREE_CLUB);
  }
  return userLeft;
}

/** Cláusula de descida: salários acima do teto da nova divisão baixam ao teto. */
export function capWages(state: GameState): void {
  for (const p of Object.values(state.players)) {
    const cap = wageCap(levelOfClub(state, p.clubId));
    if (p.contract.wage > cap) p.contract.wage = Math.round(cap);
  }
}

/** Mantém a bolsa de livres: saem os mais velhos e entram jogadores novos perto do nível do jogador. */
export function refreshFreeAgents(state: GameState): void {
  const free = state.market.freeAgents;
  for (const p of Object.values(free)) if (p.age >= 35) delete free[p.id];
  // Pool cheia: saem primeiro os mais fracos.
  const list = Object.values(free).sort(
    (a, b) => overallFor(a.attributes, a.position) - overallFor(b.attributes, b.position) || a.id.localeCompare(b.id),
  );
  while (list.length > FREE_AGENT_POOL) delete free[list.shift()!.id];
  const missing = FREE_AGENT_POOL - Object.keys(free).length;
  if (missing <= 0) return;
  const level = userLevel(state);
  const positions: Position[] = [];
  const order: Position[] = ['GR', 'DC', 'DE', 'DD', 'MDC', 'MC', 'MO', 'EE', 'ED', 'PL', 'DC', 'MC'];
  for (let i = 0; i < missing; i++) positions.push(order[i % order.length]!);
  const year = seasonEndYear(state);
  for (const [i, lvl] of [level - 1, level, level + 1].entries()) {
    const chunk = positions.filter((_, j) => j % 3 === i);
    if (chunk.length === 0) continue;
    const agents = generateFreeAgents(
      { clubId: `${FREE_CLUB}-n${Math.min(7, Math.max(1, lvl))}`, divisionLevel: Math.min(7, Math.max(1, lvl)), reputation: 45, seasonEndYear: year },
      chunk,
      new Set(),
      state.seed + hashString(`free-pool:${state.season.year}`),
    );
    for (const p of agents) {
      const id = `${p.id}-${state.season.year}`;
      free[id] = { ...p, id, clubId: FREE_CLUB, contract: { wage: p.contract.wage, expires: `${state.season.year}-06-30` } };
    }
  }
}

/** Jogadores do clube com contrato a acabar no fim da época. */
export function expiringContracts(state: GameState): Player[] {
  const end = seasonEnd(state);
  return Object.values(state.players).filter((p) => p.clubId === state.userClubId && !p.loan && p.contract.expires <= end);
}
