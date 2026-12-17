// Monta o mundo a partir da pirâmide (src/data/pyramid/), dos clubes reais
// (src/data/leagues/) e dos plantéis reais (src/data/squads/), tudo validado com Zod.
// As divisões sem clubes reais suficientes ficam completas com clubes genéricos.
// Sem dependências do Vite: corre no browser, no Vitest e em scripts Node.

import { buildRealSquad, type ClubContext } from '../engine/playerGenerator';
import { createGenericClubs } from '../engine/season/generic';
import type { Rivalry } from '../engine/season/types';
import { loadJuniors, type JuniorTeams } from './juniors';
import { loadRivalries } from './rivalries';
import {
  ClubsFileSchema,
  PyramidFileSchema,
  SquadFileSchema,
  type Association,
  type Club,
  type Cup,
  type Division,
  type Player,
  type PyramidFile,
} from './schemas';

export interface World {
  season: string;
  associations: Association[];
  divisions: Division[];
  cups: Cup[];
  clubs: Club[];
  /** Plantéis reais (só dos clubes com ficheiro); os outros são gerados quando são precisos. */
  playersByClub: Record<string, Player[]>;
  rivalries: Rivalry[];
  /** Juniores reais (maiores de 18 anos) por clube. */
  juniorsByClub: JuniorTeams;
  /** Problemas encontrados nos ficheiros (em PT-PT). */
  warnings: string[];
}

export interface WorldFiles {
  pyramid: unknown;
  /** Conteúdo dos ficheiros de clubes (um por divisão). */
  clubFiles: readonly unknown[];
  /** Plantéis reais por clubId. */
  squadFiles: Record<string, unknown>;
  /** Juniores reais por clubId; sem isto usam-se os incluídos no jogo. */
  juniors?: JuniorTeams;
}

type Issue = { path: readonly PropertyKey[]; message: string };

export function formatIssues(error: { issues: readonly Issue[] }, max = 5): string {
  const lines = error.issues.slice(0, max).map((i) => `${i.path.map(String).join('.') || '(raiz)'}: ${i.message}`);
  const more = error.issues.length > max ? ` (e mais ${error.issues.length - max})` : '';
  return lines.join('; ') + more;
}

export function parsePyramid(raw: unknown): PyramidFile {
  const parsed = PyramidFileSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`Ficheiro da pirâmide inválido: ${formatIssues(parsed.error)}`);
  return parsed.data;
}

/** Clubes reais de todos os ficheiros, verificados contra a pirâmide. */
function realClubs(pyramid: PyramidFile, clubFiles: readonly unknown[], warnings: string[]): Club[] {
  const divisions = new Map(pyramid.divisions.map((d) => [d.id, d]));
  const byId = new Map<string, Club>();
  clubFiles.forEach((raw, i) => {
    const parsed = ClubsFileSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`Ficheiro de clubes n.º ${i + 1} inválido: ${formatIssues(parsed.error)}`);
    }
    for (const club of parsed.data.clubs) {
      if (!divisions.has(club.divisionId)) {
        warnings.push(`${club.name}: a divisão ${club.divisionId} não existe na pirâmide; clube ignorado.`);
        continue;
      }
      if (byId.has(club.id)) throw new Error(`O clube ${club.id} aparece duas vezes.`);
      byId.set(club.id, club);
    }
  });
  return [...byId.values()];
}

/** Divisões completas: clubes reais primeiro, o resto genérico. */
function fillDivisions(pyramid: PyramidFile, real: Club[], warnings: string[]): Club[] {
  const year = Number(pyramid.season.slice(0, 4));
  const assocs = [...pyramid.associations].sort((a, b) => a.order - b.order).map((a) => a.name);
  const takenIds = new Set(real.map((c) => c.id));
  const takenPlaces = new Set(real.map((c) => c.town));
  const clubs: Club[] = [];
  pyramid.divisions.forEach((division, d) => {
    let mine = real.filter((c) => c.divisionId === division.id);
    if (mine.length > division.teamCount) {
      warnings.push(
        `${division.name}: há ${mine.length} clubes para ${division.teamCount} lugares; ficam de fora ${mine
          .slice(division.teamCount)
          .map((c) => c.name)
          .join(', ')}.`,
      );
      mine = mine.slice(0, division.teamCount);
    }
    clubs.push(...mine);
    const missing = division.teamCount - mine.length;
    if (missing <= 0) return;
    const generic = createGenericClubs(division, missing, year, takenIds, takenPlaces, 0, (i) =>
      division.association ?? assocs[(i * 7 + d * 3) % assocs.length]!,
    );
    for (const c of generic) {
      takenIds.add(c.id);
      takenPlaces.add(c.town);
    }
    clubs.push(...generic);
  });
  return clubs;
}

/** Plantéis reais dos clubes com ficheiro (atributos estimados). */
function realSquads(world: Omit<World, 'playersByClub'>, squadFiles: Record<string, unknown>): Record<string, Player[]> {
  const seasonEndYear = Number(world.season.slice(0, 4)) + 1;
  const clubs = new Map(world.clubs.map((c) => [c.id, c]));
  const divisions = new Map(world.divisions.map((d) => [d.id, d]));
  const playersByClub: Record<string, Player[]> = {};
  for (const [clubId, raw] of Object.entries(squadFiles)) {
    const club = clubs.get(clubId);
    if (!club) {
      world.warnings.push(`squads/${clubId}.json não corresponde a nenhum clube.`);
      continue;
    }
    const squad = SquadFileSchema.safeParse(raw);
    if (!squad.success) {
      world.warnings.push(`squads/${clubId}.json inválido, o plantel vai ser gerado. ${formatIssues(squad.error)}`);
      continue;
    }
    const ctx: ClubContext = {
      clubId,
      divisionLevel: divisions.get(club.divisionId)!.level,
      reputation: club.reputation,
      seasonEndYear,
    };
    playersByClub[clubId] = buildRealSquad(squad.data, ctx);
  }
  return playersByClub;
}

export function loadWorld({ pyramid: rawPyramid, clubFiles, squadFiles, juniors }: WorldFiles): World {
  const pyramid = parsePyramid(rawPyramid);
  const warnings: string[] = [];
  const real = realClubs(pyramid, clubFiles, warnings);
  const clubs = fillDivisions(pyramid, real, warnings);
  const base = {
    season: pyramid.season,
    associations: [...pyramid.associations].sort((a, b) => a.order - b.order),
    divisions: pyramid.divisions,
    cups: pyramid.cups,
    clubs,
    rivalries: loadRivalries(new Set(clubs.map((c) => c.id))),
    juniorsByClub: juniors ?? loadJuniors(new Set(clubs.map((c) => c.id))),
    warnings,
  };
  return { ...base, playersByClub: realSquads(base, squadFiles) };
}
