// Competições de uma época: ligas (com séries), fases de subida e taças.
// Tudo determinístico: sorteios com a seed da época.

import type { Club, Cup, Division } from '../../data/schemas';
import { knockoutWinner } from '../match/engine';
import { createRng, deriveSeed, hashString } from '../rng';
import { buildFixtures, cupDates, matchDates, roundRobinPairs, sundaysAfter } from './calendar';
import { clubsWithSquads, detailedSeries, ensureSquad, pruneSquads, SERIES_LETTERS, splitSeries } from './pyramid';
import { computeStandings, type StandingRow } from './standings';
import type { CompetitionState, GameState, KnockoutState } from './types';

// ---------------------------------------------------------------- consultas

export const isKnockout = (c: CompetitionState) => !!c.knockout;

export function compFinished(c: CompetitionState): boolean {
  if (c.knockout) return c.knockout.winners.length > 0;
  return c.fixtures.every((f) => c.results[f.id]);
}

export function standingsOf(state: GameState, comp: CompetitionState): StandingRow[] {
  const names = Object.fromEntries(comp.clubIds.map((id) => [id, state.clubs[id]?.name ?? id]));
  return computeStandings(comp.clubIds, comp.fixtures, comp.results, names);
}

/** Liga (fase regular) em que o clube joga. */
export function leagueCompOf(state: GameState, clubId: string): CompetitionState | undefined {
  return state.season.competitions.find((c) => c.kind === 'league' && c.clubIds.includes(clubId));
}

export function compById(state: GameState, id: string): CompetitionState | undefined {
  return state.season.competitions.find((c) => c.id === id);
}

/** Séries da fase regular de uma divisão. */
export function seriesOf(state: GameState, divisionId: string): CompetitionState[] {
  return state.season.competitions.filter((c) => c.kind === 'league' && c.divisionId === divisionId);
}

export function stageOf(state: GameState, divisionId: string): CompetitionState | undefined {
  return state.season.competitions.find((c) => c.kind === 'stage' && c.divisionId === divisionId);
}

// ---------------------------------------------------------------- criação

function leagueComps(state: GameState, division: Division, year: number, seed: number): CompetitionState[] {
  const clubIds = Object.values(state.clubs)
    .filter((c) => c.divisionId === division.id)
    .map((c) => c.id)
    // Ordem baralhada pela seed, para o calendário mudar de época para época.
    .sort((a, b) => hashString(`${seed}:${a}`) - hashString(`${seed}:${b}`));
  const groups = splitSeries(state, division, clubIds);
  return groups
    .filter((ids) => ids.length >= 2)
    .map((ids, i) => {
      const multi = groups.length > 1;
      const id = multi ? `${division.id}-s${i + 1}` : division.id;
      const shuffled = [...ids].sort((a, b) => hashString(`${seed}:${a}`) - hashString(`${seed}:${b}`));
      const detailed = detailedSeries(state, division.id, shuffled, groups.length);
      return {
        id,
        name: multi ? `${division.name} — Série ${SERIES_LETTERS[i]}` : division.name,
        kind: 'league' as const,
        divisionId: division.id,
        series: multi ? i + 1 : 0,
        clubIds: shuffled,
        fixtures: buildFixtures(id, year, shuffled, matchDates(year, (shuffled.length - (shuffled.length % 2 === 0 ? 1 : 0)) * 2)),
        results: {},
        teamOfRound: {},
        detailed,
      };
    });
}

/** Quantas eliminatórias são precisas para chegar de `entries` a `stopAt` clubes. */
export function knockoutRounds(entries: Record<string, string[]>, stopAt: number): number {
  const last = Math.max(0, ...Object.keys(entries).map(Number));
  let alive = 0;
  let r = 0;
  while (r < 60) {
    r++;
    alive += entries[String(r)]?.length ?? 0;
    alive = Math.ceil(alive / 2);
    if (r >= last && alive <= stopAt) return r;
  }
  return r;
}

const levelOf = (state: GameState, clubId: string) => {
  const c = state.clubs[clubId];
  return c ? (state.divisions[c.divisionId]?.level ?? 99) : 99;
};

function cupEntries(state: GameState, cup: Cup, clubs: readonly Club[]): Record<string, string[]> {
  const entries: Record<string, string[]> = {};
  for (const entry of cup.entries) {
    const divisions = Object.values(state.divisions).filter((d) => d.level === entry.level);
    for (const d of divisions) {
      let ids = clubs.filter((c) => c.divisionId === d.id);
      if (entry.topPerDivision) {
        ids = [...ids].sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id)).slice(0, entry.topPerDivision);
      }
      (entries[String(entry.round)] ??= []).push(...ids.map((c) => c.id));
    }
  }
  return entries;
}

