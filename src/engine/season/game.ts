// Modo Carreira: criar jogo, dias de jogo (ligas, fases de subida e taças),
// lesões e castigos, fim de época com subidas e descidas em toda a pirâmide.
// As funções que mudam o estado alteram o objeto recebido; a store faz uma cópia antes.

import type { Association, Club, Cup, Division, Player } from '../../data/schemas';
import type { JuniorTeams } from '../../data/juniors';
import { overallFor } from '../overall';
import { weekdayOf, daysBetween } from './calendar';
import { createGenericClubs, createGenericDivision } from './generic';
import type { StandingRow } from './standings';
import { createRng, deriveSeed, hashString } from '../rng';
import { generateFreeAgents, generateYouth } from '../playerGenerator';
import { simulateMatch } from '../match/engine';
import { quickMatch } from '../match/quick';
import { DEFAULT_TACTIC } from '../match/tactics';
import type { MatchInput, MatchOutput, TeamInput } from '../match/types';
import { SAVE_VERSION } from './save';
import { cleanSetPieces, squadIndex, teamSheet, type SquadIndex } from './lineupEdit';
import { OBJECTIVE_LABELS, objectiveFor, objectiveMet } from './objectives';
import { recordArrival, recordGraduate, recordSeason, seasonAwards } from './clubHistory';
import { emptyFans } from './fans';
import { userMatchAftermath } from './immersion';
import { emptyPress } from './press';
import { addMessage, currentDate } from './inbox';
import { boardAfterMatch, boardMonth, boardSeasonEnd, emptyBoard, fire, seasonOffers, takeJob, unemployedOffers } from './board';
import {
  careerMonth,
  careerNewSeason,
  careerSeasonEnd,
  contractEnds,
  emptyCareer,
  openSpell,
  rebuildCareer,
  resetStaff,
  tickCourse,
} from './career';
import { coachMarketMonth, expireOffers, offersDuringSeason } from './coachMarket';
import { changeReputation, edge, record, type CoachInput } from './coachProfile';
import { extraRecovery, growthFactor } from './staff';
import { fillJuniors } from './juniors';
import { levelOfClub, closeMonthsUntil, emptyFinance, initBalances, leaguePrizes, matchMoney, setBudget, settleAiBalances } from './finance';
import {
  aiMarketMonth,
  aiOffersForUser,
  capWages,
  emptyMarket,
  expireContracts,
  expireIncoming,
  findPlayer,
  refreshFreeAgents,
  returnLoans,
} from './market';
import { addDays, completeScouting, emptyScouting } from './scouting';
import { fairWage } from './economy';
import { addFormRating, chooseAiFormations, formValue, matchContext, plannedTactic, pruneForm } from './matchday';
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
import {
  allFinished,
  compById,
  compFinished,
  createCompetitions,
  knockoutRoundName,
  leagueCompOf,
  prepareNextDay,
  seriesOf,
  stageOf,
  standingsOf,
} from './competitions';
import {
  clubStrength,
  clubsWithSquads,
  DEFAULT_RELEGATION,
  divisionBelowFor,
  divisionsBelow,
  ensureSquad,
  squadOveralls,
} from './pyramid';
import type { Position } from '../constants';
import type {
  CompetitionState,
  DivisionSummary,
  FixtureSetup,
  GameState,
  PlayerSeasonStats,
  PlayerStatus,
  Rivalry,
  SeasonSummary,
  StoredResult,
} from './types';

export { DEFAULT_RELEGATION };
export const YELLOWS_FOR_BAN = 5;
export const MAX_SQUAD = 30;
/** Condição física máxima recuperada entre dois jogos. */
export const WEEKLY_RECOVERY = 25;
/** Condição física recuperada por dia de descanso. */
export const DAILY_RECOVERY = 4.2;
/** Plantel mínimo: abaixo disto chegam jogadores livres. */
export const MIN_SQUAD = 20;
/** Idade a partir da qual um júnior tem de subir ao plantel ou sair. */
export const JUNIOR_MAX_AGE = 19;
/** Quantos juniores sobem sozinhos ao plantel no fim de cada época. */
export const MAX_GRADUATES = 4;

export interface NewGameWorld {
  season: string;
  /** Todas as divisões da pirâmide (ou só uma, nos testes antigos). */
  divisions?: Division[];
  /** Compatibilidade: mundo de uma só divisão. */
  division?: Division;
  associations?: Association[];
  cups?: Cup[];
  clubs: Club[];
  playersByClub: Record<string, Player[]>;
  rivalries?: Rivalry[];
  /** Juniores reais por clube. */
  juniorsByClub?: JuniorTeams;
}

export interface NewGameOptions {
  world: NewGameWorld;
  userClubId: string;
  managerName: string;
  /** Idade, nacionalidade e estilo do treinador. */
  coach?: Omit<CoachInput, 'name'>;
  seed: number;
}

// ---------------------------------------------------------------- criação

export function worldDivisions(world: NewGameWorld): Division[] {
  return world.divisions ?? (world.division ? [world.division] : []);
}

