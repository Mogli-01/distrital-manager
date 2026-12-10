// Lê os ficheiros de dados do disco (para os scripts Node, sem Vite).

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadWorld, type World } from '../src/data/loader';

const dataDir = join(import.meta.dirname, '..', 'src', 'data');
const readJson = (...p: string[]) => JSON.parse(readFileSync(join(dataDir, ...p), 'utf8')) as unknown;
const jsonFiles = (dir: string) => readdirSync(join(dataDir, dir)).filter((f) => f.endsWith('.json')).sort();

export function loadDiskWorld(): World {
  const squadFiles: Record<string, unknown> = {};
  for (const f of jsonFiles('squads')) squadFiles[f.replace(/\.json$/, '')] = readJson('squads', f);
  return loadWorld({
    pyramid: readJson('pyramid', jsonFiles('pyramid')[0]!),
    clubFiles: jsonFiles('leagues').map((f) => readJson('leagues', f)),
    squadFiles,
  });
}
