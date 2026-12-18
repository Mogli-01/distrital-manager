// Criação de jogadores: a partir dos plantéis reais (atributos estimados)
// ou gerados de raiz quando um clube ainda não tem plantel.

import type { JuniorEntry } from '../data/juniors';
import type { Player, SquadEntry } from '../data/schemas';
import type { Position } from './constants';
import { estimateAttributes } from './attributes';
import { overallFor } from './overall';
import { createRng, hashString, type Rng } from './rng';

export interface ClubContext {
  clubId: string;
  divisionLevel: number;
  reputation: number;
  /** Ano em que acaba a época atual (ex.: 2027 para 2026/27). */
  seasonEndYear: number;
}

const FIRST_NAMES = [
  'João', 'Tiago', 'Rodrigo', 'Diogo', 'Pedro', 'Miguel', 'Gonçalo', 'Rafael', 'Bruno', 'André',
  'Ricardo', 'Nuno', 'Rui', 'Hugo', 'Filipe', 'Luís', 'Carlos', 'Fábio', 'Daniel', 'Francisco',
  'Tomás', 'Martim', 'Duarte', 'Afonso', 'Gustavo', 'Vasco', 'Simão', 'Bernardo', 'Henrique', 'Leonardo',
  'Paulo', 'Sérgio', 'Vítor', 'Marco', 'Joel', 'Ivo', 'Cláudio', 'Renato', 'Samuel', 'David',
] as const;

const LAST_NAMES = [
  'Silva', 'Santos', 'Ferreira', 'Pereira', 'Oliveira', 'Costa', 'Rodrigues', 'Martins', 'Jesus', 'Sousa',
  'Fernandes', 'Gonçalves', 'Gomes', 'Lopes', 'Marques', 'Alves', 'Almeida', 'Ribeiro', 'Pinto', 'Carvalho',
  'Teixeira', 'Moreira', 'Correia', 'Mendes', 'Nunes', 'Soares', 'Vieira', 'Monteiro', 'Cardoso', 'Rocha',
  'Neves', 'Coelho', 'Cruz', 'Cunha', 'Pires', 'Ramos', 'Reis', 'Simões', 'Antunes', 'Matos',
  'Fonseca', 'Machado', 'Araújo', 'Barbosa', 'Tavares', 'Lourenço', 'Castro', 'Brito', 'Guerreiro', 'Valente',
] as const;

const NATIONALITIES = [
  { value: 'Portugal', weight: 82 },
  { value: 'Brasil', weight: 6 },
  { value: 'Cabo Verde', weight: 4 },
  { value: 'Angola', weight: 3 },
  { value: 'Guiné-Bissau', weight: 3 },
  { value: 'São Tomé e Príncipe', weight: 2 },
] as const;

/** Plantel gerado: 22 jogadores, 3 GR, posições equilibradas. */
const SQUAD_TEMPLATE: readonly Position[] = [
  'GR', 'GR', 'GR',
  'DC', 'DC', 'DC', 'DC',
  'DE', 'DE', 'DD', 'DD',
  'MDC', 'MDC', 'MC', 'MC', 'MC',
  'ME', 'MD', 'MO',
  'EE', 'ED', 'PL',
];

const PREFERRED_NUMBERS: Record<Position, readonly number[]> = {
  GR: [1, 12, 99],
  DC: [4, 3, 5, 15],
  DE: [21, 13], DD: [2, 22],
  MDC: [6, 16], MC: [8, 18, 14],
  ME: [11], MD: [7], MO: [10],
  EE: [17], ED: [20], PL: [9, 19],
};

const RELATED_POSITIONS: Record<Position, readonly Position[]> = {
  GR: [],
  DC: ['MDC', 'DD', 'DE'],
  DE: ['ME', 'DC'], DD: ['MD', 'DC'],
  MDC: ['MC', 'DC'], MC: ['MDC', 'MO'],
  ME: ['EE', 'DE'], MD: ['ED', 'DD'],
  MO: ['MC', 'PL'],
  EE: ['ME', 'PL'], ED: ['MD', 'PL'],
  PL: ['MO', 'EE', 'ED'],
};