export function newGame({ world, userClubId, managerName, coach, seed }: NewGameOptions): GameState {
  if (!world.clubs.some((c) => c.id === userClubId)) throw new Error(`Clube ${userClubId} não existe`);
  const state: GameState = {
    version: SAVE_VERSION,
    seed: seed >>> 0,
    managerName: managerName.trim() || 'Treinador',
    userClubId,
    divisions: Object.fromEntries(worldDivisions(world).map((d) => [d.id, structuredClone(d)])),
    associations: structuredClone(world.associations ?? []),
    cups: structuredClone(world.cups ?? []),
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
    academies: { year: Number(world.season.slice(0, 4)), teams: structuredClone(world.juniorsByClub ?? {}) },
    dressing: { benchStreak: {}, lastTalk: {}, promises: {} },
    progress: {},
    season: {
      year: Number(world.season.slice(0, 4)),
      seed: 0,
      competitions: [],
      nextRound: 1,
      date: '',
      finished: false,
      objective: 'topHalf',
      reviewDone: false,
    },
    seasonStats: {},
    form: {},
    history: [],
    inbox: [],
    nextMessageId: 1,
    finance: emptyFinance(),
    market: emptyMarket(),
    scouting: emptyScouting(),
    board: emptyBoard(),
    career: emptyCareer({}, 5, 50, `${world.season.slice(0, 4)}-07-01`),
    fans: emptyFans(),
    press: emptyPress(),
    rivalries: structuredClone(world.rivalries ?? []),
    clubHistory: {},
  };
  for (const club of world.clubs) {
    const players = world.playersByClub[club.id];
    if (players && players.length > 0) {
      addPlayers(state, players);
      state.tactics[club.id] = { ...DEFAULT_TACTIC };
    }
  }
  startSeason(state, state.season.year);
  const level = state.divisions[state.clubs[userClubId]!.divisionId]?.level ?? 5;
  state.career = emptyCareer({ ...coach, name: state.managerName }, level, state.clubs[userClubId]!.reputation, currentDate(state));
  openSpell(state);
  resetStaff(state);
  fillJuniors(state);
  initBalances(state);
  refreshFreeAgents(state);
  setBudget(state);
  aiOffersForUser(state, `${state.season.year}-07-15`);
  recordArrival(state);
  const club = state.clubs[userClubId]!;
  addMessage(state, 'board', `Bem-vindo ao ${club.name}, ${state.managerName}!`, {
    body: `A direção confia em ti para a época ${seasonLabel(state.season.year)}. Objetivo: ${OBJECTIVE_LABELS[state.season.objective].toLowerCase()}.`,
  });
  return state;
}

/** Gravações antigas (v4): saldos, bolsa de livres e orçamento. Não mexe em jogos já com economia. */
export function completeEconomy(state: GameState): void {
  if (Object.keys(state.finance.balances).length > 0) return;
  const level = state.divisions[state.clubs[state.userClubId]!.divisionId]?.level ?? 5;
  state.board = emptyBoard();
  // Salários das gravações antigas passam para a escala nova (distritais quase amadores).
  for (const p of Object.values(state.players)) {
    const lvl = state.divisions[state.clubs[p.clubId]?.divisionId ?? '']?.level ?? level;
    p.contract.wage = Math.min(p.contract.wage, fairWage(p, lvl));
  }
  initBalances(state);
  refreshFreeAgents(state);
  setBudget(state);
  if (state.season.date) state.finance.lastMonth = state.season.date.slice(0, 7);
}

/** Gravações anteriores à Parte 7D: perfil, contrato, equipa técnica e percurso a partir do histórico. */
export function completeCareer(state: GameState): void {
  const club = state.clubs[state.userClubId]!;
  const level = state.divisions[club.divisionId]?.level ?? 5;
  const reputation = state.career.profile.reputation;
  state.career = emptyCareer({ name: state.managerName }, level, club.reputation, currentDate(state));
  state.career.profile.reputation = reputation;
  state.career.profile.reputationLog = [{ date: currentDate(state), value: reputation }];
  state.career.contract.until = state.season.year + 2;
  resetStaff(state);
  rebuildCareer(state);
  if (state.board.fired) unemployedOffers(state);
}

/**
 * Ofertas de emprego para quem começa desempregado: clubes pequenos da última
 * divisão distrital de cada associação, de associações diferentes. Determinístico pela seed.
 */
export function jobOffers(world: NewGameWorld, seed: number, count = 3): Club[] {
  const divisions = worldDivisions(world);
  const ids = new Set(divisions.map((d) => d.id));
  const distrital = divisions.filter((d) => d.association !== null || divisions.length === 1);
  const bottom = (distrital.length > 0 ? distrital : divisions).filter((d) => !d.divisionBelow || !ids.has(d.divisionBelow));
  const lowIds = new Set(bottom.map((d) => d.id));
  const candidates = world.clubs
    .filter((c) => lowIds.has(c.divisionId))
    .sort((a, b) => a.reputation - b.reputation || a.id.localeCompare(b.id));
  const small = candidates.slice(0, Math.max(count, Math.ceil(candidates.length / 3)));
  const rng = createRng(deriveSeed(seed >>> 0, 'job-offers'));
  const pool = [...small];
  const offers: Club[] = [];
  const usedAssocs = new Set<string>();
  while (offers.length < count && pool.length > 0) {
    const i = rng.int(0, pool.length - 1);
    const club = pool.splice(i, 1)[0]!;
    if (usedAssocs.has(club.association) && pool.some((c) => !usedAssocs.has(c.association))) continue;
    usedAssocs.add(club.association);
    offers.push(club);
  }
  return offers;
}

function addPlayers(state: GameState, players: readonly Player[]) {
  for (const p of players) {
    state.players[p.id] = structuredClone(p);
    state.status[p.id] = { injury: 0, suspension: 0, yellows: 0 };
  }
}

function startSeason(state: GameState, year: number) {
  const seed = deriveSeed(state.seed, `season-${year}`);
  state.season = {
    year,
    seed,
    competitions: [],
    nextRound: 1,
    date: '',
    finished: false,
    objective: 'topHalf',
    reviewDone: false,
  };
  state.seasonStats = {};
  pruneForm(state);
  chooseAiFormations(state);
  state.season.competitions = createCompetitions(state, year, seed);
  const userClub = state.clubs[state.userClubId]!;
  state.season.objective = objectiveFor(
    Object.values(state.clubs).filter((c) => c.divisionId === userClub.divisionId),
    state.divisions[userClub.divisionId]!,
    userClub.id,
  );
  prepareDay(state);
}