function knockoutComp(
  id: string,
  name: string,
  kind: 'cup' | 'stage',
  divisionId: string | null,
  entries: Record<string, string[]>,
  stopAt: number,
  dates: string[],
): CompetitionState {
  const clubIds = [...new Set(Object.values(entries).flat())];
  const knockout: KnockoutState = { dates, entries, alive: [], byes: [], round: 0, stopAt, winners: [] };
  return { id, name, kind, divisionId, series: 0, clubIds, fixtures: [], results: {}, teamOfRound: {}, detailed: false, knockout };
}

function cupComps(state: GameState, year: number): CompetitionState[] {
  const clubs = Object.values(state.clubs);
  const comps: CompetitionState[] = [];
  for (const cup of state.cups) {
    if (cup.scope === 'national') {
      const entries = cupEntries(state, cup, clubs);
      if (Object.values(entries).flat().length < 2) continue;
      comps.push(knockoutComp(cup.id, cup.name, 'cup', null, entries, 1, cupDates(year, knockoutRounds(entries, 1), 0)));
      continue;
    }
    for (const assoc of state.associations) {
      const ids = clubs.filter((c) => c.association === assoc.name && state.divisions[c.divisionId]?.association === assoc.name);
      if (ids.length < 2) continue;
      const entries = { '1': ids.map((c) => c.id).sort() };
      comps.push(
        knockoutComp(
          `${cup.id}-${assoc.id}`,
          cup.name.replace('{associação}', assoc.name.replace(/^AF /, '')),
          'cup',
          null,
          entries,
          1,
          cupDates(year, knockoutRounds(entries, 1), 1),
        ),
      );
    }
  }
  return comps;
}

/** Todas as competições de uma época nova. */
export function createCompetitions(state: GameState, year: number, seed: number): CompetitionState[] {
  const comps: CompetitionState[] = [];
  for (const division of Object.values(state.divisions).sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))) {
    comps.push(...leagueComps(state, division, year, seed));
  }
  comps.push(...cupComps(state, year));
  // Plantéis para quem joga lance a lance; os outros clubes gerados ficam sem plantel.
  const keep = new Set(comps.filter((c) => c.detailed).flatMap((c) => c.clubIds));
  pruneSquads(state, keep);
  const withSquad = clubsWithSquads(state);
  for (const id of keep) ensureSquad(state, id, withSquad);
  return comps;
}

// ---------------------------------------------------------------- eliminatórias

/** Nome da eliminatória a partir de quantos clubes ainda estão em prova. */
export function knockoutRoundName(comp: CompetitionState, round: number): string {
  const ko = comp.knockout;
  if (!ko) return `Jornada ${round}`;
  const playing = comp.fixtures.filter((f) => f.round === round).length;
  if (comp.kind === 'stage') return `${round}.ª eliminatória`;
  const last = round === ko.dates.length;
  if (last && playing === 1) return 'Final';
  if (round === ko.dates.length - 1 && playing === 2) return 'Meias-finais';
  if (round === ko.dates.length - 2 && playing === 4) return 'Quartos de final';
  if (round === ko.dates.length - 3 && playing === 8) return 'Oitavos de final';
  return `${round}.ª eliminatória`;
}

function roundPlayed(comp: CompetitionState): boolean {
  return comp.fixtures.filter((f) => f.round === comp.knockout!.round).every((f) => comp.results[f.id]);
}

/** Depois de jogada a eliminatória: passam os vencedores e os isentos. */
function resolveRound(comp: CompetitionState): void {
  const ko = comp.knockout!;
  if (ko.round === 0 || !roundPlayed(comp)) return;
  const winners = comp.fixtures
    .filter((f) => f.round === ko.round)
    .map((f) => (knockoutWinner(comp.results[f.id]!) === 'home' ? f.homeClubId : f.awayClubId));
  ko.alive = [...ko.byes, ...winners];
  ko.byes = [];
  const later = Object.keys(ko.entries).some((r) => Number(r) > ko.round);
  if (!later && ko.alive.length <= ko.stopAt) ko.winners = [...ko.alive];
}

/** Sorteia a eliminatória seguinte (se for o dia dela). */
function drawRound(state: GameState, comp: CompetitionState, date: string): void {
  const ko = comp.knockout!;
  const round = ko.round + 1;
  if (ko.dates[round - 1] !== date) return;
  const participants = [...ko.alive, ...(ko.entries[String(round)] ?? [])].filter((id) => state.clubs[id]);
  ko.round = round;
  ko.alive = [];
  const rng = createRng(deriveSeed(state.season.seed, `draw-${comp.id}-${round}`));
  const pool = [...participants].sort();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  // Número ímpar: fica isento o clube da divisão mais alta (o primeiro sorteado, em caso de empate).
  ko.byes = [];
  if (pool.length % 2 === 1) {
    let best = 0;
    pool.forEach((id, i) => {
      if (levelOf(state, id) < levelOf(state, pool[best]!)) best = i;
    });
    ko.byes.push(pool.splice(best, 1)[0]!);
  }
  for (let i = 0; i + 1 < pool.length; i += 2) {
    let [home, away] = [pool[i]!, pool[i + 1]!];
    // Na Taça joga em casa o clube da divisão mais baixa.
    if (levelOf(state, away) > levelOf(state, home)) [home, away] = [away, home];
    comp.fixtures.push({ id: `${comp.id}-${state.season.year}-e${round}-${i / 2 + 1}`, round, homeClubId: home, awayClubId: away, date });
  }
  if (pool.length === 0) resolveRound(comp);
}

