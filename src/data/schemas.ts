import { z } from 'zod';

// Mensagens de erro de validação em português.
z.config(z.locales.pt());
import { ATTRIBUTE_KEYS, ATTRIBUTE_MAX, ATTRIBUTE_MIN, POSITIONS, type AttributeKey } from '../engine/constants';

export { calculateOverall } from '../engine/overall';

const id = z.string().regex(/^[a-z0-9-]+$/, 'Só letras minúsculas, números e hífenes');
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor em formato #RRGGBB');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data em formato AAAA-MM-DD');

export const PositionSchema = z.enum(POSITIONS);

const attribute = z.number().int().min(ATTRIBUTE_MIN).max(ATTRIBUTE_MAX);
export const AttributesSchema = z.object(
  Object.fromEntries(ATTRIBUTE_KEYS.map((k) => [k, attribute])) as Record<AttributeKey, typeof attribute>,
);

// ---------- Clube ----------

export const CLUB_ESTIMABLE_FIELDS = ['stadium', 'capacity', 'colors', 'reputation', 'budget'] as const;

export const ClubSchema = z.object({
  id,
  name: z.string().min(1),
  shortName: z.string().min(1).max(14),
  town: z.string().min(1),
  association: z.string().min(1),
  stadium: z.string().min(1),
  capacity: z.number().int().positive(),
  colors: z.object({ primary: hexColor, secondary: hexColor }),
  /** Caminho do emblema real (opcional). Por defeito procura public/emblems/<id>.png|.svg. */
  emblem: z.string().optional(),
  reputation: z.number().int().min(1).max(100),
  /** Piso do estádio (opcional; se faltar, o jogo estima-o pela divisão). */
  pitch: z.enum(['grass', 'synthetic', 'dirt']).optional(),
  /** Orçamento anual em euros. */
  budget: z.number().int().nonnegative(),
  divisionId: id,
  /** Campos cujo valor é uma estimativa, a confirmar. */
  estimated: z.array(z.enum(CLUB_ESTIMABLE_FIELDS)),
});
export type Club = z.infer<typeof ClubSchema>;

// ---------- Jogador ----------

export const PlayerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  number: z.number().int().min(1).max(99),
  age: z.number().int().min(15).max(50),
  ageEstimated: z.boolean().optional(),
  nationality: z.string().min(1),
  position: PositionSchema,
  secondaryPositions: z.array(PositionSchema),
  preferredFoot: z.enum(['left', 'right', 'both']),
  attributes: AttributesSchema,
  /** Geral máximo que o jogador pode atingir (1-100). */
  potential: z.number().int().min(1).max(100),
  morale: z.number().int().min(0).max(100),
  fitness: z.number().int().min(0).max(100),
  contract: z.object({
    /** Salário mensal em euros. */
    wage: z.number().int().nonnegative(),
    expires: isoDate,
    /** Cláusula de rescisão em euros (opcional). */
    releaseClause: z.number().int().nonnegative().optional(),
  }),
  clubId: id,
  origin: z.enum(['real', 'generated']),
  anonymized: z.boolean(),
  /** Emprestado por outro clube até ao fim da época. */
  loan: z
    .object({
      fromClubId: id,
      until: isoDate,
      /** Parte do salário (0-1) paga pelo clube que recebe o jogador. */
      wageShare: z.number().min(0).max(1),
    })
    .optional(),
  /** Posto na lista de transferências pelo clube. */
  listed: z.boolean().optional(),
});
export type Player = z.infer<typeof PlayerSchema>;

/** Jogador real tal como é escrito à mão em src/data/squads/<clubId>.json. */
export const SquadEntrySchema = z.object({
  name: z.string().min(1),
  number: z.number().int().min(1).max(99),
  position: PositionSchema,
  age: z.number().int().min(15).max(50),
  nationality: z.string().min(1).default('Portugal'),
  /** Mostrar "Jogador <número>" em vez do nome (pedido do jogador). */
  anonymized: z.boolean().default(false),
});
export type SquadEntry = z.infer<typeof SquadEntrySchema>;

