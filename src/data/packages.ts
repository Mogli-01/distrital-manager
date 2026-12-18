// Dados editáveis do mundo e pacotes .json da comunidade (importar e exportar).
// Um pacote pode trazer o mundo inteiro, uma associação ou uma divisão.
// Tudo validado com Zod; os erros saem em português de Portugal.

import { z } from 'zod';
import { formatIssues, loadWorld, parsePyramid, type World, type WorldFiles } from './loader';
import { JuniorsFileSchema, loadJuniors, type JuniorEntry, type JuniorTeams } from './juniors';
import {
  AssociationSchema,
  ClubSchema,
  CupSchema,
  DivisionSchema,
  SquadFileSchema,
  type Club,
  type PyramidFile,
  type SquadEntry,
} from './schemas';

export const PACKAGE_FORMAT = 'distrital-manager-pacote';
export const PACKAGE_VERSION = 1;

export type PackageScope = 'world' | 'association' | 'division';

export const PackageSchema = z.object({
  format: z.literal(PACKAGE_FORMAT, { error: `Não é um pacote do Distrital Manager (falta "format": "${PACKAGE_FORMAT}")` }),
  version: z.number().int().min(1).max(PACKAGE_VERSION, { error: 'Pacote de uma versão mais recente do jogo. Atualiza o jogo.' }),
  scope: z.enum(['world', 'association', 'division']),
  /** Descrição livre (ex.: "AF Braga 2026/27, por Fulano"). */
  name: z.string().optional(),
  season: z.string().regex(/^\d{4}\/\d{2}$/, { error: 'A época tem de ser no formato 2026/27' }).optional(),
  associations: z.array(AssociationSchema).default([]),
  divisions: z.array(DivisionSchema).default([]),
  cups: z.array(CupSchema).default([]),
  clubs: z.array(ClubSchema).default([]),
  /** Plantéis por id do clube. */
  squads: z.record(z.string(), SquadFileSchema).default({}),
  /** Juniores reais por id do clube. */
  juniors: JuniorsFileSchema.default({}),
});
export type DataPackage = z.infer<typeof PackageSchema>;

/** Os dados do mundo tal como o Editor os guarda. */
export interface EditorData {
  pyramid: PyramidFile;
  /** Todos os clubes (reais e os genéricos já fixados). */
  clubs: Club[];
  squads: Record<string, SquadEntry[]>;
  /** Falta nos dados guardados antes de haver juniores reais: valem os incluídos no jogo. */
  juniors?: JuniorTeams;
}

export const juniorsOf = (data: EditorData): JuniorTeams => data.juniors ?? loadJuniors(new Set(data.clubs.map((c) => c.id)));

export function filesFromEditor(data: EditorData): WorldFiles {
  return {
    pyramid: data.pyramid,
    clubFiles: [{ clubs: data.clubs }],
    squadFiles: data.squads,
    ...(data.juniors ? { juniors: data.juniors } : {}),
  };
}

/** Dados do Editor a partir dos ficheiros incluídos no jogo. */
export function editorDataFrom(files: WorldFiles): EditorData {
  const world = loadWorld(files);
  const squads: Record<string, SquadEntry[]> = {};
  for (const [id, raw] of Object.entries(files.squadFiles)) {
    const parsed = SquadFileSchema.safeParse(raw);
    if (parsed.success && world.clubs.some((c) => c.id === id)) squads[id] = parsed.data;
  }
  return { pyramid: parsePyramid(files.pyramid), clubs: world.clubs, squads, juniors: world.juniorsByClub };
}

export function worldFromEditor(data: EditorData): World {
  return loadWorld(filesFromEditor(data));
}

// ---------------------------------------------------------------- exportar

export interface ExportTarget {
  scope: PackageScope;
  /** Nome da associação (scope association) ou id da divisão (scope division). */
  id?: string;
}

export function exportPackage(data: EditorData, target: ExportTarget): DataPackage {
  const { pyramid } = data;
  let divisions = pyramid.divisions;
  let associations = pyramid.associations;
  let cups = pyramid.cups;
  if (target.scope === 'association') {
    divisions = divisions.filter((d) => d.association === target.id);
    associations = associations.filter((a) => a.name === target.id);
    cups = [];
    if (divisions.length === 0) throw new Error(`A associação ${target.id} não tem divisões.`);
  } else if (target.scope === 'division') {
    divisions = divisions.filter((d) => d.id === target.id);
    associations = [];
    cups = [];
    if (divisions.length === 0) throw new Error(`A divisão ${target.id} não existe.`);
  }
  const ids = new Set(divisions.map((d) => d.id));
  const clubs = data.clubs.filter((c) => ids.has(c.divisionId));
  const clubIds = new Set(clubs.map((c) => c.id));
  const squads = Object.fromEntries(Object.entries(data.squads).filter(([id]) => clubIds.has(id)));
  const juniors = Object.fromEntries(Object.entries(juniorsOf(data)).filter(([id]) => clubIds.has(id)));
  const name =
    target.scope === 'world' ? `Mundo ${pyramid.season}` : target.scope === 'association' ? `${target.id} ${pyramid.season}` : divisions[0]!.name;
  return {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    scope: target.scope,
    name,
    season: pyramid.season,
    associations,
    divisions,
    cups,
    clubs,
    squads,
    juniors,
  };
}

