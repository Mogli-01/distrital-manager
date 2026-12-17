// Perfil do treinador: quem é, atributos, reputação, licença e percurso.
// É JSON simples e completo por si só (não depende do resto da gravação), para
// poder ser enviado para um servidor tal como está.

export const PROFILE_FORMAT = 1;

export type CoachStyle = 'attacking' | 'balanced' | 'defensive';
export const COACH_ATTRIBUTES = ['tactics', 'motivation', 'youth', 'discipline', 'negotiation'] as const;
export type CoachAttribute = (typeof COACH_ATTRIBUTES)[number];
export type LicenceLevel = 0 | 1 | 2 | 3 | 4;
export type ExitReason = 'sacked' | 'resigned' | 'expired' | 'moved';

/** Passagem por um clube. */
export interface CoachSpell {
  clubId: string;
  clubName: string;
  divisionName: string;
  from: string;
  /** null = ainda lá está. */
  to: string | null;
  end: ExitReason | null;
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  /** Épocas acabadas neste clube. */
  seasons: number;
  titles: { year: number; name: string }[];
}

export interface CoachProfile {
  format: number;
  name: string;
  age: number;
  /** Código do país (ver NATIONALITIES). */
  nationality: string;
  style: CoachStyle;
  /** 1 a 20, com casas decimais (sobem devagar). */
  attributes: Record<CoachAttribute, number>;
  /** 0 a 100. */
  reputation: number;
  reputationLog: { date: string; value: number }[];
  licence: LicenceLevel;
  /** Dinheiro do treinador (para os cursos). */
  savings: number;
  spells: CoachSpell[];
  /** Contadores para as conquistas. */
  records: Record<string, number>;
  /** Conquistas desbloqueadas e a data. */
  achievements: Record<string, string>;
}

export const NATIONALITIES: Record<string, string> = {
  PT: 'Portuguesa',
  AO: 'Angolana',
  BR: 'Brasileira',
  CV: 'Cabo-verdiana',
  ES: 'Espanhola',
  FR: 'Francesa',
  GW: 'Guineense',
  MZ: 'Moçambicana',
  ST: 'São-tomense',
  TL: 'Timorense',
  UA: 'Ucraniana',
  XX: 'Outra',
};

export const STYLE_LABELS: Record<CoachStyle, string> = {
  attacking: 'Ofensivo',
  balanced: 'Equilibrado',
  defensive: 'Defensivo',
};

export const COACH_ATTRIBUTE_LABELS: Record<CoachAttribute, string> = {
  tactics: 'Tática',
  motivation: 'Motivação',
  youth: 'Gestão de jovens',
  discipline: 'Disciplina',
  negotiation: 'Negociação',
};

export const COACH_ATTRIBUTE_HINTS: Record<CoachAttribute, string> = {
  tactics: 'A equipa rende um pouco mais nos jogos.',
  motivation: 'A moral do plantel fica mais alta.',
  youth: 'Os jogadores até aos 21 anos crescem mais.',
  discipline: 'Quem fica no banco reclama menos.',
  negotiation: 'Jogadores e clubes pedem-te menos dinheiro.',
};

export const MIN_COACH_AGE = 25;
export const MAX_COACH_AGE = 70;

export interface CoachInput {
  name?: string;
  age?: number;
  nationality?: string;
  style?: CoachStyle;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Reputação inicial pelo nível do clube (7 = última divisão distrital). */
export const startingReputation = (level: number) => clamp(20 + (7 - level) * 8, 0, 100);

/** Licença mínima por nível da divisão. */
export function requiredLicence(level: number): LicenceLevel {
  if (level <= 2) return 4;
  if (level === 3) return 3;
  if (level === 4) return 2;
  return 1;
}

export function createProfile(input: CoachInput, level: number, date: string, savings: number): CoachProfile {
  const base = 6 + Math.max(0, 5 - level) * 1.5;
  const style = input.style ?? 'balanced';
  const attributes: Record<CoachAttribute, number> = {
    tactics: base,
    motivation: base,
    youth: base,
    discipline: base,
    negotiation: base,
  };
  if (style === 'attacking') attributes.motivation += 2;
  else if (style === 'defensive') attributes.discipline += 2;
  else attributes.tactics += 2;
  const reputation = startingReputation(level);
  return {
    format: PROFILE_FORMAT,
    name: input.name?.trim() || 'Treinador',
    age: clamp(Math.round(input.age ?? 38), MIN_COACH_AGE, MAX_COACH_AGE),
    nationality: input.nationality && NATIONALITIES[input.nationality] ? input.nationality : 'PT',
    style,
    attributes,
    reputation,
    reputationLog: [{ date, value: reputation }],
    licence: requiredLicence(level),
    savings,
    spells: [],
    records: { startLevel: level, bestLevel: level },
    achievements: {},
  };
}

// ---------------------------------------------------------------- alterações

export const record = (p: CoachProfile, key: string) => p.records[key] ?? 0;
export function bump(p: CoachProfile, key: string, by = 1): void {
  p.records[key] = record(p, key) + by;
}
export function best(p: CoachProfile, key: string, value: number): void {
  p.records[key] = Math.max(record(p, key), value);
}

/** Experiência: sobe devagar, e cada vez mais devagar perto do máximo. */
export function learn(p: CoachProfile, key: CoachAttribute, amount: number): void {
  const now = p.attributes[key];
  p.attributes[key] = Math.round(clamp(now + amount * ((20 - now) / 12), 1, 20) * 1000) / 1000;
}

const ATTRIBUTE_NEUTRAL = 6;
/** Distância ao treinador "normal" (0 = sem efeito; de -5 a 14). */
export const edge = (p: CoachProfile, key: CoachAttribute) => p.attributes[key] - ATTRIBUTE_NEUTRAL;

/**
 * Até onde a reputação chega em cada nível: ganhar no distrital não dá nome
 * para a Liga, por muitos títulos que sejam.
 */
export const REPUTATION_CEILING: Record<number, number> = { 1: 100, 2: 90, 3: 80, 4: 69, 5: 55, 6: 48, 7: 41 };
/** Nunca muda mais do que isto numa época. */
export const MAX_REPUTATION_STEP = 16;

/** Soma reputação (com teto por nível) e guarda o novo valor no gráfico. */
export function changeReputation(p: CoachProfile, delta: number, level: number, date: string): void {
  let d = clamp(delta, -MAX_REPUTATION_STEP, MAX_REPUTATION_STEP);
  if (d > 0) {
    const ceiling = REPUTATION_CEILING[clamp(level, 1, 7)]!;
    d = Math.min(d, Math.max(0, ceiling - p.reputation));
  }
  p.reputation = Math.round(clamp(p.reputation + d, 0, 100) * 10) / 10;
  p.reputationLog.push({ date, value: p.reputation });
}

export const currentSpell = (p: CoachProfile): CoachSpell | undefined => {
  const last = p.spells[p.spells.length - 1];
  return last && last.to === null ? last : undefined;
};

export interface CoachTotals {
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  seasons: number;
  titles: number;
}

export function coachTotals(p: CoachProfile): CoachTotals {
  const t: CoachTotals = { matches: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, seasons: 0, titles: 0 };
  for (const s of p.spells) {
    t.matches += s.matches;
    t.wins += s.wins;
    t.draws += s.draws;
    t.losses += s.losses;
    t.goalsFor += s.goalsFor;
    t.goalsAgainst += s.goalsAgainst;
    t.seasons += s.seasons;
    t.titles += s.titles.length;
  }
  return t;
}
