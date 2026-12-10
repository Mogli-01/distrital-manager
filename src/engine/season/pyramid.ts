// Pirâmide: ligações entre divisões, séries, zona do jogador e força dos clubes.

import type { Club, Division } from '../../data/schemas';
import { levelBase } from '../attributes';
import { DEFAULT_TACTIC } from '../match/tactics';
import { overallFor } from '../overall';
import { generateSquad } from '../playerGenerator';
import type { GameState } from './types';

export const DEFAULT_RELEGATION = 2;

/** Divisão de topo de uma associação (a de nível mais alto). */
export function topDivisionOf(state: GameState, association: string): Division | undefined {
  let best: Division | undefined;
  for (const d of Object.values(state.divisions)) {
    if (d.association !== association) continue;
    if (!best || d.level < best.level) best = d;
  }
  return best;
}

/** Para onde desce um clube desta divisão. */
export function divisionBelowFor(state: GameState, division: Division, club: Club): string | null {
  if (division.relegateToAssociation) {
    const top = topDivisionOf(state, club.association);
    if (top && top.id !== division.id) return top.id;
  }
  return division.divisionBelow && state.divisions[division.divisionBelow] ? division.divisionBelow : null;
}

/** Divisões cujos clubes sobem para esta. */
export function divisionsBelow(state: GameState, division: Division): Division[] {
  return Object.values(state.divisions).filter((d) => d.divisionAbove === division.id && d.id !== division.id);
}

/**
 * Zona do jogador: a sua divisão, a de cima e a de baixo (a da sua associação).
 * Só aqui os jogos são simulados lance a lance.
 */
export function detailedDivisions(state: GameState): Set<string> {
  const club = state.clubs[state.userClubId];
  const set = new Set<string>();
  if (!club) return set;
  const division = state.divisions[club.divisionId];
  if (!division) return set;
  set.add(division.id);
  if (division.divisionAbove && state.divisions[division.divisionAbove]) set.add(division.divisionAbove);
  const below = divisionBelowFor(state, division, club);
  if (below) set.add(below);
  return set;
}

/**
 * Série simulada lance a lance? Na divisão do jogador, todas as séries; nas
 * vizinhas, só a série com clubes da associação do jogador (para onde iria).
 */
export function detailedSeries(state: GameState, divisionId: string, clubIds: readonly string[], seriesCount: number): boolean {
  const user = state.clubs[state.userClubId];
  if (!user) return false;
  if (user.divisionId === divisionId || seriesCount <= 1) return detailedDivisions(state).has(divisionId);
  if (!detailedDivisions(state).has(divisionId)) return false;
  return clubIds.some((id) => state.clubs[id]?.association === user.association);
}

/** Divide os clubes em séries por geografia (ordem das associações, de norte para sul). */
export function splitSeries(state: GameState, division: Division, clubIds: readonly string[]): string[][] {
  const n = Math.max(1, division.series);
  if (n === 1) return [[...clubIds]];
  const order = new Map(state.associations.map((a) => [a.name, a.order]));
  const sorted = [...clubIds].sort((a, b) => {
    const ca = state.clubs[a]!;
    const cb = state.clubs[b]!;
    return (order.get(ca.association) ?? 999) - (order.get(cb.association) ?? 999) || a.localeCompare(b);
  });
  const series: string[][] = Array.from({ length: n }, () => []);
  const size = Math.ceil(sorted.length / n);
  sorted.forEach((id, i) => series[Math.min(n - 1, Math.floor(i / size))]!.push(id));
  return series.filter((s) => s.length > 0);
}

export const SERIES_LETTERS = 'ABCDEFGHIJKLMNOP';

export const hasSquad = (state: GameState, clubId: string) =>
  Object.values(state.players).some((p) => p.clubId === clubId);

/** Gera o plantel de um clube que ainda não o tem (clubes longe do jogador não precisam). */
export function ensureSquad(state: GameState, clubId: string, clubsWithSquad?: Set<string>): void {
  const has = clubsWithSquad ? clubsWithSquad.has(clubId) : hasSquad(state, clubId);
  if (has) return;
  const club = state.clubs[clubId];
  if (!club) return;
  const division = state.divisions[club.divisionId];
  const players = generateSquad({
    clubId,
    divisionLevel: division?.level ?? 5,
    reputation: club.reputation,
    seasonEndYear: state.season.year + 1,
  });
  for (const p of players) {
    // Ids únicos mesmo que um clube genérico antigo tenha tido o mesmo id.
    const id = state.players[p.id] ? `${p.id}-${state.season.year}` : p.id;
    state.players[id] = { ...p, id };
    state.status[id] = { injury: 0, suspension: 0, yellows: 0 };
  }
  state.tactics[clubId] ??= { ...DEFAULT_TACTIC };
  clubsWithSquad?.add(clubId);
}

/**
 * Liberta memória: os clubes que saíram da zona do jogador e não têm nenhum
 * jogador real perdem o plantel gerado (é gerado outra vez se voltarem).
 */
export function pruneSquads(state: GameState, keep: ReadonlySet<string>): void {
  const real = new Set<string>();
  for (const p of Object.values(state.players)) if (p.origin === 'real') real.add(p.clubId);
  for (const p of Object.values(state.players)) {
    if (keep.has(p.clubId) || real.has(p.clubId) || p.clubId === state.userClubId) continue;
    delete state.players[p.id];
    delete state.status[p.id];
    delete state.seasonStats[p.id];
  }
}

/** Clubes que já têm jogadores. */
export function clubsWithSquads(state: GameState): Set<string> {
  return new Set(Object.values(state.players).map((p) => p.clubId));
}

/**
 * Força de um clube na escala do geral (~20-80): média dos 11 melhores, ou
 * uma estimativa pela divisão e reputação para quem ainda não tem plantel.
 */
export function clubStrength(state: GameState, clubId: string, squads?: Map<string, number[]>): number {
  const overalls = squads?.get(clubId);
  if (overalls && overalls.length >= 11) {
    let sum = 0;
    for (let i = 0; i < 11; i++) sum += overalls[i]!;
    return sum / 11;
  }
  const club = state.clubs[clubId];
  const level = club ? (state.divisions[club.divisionId]?.level ?? 5) : 5;
  // Calibrado com os plantéis gerados (média dos 11 melhores).
  return 5 * levelBase(level) + 10 + ((club?.reputation ?? 50) - 50) / 6;
}

/** Gerais (por ordem decrescente) dos jogadores disponíveis de cada clube. */
export function squadOveralls(state: GameState): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const p of Object.values(state.players)) {
    const s = state.status[p.id];
    if (s && (s.injury > 0 || s.suspension > 0)) continue;
    let list = map.get(p.clubId);
    if (!list) map.set(p.clubId, (list = []));
    list.push(overallFor(p.attributes, p.position));
  }
  for (const list of map.values()) list.sort((a, b) => b - a);
  return map;
}