export const SquadFileSchema = z
  .array(SquadEntrySchema)
  .min(1)
  .superRefine((players, ctx) => {
    const seen = new Set<number>();
    players.forEach((p, i) => {
      if (seen.has(p.number)) {
        ctx.addIssue({ code: 'custom', path: [i, 'number'], message: `Número ${p.number} repetido` });
      }
      seen.add(p.number);
    });
  });
export type SquadFile = z.infer<typeof SquadFileSchema>;

// ---------- Divisão, época e jogos ----------

/** Fase depois da época regular: grupo de subida (todos contra todos) ou playoff (eliminatórias). */
export const PromotionStageSchema = z.object({
  type: z.enum(['group', 'playoff']),
  name: z.string().min(1),
  /** Quantos de cada série entram (logo a seguir aos que sobem diretamente). */
  fromEachSeries: z.number().int().min(1),
  /** Quantos sobem no fim da fase. */
  promoted: z.number().int().min(1),
});
export type PromotionStage = z.infer<typeof PromotionStageSchema>;

export const DivisionSchema = z.object({
  id,
  name: z.string().min(1),
  /** 1 = Liga, 2 = Liga 2, 3 = Liga 3, 4 = Campeonato de Portugal, 5+ = distritais. */
  level: z.number().int().min(1).max(10),
  /** Associação (nome, ex.: "AF Setúbal") nas divisões distritais; null nas nacionais. */
  association: z.string().nullable().default(null),
  /** Total de equipas (somando todas as séries). */
  teamCount: z.number().int().min(2),
  /** Número de séries (grupos) da fase regular. */
  series: z.number().int().min(1).default(1),
  /** Obsoleto: as jornadas calculam-se a partir das equipas. */
  rounds: z.number().int().min(1).optional(),
  /** Sobem diretamente, por série. */
  promotionSpots: z.number().int().min(0),
  promotionStage: PromotionStageSchema.nullable().default(null),
  /** Descem diretamente, por série. null = ainda por confirmar (conta como 2). */
  relegationSpots: z.number().int().min(0).nullable(),
  /** Quem desce vai para a divisão de topo da sua associação (ex.: do Campeonato de Portugal para os distritais). */
  relegateToAssociation: z.boolean().default(false),
  divisionAbove: z.string().nullable(),
  divisionBelow: z.string().nullable(),
  /** Campos com valores por confirmar (// CONFIRMAR). */
  toConfirm: z.array(z.string()).default([]),
});
export type Division = z.infer<typeof DivisionSchema>;

export const FixtureSchema = z.object({
  id: z.string().min(1),
  round: z.number().int().min(1),
  homeClubId: id,
  awayClubId: id,
  date: isoDate,
});
export type Fixture = z.infer<typeof FixtureSchema>;

export const MatchResultSchema = z.object({
  fixtureId: z.string().min(1),
  homeGoals: z.number().int().min(0),
  awayGoals: z.number().int().min(0),
});
export type MatchResult = z.infer<typeof MatchResultSchema>;

export const SeasonSchema = z.object({
  id: z.string().min(1),
  /** Ex.: "2026/27". */
  name: z.string().regex(/^\d{4}\/\d{2}$/),
  divisionId: id,
  seed: z.number().int().nonnegative(),
  fixtures: z.array(FixtureSchema),
  results: z.array(MatchResultSchema),
});
export type Season = z.infer<typeof SeasonSchema>;

/** Ficheiro de liga em src/data/leagues/. */
export const LeagueFileSchema = z
  .object({
    season: z.string().regex(/^\d{4}\/\d{2}$/),
    division: DivisionSchema,
    clubs: z.array(ClubSchema),
  })
  .superRefine((league, ctx) => {
    if (league.clubs.length !== league.division.teamCount) {
      ctx.addIssue({
        code: 'custom',
        path: ['clubs'],
        message: `A divisão tem ${league.division.teamCount} equipas mas há ${league.clubs.length} clubes`,
      });
    }
    const ids = new Set<string>();
    league.clubs.forEach((c, i) => {
      if (ids.has(c.id)) ctx.addIssue({ code: 'custom', path: ['clubs', i, 'id'], message: `id ${c.id} repetido` });
      ids.add(c.id);
      if (c.divisionId !== league.division.id) {
        ctx.addIssue({ code: 'custom', path: ['clubs', i, 'divisionId'], message: 'divisionId diferente da divisão' });
      }
    });
  });
