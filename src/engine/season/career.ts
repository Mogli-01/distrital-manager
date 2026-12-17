// Carreira do treinador: jogos, épocas, licenças, contrato e conquistas.

import type { MatchOutput } from '../match/types';
import { unlockAchievements, type Achievement } from './achievements';
import { coachWage, contractText, fillCoaches } from './coachMarket';
import {
  best,
  bump,
  createProfile,
  currentSpell,
  learn,
  record,
  requiredLicence,
  type CoachInput,
  type CoachProfile,
  type ExitReason,
  type LicenceLevel,
} from './coachProfile';
import { expense, levelOfClub } from './finance';
import { addMessage, currentDate } from './inbox';
import { addDays } from './scouting';
import { staffCost, startingStaff } from './staff';
import type { CareerState, CompetitionState, GameState, RivalryLevel, SeasonSummary } from './types';

// ---------------------------------------------------------------- licenças

export const LICENCE_NAMES: Record<LicenceLevel, string> = {
  0: 'Sem licença',
  1: 'Licença Distrital',
  2: 'Licença Nacional',
  3: 'Licença Avançada',
  4: 'Licença Profissional',
};
export const LICENCE_SCOPE: Record<LicenceLevel, string> = {
  0: '',
  1: 'distritais',
  2: 'até ao Campeonato de Portugal',
  3: 'até à Liga 3',
  4: 'todas as divisões',
};
export const COURSES: Record<1 | 2 | 3 | 4, { cost: number; weeks: number }> = {
  1: { cost: 200, weeks: 4 },
  2: { cost: 900, weeks: 6 },
  3: { cost: 3500, weeks: 8 },
  4: { cost: 12_000, weeks: 12 },
};

export function nextCourse(p: CoachProfile): { level: 1 | 2 | 3 | 4; cost: number; weeks: number } | null {
  if (p.licence >= 4) return null;
  const level = (p.licence + 1) as 1 | 2 | 3 | 4;
  return { level, ...COURSES[level] };
}

export function startCourse(state: GameState): void {
  const { profile, course } = state.career;
  if (course) throw new Error('Já estás a tirar um curso.');
  const next = nextCourse(profile);
  if (!next) throw new Error('Já tens a licença mais alta.');
  if (profile.savings < next.cost) throw new Error('Não tens dinheiro que chegue para este curso.');
  profile.savings -= next.cost;
  state.career.course = { level: next.level, ready: addDays(currentDate(state), next.weeks * 7) };
}

/** Acaba o curso quando chega a data. */
export function tickCourse(state: GameState, date: string): void {
  const { course, profile } = state.career;
  if (!course || course.ready > date) return;
  profile.licence = course.level;
  state.career.course = null;
  bump(profile, 'courses');
  learn(profile, 'tactics', 0.6);
  addMessage(state, 'career', `Tens a ${LICENCE_NAMES[profile.licence]}`, {
    body: `Já podes treinar: ${LICENCE_SCOPE[profile.licence]}. O curso também melhorou a tua tática.`,
  });
  celebrate(state);
}

/** Falta licença para a divisão do clube atual? */
export const missingLicence = (state: GameState): LicenceLevel | null => {
  const need = requiredLicence(levelOfClub(state, state.userClubId));
  return state.career.profile.licence < need ? need : null;
};

// ---------------------------------------------------------------- criação e clubes

export function emptyCareer(input: CoachInput, level: number, reputation: number, date: string): CareerState {
  const wage = coachWage(level, reputation);
  return {
    profile: createProfile(input, level, date, wage * 3),
    contract: { wage, until: Number(date.slice(0, 4)) + 2 },
    course: null,
    staff: { assistant: null, goalkeeping: null, fitness: null, scout: null },
    coaches: {},
    vacancies: {},
  };
}

/** Começa uma passagem pelo clube atual. */
export function openSpell(state: GameState, from = currentDate(state)): void {
  const club = state.clubs[state.userClubId]!;
  const p = state.career.profile;
  p.spells.push({
    clubId: club.id,
    clubName: club.name,
    divisionName: state.divisions[club.divisionId]?.name ?? '',
    from,
    to: null,
    end: null,
    matches: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0,
    seasons: 0,
    titles: [],
  });
  reachDivision(state);
  fillCoaches(state);
}

export function closeSpell(state: GameState, end: ExitReason): void {
  const spell = currentSpell(state.career.profile);
  if (!spell) return;
  spell.to = currentDate(state);
  spell.end = end;
}

function reachDivision(state: GameState) {
  const p = state.career.profile;
  p.records.bestLevel = Math.min(record(p, 'bestLevel') || 7, levelOfClub(state, state.userClubId));
}

/** Equipa técnica de partida no clube atual. */
export function resetStaff(state: GameState): void {
  state.career.staff = startingStaff(state);
}

// ---------------------------------------------------------------- jogos

export interface CareerMatch {
  gf: number;
  ga: number;
  league: boolean;
  rivalry: RivalryLevel;
  atHome: boolean;
  full: boolean;
  output: MatchOutput | null;
}

