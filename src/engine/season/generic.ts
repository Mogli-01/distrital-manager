// Divisões e clubes genéricos (fictícios): completam as divisões sem dados reais
// e as gravações antigas a que ainda falta parte da pirâmide.

import type { Club, Division } from '../../data/schemas';
import { createRng, hashString } from '../rng';

const LEVEL_NAMES: Record<number, { id: string; name: string }> = {
  1: { id: 'liga-portugal', name: 'Liga Portugal' },
  2: { id: 'liga-2', name: 'Liga 2' },
  3: { id: 'liga-3', name: 'Liga 3' },
  4: { id: 'campeonato-de-portugal', name: 'Campeonato de Portugal' },
};

/** Para distinguir localidades com o mesmo nome (ex.: "Outeiro de Cima"). */
const SUFFIXES = [
  'de Cima', 'de Baixo', 'do Mar', 'da Serra', 'do Campo', 'do Rio', 'da Ribeira', 'do Monte',
  'da Vila', 'de São João', 'de Santa Maria', 'da Estrada', 'do Castelo', 'da Fonte', 'do Pinhal', 'das Flores',
];

const PLACES = [
  'Vale Fundo', 'Monte Alto', 'Ribeira Seca', 'Portela Nova', 'Quinta Velha', 'Outeiro',
  'Fonte Santa', 'Vila Serrana', 'Cerrado', 'Atalaia Nova', 'Pinhal Grande', 'Moinhos Velhos',
  'Barreira Alta', 'Courela', 'Serra Branca', 'Carvalhal Novo', 'Lagoa Seca', 'Arneiro',
  'Póvoa Nova', 'Cabeço Alto', 'Valverde de Cima', 'Vale da Ponte', 'Corujeira', 'Ladeira',
  'Casal Novo', 'Ribeira Funda', 'Vale Escuro', 'Monte Redondo', 'Pedra Alta', 'Fonte Fria',
  'Souto Velho', 'Cruz Alta', 'Chão Grande', 'Serra Nova', 'Vale Verde', 'Lameira',
  'Portela Alta', 'Barroca', 'Lagoa Nova', 'Quinta Nova', 'Malhada', 'Ribeira Alta',
  'Moinho Novo', 'Vale Formoso', 'Azenha', 'Corga', 'Fontainhas', 'Penedo Alto',
  'Ponte Nova', 'Cabeço Branco', 'Fonte Nova', 'Vale de Cima', 'Montinho', 'Areal',
  'Carvalhal Velho', 'Seixal de Cima', 'Rio Seco', 'Pinheiro Manso', 'Vale Longo', 'Outeiro Alto',
  'Ribeira Nova', 'Serrado', 'Covão', 'Tapada', 'Vale Largo', 'Monte Novo',
  'Ameixial Novo', 'Pedreira', 'Lagoa Grande', 'Freixial', 'Cabeça Gorda', 'Choupal',
  'Vale do Sol', 'Quinta do Monte', 'Barreiro Alto', 'Póvoa Velha', 'Eira Velha', 'Sobral Novo',
  'Valada', 'Vinhais Novo', 'Fonte Boa', 'Monte Velho', 'Cerro Alto', 'Várzea Grande',
  'Ribeira do Vale', 'Paço Novo', 'Vale Mourão', 'Carrasqueira', 'Cabeço do Moinho', 'Alto da Serra',
  'Lagoa Azul', 'Vale das Flores', 'Monte Claro', 'Ponte Velha', 'Quinta Grande', 'Casal Velho',
  'Ribeira Grande', 'Vale Seco', 'Pinhal Novo de Cima', 'Fonte da Vila', 'Outeiro Novo', 'Serra Alta',
  'Moita Nova', 'Vale Comprido', 'Arrifes Novos', 'Covas Altas', 'Murtal', 'Sobreiral',
  'Telhado', 'Alfeizeirão Novo', 'Vale do Rio', 'Monte Gordo de Cima', 'Ribeira Velha', 'Carvalhos',
  'Feteira', 'Algar', 'Rocha Alta', 'Vale da Rosa', 'Moinhos do Rio', 'Fonte Grande',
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
    association: from.association,
    teamCount,
    series: 1,
    rounds: (teamCount - 1) * 2,
    // Ligada à divisão de onde veio: o que sobe de uma é o que desce da outra.
    promotionSpots: above ? (level > 1 ? 1 : 0) : (from.relegationSpots ?? 2),
    promotionStage: null,
    relegationSpots: above ? from.promotionSpots : 0,
    relegateToAssociation: false,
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
  /** Associação de cada clube novo (nas divisões nacionais, para saber para onde desce). */
  associationFor: (index: number) => string = () => division.association ?? 'Genérica',
): Club[] {
  const rng = createRng(hashString(`generic:${seed}:${division.id}:${seasonYear}`));
  const clubs: Club[] = [];
  const usedPlaces = new Set<string>(takenPlaces);
  for (let i = 0; clubs.length < count; i++) {
    const id = `gen-${division.id}-${seasonYear}-${i + 1}`;
    if (takenIds.has(id)) continue;
    let place = rng.pick(PLACES);
    for (let k = 0; usedPlaces.has(place) && k < 50; k++) place = `${rng.pick(PLACES)} ${rng.pick(SUFFIXES)}`;
    for (let k = 2; usedPlaces.has(place); k++) place = `${rng.pick(PLACES)} ${roman(k)}`;
    usedPlaces.add(place);
    const primary = rng.pick(COLORS);
    const reputation = Math.max(1, Math.min(100, genericReputation(division.level) + rng.int(-6, 6)));
    clubs.push({
      id,
      name: `${rng.pick(PREFIXES)} ${place}`,
      shortName: shortPlace(place),
      town: place,
      association: associationFor(clubs.length),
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

function roman(n: number): string {
  const map: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, r] of map) while (n >= v) { out += r; n -= v; }
  return out;
}

/** Nome curto (até 14 letras): corta o sufixo antes de cortar a meio de uma palavra. */
function shortPlace(place: string): string {
  if (place.length <= 14) return place;
  const words = place.split(' ');
  let out = words[0]!;
  for (const w of words.slice(1)) {
    if (`${out} ${w}`.length > 14) break;
    out = `${out} ${w}`;
  }
  return out.slice(0, 14);
}