// ---------------------------------------------------------------- fases de subida

/** Classificados de uma divisão para a fase de subida (logo a seguir aos que sobem diretamente). */
export function stageQualifiers(state: GameState, division: Division): string[] {
  const stage = division.promotionStage;
  if (!stage) return [];
  const out: string[] = [];
  for (const comp of seriesOf(state, division.id)) {
    const rows = standingsOf(state, comp);
    out.push(...rows.slice(division.promotionSpots, division.promotionSpots + stage.fromEachSeries).map((r) => r.clubId));
  }
  return out;
}

/** Cria as fases de subida das divisões cuja fase regular acabou. */
function createStages(state: GameState, after: string): void {
  for (const division of Object.values(state.divisions)) {
    const stage = division.promotionStage;
    if (!stage || stageOf(state, division.id)) continue;
    const series = seriesOf(state, division.id);
    if (series.length === 0 || !series.every(compFinished)) continue;
    const qualifiers = stageQualifiers(state, division);
    if (qualifiers.length < 2) continue;
    const lastDate = series.flatMap((c) => c.fixtures.map((f) => f.date)).sort().at(-1) ?? after;
    const from = lastDate > after ? lastDate : after;
    const id = `${division.id}-fase`;
    const name = `${division.name} — ${stage.name}`;
    if (stage.type === 'group') {
      const rounds = roundRobinPairs(qualifiers).length;
      state.season.competitions.push({
        id,
        name,
        kind: 'stage',
        divisionId: division.id,
        series: 0,
        clubIds: qualifiers,
        fixtures: buildFixtures(id, state.season.year, qualifiers, sundaysAfter(from, rounds)),
        results: {},
        teamOfRound: {},
        detailed: series.some((c) => c.detailed),
      });
    } else {
      const entries = { '1': qualifiers };
      const comp = knockoutComp(id, name, 'stage', division.id, entries, stage.promoted, sundaysAfter(from, knockoutRounds(entries, stage.promoted)));
      comp.detailed = series.some((c) => c.detailed);
      state.season.competitions.push(comp);
    }
  }
}

// ---------------------------------------------------------------- dias de jogo

/** Próxima data com jogos (ou com sorteio de uma eliminatória); null se a época acabou. */
export function nextDate(state: GameState): string | null {
  let best: string | null = null;
  const consider = (d: string | undefined) => {
    if (d && (!best || d < best)) best = d;
  };
  for (const comp of state.season.competitions) {
    for (const f of comp.fixtures) if (!comp.results[f.id]) consider(f.date);
    const ko = comp.knockout;
    if (ko && ko.winners.length === 0 && ko.round < ko.dates.length && (ko.round === 0 || roundPlayed(comp))) {
      consider(ko.dates[ko.round]);
    }
  }
  return best;
}

/**
 * Prepara o próximo dia: resolve eliminatórias já jogadas, cria fases de subida
 * e faz os sorteios desse dia. Pode ser chamada várias vezes (não repete nada).
 */
export function prepareNextDay(state: GameState): string | null {
  for (let guard = 0; guard < 20; guard++) {
    for (const comp of state.season.competitions) if (comp.knockout) resolveRound(comp);
    createStages(state, state.season.date || `${state.season.year}-08-01`);
    const date = nextDate(state);
    if (!date) return null;
    const before = state.season.competitions.reduce((n, c) => n + c.fixtures.length + (c.knockout?.round ?? 0), 0);
    for (const comp of state.season.competitions) {
      const ko = comp.knockout;
      if (ko && ko.winners.length === 0 && (ko.round === 0 || roundPlayed(comp))) drawRound(state, comp, date);
    }
    const after = state.season.competitions.reduce((n, c) => n + c.fixtures.length + (c.knockout?.round ?? 0), 0);
    // Um sorteio sem jogos (só isentos) pode mudar a próxima data: repete.
    if (after === before || state.season.competitions.some((c) => c.fixtures.some((f) => f.date === date && !c.results[f.id]))) {
      return nextDate(state);
    }
  }
  return nextDate(state);
}

export function allFinished(state: GameState): boolean {
  return state.season.competitions.every(compFinished) && nextDate(state) === null;
}

/** Fases de subida ainda por criar (para saber se a época acabou mesmo). */
export function pendingStages(state: GameState): boolean {
  return Object.values(state.divisions).some(
    (d) => d.promotionStage && !stageOf(state, d.id) && stageQualifiers(state, d).length >= 2 && seriesOf(state, d.id).length > 0,
  );
}
