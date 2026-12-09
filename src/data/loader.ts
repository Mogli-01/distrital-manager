// Carrega a liga, valida com Zod e monta os plantéis:
// usa src/data/squads/<clubId>.json quando existe; senão gera o plantel.
// Sem dependências do Vite: corre no browser, no Vitest e em scripts Node.

import { buildRealSquad, generateSquad, type ClubContext } from '../engine/playerGenerator';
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

function formatIssues(error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] }): string {
  return error.issues.map((i) => `${i.path.map(String).join('.') || '(raiz)'}: ${i.message}`).join('; ');
}

/** Monta o mundo a partir do ficheiro da liga e dos ficheiros de plantel (por clubId). */
export function loadWorld(rawLeague: unknown, squadFiles: Record<string, unknown>): World {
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
