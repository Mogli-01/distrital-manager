// Juniores reais (sub-19) por clube. Só maiores de idade: o schema recusa menores de 18 anos.

import { z } from 'zod';
import json from './juniors.json';
import { SquadEntrySchema, type SquadEntry } from './schemas';

/** Época a que dizem respeito as idades do ficheiro. */
export const JUNIORS_YEAR = 2026;

export const JuniorEntrySchema = SquadEntrySchema.extend({
  age: z
    .number()
    .int()
    .min(18, { error: 'Os juniores reais têm de ter 18 anos ou mais' })
    .max(19),
});
export const JuniorsFileSchema = z.record(z.string(), z.array(JuniorEntrySchema));
export type JuniorTeams = Record<string, SquadEntry[]>;

/** Juniores incluídos no jogo, dos clubes que existem neste mundo. */
export function loadJuniors(clubIds: ReadonlySet<string>): JuniorTeams {
  return Object.fromEntries(Object.entries(JuniorsFileSchema.parse(json)).filter(([id]) => clubIds.has(id)));
}