/** Contas, séries e experiência depois de cada jogo do treinador. */
export function careerMatch(state: GameState, m: CareerMatch): void {
  const p = state.career.profile;
  const spell = currentSpell(p);
  if (!spell) return;
  const won = m.gf > m.ga;
  const lost = m.gf < m.ga;
  spell.matches++;
  spell.goalsFor += m.gf;
  spell.goalsAgainst += m.ga;
  if (won) spell.wins++;
  else if (lost) spell.losses++;
  else spell.draws++;

  const r = p.records;
  r.winStreak = won ? record(p, 'winStreak') + 1 : 0;
  r.unbeaten = lost ? 0 : record(p, 'unbeaten') + 1;
  best(p, 'bestWinStreak', r.winStreak);
  best(p, 'bestUnbeaten', r.unbeaten);
  if (won) best(p, 'biggestWin', m.gf - m.ga);
  if (m.ga === 0) bump(p, 'cleanSheets');
  if (m.atHome && m.full) bump(p, 'fullHouse');
  if (m.league) {
    bump(p, 'seasonMatches');
    if (lost) bump(p, 'seasonLosses');
  }
  if (m.rivalry > 0) {
    if (won) bump(p, 'derbyWins');
    r.derbyStreak = won ? record(p, 'derbyStreak') + 1 : 0;
    best(p, 'bestDerbyStreak', r.derbyStreak);
  }
  const side = m.atHome ? 'home' : 'away';
  let diff = 0;
  let behind = false;
  let red = false;
  for (const e of m.output?.events ?? []) {
    if (e.type === 'goal') {
      diff += e.side === side ? 1 : -1;
      behind ||= diff < 0;
    } else if (e.type === 'red' && e.side === side) red = true;
  }
  if (won && behind) bump(p, 'comebacks');

  learn(p, 'tactics', won ? 0.014 : 0.009);
  learn(p, 'motivation', won ? 0.016 : 0.006);
  learn(p, 'discipline', red ? 0.002 : 0.011);
  const young = Object.keys(m.output?.ratings ?? {}).filter((id) => {
    const x = state.players[id];
    return x && x.clubId === state.userClubId && x.age <= 21;
  }).length;
  learn(p, 'youth', Math.min(5, young) * 0.004);
  celebrate(state);
}

export function careerSigning(state: GameState): void {
  bump(state.career.profile, 'signings');
  learn(state.career.profile, 'negotiation', 0.06);
  celebrate(state);
}

export function careerDebut(state: GameState): void {
  bump(state.career.profile, 'debuts');
  learn(state.career.profile, 'youth', 0.08);
}

/** Verifica conquistas e avisa das novas. */
export function celebrate(state: GameState): Achievement[] {
  const fresh = unlockAchievements(state.career.profile, currentDate(state));
  for (const a of fresh) addMessage(state, 'career', `${a.icon} Conquista: ${a.title}`, { body: a.text });
  return fresh;
}

// ---------------------------------------------------------------- mês e época

/** Salário do treinador e da equipa técnica; falta de licença pesa na direção. */
export function careerMonth(state: GameState, month: string): void {
  if (state.board.fired) return;
  state.career.profile.savings += state.career.contract.wage;
  expense(state, state.userClubId, 'staff', state.career.contract.wage + staffCost(state), month);
}

/** Fim da época: títulos, subidas e objetivos no percurso. Chamar antes das mudanças de divisão. */
export function careerSeasonEnd(state: GameState, summary: SeasonSummary, comps: readonly CompetitionState[]): void {
  const p = state.career.profile;
  const spell = currentSpell(p);
  if (!spell) return;
  const level = levelOfClub(state, state.userClubId);
  const won = comps.filter((c) => c.kind !== 'stage' && summary.titles?.includes(c.name));
  const leagues = won.filter((c) => c.kind === 'league').length;
  const cups = won.length - leagues;
  spell.seasons++;
  spell.titles.push(...won.map((c) => ({ year: summary.year, name: c.name })));
  bump(p, 'leagues', leagues);
  bump(p, 'cups', cups);
  if (leagues > 0 && cups > 0) bump(p, 'doubles');
  if (leagues > 0 && level === 1) bump(p, 'topLeagues');
  if (summary.user.objectiveMet) bump(p, 'objectives');
  if (summary.user.objectiveMet && summary.user.objective === 'survive') bump(p, 'survivals');
  if (summary.user.promoted) {
    bump(p, 'promotions');
    if (p.spells[0]!.clubId === state.userClubId) bump(p, 'homePromotions');
  }
  if ((summary.user.promoted || won.length > 0) && p.spells.some((s) => s.end === 'sacked')) bump(p, 'phoenix');
  if (record(p, 'seasonMatches') >= 20 && record(p, 'seasonLosses') === 0) bump(p, 'unbeatenSeasons');
}

