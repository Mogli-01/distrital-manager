// História do clube: recordes, marcadores de sempre, títulos, hall da fama e
// linha do tempo; e os prémios da liga no fim da época.

import type { MatchOutput } from '../match/types';
import { careerDebut } from './career';
import { addMessage } from './inbox';
import type { AwardEntry, ClubHistory, GameState, MatchRecord, SeasonAwards, SeasonSummary } from './types';

/** Para entrar no hall da fama. */
export const HALL_APPS = 100;
export const HALL_GOALS = 40;
/** Idade máxima para o prémio de melhor jovem. */
export const YOUNG_AGE = 21;

export const emptyHistory = (): ClubHistory => ({
  players: {},
  bestWin: null,
  worstLoss: null,
  topCrowd: null,
  bestStreak: 0,
  titles: [],
  hall: [],
  timeline: [],
  academy: [],
});

/** História do clube que o jogador treina (criada quando é precisa). */
export function historyOf(state: GameState, clubId = state.userClubId): ClubHistory {
  return (state.clubHistory[clubId] ??= emptyHistory());
}

function addMoment(state: GameState, icon: string, text: string) {
  historyOf(state).timeline.push({ year: state.season.year, icon, text });
}

export function recordArrival(state: GameState): void {
  addMoment(state, '🤝', `${state.managerName} chega ao clube.`);
}

export interface UserMatch {
  rivalId: string;
  gf: number;
  ga: number;
  atHome: boolean;
  people: number;
  date: string;
  output: MatchOutput | null;
}

/** Recordes e contas dos jogadores depois de um jogo do clube do jogador. */
export function recordMatch(state: GameState, m: UserMatch): void {
  const h = historyOf(state);
  const rec: MatchRecord = { gf: m.gf, ga: m.ga, rival: state.clubs[m.rivalId]?.shortName ?? m.rivalId, date: m.date };
  const margin = (r: MatchRecord) => r.gf - r.ga;
  if (m.gf > m.ga && (!h.bestWin || margin(rec) > margin(h.bestWin))) h.bestWin = rec;
  if (m.gf < m.ga && (!h.worstLoss || margin(rec) < margin(h.worstLoss))) h.worstLoss = rec;
  if (m.atHome && (!h.topCrowd || m.people > h.topCrowd.people)) h.topCrowd = { people: m.people, rival: rec.rival, date: m.date };
  let streak = 0;
  for (let i = state.press.run.length - 1; i >= 0 && state.press.run[i] === 'V'; i--) streak++;
  h.bestStreak = Math.max(h.bestStreak, streak);

  for (const id of Object.keys(m.output?.ratings ?? {})) {
    const p = state.players[id];
    if (p?.clubId !== state.userClubId) continue;
    const r = (h.players[id] ??= { name: p.name, apps: 0, goals: 0 });
    if (r.apps === 0 && h.academy.includes(id)) {
      addMoment(state, '🌱', `${p.name}, da formação, estreia-se aos ${p.age} anos.`);
      addMessage(state, 'press', `Nasceu em casa: ${p.name} estreia-se aos ${p.age} anos`, {
        body: `O jovem da formação jogou pela primeira vez na equipa principal, no jogo com ${rec.rival}. A bancada bateu palmas de pé.`,
      });
      p.morale = Math.min(100, p.morale + 10);
      careerDebut(state);
    }
    r.apps++;
  }
  for (const e of m.output?.events ?? []) {
    if (e.type !== 'goal' || e.goalType === 'ownGoal' || !e.playerId) continue;
    const r = state.players[e.playerId]?.clubId === state.userClubId ? h.players[e.playerId] : undefined;
    if (r) r.goals++;
  }
}

/** Um júnior subiu ao plantel: fica à espera da estreia. */
export function recordGraduate(state: GameState, playerId: string): void {
  const h = historyOf(state);
  if (!h.academy.includes(playerId)) h.academy.push(playerId);
}

