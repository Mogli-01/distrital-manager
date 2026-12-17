// Formato do perfil do treinador: serve para as gravações e para o enviar a um servidor.

import { z } from 'zod';
import { PROFILE_FORMAT } from '../engine/season/coachProfile';

const int = z.number().int();
const count = int.nonnegative();

export const LicenceSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
const attribute = z.number().min(1).max(20);

const SpellSchema = z.object({
  clubId: z.string(),
  clubName: z.string(),
  divisionName: z.string(),
  from: z.string(),
  to: z.string().nullable(),
  end: z.enum(['sacked', 'resigned', 'expired', 'moved']).nullable(),
  matches: count, wins: count, draws: count, losses: count, goalsFor: count, goalsAgainst: count,
  seasons: count,
  titles: z.array(z.object({ year: int, name: z.string() })),
});

export const CoachProfileSchema = z.object({
  format: z.literal(PROFILE_FORMAT),
  name: z.string().min(1).max(60),
  age: int.min(18).max(120),
  nationality: z.string(),
  style: z.enum(['attacking', 'balanced', 'defensive']),
  attributes: z.object({
    tactics: attribute, motivation: attribute, youth: attribute, discipline: attribute, negotiation: attribute,
  }),
  reputation: z.number().min(0).max(100),
  reputationLog: z.array(z.object({ date: z.string(), value: z.number() })),
  licence: LicenceSchema,
  savings: z.number(),
  spells: z.array(SpellSchema),
  records: z.record(z.string(), z.number()),
  achievements: z.record(z.string(), z.string()),
});
