// Carrega a liga, valida com Zod e monta os plantéis:
// usa src/data/squads/<clubId>.json quando existe; senão gera o plantel.

import { buildRealSquad, generateSquad, type ClubContext } from '../engine/playerGenerator';
import leagueJson from './leagues/af-setubal-1div-2026-27.json';
import {
  LeagueFileSchema,
  SquadFileSchema,
  type Club,
  type Division,
  type Player,
} from './schemas';

export interface World {
  season: string;
  division: Division;
  clubs: Club[];
  playersByClub: Record<string, Player[]>;
  /** Problemas encontrados nos ficheiros de plantel (em PT-PT). */
  warnings: string[];
}

const squadModules = import.meta.glob<unknown>('./squads/*.json', { eager: true, import: 'default' });

/** Ficheiros de plantel por clubId (ex.: "./squads/grandolense.json" → "grandolense"). */
export function squadFilesById(): Record<string, unknown> {
  const byId: Record<string, unknown> = {};
  for (const [path, content] of Object.entries(squadModules)) {
    const clubId = path.replace(/^.*\//, '').replace(/\.json$/, '');
    byId[clubId] = content;
  }
  return byId;
}

function formatIssues(error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] }): string {
  return error.issues.map((i) => `${i.path.map(String).join('.') || '(raiz)'}: ${i.message}`).join('; ');
}

export function loadWorld(
  rawLeague: unknown = leagueJson,
  squadFiles: Record<string, unknown> = squadFilesById(),
): World {
  const parsed = LeagueFileSchema.safeParse(rawLeague);
  if (!parsed.success) {
    throw new Error(`Ficheiro de liga inválido: ${formatIssues(parsed.error)}`);
  }
  const { season, division, clubs } = parsed.data;
  const seasonEndYear = Number(season.slice(0, 4)) + 1;
  const warnings: string[] = [];
  const clubIds = new Set(clubs.map((c) => c.id));

  for (const fileId of Object.keys(squadFiles)) {
    if (!clubIds.has(fileId)) warnings.push(`squads/${fileId}.json não corresponde a nenhum clube.`);
  }

  const playersByClub: Record<string, Player[]> = {};
  for (const club of clubs) {
    const ctx: ClubContext = {
      clubId: club.id,
      divisionLevel: division.level,
      reputation: club.reputation,
      seasonEndYear,
    };
    const raw = squadFiles[club.id];
    if (raw === undefined) {
      playersByClub[club.id] = generateSquad(ctx);
      continue;
    }
    const squad = SquadFileSchema.safeParse(raw);
    if (squad.success) {
      playersByClub[club.id] = buildRealSquad(squad.data, ctx);
    } else {
      warnings.push(`squads/${club.id}.json inválido, plantel gerado em vez dele. ${formatIssues(squad.error)}`);
      playersByClub[club.id] = generateSquad(ctx);
    }
  }

  return { season, division, clubs, playersByClub, warnings };
}
