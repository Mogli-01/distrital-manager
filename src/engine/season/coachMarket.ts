// Mercado de treinadores: os clubes da IA despedem e contratam durante a época,
// e os que ficam sem treinador (ou querem melhor) fazem propostas ao jogador.

import type { Club } from '../../data/schemas';
import { randomName } from '../playerGenerator';
import { createRng, deriveSeed } from '../rng';
import { standingsOf } from './competitions';
import { edge, requiredLicence } from './coachProfile';
import { roundMoney } from './economy';
import { levelOfClub } from './finance';
import { addMessage, currentDate } from './inbox';
import { objectiveFor } from './objectives';
import { addDays } from './scouting';
import type { CareerState, GameState, JobOffer } from './types';

/** Salário mensal de referência de um treinador, por nível. */
const COACH_WAGE: Record<number, number> = { 1: 25_000, 2: 6000, 3: 2200, 4: 900, 5: 200, 6: 120, 7: 80 };
export const OFFER_DAYS = 21;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const years = (n: number) => `${n} ano${n > 1 ? 's' : ''}`;
export const contractText = (o: { wage: number; years: number }) => `${o.wage.toLocaleString('pt-PT')} €/mês, ${years(o.years)}`;

export function coachWage(level: number, clubReputation: number): number {
  return Math.max(50, roundMoney((COACH_WAGE[clamp(level, 1, 7)] ?? 200) * (0.6 + clubReputation / 125)));
}

// ---------------------------------------------------------------- treinadores da IA

function newCoach(state: GameState, clubId: string, key: string): CareerState['coaches'][string] {
  const rng = createRng(deriveSeed(state.seed, `coach:${clubId}:${key}`));
  return { name: randomName(rng), since: currentDate(state) };
}

/** Todos os clubes da IA ficam com treinador; os que saíram do jogo desaparecem. */
export function fillCoaches(state: GameState): void {
  const { coaches, vacancies } = state.career;
  for (const id of Object.keys(coaches)) if (!state.clubs[id] || id === state.userClubId) delete coaches[id];
  for (const id of Object.keys(vacancies)) if (!state.clubs[id] || id === state.userClubId) delete vacancies[id];
  for (const id of Object.keys(state.clubs)) {
    if (id !== state.userClubId && !coaches[id] && !vacancies[id]) coaches[id] = newCoach(state, id, 'inicio');
  }
}

export const coachName = (state: GameState, clubId: string): string | null =>
  clubId === state.userClubId ? state.career.profile.name : (state.career.coaches[clubId]?.name ?? null);

/** Fim do mês: quem está muito abaixo do esperado pode despedir; quem está sem treinador contrata. */
export function coachMarketMonth(state: GameState, month: string): void {
  fillCoaches(state);
  const { coaches, vacancies } = state.career;
  const userDivision = state.clubs[state.userClubId]?.divisionId;
  const news: string[] = [];
  const local = (id: string) => state.clubs[id]?.divisionId === userDivision;

  for (const [id, since] of Object.entries(vacancies)) {
    // Um lugar fica aberto pelo menos até ao fecho do mês seguinte.
    if (since.slice(0, 7) >= month) continue;
    delete vacancies[id];
    coaches[id] = newCoach(state, id, month);
    if (local(id)) news.push(`${state.clubs[id]!.shortName} contrata ${coaches[id]!.name}`);
  }

  for (const comp of state.season.competitions) {
    if (comp.kind !== 'league') continue;
    const rows = standingsOf(state, comp);
    if (!rows.some((r) => r.played >= 6)) continue;
    const byReputation = [...comp.clubIds].sort(
      (a, b) => (state.clubs[b]?.reputation ?? 0) - (state.clubs[a]?.reputation ?? 0) || a.localeCompare(b),
    );
    const expected = new Map(byReputation.map((id, i) => [id, i]));
    rows.forEach((row, position) => {
      const id = row.clubId;
      const coach = coaches[id];
      if (!coach || !state.clubs[id] || id === state.userClubId) return;
      const below = position - (expected.get(id) ?? position);
      if (below < 4) return;
      const chance = Math.min(0.4, 0.06 + (below - 4) * 0.04);
      if (createRng(deriveSeed(state.seed, `sack:${id}:${month}`)).next() >= chance) return;
      delete coaches[id];
      vacancies[id] = currentDate(state);
      if (local(id)) news.push(`${state.clubs[id]!.shortName} despede ${coach.name}`);
    });
  }
  if (news.length > 0) {
    addMessage(state, 'league', news.length === 1 ? news[0]! : 'Mudanças nos bancos da liga', news.length > 1 ? { body: `${news.join('. ')}.` } : {});
  }
}

// ---------------------------------------------------------------- propostas ao jogador

/** Nível mais alto a que a reputação do treinador chega. */
export const reachLevel = (rep: number) => clamp(7 - Math.floor(rep / 14), 1, 7);

/** Tem licença para treinar neste clube? */
export const licensedFor = (state: GameState, clubId: string): boolean =>
  state.career.profile.licence >= requiredLicence(levelOfClub(state, clubId));

/**
 * Clubes interessados no treinador. "up": divisões acima (até onde a reputação
 * e a licença chegam, e nunca mais de dois níveis); "down": para quem está sem
 * clube, divisões do mesmo nível ou abaixo.
 */
