// Divisões e clubes genéricos, para quando a divisão acima ou abaixo ainda
// não existe no jogo (a pirâmide completa chega na Parte 6).

import type { Club, Division } from '../../data/schemas';
import { createRng, hashString } from '../rng';

const LEVEL_NAMES: Record<number, { id: string; name: string }> = {
  1: { id: 'liga-portugal', name: 'Liga Portugal' },
  2: { id: 'liga-2', name: 'Liga 2' },
  3: { id: 'liga-3', name: 'Liga 3' },
  4: { id: 'campeonato-de-portugal', name: 'Campeonato de Portugal' },
};

const PLACES = [
  'Vale Fundo', 'Monte Alto', 'Ribeira Seca', 'Portela Nova', 'Quinta Velha', 'Outeiro',
  'Fonte Santa', 'Vila Serrana', 'Cerrado', 'Atalaia Nova', 'Pinhal Grande', 'Moinhos Velhos',
  'Barreira Alta', 'Courela', 'Serra Branca', 'Carvalhal Novo', 'Lagoa Seca', 'Arneiro',
  'Póvoa Nova', 'Cabeço Alto', 'Valverde de Cima', 'Vale da Ponte', 'Corujeira', 'Ladeira',
];
const PREFIXES = ['GD', 'SC', 'UD', 'AC', 'CF', 'FC', 'CD', 'AD'];
const COLORS = ['#1f4fa3', '#c8102e', '#1b7a3a', '#f0b400', '#6a1b9a', '#00838f', '#111111', '#b3261e', '#0d3b82', '#7a0f2e'];

export function genericReputation(level: number): number {
  return Math.max(5, Math.min(95, 95 - level * 12));
}

/** Divisão acima (above = true) ou abaixo de `from`, criada com valores genéricos. */
export function createGenericDivision(from: Division, above: boolean): Division {
  const level = above ? from.level - 1 : from.level + 1;
  const known = LEVEL_NAMES[level];
  const id = above ? (from.divisionAbove ?? known?.id ?? `nivel-${level}`) : (from.divisionBelow ?? `nivel-${level}`);
  const name = known?.name ?? (above ? `Divisão de nível ${level}` : `${from.name.replace(/I Divisão/, 'II Divisão')}`);
  const teamCount = 16;
  return {
    id,
    name,
    level,
    teamCount,
    rounds: (teamCount - 1) * 2,
    // Ligada à divisão de onde veio: o que sobe de uma é o que desce da outra.
    promotionSpots: above ? (level > 1 ? 1 : 0) : (from.relegationSpots ?? 2),
    relegationSpots: above ? from.promotionSpots : 0,
    divisionAbove: above ? (LEVEL_NAMES[level - 1]?.id ?? (level > 1 ? `nivel-${level - 1}` : null)) : from.id,
    divisionBelow: above ? from.id : null,
    toConfirm: ['teamCount', 'promotionSpots', 'relegationSpots'],
  };
}

/** Clubes genéricos (fictícios) para completar uma divisão. */
export function createGenericClubs(
  division: Division,
  count: number,
  seasonYear: number,
  takenIds: ReadonlySet<string>,
  /** Localidades já usadas por outros clubes (para não repetir nomes). */
  takenPlaces: ReadonlySet<string> = new Set(),
  seed = 0,
): Club[] {
  const rng = createRng(hashString(`generic:${seed}:${division.id}:${seasonYear}`));
  const clubs: Club[] = [];
  const usedPlaces = new Set<string>(takenPlaces);
  for (let i = 0; clubs.length < count; i++) {
    const id = `gen-${division.id}-${seasonYear}-${i + 1}`;
    if (takenIds.has(id)) continue;
    let place = rng.pick(PLACES);
    if (usedPlaces.has(place)) place = PLACES.find((x) => !usedPlaces.has(x)) ?? `${place} ${i + 1}`;
    usedPlaces.add(place);
    const primary = rng.pick(COLORS);
    const reputation = Math.max(1, Math.min(100, genericReputation(division.level) + rng.int(-6, 6)));
    clubs.push({
      id,
      name: `${rng.pick(PREFIXES)} ${place}`,
      shortName: place.length <= 14 ? place : place.slice(0, 14),
      town: place,
      association: 'Genérica',
      stadium: `Campo de ${place}`,
      capacity: 500 + rng.int(0, 30) * 100,
      colors: { primary, secondary: primary === '#ffffff' ? '#111111' : '#ffffff' },
      reputation,
      budget: reputation * 1500,
      divisionId: division.id,
      estimated: ['stadium', 'capacity', 'colors', 'reputation', 'budget'],
    });
  }
  return clubs;
}