/** Sorteios e fases do próximo dia; o adversário do jogador fica com plantel. */
function prepareDay(state: GameState): string | null {
  const date = prepareNextDay(state);
  if (date === null) {
    state.season.finished = true;
    return null;
  }
  const setup = userFixture(state);
  if (setup) {
    const withSquad = clubsWithSquads(state);
    ensureSquad(state, setup.fixture.homeClubId, withSquad);
    ensureSquad(state, setup.fixture.awayClubId, withSquad);
  }
  return date;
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

/** Liga (série) em que o clube joga esta época. */
export function competitionOf(state: GameState, clubId: string): CompetitionState | undefined {
  return leagueCompOf(state, clubId);
}

/** Jornadas da liga do clube do jogador. */
export function totalRounds(state: GameState): number {
  const comp = competitionOf(state, state.userClubId);
  return comp ? Math.max(0, ...comp.fixtures.map((f) => f.round)) : 0;
}

/** Jornadas jogadas e total da liga do jogador. */
export function leagueProgress(state: GameState): { played: number; total: number } {
  const comp = competitionOf(state, state.userClubId);
  if (!comp) return { played: 0, total: 0 };
  const total = Math.max(0, ...comp.fixtures.map((f) => f.round));
  const played = Math.max(0, ...comp.fixtures.filter((f) => comp.results[f.id]).map((f) => f.round));
  return { played, total };
}

/**
 * Classificação de uma competição (por id) ou de uma divisão (a série do
 * jogador, se lá estiver; senão a primeira).
 */
export function standings(state: GameState, id: string): StandingRow[] {
  const comp =
    compById(state, id) ??
    seriesOf(state, id).find((c) => c.clubIds.includes(state.userClubId)) ??
    seriesOf(state, id)[0];
  return comp && !comp.knockout ? standingsOf(state, comp) : [];
}

const setupFor = (state: GameState, comp: CompetitionState, fixture: CompetitionState['fixtures'][number]): FixtureSetup => ({
  fixture,
  compId: comp.id,
  divisionId: comp.divisionId,
  seed: deriveSeed(state.season.seed, fixture.id),
  knockout: !!comp.knockout,
});

/** Data do próximo dia de jogos (null se a época acabou). */
export function nextMatchDate(state: GameState): string | null {
  if (state.season.finished) return null;
  let best: string | null = null;
  for (const comp of state.season.competitions) {
    for (const f of comp.fixtures) if (!comp.results[f.id] && (!best || f.date < best)) best = f.date;
  }
  return best;
}

/** Jogos do próximo dia, com a seed de cada um. */
export function dayFixtures(state: GameState): FixtureSetup[] {
  const date = nextMatchDate(state);
  if (!date) return [];
  return state.season.competitions.flatMap((comp) =>
    comp.fixtures.filter((f) => f.date === date && !comp.results[f.id]).map((f) => setupFor(state, comp, f)),
  );
}

/** Compatibilidade: os jogos do próximo dia. */
export const nextRoundFixtures = dayFixtures;

const involves = (f: { homeClubId: string; awayClubId: string }, clubId: string) =>
  f.homeClubId === clubId || f.awayClubId === clubId;

/** O jogo do clube do jogador no próximo dia de jogos (se jogar nesse dia). */
export function userFixture(state: GameState): FixtureSetup | undefined {
  return dayFixtures(state).find((s) => involves(s.fixture, state.userClubId));
}

/** Próximo jogo do clube do jogador, seja quando for. */
export function userNextFixture(state: GameState): FixtureSetup | undefined {
  let best: FixtureSetup | undefined;
  for (const comp of state.season.competitions) {
    for (const f of comp.fixtures) {
      if (comp.results[f.id] || !involves(f, state.userClubId)) continue;
      if (!best || f.date < best.fixture.date) best = setupFor(state, comp, f);
    }
  }
  return best;
}

/** Todos os jogos do clube do jogador nesta época (ligas, fases e taças), por data. */
export function userCalendar(state: GameState): { setup: FixtureSetup; result?: StoredResult; label: string }[] {
  const out: { setup: FixtureSetup; result?: StoredResult; label: string }[] = [];
  for (const comp of state.season.competitions) {
    for (const f of comp.fixtures) {
      if (!involves(f, state.userClubId)) continue;
      const label = comp.knockout ? `${comp.name} · ${knockoutRoundName(comp, f.round)}` : `${comp.name} · J${f.round}`;
      const result = comp.results[f.id];
      out.push({ setup: setupFor(state, comp, f), ...(result ? { result } : {}), label });
    }
  }
  return out.sort((a, b) => a.setup.fixture.date.localeCompare(b.setup.fixture.date));
}

/** Nome curto da competição de um jogo (para o ecrã de jogo). */
export function fixtureLabel(state: GameState, setup: FixtureSetup): string {
  const comp = compById(state, setup.compId);
  if (!comp) return '';
  return comp.knockout ? `${comp.name} · ${knockoutRoundName(comp, setup.fixture.round)}` : `${comp.name} · Jornada ${setup.fixture.round}`;
}

/** Pequena ajuda da tática do treinador, e de jogar no estilo que ele prefere. */
function coachBoost(state: GameState, mentality: number): number {
  if (state.board.fired) return 0;
  const { profile } = state.career;
  const style = mentality > 0 ? 'attacking' : mentality < 0 ? 'defensive' : 'balanced';
  return edge(profile, 'tactics') * 0.02 + (style === profile.style ? 0.04 : 0);
}

/** Equipa para um jogo: o onze escolhido (ou o melhor disponível), com a tática do clube. */
export function teamInput(state: GameState, clubId: string, rivalId?: string, atHome = true, index?: SquadIndex): TeamInput {
  const club = state.clubs[clubId]!;
  const tactic = rivalId ? plannedTactic(state, clubId, rivalId, atHome, index) : (state.tactics[clubId] ?? DEFAULT_TACTIC);
  const { lineup, bench } = teamSheet(state, clubId, tactic.formation, index);
  const setPieces = clubId === state.userClubId ? { ...state.setPieces } : undefined;
  const form: Record<string, number> = {};
  const aiCoach = clubId !== state.userClubId;
  const boost = aiCoach ? 0 : coachBoost(state, tactic.mentality);
  for (const p of [...lineup.map((l) => l.player), ...bench]) {
    form[p.id] = Math.min(1, Math.max(-1, formValue(state.form[p.id]) + boost));
  }
  return { clubId, name: club.shortName, lineup, bench, tactic: { ...tactic }, autoSubs: true, aiCoach, form, setPieces };
}

export function buildMatchInput(state: GameState, setup: FixtureSetup, index?: SquadIndex): MatchInput {
  const { homeClubId, awayClubId } = setup.fixture;
  return {
    home: teamInput(state, homeClubId, awayClubId, true, index),
    away: teamInput(state, awayClubId, homeClubId, false, index),
    context: matchContext(state, setup),
    ...(setup.knockout ? { knockout: true } : {}),
  };
}

// ---------------------------------------------------------------- dia de jogos

export interface PlayedMatch {
  setup: FixtureSetup;
  /** Jogo completo (lance a lance); null nos jogos de simulação rápida. */
  output: MatchOutput | null;
  result: StoredResult;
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

function storedResult(out: { homeGoals: number; awayGoals: number; extraTime?: boolean; penalties?: { home: number; away: number } }): StoredResult {
  return {
    homeGoals: out.homeGoals,
    awayGoals: out.awayGoals,
    ...(out.extraTime ? { extraTime: true } : {}),
    ...(out.penalties ? { penalties: { ...out.penalties } } : {}),
  };
}

/** Estatísticas, cartões, lesões e condição física de um jogo completo. */
function applyMatch(state: GameState, fixture: FixtureSetup['fixture'], out: MatchOutput) {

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
    addFormRating(state, id, rating);
  }

  const yellowed = new Set<string>();
  for (const e of out.events) {
    const p = e.playerId ? state.players[e.playerId] : undefined;
    if (!p) continue;
    const st = ensureStats(state, p);
    const status: PlayerStatus = (state.status[p.id] ??= { injury: 0, suspension: 0, yellows: 0 });
    const userClub = p.clubId === state.userClubId;
    const key = `${fixture.id}-${p.id}`;

    if (e.type === 'goal' && e.goalType === 'ownGoal') continue;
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

/** Descanso entre dois dias de jogo: recuperam condição física conforme os dias passados. */
function recoverFitness(state: GameState, days: number) {
  const gain = Math.round(Math.min(WEEKLY_RECOVERY, Math.max(0, days) * DAILY_RECOVERY));
  if (gain <= 0) return;
  const extra = extraRecovery(state);
  for (const p of Object.values(state.players)) {
    p.fitness = Math.min(100, p.fitness + gain + (p.clubId === state.userClubId ? extra : 0));
  }
}

/** Cumpre um jogo de castigo / um jogo de lesão para os jogadores destes clubes. */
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
 * Jogo lance a lance? Na zona do jogador (a sua divisão e as vizinhas), nos
 * jogos do próprio jogador e nas taças entre clubes da zona. O resto é rápido.
 */
function isDetailed(state: GameState, comp: CompetitionState, setup: FixtureSetup, withSquad: ReadonlySet<string>): boolean {
  if (involves(setup.fixture, state.userClubId)) return true;
  if (comp.detailed) return true;
  // Taças: lance a lance só entre clubes que já têm plantel (os da zona do jogador).
  return !comp.divisionId && withSquad.has(setup.fixture.homeClubId) && withSquad.has(setup.fixture.awayClubId);
}

/**
 * Joga o próximo dia de jogos em todas as competições. O jogo do clube do
 * jogador usa `userOutput` se vier (jogo ao vivo); senão é simulado como os outros.
 */
export function playDay(state: GameState, userOutput?: MatchOutput, unemployed = false): PlayedMatch[] {
  if (state.board.fired && !unemployed) throw new Error('Foste despedido ou saíste: escolhe um dos clubes que te querem.');
  if (state.season.finished) throw new Error('A época já acabou');
  const date = prepareDay(state);
  if (!date) throw new Error('A época já acabou');
  state.season.date = date;
  monthlyBusiness(state, date);
  expireOffers(state, date);
  tickCourse(state, date);
  completeScouting(state, date, (id) => findPlayer(state, id));

  const withSquad = clubsWithSquads(state);
  const setups = dayFixtures(state);
  const comps = new Map(state.season.competitions.map((c) => [c.id, c]));
  const overalls = squadOveralls(state);
  let index = squadIndex(state);

  // As escalações escolhem-se antes de cumprir castigos e lesões deste dia.
  const played: PlayedMatch[] = setups.map((setup) => {
    const comp = comps.get(setup.compId)!;
    const { homeClubId, awayClubId } = setup.fixture;
    if (isDetailed(state, comp, setup, withSquad)) {
      ensureSquad(state, homeClubId, withSquad);
      ensureSquad(state, awayClubId, withSquad);
      // Um plantel acabado de gerar ainda não está no índice.
      if (!index.has(homeClubId) || !index.has(awayClubId)) index = squadIndex(state);
      const isUser = involves(setup.fixture, state.userClubId);
      const output = isUser && userOutput ? userOutput : simulateMatch(buildMatchInput(state, setup, index), setup.seed);
      return { setup, output, result: storedResult(output) };
    }
    const home = clubStrength(state, homeClubId, overalls);
    const away = clubStrength(state, awayClubId, overalls);
    return { setup, output: null, result: storedResult(quickMatch(home, away, setup.seed, setup.knockout)) };
  });

  const userComp = competitionOf(state, state.userClubId);
  const leaderBefore = userComp ? standingsOf(state, userComp)[0]?.clubId : undefined;
  serveStatuses(state, new Set(setups.flatMap((s) => [s.fixture.homeClubId, s.fixture.awayClubId])));
  const byComp = new Map<string, PlayedMatch[]>();
  for (const m of played) {
    const comp = comps.get(m.setup.compId)!;
    comp.results[m.setup.fixture.id] = m.result;
    matchMoney(state, comp, m.setup.fixture, m.result, m.setup.seed);
    if (involves(m.setup.fixture, state.userClubId)) {
      const home = m.setup.fixture.homeClubId === state.userClubId;
      const [gf, ga] = home ? [m.result.homeGoals, m.result.awayGoals] : [m.result.awayGoals, m.result.homeGoals];
      const shootout = m.result.penalties ? (home ? m.result.penalties.home - m.result.penalties.away : m.result.penalties.away - m.result.penalties.home) : 0;
      boardAfterMatch(state, gf + Math.sign(shootout) * 0.5, ga, m.setup.knockout);
    }
    (byComp.get(comp.id) ?? byComp.set(comp.id, []).get(comp.id)!).push(m);
    if (!m.output) continue;
    applyMatch(state, m.setup.fixture, m.output);
    const { homeClubId, awayClubId } = m.setup.fixture;
    applyMatchMorale(state, homeClubId, awayClubId, m.output, index);
    if (!involves(m.setup.fixture, state.userClubId) || unemployed) continue;
    updateDressingRoom(state, m.output);
    userMatchAftermath(state, m.setup, m.result, m.output);
  }
  for (const [compId, matches] of byComp) {
    const comp = comps.get(compId)!;
    const outputs = matches.flatMap((m) => (m.output ? [m.output] : []));
    if (!comp.knockout && outputs.length > 0) {
      comp.teamOfRound[String(matches[0]!.setup.fixture.round)] = teamOfTheRound(state, outputs);
    }
  }
  if (userComp) leagueNews(state, userComp, byComp.get(userComp.id) ?? [], leaderBefore);
  cupNews(state, played);

  // Treino semanal (ao domingo, o dia das ligas).
  if (weekdayOf(date) === 0) {
    for (const inj of applyTrainingWeek(state)) {
      const p = state.players[inj.playerId]!;
      addMessage(state, 'assistant', `${p.name} lesionou-se no treino e vai parar ${inj.rounds} jogo${inj.rounds > 1 ? 's' : ''}.`, {
        body: state.training.intensity === 'high' ? 'O treino intenso aumenta o risco de lesões.' : undefined,
      });
    }
  }
  boardReview(state);
  aiOffersForUser(state, date);
  expireIncoming(state, date);

  state.season.nextRound++;
  // Descanso até ao próximo dia de jogos (uma semana inteira chega para recuperar).
  const next = prepareDay(state);
  recoverFitness(state, next ? daysBetween(date, next) - 1 : 7);
  return played;
}

/** Fecha os meses que passaram: contas de todos os clubes, mercado da IA e direção. */
function monthlyBusiness(state: GameState, date: string) {
  for (const month of closeMonthsUntil(state, date)) {
    const m = month.slice(5, 7);
    if (m === '07' || m === '08' || m === '01') aiMarketMonth(state, month);
    careerMonth(state, month);
    boardMonth(state, month);
    coachMarketMonth(state, month);
    offersDuringSeason(state, month);
  }
}

/** Compatibilidade: joga o próximo dia de jogos. */
export const playRound = playDay;

/** Joga dias até ao próximo jogo do clube do jogador (sem o jogar). */
export function advanceToUserMatch(state: GameState): PlayedMatch[] {
  const played: PlayedMatch[] = [];
  while (!state.season.finished && !userFixture(state)) played.push(...playDay(state));
  return played;
}

/** Notícias da liga: a maior goleada do dia (5+ golos de diferença) e mudanças de líder. */
function leagueNews(state: GameState, comp: CompetitionState, played: readonly PlayedMatch[], leaderBefore: string | undefined) {
  let biggest: PlayedMatch | undefined;
  const margin = (m: PlayedMatch) => Math.abs(m.result.homeGoals - m.result.awayGoals);
  for (const m of played) {
    if (margin(m) < 5) continue;
    if (!biggest || margin(m) > margin(biggest)) biggest = m;
  }
  if (biggest) {
    const home = state.clubs[biggest.setup.fixture.homeClubId]!.name;
    const away = state.clubs[biggest.setup.fixture.awayClubId]!.name;
    addMessage(state, 'league', `Goleada: ${home} ${biggest.result.homeGoals}-${biggest.result.awayGoals} ${away}`);
  }
  if (played.length === 0) return;
  const leader = standingsOf(state, comp)[0]?.clubId;
  const round = played[0]!.setup.fixture.round;
  if (leader && leaderBefore && leader !== leaderBefore && round > 3) {
    addMessage(state, 'league', `${state.clubs[leader]!.name} passa para a liderança da ${comp.name}`);
  }
}

/** Notícias das taças do jogador: passagens, eliminações e conquistas. */
function cupNews(state: GameState, played: readonly PlayedMatch[]) {
  for (const m of played) {
    if (!m.setup.knockout || !involves(m.setup.fixture, state.userClubId)) continue;
    const comp = compById(state, m.setup.compId)!;
    const { homeClubId, awayClubId } = m.setup.fixture;
    const r = m.result;
    const homeWins = r.homeGoals !== r.awayGoals ? r.homeGoals > r.awayGoals : (r.penalties?.home ?? 0) > (r.penalties?.away ?? 0);
    const userWins = (homeClubId === state.userClubId) === homeWins;
    const rival = state.clubs[homeClubId === state.userClubId ? awayClubId : homeClubId]!.name;
    const extra = r.penalties ? ` (g.p. ${r.penalties.home}-${r.penalties.away})` : r.extraTime ? ' (a.p.)' : '';
    const round = knockoutRoundName(comp, m.setup.fixture.round);
    const score = `${r.homeGoals}-${r.awayGoals}${extra}`;
    if (!userWins) {
      addMessage(state, 'league', `Eliminados da ${comp.name}`, { body: `${round}: ${score} frente ao ${rival}.` });
    } else if (round === 'Final' && comp.kind === 'cup') {
      addMessage(state, 'board', `CONQUISTÁMOS A ${comp.name.toUpperCase()}!`, { body: `Final: ${score} frente ao ${rival}. A direção está radiante.` });
    } else {
      addMessage(state, 'league', `Seguimos em frente na ${comp.name}`, { body: `${round}: ${score} frente ao ${rival}.` });
    }
  }
}

/** A meio da época a direção avalia a posição em relação ao objetivo. */
function boardReview(state: GameState) {
  if (state.season.reviewDone) return;
  const { played, total } = leagueProgress(state);
  if (total === 0 || played < Math.ceil(total / 2)) return;
  state.season.reviewDone = true;
  const comp = competitionOf(state, state.userClubId);
  if (!comp || !comp.divisionId) return;
  const division = state.divisions[comp.divisionId]!;
  const rows = standingsOf(state, comp);
  const position = rows.findIndex((r) => r.clubId === state.userClubId) + 1;
  const onTrack = objectiveMet(state.season.objective, position, rows.length, division, division.relegationSpots ?? DEFAULT_RELEGATION);
  addMessage(state, 'board', onTrack ? 'Balanço da primeira volta: bom trabalho' : 'Balanço da primeira volta: é preciso melhorar', {
    body: `Estamos em ${position}.º lugar. Objetivo: ${OBJECTIVE_LABELS[state.season.objective].toLowerCase()}. ${
      onTrack ? 'Continua assim.' : 'A direção espera uma segunda volta melhor.'
    }`,
  });
}

/** Despedido: aceita a primeira proposta (simulação automática). */
export function autoTakeJob(state: GameState): void {
  if (state.board.fired && state.board.offers[0]) takeJob(state, state.board.offers[0].clubId);
}

/** Semanas que passam quando um treinador sem clube espera por outras propostas. */
export const WAIT_DAYS = 28;

/**
 * Sem clube: deixa passar umas semanas (o mundo continua a jogar) e chegam
 * propostas novas. As notícias do clube antigo não interessam e são apagadas.
 */
export function waitForOffers(state: GameState): void {
  if (!state.board.fired) throw new Error('Só podes esperar por propostas quando estás sem clube.');
  const inbox = [...state.inbox];
  const until = addDays(currentDate(state), WAIT_DAYS);
  if (state.season.finished) startNextSeason(state);
  else while (!state.season.finished && currentDate(state) < until) playDay(state, undefined, true);
  const courseNews = state.inbox.filter((m) => m.from === 'career' && !inbox.some((x) => x.id === m.id));
  state.inbox = [...courseNews, ...inbox];
  // A cada mês parado, o nome vai-se esquecendo.
  changeReputation(state.career.profile, -1, levelOfClub(state, state.userClubId), currentDate(state));
  unemployedOffers(state, currentDate(state));
}

/** Joga os dias que faltam (simulação automática: se for despedido, aceita a primeira proposta). */
export function playRestOfSeason(state: GameState): void {
  while (!state.season.finished) {
    autoTakeJob(state);
    playDay(state);
  }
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
  const rounds = Math.max(1, totalRounds(state));
  const userTraining = trainingEffect(state.trainingLog);
  const effectFor = (p: Player): TrainingEffect =>
    p.clubId === state.userClubId
      ? { ...userTraining, growth: userTraining.growth * growthFactor(state, p.age, p.position === 'GR') }
      : NEUTRAL_TRAINING;
  state.progress = {};
  const year = state.season.year;
  for (const p of Object.values(state.players)) {
    const st = state.seasonStats[p.id];
    const apps = st && st.clubId === p.clubId ? st.apps : 0;
    const rating = st && st.apps > 0 ? st.ratingSum / st.apps : null;
    const rng = createRng(deriveSeed(state.seed, `dev-${year}-${p.id}`));
    state.progress[p.id] = developPlayer(p, { apps, rating, rounds }, effectFor(p), rng);
  }
  for (const p of Object.values(state.juniors)) {
    const rng = createRng(deriveSeed(state.seed, `dev-${year}-${p.id}`));
    state.progress[p.id] = developPlayer(p, { apps: 0, rating: null, rounds }, effectFor(p), rng);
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
  recordGraduate(state, id);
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
  // Sobem os mais promissores; os outros seguem a vida noutro lado.
  for (const p of Object.values(state.juniors).sort((a, b) => b.potential - a.potential || a.id.localeCompare(b.id))) {
    if (p.age <= JUNIOR_MAX_AGE) continue;
    if (moved.length < MAX_GRADUATES && clubPlayers(state, state.userClubId).length < MAX_SQUAD) {
      promoteJunior(state, p.id);
      moved.push(p.name);
    } else {
      releaseJunior(state, p.id);
      left.push(p.name);
    }
  }
  if (moved.length > 0) addMessage(state, 'assistant', `Sobem dos juniores ao plantel: ${moved.join(', ')}.`);
  if (left.length > 0) addMessage(state, 'assistant', `Passaram da idade e saem dos juniores: ${left.join(', ')}.`);

  // Só os clubes com plantel (os outros recebem plantel novo quando forem precisos).
  const withSquad = clubsWithSquads(state);
  for (const club of Object.values(state.clubs)) {
    if (!withSquad.has(club.id)) continue;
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

// ---------------------------------------------------------------- fim de época

interface DivisionOutcome {
  promoted: string[];
  relegated: string[];
}

/** Quem sobe (diretamente ou pela fase de subida) e quem desce numa divisão. */
export function divisionOutcome(state: GameState, division: Division): DivisionOutcome {
  const series = seriesOf(state, division.id);
  const promoted: string[] = [];
  const relegated: string[] = [];
  const relegation = division.relegationSpots ?? DEFAULT_RELEGATION;
  for (const comp of series) {
    const rows = standingsOf(state, comp);
    promoted.push(...rows.slice(0, division.promotionSpots).map((r) => r.clubId));
    if (relegation > 0) relegated.push(...rows.slice(-relegation).map((r) => r.clubId));
  }
  const stage = stageOf(state, division.id);
  if (stage && division.promotionStage) {
    if (stage.knockout) promoted.push(...stage.knockout.winners);
    else promoted.push(...standingsOf(state, stage).slice(0, division.promotionStage.promoted).map((r) => r.clubId));
  }
  const up = new Set(promoted);
  return { promoted, relegated: relegated.filter((id) => !up.has(id)) };
}

function summarize(state: GameState, outcomes: Map<string, DivisionOutcome>): SeasonSummary {
  const userComp = competitionOf(state, state.userClubId);
  const divisions: DivisionSummary[] = [];
  if (userComp?.divisionId) {
    const division = state.divisions[userComp.divisionId]!;
    const rows = standingsOf(state, userComp);
    const outcome = outcomes.get(division.id) ?? { promoted: [], relegated: [] };
    const inSeries = new Set(userComp.clubIds);
    divisions.push({
      divisionId: division.id,
      name: userComp.name,
      table: rows.map((r) => ({
        clubId: r.clubId,
        name: state.clubs[r.clubId]?.name ?? r.clubId,
        played: r.played, won: r.won, drawn: r.drawn, lost: r.lost,
        goalsFor: r.goalsFor, goalsAgainst: r.goalsAgainst, points: r.points,
      })),
      promoted: outcome.promoted.filter((id) => inSeries.has(id)),
      relegated: outcome.relegated.filter((id) => inSeries.has(id)),
    });
  }

  const topScorers = Object.entries(state.seasonStats)
    .filter(([, s]) => s.goals > 0 && state.clubs[s.clubId]?.divisionId === state.clubs[state.userClubId]?.divisionId)
    .sort((a, b) => b[1].goals - a[1].goals || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([id, s]) => ({
      playerId: id,
      name: state.players[id]?.name ?? id,
      clubName: state.clubs[s.clubId]?.name ?? s.clubId,
      goals: s.goals,
    }));

  const champions: { competition: string; clubName: string }[] = [];
  const titles: string[] = [];
  const awards = userComp ? seasonAwards(state, userComp.clubIds, totalRounds(state)) : undefined;
  for (const comp of state.season.competitions) {
    if (comp.kind === 'stage') continue;
    const winner = comp.knockout ? comp.knockout.winners[0] : standingsOf(state, comp)[0]?.clubId;
    if (winner === state.userClubId) titles.push(comp.name);
    if (winner) champions.push({ competition: comp.name, clubName: state.clubs[winner]?.name ?? winner });
  }

  const userDivision = state.divisions[state.clubs[state.userClubId]!.divisionId]!;
  const table = divisions[0]?.table ?? [];
  const position = table.findIndex((r) => r.clubId === state.userClubId) + 1;
  const outcome = outcomes.get(userDivision.id);
  const promoted = !!outcome?.promoted.includes(state.userClubId);
  const relegated = !!outcome?.relegated.includes(state.userClubId);
  const met =
    (state.season.objective !== 'survive' || !relegated) &&
    (promoted ||
      objectiveMet(state.season.objective, position, table.length, userDivision, userDivision.relegationSpots ?? DEFAULT_RELEGATION));
  return {
    year: state.season.year,
    divisions,
    topScorers,
    user: {
      clubId: state.userClubId,
      divisionName: divisions[0]?.name ?? userDivision.name,
      position,
      objective: state.season.objective,
      objectiveMet: met,
      promoted,
      relegated,
    },
    champions,
    ...(titles.length > 0 ? { titles } : {}),
    ...(awards ? { awards } : {}),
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

/** Clubes genéricos novos (sem plantel: é gerado quando for preciso). */
function addGenericClubs(state: GameState, division: Division, count: number, year: number) {
  const assocs = state.associations.map((a) => a.name);
  const clubs = createGenericClubs(
    division,
    count,
    year,
    new Set(Object.keys(state.clubs)),
    new Set(Object.values(state.clubs).map((c) => c.town)),
    state.seed,
    (i) => division.association ?? (assocs.length > 0 ? assocs[(i * 7 + year) % assocs.length]! : 'Genérica'),
  );
  for (const club of clubs) state.clubs[club.id] = club;
}

/** Divisão destino de uma subida/descida; cria-a se for o clube do jogador e ainda não existir. */
function targetDivision(state: GameState, from: Division, up: boolean, clubId: string): string | null {
  const club = state.clubs[clubId]!;
  const id = up ? from.divisionAbove : divisionBelowFor(state, from, club);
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

/** Subidas e descidas de todas as divisões. Devolve as mensagens do clube do jogador. */
function applyMoves(state: GameState, outcomes: Map<string, DivisionOutcome>) {
  const moves = new Map<string, string | null>();
  for (const [divisionId, o] of outcomes) {
    const division = state.divisions[divisionId]!;
    for (const id of o.promoted) {
      const target = targetDivision(state, division, true, id);
      // Na divisão de topo (ou sem divisão acima) o campeão fica onde está.
      if (target !== null || division.level <= 1) {
        if (target) moves.set(id, target);
      } else moves.set(id, null);
    }
    for (const id of o.relegated) moves.set(id, targetDivision(state, division, false, id));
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
}

/**
 * Cada divisão fica com o número certo de equipas, de cima para baixo: o que
 * sobra desce (ou sai do jogo), o que falta vem da divisão de baixo ou é genérico.
 */
function balanceDivisions(state: GameState, nextYear: number) {
  const ordered = Object.values(state.divisions).sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
  for (const division of ordered) {
    const clubs = Object.values(state.clubs).filter((c) => c.divisionId === division.id);
    if (clubs.length > division.teamCount) {
      const extra = clubs
        .filter((c) => c.id !== state.userClubId)
        .sort((a, b) => a.reputation - b.reputation || a.id.localeCompare(b.id))
        .slice(0, clubs.length - division.teamCount);
      for (const c of extra) {
        const below = divisionBelowFor(state, division, c);
        if (below && state.divisions[below]!.level > division.level) c.divisionId = below;
        else removeClub(state, c.id);
      }
    } else if (clubs.length < division.teamCount) {
      let missing = division.teamCount - clubs.length;
      // Primeiro vêm clubes das divisões de baixo que ficaram com equipas a mais.
      for (const below of divisionsBelow(state, division)) {
        const there = Object.values(state.clubs)
          .filter((c) => c.divisionId === below.id && c.id !== state.userClubId)
          .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
        let surplus = there.length + (state.clubs[state.userClubId]?.divisionId === below.id ? 1 : 0) - below.teamCount;
        for (const c of there) {
          if (missing === 0 || surplus <= 0) break;
          c.divisionId = division.id;
          missing--;
          surplus--;
        }
      }
      if (missing > 0) addGenericClubs(state, division, missing, nextYear);
    }
  }
}

/**
 * Fecha a época: subidas e descidas, envelhecimento, formação e nova época.
 * Devolve o resumo da época que acabou.
 */
export function startNextSeason(state: GameState): SeasonSummary {
  if (!state.season.finished) throw new Error('A época ainda não acabou');
  const outcomes = new Map<string, DivisionOutcome>();
  for (const division of Object.values(state.divisions)) {
    if (seriesOf(state, division.id).length > 0) outcomes.set(division.id, divisionOutcome(state, division));
  }
  const summary = summarize(state, outcomes);
  // Sem clube, ou acabado de chegar sem orientar um jogo: a época não conta para o treinador.
  const counts = !state.board.fired && record(state.career.profile, 'seasonMatches') > 0;
  if (counts) {
    careerSeasonEnd(state, summary, state.season.competitions);
    recordSeason(state, summary);
    state.history.push(summary);
  }
  const tables = new Map(
    state.season.competitions.filter((c) => c.kind === 'league').map((c) => [c.id, standingsOf(state, c).map((r) => r.clubId)]),
  );
  leaguePrizes(state, state.season.competitions, tables);
  const cupsWon = state.season.competitions.filter((c) => c.kind === 'cup' && c.knockout?.winners[0] === state.userClubId).length;
  if (counts) boardSeasonEnd(state, summary, cupsWon);
  if (contractEnds(state)) fire(state, 'A direção decidiu não renovar contigo.', 'expired');
  addMessage(state, 'board', summary.user.objectiveMet ? 'Objetivo cumprido!' : 'Objetivo falhado', {
    body: summary.user.promoted
      ? `Subida de divisão! A direção está radiante.`
      : summary.user.objectiveMet
        ? `A direção está satisfeita com o ${summary.user.position}.º lugar.`
        : `A direção está desiludida: o ${summary.user.position}.º lugar não chega.`,
  });
  const userDivision = summary.divisions[0];
  if (userDivision?.table[0]) addMessage(state, 'league', `${userDivision.table[0].name} é campeão da ${userDivision.name}`);
  for (const comp of state.season.competitions) {
    if (comp.kind !== 'cup' || !comp.clubIds.includes(state.userClubId)) continue;
    const winner = comp.knockout?.winners[0];
    if (winner) addMessage(state, 'league', `${state.clubs[winner]?.name ?? winner} vence a ${comp.name}`);
  }
  const best = summary.awards?.best;
  if (best) addMessage(state, 'press', `${best.name} é o melhor jogador da época`, { body: `${best.clubName}, ${best.value}. Vê todos os prémios no separador Clube (História).` });
  const scorer = summary.topScorers[0];
  if (scorer) addMessage(state, 'league', `Melhor marcador: ${scorer.name} (${scorer.clubName}), ${scorer.goals} golos`);
  const nextYear = state.season.year + 1;

  // 1. Mudanças de divisão e contas certas em cada divisão.
  applyMoves(state, outcomes);
  balanceDivisions(state, nextYear);
  for (const id of Object.keys(state.finance.balances)) if (!state.clubs[id]) delete state.finance.balances[id];
  initBalances(state);
  settleAiBalances(state);

  // Empréstimos acabam e os contratos que terminam libertam jogadores.
  const back = returnLoans(state);
  if (back.length > 0) addMessage(state, 'assistant', `Acabam os empréstimos: ${back.join(', ')}.`);
  const left = expireContracts(state);
  if (left.length > 0) addMessage(state, 'assistant', `Saem em fim de contrato: ${left.join(', ')}.`);
  capWages(state);

  // 2. Jogadores: evolução, reformas, um ano mais velhos e jovens da formação.
  developAll(state);
  developmentReport(state);
  const retired = retirements(state);
  if (retired.length > 0) addMessage(state, 'assistant', `Retiram-se do futebol: ${retired.join(', ')}.`);
  ageAndYouth(state, nextYear);

  // 3. O onze escolhido perde quem saiu do clube.
  if (state.userLineup) {
    const stays = (id: string | null) => !!id && state.players[id]?.clubId === state.userClubId;
    state.userLineup.slots = state.userLineup.slots.map((id) => (stays(id) ? id : null));
    state.userLineup.bench = state.userLineup.bench.filter(stays);
  }
  state.setPieces = cleanSetPieces(state, state.setPieces);
  state.trainingLog = { ...EMPTY_TRAINING_LOG };
  state.dressing = { benchStreak: {}, lastTalk: {}, promises: {} };

  // 4. Nova época.
  startSeason(state, nextYear);
  careerNewSeason(state);
  if (counts || state.board.fired) seasonOffers(state, summary);
  refreshFreeAgents(state);
  setBudget(state);
  // Pré-época (julho): a janela de verão está aberta e chegam propostas.
  aiOffersForUser(state, `${nextYear}-07-15`);
  addMessage(state, 'board', `Começa a época ${seasonLabel(nextYear)}`, {
    body: `Objetivo da direção: ${OBJECTIVE_LABELS[state.season.objective].toLowerCase()}. Orçamento salarial: ${state.finance.budget.wageMonthly.toLocaleString('pt-PT')} €/mês; para transferências: ${state.finance.budget.transfer.toLocaleString('pt-PT')} €.`,
  });
  return summary;
}

export { allFinished, compFinished };