/** Nome português inventado (treinadores e técnicos). */
export const randomName = (rng: Rng): string => `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function pickFoot(rng: Rng, position: Position): Player['preferredFoot'] {
  const leftSide = position === 'DE' || position === 'ME' || position === 'EE';
  return rng.weighted([
    { value: 'right' as const, weight: leftSide ? 35 : 72 },
    { value: 'left' as const, weight: leftSide ? 60 : 22 },
    { value: 'both' as const, weight: 6 },
  ]);
}

function pickSecondary(rng: Rng, position: Position): Position[] {
  const related = RELATED_POSITIONS[position];
  if (related.length === 0 || rng.next() < 0.5) return [];
  return [rng.pick(related)];
}

/** Salário mensal estimado (euros) conforme o nível: nos distritais muitos recebem quase nada. */
/** Salário mensal típico (mínimo e máximo) por nível de divisão, em euros. */
export const WAGE_RANGE: Record<number, [number, number]> = {
  1: [8000, 60000], 2: [1500, 8000], 3: [900, 3000], 4: [400, 1500], 5: [0, 250], 6: [0, 120], 7: [0, 60],
};

function estimateWage(rng: Rng, level: number, overall: number): number {
  const [min, max] = WAGE_RANGE[level] ?? [0, 100];
  const quality = Math.min(1, Math.max(0, (overall - 30) / 40));
  // Curva convexa: nos distritais a maioria recebe quase nada e só os melhores ganham algo.
  const value = min + (max - min) * (0.7 * quality * quality + 0.3 * rng.next() * rng.next());
  const step = max >= 1000 ? 50 : 10;
  return Math.round(value / step) * step;
}

interface PlayerBase {
  id: string;
  name: string;
  number: number;
  age: number;
  ageEstimated?: boolean;
  nationality: string;
  position: Position;
  origin: Player['origin'];
  /** O jogador pediu para não aparecer com o nome verdadeiro. */
  anonymized?: boolean;
}

function completePlayer(base: PlayerBase, ctx: ClubContext): Player {
  const rng = createRng(hashString(`extra:${base.id}`));
  const { attributes, potential } = estimateAttributes({
    playerId: base.id,
    position: base.position,
    age: base.age,
    divisionLevel: ctx.divisionLevel,
    clubReputation: ctx.reputation,
  });
  const overall = overallFor(attributes, base.position);
  return {
    ...base,
    secondaryPositions: pickSecondary(rng, base.position),
    preferredFoot: pickFoot(rng, base.position),
    attributes,
    potential,
    morale: rng.int(55, 75),
    fitness: rng.int(85, 100),
    contract: {
      wage: estimateWage(rng, ctx.divisionLevel, overall),
      expires: `${ctx.seasonEndYear + rng.int(0, 2)}-06-30`,
    },
    clubId: ctx.clubId,
    anonymized: base.anonymized ?? false,
  };
}

/** Jogadores reais de um ficheiro de plantel, com atributos estimados. */
export function buildRealSquad(entries: readonly SquadEntry[], ctx: ClubContext): Player[] {
  const usedIds = new Set<string>();
  return entries.map((entry) => {
    let id = `${ctx.clubId}-${slugify(entry.name)}`;
    for (let n = 2; usedIds.has(id); n++) id = `${ctx.clubId}-${slugify(entry.name)}-${n}`;
    usedIds.add(id);
    return completePlayer({ ...entry, id, origin: 'real' }, ctx);
  });
}

function pickAge(rng: Rng): number {
  return rng.weighted([
    { value: rng.int(17, 20), weight: 22 },
    { value: rng.int(21, 25), weight: 33 },
    { value: rng.int(26, 30), weight: 30 },
    { value: rng.int(31, 36), weight: 15 },
  ]);
}

/**
 * Jovens da formação (nomes gerados) que sobem ao plantel no fim da época.
 * `takenNumbers` evita números já usados no clube; `seed` varia os nomes de jogo para jogo.
 */
export function generateYouth(
  ctx: ClubContext,
  count: number,
  takenNumbers: ReadonlySet<number>,
  seed = 0,
): Player[] {
  const rng = createRng(hashString(`youth:${seed}:${ctx.clubId}:${ctx.seasonEndYear}`));
  const used = new Set(takenNumbers);
  return Array.from({ length: count }, (_, i) => {
    const position = rng.pick(SQUAD_TEMPLATE);
    let number = 30;
    while (used.has(number) && number < 99) number++;
    used.add(number);
    return completePlayer(
      {
        id: `${ctx.clubId}-y${ctx.seasonEndYear}-${i + 1}`,
        name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
        number,
        age: rng.int(17, 18),
        nationality: rng.weighted(NATIONALITIES),
        position,
        origin: 'generated',
      },
      ctx,
    );
  });
}

/** Equipa de juniores: duas opções para quase todos os lugares. */
const JUNIOR_TEMPLATE: readonly Position[] = [
  'GR', 'GR', 'DC', 'DC', 'DC', 'DD', 'DE', 'MDC', 'MC', 'MC', 'MC', 'MO', 'MD', 'ME', 'ED', 'EE', 'PL', 'PL',
];

/** Linha do campo, para saber que lugares os juniores reais já ocupam. */
const LINE: Record<Position, number> = {
  GR: 0, DC: 1, DD: 1, DE: 1, MDC: 2, MC: 2, MO: 2, MD: 2, ME: 2, ED: 3, EE: 3, PL: 3,
};

/**
 * Equipa de juniores do clube. Os lugares em falta levam jogadores gerados.
 */
export function generateJuniorTeam(
  ctx: ClubContext,
  takenNumbers: ReadonlySet<number>,
  seed = 0,
  real: readonly JuniorEntry[] = [],
): Player[] {
  const rng = createRng(hashString(`juniors:${seed}:${ctx.clubId}:${ctx.seasonEndYear}`));
  const used = new Set(takenNumbers);
  const claim = (wanted: number) => {
    let number = wanted;
    if (used.has(number)) for (number = 40; used.has(number) && number < 99; ) number++;
    used.add(number);
    return number;
  };
  const prefix = `${ctx.clubId}-j${ctx.seasonEndYear}`;
  const team = real.map((entry, i) => {
    const id = `${prefix}-r${i + 1}`;
    // A estimativa é estável entre carreiras e nunca substitui uma idade conhecida.
    const age = entry.age ?? (16 + (hashString(id) % 3));
    return completePlayer({
      ...entry, id, age, number: claim(entry.number), origin: 'real',
      ...(entry.age === undefined ? { ageEstimated: true } : {}),
    }, ctx);
  });
  const names = new Set(team.map((p) => p.name));
  const covered = [0, 1, 2, 3].map((line) => team.filter((p) => LINE[p.position] === line).length);
  JUNIOR_TEMPLATE.forEach((position, i) => {
    const line = LINE[position];
    if (covered[line]! > 0) {
      covered[line]!--;
      return;
    }
    // Com a equipa completa, só se acrescentam os guarda-redes que faltem.
    if (team.length >= JUNIOR_TEMPLATE.length && position !== 'GR') return;
    let name = randomName(rng);
    while (names.has(name)) name = randomName(rng);
    names.add(name);
    team.push(
      completePlayer(
        {
          id: `${prefix}-${i + 1}`,
          name,
          number: claim(40),
          // Idades repartidas, para não saírem todos na mesma época.
          age: 16 + ((i + rng.int(0, 1)) % 3),
          nationality: rng.weighted(NATIONALITIES),
          position,
          origin: 'generated',
        },
        ctx,
      ),
    );
  });
  return team;
}

/** Plantel gerado (22 jogadores) para um clube sem ficheiro de plantel. */
export function generateSquad(ctx: ClubContext): Player[] {
  const rng = createRng(hashString(`squad:${ctx.clubId}`));
  const usedNumbers = new Set<number>();
  const usedNames = new Set<string>();

  return SQUAD_TEMPLATE.map((position, i) => {
    let name: string;
    do {
      name = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
    } while (usedNames.has(name));
    usedNames.add(name);

    let number = PREFERRED_NUMBERS[position].find((n) => !usedNumbers.has(n));
    for (let n = 23; number === undefined; n++) if (!usedNumbers.has(n)) number = n;
    usedNumbers.add(number);

    return completePlayer(
      {
        id: `${ctx.clubId}-g${i + 1}`,
        name,
        number,
        age: pickAge(rng),
        nationality: rng.weighted(NATIONALITIES),
        position,
        origin: 'generated',
      },
      ctx,
    );
  });
}

/**
 * Jogadores livres (nomes gerados, 21-30 anos) para completar um plantel curto,
 * por exemplo depois de várias reformas.
 */
export function generateFreeAgents(
  ctx: ClubContext,
  positions: readonly Position[],
  takenNumbers: ReadonlySet<number>,
  seed = 0,
): Player[] {
  const rng = createRng(hashString(`free:${seed}:${ctx.clubId}:${ctx.seasonEndYear}`));
  const used = new Set(takenNumbers);
  return positions.map((position, i) => {
    let number = PREFERRED_NUMBERS[position].find((n) => !used.has(n)) ?? 23;
    while (used.has(number) && number < 99) number++;
    used.add(number);
    return completePlayer(
      {
        id: `${ctx.clubId}-f${ctx.seasonEndYear}-${i + 1}`,
        name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
        number,
        age: rng.int(21, 30),
        nationality: rng.weighted(NATIONALITIES),
        position,
        origin: 'generated',
      },
      ctx,
    );
  });
}
