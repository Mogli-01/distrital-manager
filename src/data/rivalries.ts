// Rivalidades entre clubes reais (por proximidade; a confirmar por quem conhece a zona).

import { z } from 'zod';
import type { Rivalry } from '../engine/season/types';
import json from './rivalries.json';

export const RivalriesSchema = z.array(
  z.object({
    clubs: z.tuple([z.string(), z.string()]).refine(([a, b]) => a !== b, 'um clube não é rival de si próprio'),
    /** 1 = vizinhos; 2 = dérbi; 3 = o jogo do ano. */
    intensity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  }),
);

/** Rivalidades entre os clubes que existem neste mundo. */
export function loadRivalries(clubIds: ReadonlySet<string>): Rivalry[] {
  return RivalriesSchema.parse(json).filter((r) => r.clubs.every((id) => clubIds.has(id)));
}
