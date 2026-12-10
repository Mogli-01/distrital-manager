// Campo: grelha de 6 x 4 zonas, lugar de cada jogador e posições (0-100) para o desenho.
//
// Coordenadas absolutas: x vai da baliza da casa (0) à de fora (100); y vai de 0 a 100.
// Cada equipa pensa no seu referencial (ataca sempre para x = 100); para a equipa de
// fora o campo é rodado (x -> 100 - x, y -> 100 - y).

import type { Position } from '../constants';
import type { BallZone, PlayerPosition, Shot, Side } from './types';

export const COLS = 6;
export const ROWS = 4;
const COL_W = 100 / COLS;
const ROW_H = 100 / ROWS;

export interface Spot {
  x: number;
  y: number;
}

const BASE: Record<Position, Spot> = {
  GR: { x: 4, y: 50 },
  DC: { x: 20, y: 50 },
  DE: { x: 25, y: 12 },
  DD: { x: 25, y: 88 },
  MDC: { x: 36, y: 50 },
  MC: { x: 45, y: 50 },
  ME: { x: 48, y: 12 },
  MD: { x: 48, y: 88 },
  MO: { x: 58, y: 50 },
  EE: { x: 64, y: 15 },
  ED: { x: 64, y: 85 },
  PL: { x: 70, y: 50 },
};

/** Lugar base de cada jogador; lugares repetidos (ex.: 2 DC) abrem-se na largura. */
export function layoutSpots(slots: readonly Position[]): Spot[] {
  const total = new Map<Position, number>();
  for (const slot of slots) total.set(slot, (total.get(slot) ?? 0) + 1);
  const seen = new Map<Position, number>();
  return slots.map((slot) => {
    const i = seen.get(slot) ?? 0;
    seen.set(slot, i + 1);
    const n = total.get(slot)!;
    const base = BASE[slot];
    if (n === 1) return { ...base };
    const gap = Math.min(30, 60 / (n - 1));
    const y = base.y + (i - (n - 1) / 2) * gap;
    return { x: base.x, y: Math.min(92, Math.max(8, y)) };
  });
}

/** Presença do jogador em cada uma das 24 zonas (índice = coluna * 4 + linha), no referencial da sua equipa. */
export function zonePresence(spot: Spot, slot: Position, attacking: boolean): Float64Array {
  const w = new Float64Array(COLS * ROWS);
  const shift = slot === 'GR' ? 0 : attacking ? 14 : -6;
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS; r++) {
      const dx = (c + 0.5) * COL_W - (spot.x + shift);
      const dy = (r + 0.5) * ROW_H - spot.y;
      w[c * ROWS + r] = Math.exp(-(dx * dx) / 700 - (dy * dy) / 1100) + 0.004;
    }
  }
  return w;
}

/** Converte do referencial da equipa para o campo (ou ao contrário). */
export const toPitch = (side: Side, p: Spot): Spot => (side === 'home' ? p : { x: 100 - p.x, y: 100 - p.y });

export const zoneOf = (p: Spot): BallZone => ({
  col: Math.min(COLS - 1, Math.max(0, Math.floor(p.x / COL_W))),
  row: Math.min(ROWS - 1, Math.max(0, Math.floor(p.y / ROW_H))),
});

/** Ponto dentro de uma zona (u e v entre 0 e 1). */
export const pointIn = (col: number, row: number, u: number, v: number): Spot => ({
  x: (col + 0.15 + 0.7 * u) * COL_W,
  y: (row + 0.15 + 0.7 * v) * ROW_H,
});

/** Ruído fixo (-1 a 1), sem gastar o RNG do jogo. */
function jitter(seed: number, n: number): number {
  let h = Math.imul(seed ^ Math.imul(n + 1, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}

export interface FramePlayer {
  id: string;
  slot: Position;
  spot: Spot;
}

const clampPct = (v: number) => Math.round(Math.min(100, Math.max(0, v)));

/**
 * Posições aproximadas de todos os jogadores: o bloco acompanha a bola, quem tem
 * a posse sobe e quem defende recua. Quem está no lance (`onBall`) fica junto à bola.
 */
export function framePlayers(
  teams: Record<Side, readonly FramePlayer[]>,
  ball: Spot,
  possession: Side | null,
  onBall: string | undefined,
  seed: number,
): PlayerPosition[] {
  const out: PlayerPosition[] = [];
  let n = 0;
  for (const side of ['home', 'away'] as const) {
    const b = toPitch(side, ball);
    const push = possession === null ? 0 : possession === side ? 9 : -5;
    for (const p of teams[side]) {
      n++;
      let spot: Spot;
      if (p.id === onBall) {
        spot = ball;
      } else {
        const own =
          p.slot === 'GR'
            ? { x: 3 + Math.max(0, b.x - 40) * 0.12, y: 50 + (b.y - 50) * 0.12 }
            : {
                x: Math.max(6, Math.min(96, p.spot.x + push + (b.x - 50) * 0.38 + jitter(seed, n) * 4)),
                y: Math.max(3, Math.min(97, p.spot.y + (b.y - 50) * 0.22 + jitter(seed, n + 64) * 4)),
              };
        spot = toPitch(side, own);
      }
      out.push({ id: p.id, side, x: clampPct(spot.x), y: clampPct(spot.y) });
    }
  }
  return out;
}

/**
 * Remates de uma equipa por zona, no referencial de quem ataca (para a direita):
 * shotMap()[linha][coluna].
 */
export function shotMap(shots: readonly Shot[], side: Side): { shots: number; goals: number; xg: number }[][] {
  const map = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ({ shots: 0, goals: 0, xg: 0 })));
  for (const shot of shots) {
    if (shot.side !== side) continue;
    const { col, row } = zoneOf(toPitch(side, shot));
    const cell = map[row]![col]!;
    cell.shots++;
    cell.xg += shot.xg;
    if (shot.result === 'goal') cell.goals++;
  }
  return map;
}
