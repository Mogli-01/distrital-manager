// Dados incluídos no build (só funciona com Vite/Vitest, por causa do import.meta.glob).

import pyramidJson from './pyramid/piramide-2026-27.json';
import { loadWorld, type World, type WorldFiles } from './loader';

const squadModules = import.meta.glob<unknown>('./squads/*.json', { eager: true, import: 'default' });
const clubModules = import.meta.glob<unknown>('./leagues/*.json', { eager: true, import: 'default' });

const fileId = (path: string) => path.replace(/^.*\//, '').replace(/\.json$/, '');

/** Ficheiros de plantel por clubId (ex.: "./squads/grandolense.json" → "grandolense"). */
export function squadFilesById(): Record<string, unknown> {
  return Object.fromEntries(Object.entries(squadModules).map(([path, content]) => [fileId(path), content]));
}

export function clubFiles(): unknown[] {
  return Object.keys(clubModules)
    .sort()
    .map((k) => clubModules[k]);
}

export { pyramidJson };

/** Ficheiros incluídos no jogo, antes das alterações do Editor. */
export function bundledFiles(): WorldFiles {
  return { pyramid: pyramidJson, clubFiles: clubFiles(), squadFiles: squadFilesById() };
}

export function loadBundledWorld(): World {
  return loadWorld(bundledFiles());
}

/**
 * Mundo de uma só divisão (a I Divisão da AF Setúbal, sem as outras): para os
 * testes do motor que não precisam da pirâmide inteira. As divisões vizinhas
 * são criadas com clubes genéricos quando o clube do jogador sobe ou desce.
 */
export function loadBundledLeague(divisionId = 'af-setubal-1div'): World {
  const world = loadBundledWorld();
  const division = world.divisions.find((d) => d.id === divisionId);
  if (!division) throw new Error(`A divisão ${divisionId} não existe`);
  const clubs = world.clubs.filter((c) => c.divisionId === divisionId);
  const ids = new Set(clubs.map((c) => c.id));
  return {
    ...world,
    associations: [],
    cups: [],
    divisions: [division],
    clubs,
    playersByClub: Object.fromEntries(Object.entries(world.playersByClub).filter(([id]) => ids.has(id))),
  };
}
