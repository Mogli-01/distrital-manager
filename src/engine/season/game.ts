// Modo Carreira: criar jogo, jogar jornadas, lesões e castigos, fim de época.
// As funções que mudam o estado alteram o objeto recebido; a store faz uma cópia antes.

import type { Club, Division, Player } from '../../data/schemas';
import { overallFor } from '../overall';
import { buildFixtures } from './calendar';
import { createGenericClubs, createGenericDivision } from './generic';
import { computeStandings, type StandingRow } from './standings';
import { createRng, deriveSeed, hashString } from '../rng';
import { generateSquad, generateYouth } from '../playerGenerator';
import { simulateMatch } from '../match/engine';
import { DEFAULT_TACTIC } from '../match/tactics';
import type { MatchInput, MatchOutput, TeamInput } from '../match/types';
import { SAVE_VERSION } from './save';
import { teamSheet } from './lineupEdit';
import { OBJECTIVE_LABELS, objectiveFor, objectiveMet } from './objectives';
import type {
  CompetitionState,
  DivisionSummary,
  FixtureSetup,
  GameState,
  PlayerSeasonStats,
  PlayerStatus,
  SeasonSummary,
} from './types';

export const DEFAULT_RELEGATION = 2;
export const YELLOWS_FOR_BAN = 5;
export const MAX_SQUAD = 30;
/** Condição física recuperada por semana (jornada). */
export const WEEKLY_RECOVERY = 25;
const MAX_NEWS = 40;

export interface NewGameWorld {
  season: string;
  division: Division;
  clubs: Club[];
  playersByClub: Record<string, Player[]>;
}

export interface NewGameOptions {
  world: NewGameWorld;
  userClubId: string;
  managerName: string;
  seed: number;
}

// ---------------------------------------------------------------- criação

export function newGame({ world, userClubId, managerName, seed }: NewGameOptions): GameState {
  if (!world.clubs.some((c) => c.id === userClubId)) throw new Error(`Clube ${userClubId} não existe`);
  const state: GameState = {
    version: SAVE_VERSION,
    seed: seed >>> 0,
    managerName: managerName.trim() || 'Treinador',
    userClubId,
    divisions: { [world.division.id]: structuredClone(world.division) },
    clubs: Object.fromEntries(world.clubs.map((c) => [c.id, structuredClone(c)])),
    players: {},
    status: {},
    tactics: {},
    userLineup: null,
    season: {
      year: Number(world.season.slice(0, 4)),
      seed: 0,
      competitions: [],
      nextRound: 1,
      finished: false,
      objective: 'topHalf',
    },
    seasonStats: {},
    history: [],
    news: [],
  };
  for (const club of world.clubs) {
    addPlayers(state, world.playersByClub[club.id] ?? []);
    state.tactics[club.id] = { ...DEFAULT_TACTIC };
  }
  startSeason(state, state.season.year);
  addNews(state, `${state.managerName} é o novo treinador do ${state.clubs[userClubId]!.name}.`);
  addNews(state, `Objetivo da direção: ${OBJECTIVE_LABELS[state.season.objective].toLowerCase()}.`);
  return state;
}

function addPlayers(state: GameState, players: readonly Player[]) {
  for (const p of players) {
    state.players[p.id] = structuredClone(p);
    state.status[p.id] = { injury: 0, suspension: 0, yellows: 0 };
  }
}

function addNews(state: GameState, text: string) {
  state.news.unshift(text);
  if (state.news.length > MAX_NEWS) state.news.length = MAX_NEWS;
}

function startSeason(state: GameState, year: number) {
  const seed = deriveSeed(state.seed, `season-${year}`);
  const competitions: CompetitionState[] = [];
  for (const division of Object.values(state.divisions)) {
    const clubIds = Object.values(state.clubs)
      .filter((c) => c.divisionId === division.id)
      .map((c) => c.id)
      // Ordem baralhada pela seed, para o calendário mudar de época para época.
      .sort((a, b) => hashString(`${seed}:${a}`) - hashString(`${seed}:${b}`));
    if (clubIds.length < 2) continue;
    competitions.push({
      divisionId: division.id,
      clubIds,
      fixtures: buildFixtures(division.id, year, clubIds),
      results: {},
      teamOfRound: {},
    });
  }
  const userClub = state.clubs[state.userClubId]!;
  const objective = objectiveFor(
    Object.values(state.clubs).filter((c) => c.divisionId === userClub.divisionId),
    state.divisions[userClub.divisionId]!,
    userClub.id,
  );
  state.season = { year, seed, competitions, nextRound: 1, finished: false, objective };
  state.seasonStats = {};
}