export type LeagueFile = z.infer<typeof LeagueFileSchema>;

// ---------- Pirâmide (src/data/pyramid/) ----------

export const AssociationSchema = z.object({
  id,
  /** Nome usado em Club.association e Division.association. */
  name: z.string().min(1),
  /** Ordem geográfica (norte → sul → ilhas), usada para fazer as séries. */
  order: z.number().int(),
});
export type Association = z.infer<typeof AssociationSchema>;

export const CupEntrySchema = z.object({
  /** Eliminatória em que entram (1 = primeira). */
  round: z.number().int().min(1),
  /** Nível das divisões que entram. */
  level: z.number().int().min(1).max(10),
  /** Só os N mais reputados de cada divisão desse nível (vazio = todos). */
  topPerDivision: z.number().int().min(1).optional(),
});

export const CupSchema = z.object({
  id,
  /** Nas taças de associação, "{associação}" é trocado pelo nome (ex.: "Taça {associação}"). */
  name: z.string().min(1),
  scope: z.enum(['national', 'association']),
  /** Taça nacional: quem entra em cada eliminatória. Taça de associação: entram todos os clubes da associação. */
  entries: z.array(CupEntrySchema).default([]),
  toConfirm: z.array(z.string()).default([]),
});
export type Cup = z.infer<typeof CupSchema>;

export const PyramidFileSchema = z
  .object({
    season: z.string().regex(/^\d{4}\/\d{2}$/, 'Época em formato AAAA/AA'),
    associations: z.array(AssociationSchema).min(1),
    divisions: z.array(DivisionSchema).min(1),
    cups: z.array(CupSchema).default([]),
  })
  .superRefine((p, ctx) => {
    const ids = new Set(p.divisions.map((d) => d.id));
    const assocs = new Set(p.associations.map((a) => a.name));
    p.divisions.forEach((d, i) => {
      for (const key of ['divisionAbove', 'divisionBelow'] as const) {
        const target = d[key];
        if (target && !ids.has(target)) {
          ctx.addIssue({ code: 'custom', path: ['divisions', i, key], message: `A divisão ${target} não existe` });
        }
      }
      if (d.association && !assocs.has(d.association)) {
        ctx.addIssue({ code: 'custom', path: ['divisions', i, 'association'], message: `A associação ${d.association} não existe` });
      }
      if (d.teamCount % d.series !== 0) {
        ctx.addIssue({ code: 'custom', path: ['divisions', i, 'series'], message: `${d.teamCount} equipas não se dividem em ${d.series} séries iguais` });
      }
      if (d.teamCount / d.series < 2) {
        ctx.addIssue({ code: 'custom', path: ['divisions', i, 'teamCount'], message: 'Cada série precisa de pelo menos 2 equipas' });
      }
      const perSeries = d.teamCount / d.series;
      const used = d.promotionSpots + (d.promotionStage?.fromEachSeries ?? 0) + (d.relegationSpots ?? 0);
      if (used > perSeries) {
        ctx.addIssue({ code: 'custom', path: ['divisions', i], message: 'Há mais lugares de subida e descida do que equipas por série' });
      }
      if (d.promotionStage && d.promotionStage.promoted > d.promotionStage.fromEachSeries * d.series) {
        ctx.addIssue({ code: 'custom', path: ['divisions', i, 'promotionStage', 'promoted'], message: 'Sobem mais equipas do que as que entram na fase' });
      }
    });
    if (ids.size !== p.divisions.length) ctx.addIssue({ code: 'custom', path: ['divisions'], message: 'Há divisões com o mesmo id' });
  });
export type PyramidFile = z.infer<typeof PyramidFileSchema>;

/** Clubes de uma divisão (src/data/leagues/). O campo division é opcional e, se existir, é ignorado em favor da pirâmide. */
export const ClubsFileSchema = z.object({
  season: z.string().regex(/^\d{4}\/\d{2}$/).optional(),
  division: z.object({ id }).passthrough().optional(),
  divisionId: id.optional(),
  clubs: z.array(ClubSchema),
});
export type ClubsFile = z.infer<typeof ClubsFileSchema>;
