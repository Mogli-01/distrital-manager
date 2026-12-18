// Juniores reais (sub-19) por clube.

import { z } from 'zod';
import json from './juniors.json';
import { SquadEntrySchema } from './schemas';

/** Época a que dizem respeito as idades do ficheiro. */
export const JUNIORS_YEAR = 2026;

export const JuniorEntrySchema = SquadEntrySchema.extend({
  // Sem idade confirmada, só a simulação atribui uma idade.
  age: z.number().int().min(15).max(19).optional(),
  nationality: z.string().min(1).default('Desconhecida'),
});
export type JuniorEntry = z.infer<typeof JuniorEntrySchema>;
export const JuniorsFileSchema = z.record(z.string(), z.array(JuniorEntrySchema));
export type JuniorTeams = z.infer<typeof JuniorsFileSchema>;

/** Juniores incluídos no jogo, dos clubes que existem neste mundo. */
export function loadJuniors(clubIds: ReadonlySet<string>): JuniorTeams {
  return Object.fromEntries(Object.entries(JuniorsFileSchema.parse(json)).filter(([id]) => clubIds.has(id)));
}