type Line = 'gk' | 'def' | 'mid' | 'att';
const LINE: Record<string, Line> = { GR: 'gk', DC: 'def', DE: 'def', DD: 'def', EE: 'att', ED: 'att', PL: 'att' };
const ORDER: Record<Line, number> = { gk: 0, def: 1, mid: 2, att: 3 };
const lineOf = (position: string): Line => LINE[position] ?? 'mid';

/** Prémios da liga do jogador (antes de as estatísticas da época recomeçarem). */
export function seasonAwards(state: GameState, clubIds: readonly string[], rounds: number): SeasonAwards | undefined {
  const inLeague = new Set(clubIds);
  const minApps = Math.max(5, Math.round(rounds * 0.4));
  const all = Object.entries(state.seasonStats).flatMap(([id, s]) => {
    const p = state.players[id];
    return p && inLeague.has(s.clubId) ? [{ id, p, s, rating: s.apps > 0 ? s.ratingSum / s.apps : 0 }] : [];
  });
  const rated = all
    .filter((x) => x.s.apps >= minApps)
    .sort((a, b) => b.rating - a.rating || b.s.goals - a.s.goals || a.id.localeCompare(b.id));
  const best = rated[0];
  if (!best) return undefined;
  type Row = (typeof all)[number];
  const entry = (x: Row, value: string): AwardEntry => ({
    playerId: x.id,
    name: x.p.name,
    clubId: x.s.clubId,
    clubName: state.clubs[x.s.clubId]?.shortName ?? x.s.clubId,
    position: x.p.position,
    value,
  });
  const note = (x: Row) => `nota ${x.rating.toFixed(2).replace('.', ',')}`;
  const young = rated.find((x) => x.p.age <= YOUNG_AGE);
  const scorer = [...all].sort((a, b) => b.s.goals - a.s.goals || a.s.apps - b.s.apps || a.id.localeCompare(b.id))[0];
  const left: Record<Line, number> = { gk: 1, def: 4, mid: 4, att: 2 };
  const team = rated
    .filter((x) => left[lineOf(x.p.position)]-- > 0)
    .sort((a, b) => ORDER[lineOf(a.p.position)] - ORDER[lineOf(b.p.position)]);
  return {
    best: entry(best, note(best)),
    ...(young ? { young: entry(young, note(young)) } : {}),
    ...(scorer && scorer.s.goals > 0 ? { scorer: entry(scorer, `${scorer.s.goals} golos`) } : {}),
    team: team.map((x) => entry(x, note(x))),
  };
}

/** Fecho da época: linha do tempo, títulos e hall da fama. */
export function recordSeason(state: GameState, summary: SeasonSummary): void {
  const h = historyOf(state);
  const u = summary.user;
  for (const name of summary.titles ?? []) {
    h.titles.push({ year: summary.year, name });
    addMoment(state, '🏆', `Título: ${name}.`);
  }
  const move = u.promoted ? ' Subida de divisão!' : u.relegated ? ' Descida de divisão.' : '';
  addMoment(state, u.promoted ? '⬆️' : u.relegated ? '⬇️' : '📅', `${u.position}.º lugar, ${u.divisionName}.${move}`);

  const enter = (playerId: string, name: string, text: string) => {
    if (h.hall.some((x) => x.playerId === playerId)) return;
    h.hall.push({ playerId, name, text, year: summary.year });
    addMoment(state, '⭐', `${name} entra no hall da fama.`);
    addMessage(state, 'press', `${name} entra no hall da fama do clube`, { body: text });
  };
  for (const [id, r] of Object.entries(h.players)) {
    if (r.apps >= HALL_APPS || r.goals >= HALL_GOALS) enter(id, r.name, `${r.apps} jogos e ${r.goals} golos pelo clube.`);
  }
  const best = summary.awards?.best;
  if (best?.clubId === state.userClubId) enter(best.playerId, best.name, `Melhor jogador da época: ${u.divisionName}.`);
}
