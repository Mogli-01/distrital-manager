// Calendário: round-robin a duas voltas pelo método do círculo.

import type { Fixture } from '../../data/schemas';

/**
 * Jornadas de uma volta e da segunda volta (casa e fora trocados).
 * Cada par de equipas joga exatamente duas vezes, uma em casa de cada.
 * A regra de casa/fora deixa cada equipa com, no máximo, 3 jogos seguidos em casa ou fora.
 */
export function roundRobinPairs(clubIds: readonly string[]): [string, string][][] {
  const teams: (string | null)[] = [...clubIds];
  if (teams.length % 2 === 1) teams.push(null); // folga
  const n = teams.length;
  let arr = teams;
  const firstLeg: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a == null || b == null) continue;
      const aHome = i === 0 ? r % 2 === 0 : i % 2 === 0;
      pairs.push(aHome ? [a, b] : [b, a]);
    }
    firstLeg.push(pairs);
    arr = [arr[0]!, arr[n - 1]!, ...arr.slice(1, n - 1)];
  }
  const secondLeg = firstLeg.map((pairs) => pairs.map(([h, a]) => [a, h] as [string, string]));
  return [...firstLeg, ...secondLeg];
}

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Domingos de jogo de setembro a maio, com paragem no Natal.
 * Se houver mais jornadas do que domingos livres, usa também quartas-feiras.
 */
export function matchDates(seasonYear: number, rounds: number): string[] {
  const first = Date.UTC(seasonYear, 8, 1); // 1 de setembro
  let t = first + ((7 - new Date(first).getUTCDay()) % 7) * DAY; // primeiro domingo
  const end = Date.UTC(seasonYear + 1, 4, 31);
  const dates: string[] = [];
  while (dates.length < rounds && t <= end) {
    const d = new Date(t);
    const christmas = (d.getUTCMonth() === 11 && d.getUTCDate() >= 22) || (d.getUTCMonth() === 0 && d.getUTCDate() <= 3);
    if (!christmas) dates.push(iso(t));
    t += 7 * DAY;
  }
  // Demasiadas jornadas para os domingos: completa com quartas-feiras.
  let w = first + ((10 - new Date(first).getUTCDay()) % 7) * DAY;
  while (dates.length < rounds) {
    dates.push(iso(w));
    w += 14 * DAY;
  }
  return dates.sort();
}

export function buildFixtures(divisionId: string, seasonYear: number, clubIds: readonly string[]): Fixture[] {
  const rounds = roundRobinPairs(clubIds);
  const dates = matchDates(seasonYear, rounds.length);
  return rounds.flatMap((pairs, r) =>
    pairs.map(([home, away], i) => ({
      id: `${divisionId}-${seasonYear}-j${r + 1}-${i + 1}`,
      round: r + 1,
      homeClubId: home,
      awayClubId: away,
      date: dates[r]!,
    })),
  );
}