export function managerOffers(state: GameState, dir: 'up' | 'down', count = 3, key = ''): Club[] {
  const level = levelOfClub(state, state.userClubId);
  const reach = reachLevel(state.career.profile.reputation);
  const [lo, hi] = dir === 'up' ? [Math.max(reach, level - 2, 1), level - 1] : [level, Math.min(7, level + 1)];
  const others = Object.values(state.clubs)
    .filter((c) => c.id !== state.userClubId)
    .sort((a, b) => a.reputation - b.reputation || a.id.localeCompare(b.id));
  const licensed = others.filter((c) => licensedFor(state, c.id));
  let candidates = licensed.filter((c) => {
    const l = levelOfClub(state, c.id);
    return l >= lo && l <= hi;
  });
  // Sem clube: há sempre quem queira um treinador (nem que seja de mais abaixo).
  if (candidates.length === 0 && dir === 'down') {
    const lowest = Math.max(...licensed.map((c) => levelOfClub(state, c.id)), 0);
    candidates = licensed.filter((c) => levelOfClub(state, c.id) === lowest);
  }
  if (candidates.length === 0) return [];
  const rng = createRng(deriveSeed(state.seed, `manager-offers:${dir}:${state.season.year}:${state.season.date}:${key}`));
  // Primeiro os clubes sem treinador; depois os mais modestos de cada nível.
  const vacant = candidates.filter((c) => state.career.vacancies[c.id]);
  const modest = candidates.slice(0, Math.max(count * 3, Math.ceil(candidates.length / 3)));
  const wanted = dir === 'up' ? (rng.next() < 0.5 ? 1 : 2) : count;
  const picked: Club[] = [];
  for (const source of [vacant, modest]) {
    const pool = source.filter((c) => !picked.includes(c));
    while (picked.length < wanted && pool.length > 0) picked.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]!);
  }
  return picked;
}

/** Proposta de um clube: salário, duração, objetivo e prazo. */
export function createOffer(state: GameState, club: Club, expires: string): JobOffer {
  const rng = createRng(deriveSeed(state.seed, `job:${club.id}:${currentDate(state)}`));
  const level = levelOfClub(state, club.id);
  return {
    clubId: club.id,
    wage: roundMoney(coachWage(level, club.reputation) * (0.9 + rng.next() * 0.25)),
    years: rng.int(1, 3),
    objective: objectiveFor(
      Object.values(state.clubs).filter((c) => c.divisionId === club.divisionId),
      state.divisions[club.divisionId]!,
      club.id,
    ),
    expires,
    negotiated: false,
  };
}

export const offerDeadline = (state: GameState) => addDays(currentDate(state), OFFER_DAYS);

/** Propostas fora de prazo ou de clubes que já não existem caem (menos para quem está sem clube). */
export function expireOffers(state: GameState, date: string): void {
  if (state.board.fired) return;
  state.board.offers = state.board.offers.filter((o) => o.expires >= date && state.clubs[o.clubId]);
}

/** Durante a época: um clube melhor, sem treinador, pode vir buscar quem está a fazer bom trabalho. */
export function offersDuringSeason(state: GameState, month: string): void {
  if (state.board.fired || state.board.offers.length > 0 || state.board.confidence < 60) return;
  const rng = createRng(deriveSeed(state.seed, `approach:${month}`));
  if (rng.next() >= 0.3) return;
  const level = levelOfClub(state, state.userClubId);
  const mine = state.clubs[state.userClubId]!.reputation;
  const reach = reachLevel(state.career.profile.reputation);
  const options = Object.keys(state.career.vacancies)
    .filter((id) => {
      const club = state.clubs[id];
      if (!club || !licensedFor(state, id)) return false;
      const l = levelOfClub(state, id);
      return (l === level && club.reputation > mine) || (l < level && l >= Math.max(reach, level - 2));
    })
    .sort();
  if (options.length === 0) return;
  const club = state.clubs[rng.pick(options)]!;
  const offer = createOffer(state, club, offerDeadline(state));
  state.board.offers = [offer];
  addMessage(state, 'career', `${club.name} quer contratar-te`, {
    body: `${state.divisions[club.divisionId]!.name}. Oferecem ${contractText(offer)}. Responde em Carreira nas próximas três semanas.`,
  });
}

export type NegotiationAsk = 'wage' | 'years';
export interface NegotiationAnswer {
  status: 'improved' | 'final' | 'withdrawn';
  message: string;
}

/** Pede mais salário ou mais tempo de contrato. Só uma vez por proposta. */
export function negotiateOffer(state: GameState, clubId: string, ask: NegotiationAsk): NegotiationAnswer {
  const offer = state.board.offers.find((o) => o.clubId === clubId);
  const club = state.clubs[clubId];
  if (!offer || !club) throw new Error('Este clube não te fez proposta.');
  if (offer.negotiated) throw new Error('Já negociaste com este clube. É pegar ou largar.');
  offer.negotiated = true;
  const roll = createRng(deriveSeed(state.seed, `negotiate:${clubId}:${currentDate(state)}:${ask}`)).next();
  const success = 0.5 + edge(state.career.profile, 'negotiation') * 0.03;
  if (roll < success) {
    if (ask === 'wage') offer.wage = roundMoney(offer.wage * 1.2);
    else offer.years = Math.min(5, offer.years + 1);
    return { status: 'improved', message: `${club.shortName} aceita: ${contractText(offer)}.` };
  }
  // Sem clube, ninguém retira a proposta: há sempre por onde recomeçar.
  if (roll > 0.92 && !state.board.fired) {
    state.board.offers = state.board.offers.filter((o) => o !== offer);
    return { status: 'withdrawn', message: `${club.shortName} não gostou do pedido e retirou a proposta.` };
  }
  return { status: 'final', message: `${club.shortName} não muda a proposta. É pegar ou largar.` };
}