// ---------------------------------------------------------------- consultas

export const seasonLabel = (year: number) => `${year}/${String((year + 1) % 100).padStart(2, '0')}`;

export function clubPlayers(state: GameState, clubId: string): Player[] {
  return Object.values(state.players).filter((p) => p.clubId === clubId);
}

export function isAvailable(state: GameState, playerId: string): boolean {
  const s = state.status[playerId];
  return !s || (s.injury === 0 && s.suspension === 0);
}

export function competitionOf(state: GameState, clubId: string): CompetitionState | undefined {
  return state.season.competitions.find((c) => c.clubIds.includes(clubId));
}

export function totalRounds(state: GameState): number {
  return Math.max(0, ...state.season.competitions.map((c) => Math.max(0, ...c.fixtures.map((f) => f.round))));
}

export function standings(state: GameState, divisionId: string): StandingRow[] {
  const comp = state.season.competitions.find((c) => c.divisionId === divisionId);
  if (!comp) return [];
  const names = Object.fromEntries(comp.clubIds.map((id) => [id, state.clubs[id]?.name ?? id]));
  return computeStandings(comp.clubIds, comp.fixtures, comp.results, names);
}

/** Jogos da próxima jornada, com a seed de cada um. */
export function nextRoundFixtures(state: GameState): FixtureSetup[] {
  const round = state.season.nextRound;
  return state.season.competitions.flatMap((comp) =>
    comp.fixtures
      .filter((f) => f.round === round)
      .map((fixture) => ({ fixture, divisionId: comp.divisionId, seed: deriveSeed(state.season.seed, fixture.id) })),
  );
}

/** O jogo do clube do jogador na próxima jornada (se houver). */
export function userFixture(state: GameState): FixtureSetup | undefined {
  return nextRoundFixtures(state).find(
    (s) => s.fixture.homeClubId === state.userClubId || s.fixture.awayClubId === state.userClubId,
  );
}

/** Equipa para um jogo: o onze escolhido (ou o melhor disponível), com a tática do clube. */
export function teamInput(state: GameState, clubId: string): TeamInput {
  const club = state.clubs[clubId]!;
  const tactic = state.tactics[clubId] ?? DEFAULT_TACTIC;
  const { lineup, bench } = teamSheet(state, clubId);
  return { clubId, name: club.shortName, lineup, bench, tactic: { ...tactic }, autoSubs: true };
}

export function buildMatchInput(state: GameState, setup: FixtureSetup): MatchInput {
  return {
    home: teamInput(state, setup.fixture.homeClubId),
    away: teamInput(state, setup.fixture.awayClubId),
  };
}

// ---------------------------------------------------------------- jornada

export interface PlayedMatch {
  setup: FixtureSetup;
  output: MatchOutput;
}

const ensureStats = (state: GameState, p: Player): PlayerSeasonStats =>
  (state.seasonStats[p.id] ??= { clubId: p.clubId, apps: 0, goals: 0, assists: 0, yellows: 0, reds: 0, ratingSum: 0 });

function injuryRounds(seed: number): number {
  return createRng(seed).weighted([
    { value: 1, weight: 40 },
    { value: 2, weight: 25 },
    { value: 3, weight: 12 },
    { value: 4, weight: 8 },
    { value: 6, weight: 9 },
    { value: 8, weight: 6 },
  ]);
}

function redCardBan(seed: number): number {
  return createRng(seed).weighted([
    { value: 1, weight: 60 },
    { value: 2, weight: 30 },
    { value: 3, weight: 10 },
  ]);
}

