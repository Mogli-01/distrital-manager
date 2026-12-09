// Modo Carreira: criar jogo, jogar jornadas, lesões e castigos, fim de época.
// As funções que mudam o estado alteram o objeto recebido; a store faz uma cópia antes.

import type { Club, Division, Player } from '../../data/schemas';
import { overallFor } from '../overall';
import { buildFixtures } from './calendar';
import { createGenericClubs, createGenericDivision } from './generic';
import { computeStandings, type StandingRow } from './standings';
import { createRng, deriveSeed, hashString } from '../rng';
import { generateFreeAgents, generateSquad, generateYouth } from '../playerGenerator';
import { simulateMatch } from '../match/engine';
import { DEFAULT_TACTIC } from '../match/tactics';
import type { MatchInput, MatchOutput, TeamInput } from '../match/types';
import { SAVE_VERSION } from './save';
import { cleanSetPieces, teamSheet } from './lineupEdit';
import { OBJECTIVE_LABELS, objectiveFor, objectiveMet } from './objectives';
import { addMessage } from './inbox';
import { applyMatchMorale, updateDressingRoom } from './morale';
import { applyTrainingWeek, DEFAULT_TRAINING, EMPTY_TRAINING_LOG } from './training';
import {
  developPlayer,
  NEUTRAL_TRAINING,
  retireChance,
  trainingEffect,
  youthIntakeCount,
  type TrainingEffect,
} from './development';
import type { Position } from '../constants';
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
/** Plantel mínimo: abaixo disto chegam jogadores livres. */
export const MIN_SQUAD = 20;
/** Idade a partir da qual um júnior tem de subir ao plantel ou sair. */
export const JUNIOR_MAX_AGE = 19;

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
    setPieces: {},
    savedTactics: [],
    training: { ...DEFAULT_TRAINING },
    trainingLog: { ...EMPTY_TRAINING_LOG },
    juniors: {},
    dressing: { benchStreak: {}, lastTalk: {}, promises: {} },
    progress: {},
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
    inbox: [],
    nextMessageId: 1,
  };
  for (const club of world.clubs) {
    addPlayers(state, world.playersByClub[club.id] ?? []);
    state.tactics[club.id] = { ...DEFAULT_TACTIC };
  }
  startSeason(state, state.season.year);
  const club = state.clubs[userClubId]!;
  addMessage(state, 'board', `Bem-vindo ao ${club.name}, ${state.managerName}!`, {
    body: `A direção confia em ti para a época ${seasonLabel(state.season.year)}. Objetivo: ${OBJECTIVE_LABELS[state.season.objective].toLowerCase()}.`,
  });
  return state;
}

function addPlayers(state: GameState, players: readonly Player[]) {
  for (const p of players) {
    state.players[p.id] = structuredClone(p);
    state.status[p.id] = { injury: 0, suspension: 0, yellows: 0 };
  }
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
  const setPieces = clubId === state.userClubId ? { ...state.setPieces } : undefined;
  return { clubId, name: club.shortName, lineup, bench, tactic: { ...tactic }, autoSubs: true, setPieces };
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
        if (userClub) addMessage(state, 'assistant', `${p.name} chega aos ${status.yellows} amarelos e falha o próximo jogo.`);
      }
    } else if (e.type === 'red') {
      st.reds++;
      const ban = yellowed.has(p.id) ? 1 : redCardBan(deriveSeed(state.season.seed, `red-${key}`));
      status.suspension += ban;
      if (userClub) addMessage(state, 'assistant', `${p.name} foi expulso e está castigado ${ban} jogo${ban > 1 ? 's' : ''}.`);
    } else if (e.type === 'injury') {
      const rounds = injuryRounds(deriveSeed(state.season.seed, `inj-${key}`));
      status.injury = Math.max(status.injury, rounds);
      if (userClub) addMessage(state, 'assistant', `${p.name} lesionou-se e vai parar ${rounds} jornada${rounds > 1 ? 's' : ''}.`);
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
      if (s.injury === 0 && p.clubId === state.userClubId) addMessage(state, 'assistant', `${p.name} já está recuperado.`);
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

  const leaderBefore = standings(state, state.clubs[state.userClubId]!.divisionId)[0]?.clubId;
  serveStatuses(state, playing);
  for (const comp of state.season.competitions) {
    const mine = played.filter((m) => m.setup.divisionId === comp.divisionId);
    for (const m of mine) {
      applyMatch(state, comp, m);
      const { homeClubId, awayClubId } = m.setup.fixture;
      applyMatchMorale(state, homeClubId, awayClubId, m.output);
      if (homeClubId === state.userClubId || awayClubId === state.userClubId) updateDressingRoom(state, m.output);
    }
    if (mine.length > 0) comp.teamOfRound[String(state.season.nextRound)] = teamOfTheRound(state, mine.map((m) => m.output));
  }
  leagueNews(state, played, leaderBefore);

  recoverFitness(state);
  for (const inj of applyTrainingWeek(state)) {
    const p = state.players[inj.playerId]!;
    addMessage(state, 'assistant', `${p.name} lesionou-se no treino e vai parar ${inj.rounds} jornada${inj.rounds > 1 ? 's' : ''}.`, {
      body: state.training.intensity === 'high' ? 'O treino intenso aumenta o risco de lesões.' : undefined,
    });
  }
  boardReview(state);

  state.season.nextRound++;
  if (state.season.nextRound > totalRounds(state)) state.season.finished = true;
  return played;
}

