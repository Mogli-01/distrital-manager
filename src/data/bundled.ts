// Dados incluídos no build (só funciona com Vite/Vitest, por causa do import.meta.glob).

import leagueJson from './leagues/af-setubal-1div-2026-27.json';
import { loadWorld, type World } from './loader';

const squadModules = import.meta.glob<unknown>('./squads/*.json', { eager: true, import: 'default' });

/** Ficheiros de plantel por clubId (ex.: "./squads/grandolense.json" → "grandolense"). */
export function squadFilesById(): Record<string, unknown> {
  const byId: Record<string, unknown> = {};
  for (const [path, content] of Object.entries(squadModules)) {
    byId[path.replace(/^.*\//, '').replace(/\.json$/, '')] = content;
  }
  return byId;
}

export { leagueJson };

export function loadBundledWorld(): World {
  return loadWorld(leagueJson, squadFilesById());
}