function applyMatch(state: GameState, comp: CompetitionState, played: PlayedMatch) {
  const { fixture } = played.setup;
  const out = played.output;
  comp.results[fixture.id] = { homeGoals: out.homeGoals, awayGoals: out.awayGoals };

  for (const [id, fitness] of Object.entries(out.fitness ?? {})) {
    const p = state.players[id];
    if (p) p.fitness = fitness;
  }
  for (const [id, rating] of Object.entries(out.ratings)) {
    const p = state.players[id];
    if (!p) continue;
    const st = ensureStats(state, p);
    st.apps++;
    st.ratingSum += rating;
  }

  const yellowed = new Set<string>();
  for (const e of out.events) {
    const p = e.playerId ? state.players[e.playerId] : undefined;
    if (!p) continue;
    const st = ensureStats(state, p);
    const status: PlayerStatus = (state.status[p.id] ??= { injury: 0, suspension: 0, yellows: 0 });
    const userClub = p.clubId === state.userClubId;
    const key = `${fixture.id}-${p.id}`;

    if (e.type === 'goal') {
      st.goals++;
      const assister = e.secondPlayerId ? state.players[e.secondPlayerId] : undefined;
      if (assister) ensureStats(state, assister).assists++;
    } else if (e.type === 'yellow') {
      st.yellows++;
      status.yellows++;
      yellowed.add(p.id);
      if (status.yellows % YELLOWS_FOR_BAN === 0) {
        status.suspension += 1;
        if (userClub) addNews(state, `${p.name} chega aos ${status.yellows} amarelos e falha o próximo jogo.`);
      }
    } else if (e.type === 'red') {
      st.reds++;
      const ban = yellowed.has(p.id) ? 1 : redCardBan(deriveSeed(state.season.seed, `red-${key}`));
      status.suspension += ban;
      if (userClub) addNews(state, `${p.name} foi expulso e está castigado ${ban} jogo${ban > 1 ? 's' : ''}.`);
    } else if (e.type === 'injury') {
      const rounds = injuryRounds(deriveSeed(state.season.seed, `inj-${key}`));
      status.injury = Math.max(status.injury, rounds);
      if (userClub) addNews(state, `${p.name} lesionou-se e vai parar ${rounds} jornada${rounds > 1 ? 's' : ''}.`);
    }
  }
}

function teamOfTheRound(state: GameState, outputs: readonly MatchOutput[]): string[] {
  const rated = outputs
    .flatMap((o) => Object.entries(o.ratings))
    .filter(([id]) => state.players[id])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const groups: Record<string, number> = { gk: 1, def: 4, mid: 4, att: 2 };
  const groupOf = (p: Player) =>
    p.position === 'GR' ? 'gk'
      : ['DC', 'DE', 'DD'].includes(p.position) ? 'def'
        : ['EE', 'ED', 'PL'].includes(p.position) ? 'att'
          : 'mid';
  const team: string[] = [];
  for (const [id] of rated) {
    const g = groupOf(state.players[id]!);
    if (groups[g]! > 0) {
      groups[g]!--;
      team.push(id);
    }
  }
  return team;
}

/** Uma semana de descanso: todos recuperam condição física. */
function recoverFitness(state: GameState) {
  for (const p of Object.values(state.players)) p.fitness = Math.min(100, p.fitness + WEEKLY_RECOVERY);
}

/** Cumpre um jogo de castigo / uma jornada de lesão para os jogadores destes clubes. */
function serveStatuses(state: GameState, clubIds: ReadonlySet<string>) {
  for (const p of Object.values(state.players)) {
    if (!clubIds.has(p.clubId)) continue;
    const s = state.status[p.id];
    if (!s) continue;
    if (s.suspension > 0) s.suspension--;
    if (s.injury > 0) {
      s.injury--;
      if (s.injury === 0 && p.clubId === state.userClubId) addNews(state, `${p.name} já está recuperado.`);
    }
  }
}

/**
 * Joga a próxima jornada em todas as divisões. O jogo do clube do jogador usa
 * `userOutput` se vier (jogo ao vivo); senão é simulado como os outros.
 */
export function playRound(state: GameState, userOutput?: MatchOutput): PlayedMatch[] {
  if (state.season.finished) throw new Error('A época já acabou');
  const setups = nextRoundFixtures(state);
  const playing = new Set(setups.flatMap((s) => [s.fixture.homeClubId, s.fixture.awayClubId]));

  // As escalações escolhem-se antes de cumprir castigos e lesões desta jornada.
  const played: PlayedMatch[] = setups.map((setup) => {
    const isUser = setup.fixture.homeClubId === state.userClubId || setup.fixture.awayClubId === state.userClubId;
    const output = isUser && userOutput ? userOutput : simulateMatch(buildMatchInput(state, setup), setup.seed);
    return { setup, output };
  });

  serveStatuses(state, playing);
  for (const comp of state.season.competitions) {
    const mine = played.filter((m) => m.setup.divisionId === comp.divisionId);
    for (const m of mine) applyMatch(state, comp, m);
    if (mine.length > 0) comp.teamOfRound[String(state.season.nextRound)] = teamOfTheRound(state, mine.map((m) => m.output));
  }

  recoverFitness(state);

  state.season.nextRound++;
  if (state.season.nextRound > totalRounds(state)) state.season.finished = true;
  return played;
}