/** Notícias da liga: a maior goleada da jornada (5+ golos de diferença) e mudanças de líder. */
function leagueNews(state: GameState, played: readonly PlayedMatch[], leaderBefore: string | undefined) {
  const userDiv = state.clubs[state.userClubId]!.divisionId;
  let biggest: PlayedMatch | undefined;
  const margin = (m: PlayedMatch) => Math.abs(m.output.homeGoals - m.output.awayGoals);
  for (const m of played) {
    if (m.setup.divisionId !== userDiv || margin(m) < 5) continue;
    if (!biggest || margin(m) > margin(biggest)) biggest = m;
  }
  if (biggest) {
    const home = state.clubs[biggest.setup.fixture.homeClubId]!.name;
    const away = state.clubs[biggest.setup.fixture.awayClubId]!.name;
    addMessage(state, 'league', `Goleada: ${home} ${biggest.output.homeGoals}-${biggest.output.awayGoals} ${away}`);
  }
  const leader = standings(state, userDiv)[0]?.clubId;
  if (leader && leaderBefore && leader !== leaderBefore && state.season.nextRound > 3) {
    addMessage(state, 'league', `${state.clubs[leader]!.name} passa para a liderança da ${state.divisions[userDiv]!.name}`);
  }
}

/** A meio da época a direção avalia a posição em relação ao objetivo. */
function boardReview(state: GameState) {
  const half = Math.ceil(totalRounds(state) / 2);
  if (state.season.nextRound !== half) return;
  const comp = competitionOf(state, state.userClubId);
  if (!comp) return;
  const division = state.divisions[comp.divisionId]!;
  const rows = standings(state, comp.divisionId);
  const position = rows.findIndex((r) => r.clubId === state.userClubId) + 1;
  const onTrack = objectiveMet(
    state.season.objective,
    position,
    rows.length,
    division,
    division.relegationSpots ?? DEFAULT_RELEGATION,
  );
  addMessage(state, 'board', onTrack ? 'Balanço da primeira volta: bom trabalho' : 'Balanço da primeira volta: é preciso melhorar', {
    body: `Estamos em ${position}.º lugar. Objetivo: ${OBJECTIVE_LABELS[state.season.objective].toLowerCase()}. ${
      onTrack ? 'Continua assim.' : 'A direção espera uma segunda volta melhor.'
    }`,
  });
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

// ---------------------------------------------------------------- evolução, reformas e formação

const ctxFor = (state: GameState, clubId: string, nextYear: number) => {
  const club = state.clubs[clubId]!;
  return {
    clubId,
    divisionLevel: state.divisions[club.divisionId]!.level,
    reputation: club.reputation,
    seasonEndYear: nextYear + 1,
  };
};

/** Evolução de todos os jogadores (antes de fazerem anos). Guarda a variação em `progress`. */
function developAll(state: GameState) {
  const rounds = totalRounds(state);
  const userTraining = trainingEffect(state.trainingLog);
  const effectFor = (clubId: string): TrainingEffect => (clubId === state.userClubId ? userTraining : NEUTRAL_TRAINING);
  state.progress = {};
  const year = state.season.year;
  for (const p of Object.values(state.players)) {
    const st = state.seasonStats[p.id];
    const apps = st && st.clubId === p.clubId ? st.apps : 0;
    const rating = st && st.apps > 0 ? st.ratingSum / st.apps : null;
    const rng = createRng(deriveSeed(state.seed, `dev-${year}-${p.id}`));
    state.progress[p.id] = developPlayer(p, { apps, rating, rounds }, effectFor(p.clubId), rng);
  }
  for (const p of Object.values(state.juniors)) {
    const rng = createRng(deriveSeed(state.seed, `dev-${year}-${p.id}`));
    state.progress[p.id] = developPlayer(p, { apps: 0, rating: null, rounds }, userTraining, rng);
  }
}

function removePlayer(state: GameState, id: string) {
  delete state.players[id];
  delete state.status[id];
}

/** Reformas (34-38 anos), feitas com a idade do fim da época. */
function retirements(state: GameState): string[] {
  const userRetired: string[] = [];
  for (const p of Object.values(state.players)) {
    const chance = retireChance(p.age);
    if (chance === 0) continue;
    if (createRng(deriveSeed(state.seed, `retire-${state.season.year}-${p.id}`)).next() >= chance) continue;
    if (p.clubId === state.userClubId) userRetired.push(`${p.name} (${p.age})`);
    removePlayer(state, p.id);
  }
  return userRetired;
}

const POSITION_NEEDS: readonly Position[] = ['GR', 'DC', 'MC', 'PL', 'DE', 'DD', 'MDC', 'EE', 'ED', 'DC', 'MC', 'PL'];

/** Plantel curto: chegam jogadores livres (com GR suficientes). */
function fillSquad(state: GameState, clubId: string, nextYear: number, min: number): string[] {
  const squad = clubPlayers(state, clubId);
  if (squad.length >= min) return [];
  const positions: Position[] = [];
  let gks = squad.filter((p) => p.position === 'GR').length;
  for (let i = 0; squad.length + positions.length < min; i++) {
    if (gks < 2) {
      positions.push('GR');
      gks++;
    } else positions.push(POSITION_NEEDS[i % POSITION_NEEDS.length]!);
  }
  const agents = generateFreeAgents(ctxFor(state, clubId, nextYear), positions, new Set(squad.map((p) => p.number)), state.seed);
  addPlayers(state, agents);
  return agents.map((p) => p.name);
}

/** Plantel grande demais: saem os mais fracos (mantendo pelo menos 3 GR). */
function trimSquad(state: GameState, clubId: string) {
  const all = clubPlayers(state, clubId).sort(
    (a, b) => overallFor(a.attributes, a.position) - overallFor(b.attributes, b.position) || a.id.localeCompare(b.id),
  );
  let size = all.length;
  let gks = all.filter((p) => p.position === 'GR').length;
  for (const p of all) {
    if (size <= MAX_SQUAD) break;
    if (p.position === 'GR') {
      if (gks <= 3) continue;
      gks--;
    }
    removePlayer(state, p.id);
    size--;
  }
}

function freeNumber(taken: ReadonlySet<number>, wanted: number): number {
  if (!taken.has(wanted)) return wanted;
  for (let n = 30; n <= 99; n++) if (!taken.has(n)) return n;
  return wanted;
}

/** Sobe um júnior ao plantel principal. */
export function promoteJunior(state: GameState, id: string): void {
  const p = state.juniors[id];
  if (!p) throw new Error('Este jogador não está nos juniores');
  if (clubPlayers(state, state.userClubId).length >= MAX_SQUAD) throw new Error(`O plantel já tem ${MAX_SQUAD} jogadores`);
  const taken = new Set(clubPlayers(state, state.userClubId).map((x) => x.number));
  delete state.juniors[id];
  addPlayers(state, [{ ...p, number: freeNumber(taken, p.number) }]);
}

/** Dispensa um júnior. */
export function releaseJunior(state: GameState, id: string): void {
  if (!state.juniors[id]) throw new Error('Este jogador não está nos juniores');
  delete state.juniors[id];
}

function ageAndYouth(state: GameState, nextYear: number) {
  for (const p of Object.values(state.players)) p.age++;
  for (const p of Object.values(state.juniors)) p.age++;
  for (const s of Object.values(state.status)) s.yellows = 0;

  // Juniores que passam da idade: sobem se houver lugar, senão saem.
  const moved: string[] = [];
  const left: string[] = [];
  for (const p of Object.values(state.juniors).sort((a, b) => b.potential - a.potential || a.id.localeCompare(b.id))) {
    if (p.age <= JUNIOR_MAX_AGE) continue;
    if (clubPlayers(state, state.userClubId).length < MAX_SQUAD) {
      promoteJunior(state, p.id);
      moved.push(p.name);
    } else {
      releaseJunior(state, p.id);
      left.push(p.name);
    }
  }
  if (moved.length > 0) addMessage(state, 'assistant', `Sobem dos juniores ao plantel: ${moved.join(', ')}.`);
  if (left.length > 0) addMessage(state, 'assistant', `Sem lugar no plantel, saem dos juniores: ${left.join(', ')}.`);

  for (const club of Object.values(state.clubs)) {
    const squad = clubPlayers(state, club.id);
    const isUser = club.id === state.userClubId;
    const count = youthIntakeCount(club.reputation, hashString(`${club.id}:${nextYear}`));
    const taken = new Set([...squad, ...(isUser ? Object.values(state.juniors) : [])].map((p) => p.number));
    const youth = generateYouth(ctxFor(state, club.id, nextYear), count, taken, state.seed);
    if (isUser) {
      for (const p of youth) state.juniors[p.id] = p;
      const best = [...youth].sort((a, b) => b.potential - a.potential)[0];
      addMessage(state, 'assistant', `Chegam ${youth.length} jovens aos juniores`, {
        body: `${youth.map((p) => p.name).join(', ')}.${best ? ` O mais promissor parece ser ${best.name}.` : ''} Podes subi-los ao plantel no separador Plantel.`,
      });
    } else {
      addPlayers(state, youth);
      trimSquad(state, club.id);
    }
    const signed = fillSquad(state, club.id, nextYear, isUser ? 18 : MIN_SQUAD);
    if (isUser && signed.length > 0) {
      addMessage(state, 'board', `A direção contratou ${signed.length} jogador${signed.length > 1 ? 'es' : ''} livre${signed.length > 1 ? 's' : ''}`, {
        body: `O plantel estava curto. Chegam: ${signed.join(', ')}.`,
      });
    }
  }
}

/** Resumo do adjunto sobre a evolução do plantel. */
function developmentReport(state: GameState) {
  const mine = Object.entries(state.progress)
    .map(([id, d]) => ({ p: state.players[id] ?? state.juniors[id], d }))
    .filter((x): x is { p: Player; d: number } => !!x.p && x.p.clubId === state.userClubId && x.d !== 0);
  const up = mine.filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 4);
  const down = mine.filter((x) => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 4);
  if (up.length === 0 && down.length === 0) return;
  const fmt = (xs: typeof up) => xs.map((x) => `${x.p.name} (${x.d > 0 ? '+' : ''}${x.d})`).join(', ');
  const lines = [];
  if (up.length > 0) lines.push(`Evoluíram: ${fmt(up)}.`);
  if (down.length > 0) lines.push(`Perderam qualidade: ${fmt(down)}.`);
  addMessage(state, 'assistant', 'Relatório de evolução da época', { body: lines.join(' ') });
}

