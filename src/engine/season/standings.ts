// Classificação: 3 pontos por vitória, 1 por empate.
// Desempate: pontos, diferença de golos, golos marcados, confronto direto e, por fim, nome.

import type { Fixture } from '../../data/schemas';
import type { StoredResult } from './types';

export type FormResult = 'V' | 'E' | 'D';

export interface StandingRow {
  clubId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  /** Últimos 5 jogos, do mais antigo para o mais recente. */
  form: FormResult[];
}

const emptyRow = (clubId: string): StandingRow => ({
  clubId, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDiff: 0, points: 0, form: [],
});

function addResult(row: StandingRow, gf: number, ga: number) {
  row.played++;
  row.goalsFor += gf;
  row.goalsAgainst += ga;
  row.goalDiff = row.goalsFor - row.goalsAgainst;
  if (gf > ga) { row.won++; row.points += 3; row.form.push('V'); }
  else if (gf === ga) { row.drawn++; row.points += 1; row.form.push('E'); }
  else { row.lost++; row.form.push('D'); }
}

function table(
  clubIds: readonly string[],
  fixtures: readonly Fixture[],
  results: Readonly<Record<string, StoredResult>>,
): Map<string, StandingRow> {
  const rows = new Map(clubIds.map((id) => [id, emptyRow(id)]));
  const played = fixtures.filter((f) => results[f.id]).sort((a, b) => a.round - b.round);
  for (const f of played) {
    const r = results[f.id]!;
    const home = rows.get(f.homeClubId);
    const away = rows.get(f.awayClubId);
    if (home) addResult(home, r.homeGoals, r.awayGoals);
    if (away) addResult(away, r.awayGoals, r.homeGoals);
  }
  return rows;
}

export function computeStandings(
  clubIds: readonly string[],
  fixtures: readonly Fixture[],
  results: Readonly<Record<string, StoredResult>>,
  clubNames: Readonly<Record<string, string>> = {},
): StandingRow[] {
  const rows = [...table(clubIds, fixtures, results).values()];
  const key = (r: StandingRow) => `${r.points}|${r.goalDiff}|${r.goalsFor}`;
  const byMain = (a: StandingRow, b: StandingRow) =>
    b.points - a.points || b.goalDiff - a.goalDiff || b.goalsFor - a.goalsFor;
  rows.sort(byMain);

  // Confronto direto entre as equipas empatadas em pontos, diferença e golos marcados.
  const out: StandingRow[] = [];
  for (let i = 0; i < rows.length; ) {
    let j = i + 1;
    while (j < rows.length && key(rows[j]!) === key(rows[i]!)) j++;
    const group = rows.slice(i, j);
    if (group.length > 1) {
      const ids = group.map((r) => r.clubId);
      const idSet = new Set(ids);
      const h2h = table(ids, fixtures.filter((f) => idSet.has(f.homeClubId) && idSet.has(f.awayClubId)), results);
      group.sort((a, b) => {
        const ha = h2h.get(a.clubId)!;
        const hb = h2h.get(b.clubId)!;
        return (
          hb.points - ha.points ||
          hb.goalDiff - ha.goalDiff ||
          hb.goalsFor - ha.goalsFor ||
          (clubNames[a.clubId] ?? a.clubId).localeCompare(clubNames[b.clubId] ?? b.clubId, 'pt')
        );
      });
    }
    out.push(...group);
    i = j;
  }
  for (const r of out) r.form = r.form.slice(-5);
  return out;
}