/** Joga as jornadas que faltam (simulação rápida). */
export function playRestOfSeason(state: GameState): void {
  while (!state.season.finished) playRound(state);
}

// ---------------------------------------------------------------- fim de época

function summarize(state: GameState): SeasonSummary {
  const divisions: DivisionSummary[] = state.season.competitions.map((comp) => {
    const division = state.divisions[comp.divisionId]!;
    const rows = standings(state, comp.divisionId);
    const relegation = division.relegationSpots ?? DEFAULT_RELEGATION;
    return {
      divisionId: division.id,
      name: division.name,
      table: rows.map((r) => ({
        clubId: r.clubId,
        name: state.clubs[r.clubId]?.name ?? r.clubId,
        played: r.played, won: r.won, drawn: r.drawn, lost: r.lost,
        goalsFor: r.goalsFor, goalsAgainst: r.goalsAgainst, points: r.points,
      })),
      promoted: rows.slice(0, division.promotionSpots).map((r) => r.clubId),
      relegated: relegation > 0 ? rows.slice(-relegation).map((r) => r.clubId) : [],
    };
  });

  const topScorers = Object.entries(state.seasonStats)
    .filter(([, s]) => s.goals > 0)
    .sort((a, b) => b[1].goals - a[1].goals || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([id, s]) => ({
      playerId: id,
      name: state.players[id]?.name ?? id,
      clubName: state.clubs[s.clubId]?.name ?? s.clubId,
      goals: s.goals,
    }));

  const userDiv = divisions.find((d) => d.table.some((r) => r.clubId === state.userClubId))!;
  const userDivision = state.divisions[userDiv.divisionId]!;
  const position = userDiv.table.findIndex((r) => r.clubId === state.userClubId) + 1;
  const met = objectiveMet(
    state.season.objective,
    position,
    userDiv.table.length,
    userDivision,
    userDivision.relegationSpots ?? DEFAULT_RELEGATION,
  );
  return {
    year: state.season.year,
    divisions,
    topScorers,
    user: {
      clubId: state.userClubId,
      divisionName: userDiv.name,
      position,
      objective: state.season.objective,
      objectiveMet: met,
    },
  };
}

function removeClub(state: GameState, clubId: string) {
  delete state.clubs[clubId];
  delete state.tactics[clubId];
  for (const p of Object.values(state.players)) {
    if (p.clubId === clubId) {
      delete state.players[p.id];
      delete state.status[p.id];
    }
  }
}

function addGenericClubs(state: GameState, division: Division, count: number, year: number) {
  const clubs = createGenericClubs(
    division,
    count,
    year,
    new Set(Object.keys(state.clubs)),
    new Set(Object.values(state.clubs).map((c) => c.town)),
    state.seed,
  );
  for (const club of clubs) {
    state.clubs[club.id] = club;
    state.tactics[club.id] = { ...DEFAULT_TACTIC };
    addPlayers(state, generateSquad({ clubId: club.id, divisionLevel: division.level, reputation: club.reputation, seasonEndYear: year + 1 }));
  }
}

/** Divisão destino de uma subida/descida; cria-a se for o clube do jogador e ainda não existir. */
function targetDivision(state: GameState, from: Division, up: boolean, clubId: string): string | null {
  const id = up ? from.divisionAbove : from.divisionBelow;
  if (id && state.divisions[id]) return id;
  if (clubId !== state.userClubId) return null; // sai do jogo
  if (up && from.level <= 1) return null;
  const created = createGenericDivision(from, up);
  state.divisions[created.id] = created;
  // Liga as duas divisões nos dois sentidos.
  if (up) from.divisionAbove = created.id;
  else from.divisionBelow = created.id;
  return created.id;
}