/**
 * Fecha a época: subidas e descidas, envelhecimento, formação e nova época.
 * Devolve o resumo da época que acabou.
 */
export function startNextSeason(state: GameState): SeasonSummary {
  if (!state.season.finished) throw new Error('A época ainda não acabou');
  const summary = summarize(state);
  state.history.push(summary);
  addMessage(state, 'board', summary.user.objectiveMet ? 'Objetivo cumprido!' : 'Objetivo falhado', {
    body: summary.user.objectiveMet
      ? `A direção está satisfeita com o ${summary.user.position}.º lugar.`
      : `A direção está desiludida: o ${summary.user.position}.º lugar não chega.`,
  });
  for (const d of summary.divisions) {
    const champion = d.table[0];
    if (champion) addMessage(state, 'league', `${champion.name} é campeão da ${d.name}`);
  }
  const scorer = summary.topScorers[0];
  if (scorer) addMessage(state, 'league', `Melhor marcador: ${scorer.name} (${scorer.clubName}), ${scorer.goals} golos`);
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
      addMessage(state, 'league', up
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

  // 3. Jogadores: evolução, reformas, um ano mais velhos e jovens da formação.
  developAll(state);
  developmentReport(state);
  const retired = retirements(state);
  if (retired.length > 0) addMessage(state, 'assistant', `Retiram-se do futebol: ${retired.join(', ')}.`);
  ageAndYouth(state, nextYear);

  // 4. O onze escolhido perde quem saiu do clube.
  if (state.userLineup) {
    const stays = (id: string | null) => !!id && state.players[id]?.clubId === state.userClubId;
    state.userLineup.slots = state.userLineup.slots.map((id) => (stays(id) ? id : null));
    state.userLineup.bench = state.userLineup.bench.filter(stays);
  }
  state.setPieces = cleanSetPieces(state, state.setPieces);
  state.trainingLog = { ...EMPTY_TRAINING_LOG };
  state.dressing = { benchStreak: {}, lastTalk: {}, promises: {} };

  // 5. Nova época.
  startSeason(state, nextYear);
  addMessage(state, 'board', `Começa a época ${seasonLabel(nextYear)}`, {
    body: `Objetivo da direção: ${OBJECTIVE_LABELS[state.season.objective].toLowerCase()}.`,
  });
  return summary;
}
