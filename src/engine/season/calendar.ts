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
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const isChristmas = (t: number) => {
  const d = new Date(t);
  return (d.getUTCMonth() === 11 && d.getUTCDate() >= 22) || (d.getUTCMonth() === 0 && d.getUTCDate() <= 3);
};
/** Primeiro dia da semana `weekday` (0 = domingo) a partir de t. */
const firstWeekday = (t: number, weekday: number) => t + ((weekday - new Date(t).getUTCDay() + 7) % 7) * DAY;

export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);
export const weekdayOf = (date: string) => new Date(utc(date)).getUTCDay();

/**
 * Domingos de jogo das ligas: de setembro a maio, com paragem no Natal.
 * Se houver mais jornadas do que domingos, começa mais cedo (agosto) e, se
 * ainda faltarem, continua em junho. As quartas-feiras ficam para as taças.
 */
export function matchDates(seasonYear: number, rounds: number): string[] {
  const end = Date.UTC(seasonYear + 1, 4, 31);
  let t = firstWeekday(Date.UTC(seasonYear, 8, 1), 0);
  let available = 0;
  for (let x = t; x <= end; x += 7 * DAY) if (!isChristmas(x)) available++;
  const earliest = firstWeekday(Date.UTC(seasonYear, 7, 1), 0);
  while (available < rounds && t - 7 * DAY >= earliest) {
    t -= 7 * DAY;
    available++;
  }
  const dates: string[] = [];
  for (; dates.length < rounds; t += 7 * DAY) if (!isChristmas(t)) dates.push(iso(t));
  return dates;
}

/** Domingos livres a seguir a uma data (fases de subida). */
export function sundaysAfter(date: string, count: number): string[] {
  const dates: string[] = [];
  for (let t = firstWeekday(utc(date) + DAY, 0); dates.length < count; t += 7 * DAY) if (!isChristmas(t)) dates.push(iso(t));
  return dates;
}

/**
 * Quartas-feiras das taças, de outubro em diante. As taças nacionais usam as
 * semanas pares e as de associação as ímpares, para um clube nunca ter dois jogos no mesmo dia.
 */
export function cupDates(seasonYear: number, rounds: number, offset: 0 | 1): string[] {
  const dates: string[] = [];
  let week = 0;
  for (let t = firstWeekday(Date.UTC(seasonYear, 9, 1), 3); dates.length < rounds; t += 7 * DAY) {
    if (isChristmas(t)) continue;
    if (week % 2 === offset) dates.push(iso(t));
    week++;
  }
  return dates;
}

export function buildFixtures(
  compId: string,
  seasonYear: number,
  clubIds: readonly string[],
  dates?: readonly string[],
): Fixture[] {
  const rounds = roundRobinPairs(clubIds);
  const when = dates ?? matchDates(seasonYear, rounds.length);
  return rounds.flatMap((pairs, r) =>
    pairs.map(([home, away], i) => ({
      id: `${compId}-${seasonYear}-j${r + 1}-${i + 1}`,
      round: r + 1,
      homeClubId: home,
      awayClubId: away,
      date: when[r]!,
    })),
  );
}
