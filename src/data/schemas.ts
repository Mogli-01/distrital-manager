import { z } from 'zod';
import { ATTRIBUTE_KEYS, ATTRIBUTE_MAX, ATTRIBUTE_MIN, POSITIONS, type AttributeKey } from '../engine/constants';

export { calculateOverall } from '../engine/overall';

const id = z.string().regex(/^[a-z0-9-]+$/, 'SÃ³ letras minÃºsculas, nÃºmeros e hÃ­fenes');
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
  /** OrÃ§amento anual em euros. */
  budget: z.number().int().nonnegative(),
  divisionId: id,
  /** Campos cujo valor Ã© uma estimativa, a confirmar. */
  estimated: z.array(z.enum(CLUB_ESTIMABLE_FIELDS)),
});
export type Club = z.infer<typeof ClubSchema>;

// ---------- Jogador ----------

export const PlayerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  number: z.number().int().min(1).max(99),
  age: z.number().int().min(15).max(50),
  nationality: z.string().min(1),
  position: PositionSchema,
  secondaryPositions: z.array(PositionSchema),
  preferredFoot: z.enum(['left', 'right', 'both']),
  attributes: AttributesSchema,
  /** Geral mÃ¡ximo que o jogador pode atingir (1-100). */
  potential: z.number().int().min(1).max(100),
  morale: z.number().int().min(0).max(100),
  fitness: z.number().int().min(0).max(100),
  contract: z.object({
    /** SalÃ¡rio mensal em euros. */
    wage: z.number().int().nonnegative(),
    expires: isoDate,
  }),
  clubId: id,
  origin: z.enum(['real', 'generated']),
  anonymized: z.boolean(),
});
export type Player = z.infer<typeof PlayerSchema>;

/** Jogador real tal como Ã© escrito Ã  mÃ£o em src/data/squads/<clubId>.json. */
export const SquadEntrySchema = z.object({
  name: z.string().min(1),
  number: z.number().int().min(1).max(99),
  position: PositionSchema,
  age: z.number().int().min(15).max(50),
  nationality: z.string().min(1).default('Portugal'),
});
export type SquadEntry = z.infer<typeof SquadEntrySchema>;

export const SquadFileSchema = z
  .array(SquadEntrySchema)
  .min(1)
  .superRefine((players, ctx) => {
    const seen = new Set<number>();
    players.forEach((p, i) => {
      if (seen.has(p.number)) {
        ctx.addIssue({ code: 'custom', path: [i, 'number'], message: `NÃºmero ${p.number} repetido` });
      }
      seen.add(p.number);
    });
  });
export type SquadFile = z.infer<typeof SquadFileSchema>;

// ---------- DivisÃ£o, Ã©poca e jogos ----------

export const DivisionSchema = z.object({
  id,
  name: z.string().min(1),
  /** 1 = Liga, 2 = Liga 2, 3 = Liga 3, 4 = Campeonato de Portugal, 5+ = distritais. */
  level: z.number().int().min(1).max(10),
  teamCount: z.number().int().min(2),
  rounds: z.number().int().min(1),
  promotionSpots: z.number().int().min(0),
  /** null = ainda por confirmar (ver toConfirm). */
  relegationSpots: z.number().int().min(0).nullable(),
  divisionAbove: z.string().nullable(),
  divisionBelow: z.string().nullable(),
  /** Campos com valores por confirmar. */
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
        message: `A divisÃ£o tem ${league.division.teamCount} equipas mas hÃ¡ ${league.clubs.length} clubes`,
      });
    }
    const ids = new Set<string>();
    league.clubs.forEach((c, i) => {
      if (ids.has(c.id)) ctx.addIssue({ code: 'custom', path: ['clubs', i, 'id'], message: `id ${c.id} repetido` });
      ids.add(c.id);
      if (c.divisionId !== league.division.id) {
        ctx.addIssue({ code: 'custom', path: ['clubs', i, 'divisionId'], message: 'divisionId diferente da divisÃ£o' });
      }
    });
  });
export type LeagueFile = z.infer<typeof LeagueFileSchema>;