export function packageFileName(pkg: DataPackage): string {
  const base = (pkg.name ?? pkg.scope)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `pacote-${base || 'dados'}.json`;
}

// ---------------------------------------------------------------- importar

export class PackageError extends Error {}

/** Lê e valida um pacote (texto JSON). */
export function parsePackage(text: string): DataPackage {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new PackageError('O ficheiro não é JSON válido.');
  }
  const parsed = PackageSchema.safeParse(raw);
  if (!parsed.success) throw new PackageError(`Pacote inválido: ${formatIssues(parsed.error)}`);
  return parsed.data;
}

export interface ImportResult {
  data: EditorData;
  /** Resumo em PT-PT do que mudou. */
  summary: string;
  warnings: string[];
}

/**
 * Junta um pacote aos dados atuais. As divisões do pacote substituem as que
 * têm o mesmo id (os clubes dessas divisões passam a ser os do pacote); o
 * resto fica como estava. Um pacote do mundo inteiro substitui tudo.
 */
export function applyPackage(current: EditorData, pkg: DataPackage): ImportResult {
  let pyramid: PyramidFile;
  let clubs: Club[];
  let squads: Record<string, SquadEntry[]>;

  if (pkg.scope === 'world') {
    if (pkg.divisions.length === 0) throw new PackageError('Um pacote do mundo tem de trazer as divisões.');
    pyramid = {
      season: pkg.season ?? current.pyramid.season,
      associations: pkg.associations.length > 0 ? pkg.associations : current.pyramid.associations,
      divisions: pkg.divisions,
      cups: pkg.cups.length > 0 ? pkg.cups : current.pyramid.cups,
    };
    clubs = pkg.clubs;
    squads = { ...pkg.squads };
  } else {
    if (pkg.divisions.length === 0 && pkg.clubs.length === 0) {
      throw new PackageError('O pacote não traz divisões nem clubes.');
    }
    const replaced = new Set(pkg.divisions.map((d) => d.id));
    const divisions = [
      ...current.pyramid.divisions.map((d) => pkg.divisions.find((x) => x.id === d.id) ?? d),
      ...pkg.divisions.filter((d) => !current.pyramid.divisions.some((x) => x.id === d.id)),
    ];
    const associations = [...current.pyramid.associations];
    for (const a of pkg.associations) {
      const i = associations.findIndex((x) => x.name === a.name || x.id === a.id);
      if (i >= 0) associations[i] = a;
      else associations.push(a);
    }
    pyramid = { ...current.pyramid, associations, divisions };
    const incoming = new Set(pkg.clubs.map((c) => c.id));
    // Os clubes das divisões substituídas saem; os do pacote entram (ou atualizam).
    clubs = [
      ...current.clubs.filter((c) => !replaced.has(c.divisionId) && !incoming.has(c.id)),
      ...pkg.clubs,
    ];
    const keep = new Set(clubs.map((c) => c.id));
    squads = Object.fromEntries(Object.entries({ ...current.squads, ...pkg.squads }).filter(([id]) => keep.has(id)));
  }

  const kept = new Set(clubs.map((c) => c.id));
  const base = pkg.scope === 'world' ? {} : juniorsOf(current);
  const juniors = Object.fromEntries(Object.entries({ ...base, ...pkg.juniors }).filter(([id]) => kept.has(id)));

  // Validação final: a pirâmide tem de ser coerente e o mundo tem de carregar.
  let data: EditorData;
  let world: World;
  try {
    data = { pyramid: parsePyramid(pyramid), clubs, squads, juniors };
    world = worldFromEditor(data);
  } catch (e) {
    throw new PackageError(e instanceof Error ? e.message : String(e));
  }
  const squadCount = Object.keys(pkg.squads).length;
  const summary = [
    pkg.scope === 'world' ? 'Mundo substituído' : `${pkg.divisions.length} divisão(ões) atualizada(s)`,
    `${pkg.clubs.length} clube(s)`,
    `${squadCount} plantel(éis)`,
  ].join(', ');
  return { data, summary: `${summary}.`, warnings: world.warnings };
}

// ---------------------------------------------------------------- edições pequenas

export function updateClub(data: EditorData, club: Club): EditorData {
  const parsed = ClubSchema.safeParse(club);
  if (!parsed.success) throw new PackageError(`Clube inválido: ${formatIssues(parsed.error)}`);
  return { ...data, clubs: data.clubs.map((c) => (c.id === club.id ? parsed.data : c)) };
}

export function updateSquad(data: EditorData, clubId: string, squad: SquadEntry[]): EditorData {
  const squads = { ...data.squads };
  if (squad.length === 0) {
    delete squads[clubId];
    return { ...data, squads };
  }
  const parsed = SquadFileSchema.safeParse(squad);
  if (!parsed.success) throw new PackageError(`Plantel inválido: ${formatIssues(parsed.error)}`);
  squads[clubId] = parsed.data;
  return { ...data, squads };
}

export function updateJuniors(data: EditorData, clubId: string, team: JuniorEntry[]): EditorData {
  const parsed = JuniorsFileSchema.safeParse({ ...juniorsOf(data), [clubId]: team });
  if (!parsed.success) throw new PackageError(`Juniores inválidos: ${formatIssues(parsed.error)}`);
  return { ...data, juniors: parsed.data };
}