function ageAndYouth(state: GameState, nextYear: number) {
  for (const p of Object.values(state.players)) p.age++;
  for (const s of Object.values(state.status)) s.yellows = 0;

  for (const club of Object.values(state.clubs)) {
    const division = state.divisions[club.divisionId]!;
    const squad = clubPlayers(state, club.id);
    const count = 2 + (hashString(`${club.id}:${nextYear}`) % 2);
    const youth = generateYouth(
      { clubId: club.id, divisionLevel: division.level, reputation: club.reputation, seasonEndYear: nextYear + 1 },
      count,
      new Set(squad.map((p) => p.number)),
      state.seed,
    );
    addPlayers(state, youth);
    if (club.id === state.userClubId) {
      addNews(state, `Sobem da formação ${youth.length} jovens: ${youth.map((p) => p.name).join(', ')}.`);
    }

    // Plantel grande demais: saem os mais fracos (mantendo pelo menos 3 GR).
    const all = clubPlayers(state, club.id).sort(
      (a, b) => overallFor(a.attributes, a.position) - overallFor(b.attributes, b.position),
    );
    let size = all.length;
    let gks = all.filter((p) => p.position === 'GR').length;
    for (const p of all) {
      if (size <= MAX_SQUAD) break;
      if (p.position === 'GR') {
        if (gks <= 3) continue;
        gks--;
      }
      delete state.players[p.id];
      delete state.status[p.id];
      size--;
    }
  }
}


/**
 * Fecha a época: subidas e descidas, envelhecimento, formação e nova época.
 * Devolve o resumo da época que acabou.
 */
export function startNextSeason(state: GameState): SeasonSummary {
  if (!state.season.finished) throw new Error('A época ainda não acabou');
  const summary = summarize(state);
  state.history.push(summary);
  addNews(state, summary.user.objectiveMet
    ? `A direção está satisfeita: objetivo cumprido (${summary.user.position}.º lugar).`
    : `A direção está desiludida: o objetivo não foi cumprido (${summary.user.position}.º lugar).`);
  const year = state.season.year;
  const nextYear = year + 1;

  // 1. Mudanças de divisão.
  const moves = new Map<string, string | null>();
  for (const d of summary.divisions) {
    const division = state.divisions[d.divisionId]!;
    for (const id of d.promoted) moves.set(id, targetDivision(state, division, true, id));
    for (const id of d.relegated) moves.set(id, targetDivision(state, division, false, id));
  }
  for (const [clubId, target] of moves) {
    const club = state.clubs[clubId]!;
    const fromName = state.divisions[club.divisionId]!.name;
    if (target === null) {
      removeClub(state, clubId);
      continue;
    }
    const up = state.divisions[target]!.level < state.divisions[club.divisionId]!.level;
    club.divisionId = target;
    if (clubId === state.userClubId) {
      addNews(state, up
        ? `SUBIDA! O ${club.name} sobe da ${fromName} à ${state.divisions[target]!.name}!`
        : `O ${club.name} desce da ${fromName} à ${state.divisions[target]!.name}.`);
    }
  }

  // 2. Cada divisão fica com o número certo de equipas.
  for (const division of Object.values(state.divisions)) {
    const clubs = Object.values(state.clubs).filter((c) => c.divisionId === division.id);
    if (clubs.length < division.teamCount) {
      addGenericClubs(state, division, division.teamCount - clubs.length, nextYear);
    } else if (clubs.length > division.teamCount) {
      const extra = clubs
        .filter((c) => c.id !== state.userClubId)
        .sort((a, b) => a.reputation - b.reputation || a.id.localeCompare(b.id))
        .slice(0, clubs.length - division.teamCount);
      for (const c of extra) removeClub(state, c.id);
    }
  }

  // 3. Jogadores: um ano mais velhos e jovens da formação.
  ageAndYouth(state, nextYear);

  // 4. O onze escolhido perde quem saiu do clube.
  if (state.userLineup) {
    const stays = (id: string | null) => !!id && state.players[id]?.clubId === state.userClubId;
    state.userLineup.slots = state.userLineup.slots.map((id) => (stays(id) ? id : null));
    state.userLineup.bench = state.userLineup.bench.filter(stays);
  }

  // 5. Nova época.
  startSeason(state, nextYear);
  addNews(state, `Começa a época ${seasonLabel(nextYear)}. Objetivo da direção: ${OBJECTIVE_LABELS[state.season.objective].toLowerCase()}.`);
  return summary;
}