/** Época nova: mais um ano, contas da época a zero e licença para a divisão nova. */
export function careerNewSeason(state: GameState): void {
  const p = state.career.profile;
  p.age++;
  p.records.seasonMatches = 0;
  p.records.seasonLosses = 0;
  fillCoaches(state);
  const spell = currentSpell(p);
  if (spell) {
    const club = state.clubs[state.userClubId]!;
    spell.divisionName = state.divisions[club.divisionId]?.name ?? spell.divisionName;
    reachDivision(state);
    const need = missingLicence(state);
    if (need) {
      addMessage(state, 'board', `Precisas da ${LICENCE_NAMES[need]}`, {
        body: `A ${spell.divisionName} exige esta licença. Enquanto não a tiveres, a confiança da direção desce todos os meses. Inscreve-te no curso em Carreira.`,
      });
    }
  }
  celebrate(state);
}

/** Fim de contrato: com a direção contente renova; senão o treinador sai. Devolve true se saiu. */
export function contractEnds(state: GameState): boolean {
  const c = state.career.contract;
  if (state.board.fired || c.until > state.season.year + 1) return false;
  if (state.board.confidence < 45) return true;
  const club = state.clubs[state.userClubId]!;
  const wage = Math.max(c.wage, coachWage(levelOfClub(state, club.id), club.reputation));
  state.career.contract = { wage, until: state.season.year + 3 };
  addMessage(state, 'career', `${club.name} renova contigo`, { body: `Contrato novo: ${contractText({ wage, years: 2 })}.` });
  return false;
}

// ---------------------------------------------------------------- gravações antigas

/** Constrói o percurso a partir do histórico de uma gravação anterior à Parte 7D. */
export function rebuildCareer(state: GameState): void {
  const p = state.career.profile;
  if (p.spells.length > 0) return;
  const levelOf = (divisionId: string | undefined) => state.divisions[divisionId ?? '']?.level;
  for (const s of state.history) {
    const row = s.divisions[0]?.table.find((r) => r.clubId === s.user.clubId);
    let spell = p.spells[p.spells.length - 1];
    if (!spell || spell.clubId !== s.user.clubId) {
      if (spell) Object.assign(spell, { to: `${s.year}-07-01`, end: 'moved' });
      spell = {
        clubId: s.user.clubId, clubName: row?.name ?? state.clubs[s.user.clubId]?.name ?? s.user.clubId, divisionName: s.user.divisionName,
        from: `${s.year}-07-01`, to: null, end: null,
        matches: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, seasons: 0, titles: [],
      };
      p.spells.push(spell);
    }
    spell.seasons++;
    spell.divisionName = s.user.divisionName;
    if (row) {
      spell.matches += row.played;
      spell.wins += row.won;
      spell.draws += row.drawn;
      spell.losses += row.lost;
      spell.goalsFor += row.goalsFor;
      spell.goalsAgainst += row.goalsAgainst;
      if (row.played >= 20 && row.lost === 0) bump(p, 'unbeatenSeasons');
    }
    for (const name of s.titles ?? []) {
      spell.titles.push({ year: s.year, name });
      bump(p, name === s.user.divisionName ? 'leagues' : 'cups');
    }
    if (s.user.objectiveMet) bump(p, 'objectives');
    if (s.user.objectiveMet && s.user.objective === 'survive') bump(p, 'survivals');
    if (s.user.promoted) {
      bump(p, 'promotions');
      if (p.spells[0]!.clubId === s.user.clubId) bump(p, 'homePromotions');
    }
    const level = levelOf(s.divisions[0]?.divisionId);
    if (level) {
      if (s === state.history[0]) p.records.startLevel = level;
      p.records.bestLevel = Math.min(record(p, 'bestLevel'), level);
    }
  }
  const last = currentSpell(p);
  if (!last || last.clubId !== state.userClubId) {
    const start = state.history.length > 0 ? currentDate(state) : `${state.season.year}-07-01`;
    if (last) Object.assign(last, { to: start, end: 'moved' });
    openSpell(state, start);
  }
  // Jogos já feitos na época em curso pelo clube atual.
  const spell = currentSpell(p)!;
  for (const comp of state.season.competitions) {
    for (const f of comp.fixtures) {
      const r = comp.results[f.id];
      if (!r || (f.homeClubId !== state.userClubId && f.awayClubId !== state.userClubId)) continue;
      const home = f.homeClubId === state.userClubId;
      const [gf, ga] = home ? [r.homeGoals, r.awayGoals] : [r.awayGoals, r.homeGoals];
      spell.matches++;
      spell.goalsFor += gf;
      spell.goalsAgainst += ga;
      if (gf > ga) spell.wins++;
      else if (gf < ga) spell.losses++;
      else spell.draws++;
      if (comp.kind === 'league') {
        bump(p, 'seasonMatches');
        if (gf < ga) bump(p, 'seasonLosses');
      }
    }
  }
  if (state.board.fired) closeSpell(state, 'sacked');
  fillCoaches(state);
  celebrate(state);
}

/** Cópia do perfil, pronta a enviar ou a guardar fora da gravação. */
export const exportProfile = (state: GameState): CoachProfile => structuredClone(state.career.profile);
