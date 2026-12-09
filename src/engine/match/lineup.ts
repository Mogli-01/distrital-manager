import type { Player } from '../../data/schemas';
import type { Position } from '../constants';
import { overallFor } from '../overall';
import { FORMATION_SLOTS } from './tactics';
import type { Formation, LineupSlot } from './types';

const GROUPS: Record<Position, string> = {
  GR: 'gk',
  DC: 'def', DE: 'def', DD: 'def',
  MDC: 'mid', MC: 'mid', MO: 'mid',
  ME: 'wide', MD: 'wide', EE: 'wide', ED: 'wide',
  PL: 'fwd',
};

/** Quanto um jogador rende num lugar que não é o seu (1 = posição natural). */
export function familiarity(player: Player, slot: Position): number {
  if (player.position === slot) return 1;
  if (player.secondaryPositions.includes(slot)) return 0.94;
  const a = GROUPS[player.position];
  const b = GROUPS[slot];
  if (a === b) return 0.9;
  if (a === 'gk' || b === 'gk') return 0.5;
  return 0.78;
}

/** Valor de um jogador num lugar: geral para esse lugar x familiaridade. */
export function slotValue(player: Player, slot: Position): number {
  return overallFor(player.attributes, slot) * familiarity(player, slot);
}

/** Distribui jogadores pelos lugares, guloso: primeiro o GR, depois o melhor par jogador-lugar. */
export function assignSlots(players: readonly Player[], slots: readonly Position[]): LineupSlot[] {
  const freePlayers = [...players];
  const freeSlots = [...slots];
  const result: LineupSlot[] = [];

  const take = (slotIndex: number, playerIndex: number) => {
    result.push({ player: freePlayers[playerIndex]!, slot: freeSlots[slotIndex]! });
    freePlayers.splice(playerIndex, 1);
    freeSlots.splice(slotIndex, 1);
  };

  const gkSlot = freeSlots.indexOf('GR');
  if (gkSlot >= 0 && freePlayers.length > 0) {
    let best = 0;
    freePlayers.forEach((p, i) => {
      if (slotValue(p, 'GR') > slotValue(freePlayers[best]!, 'GR')) best = i;
    });
    take(gkSlot, best);
  }

  while (freePlayers.length > 0 && freeSlots.length > 0) {
    let bestP = 0;
    let bestS = 0;
    let bestV = -Infinity;
    freePlayers.forEach((p, pi) => {
      freeSlots.forEach((s, si) => {
        const v = slotValue(p, s);
        if (v > bestV) {
          bestV = v;
          bestP = pi;
          bestS = si;
        }
      });
    });
    take(bestS, bestP);
  }
  return result;
}

/** Disponível para jogar (sem lesão nem castigo: a acrescentar na Parte 3). */
const available = (p: Player) => p.fitness > 0;

/** Onze ideal para uma formação: para cada lugar, o melhor jogador ainda livre. */
export function autoPickLineup(squad: readonly Player[], formation: Formation): LineupSlot[] {
  const pool = squad.filter(available);
  const lineup: LineupSlot[] = [];
  const used = new Set<string>();
  // Primeiro o GR, depois os lugares pela ordem da formação.
  for (const slot of FORMATION_SLOTS[formation]) {
    let best: Player | undefined;
    for (const p of pool) {
      if (used.has(p.id)) continue;
      if (!best || slotValue(p, slot) > slotValue(best, slot)) best = p;
    }
    if (!best) break;
    used.add(best.id);
    lineup.push({ player: best, slot });
  }
  return lineup;
}

/** Suplentes: os melhores que sobram, com pelo menos um GR se houver. */
export function autoPickBench(squad: readonly Player[], lineup: readonly LineupSlot[], size = 7): Player[] {
  const used = new Set(lineup.map((l) => l.player.id));
  const rest = squad
    .filter((p) => available(p) && !used.has(p.id))
    .sort((a, b) => slotValue(b, b.position) - slotValue(a, a.position));
  const bench: Player[] = [];
  const gk = rest.find((p) => p.position === 'GR');
  if (gk) bench.push(gk);
  for (const p of rest) {
    if (bench.length >= size) break;
    if (p !== gk) bench.push(p);
  }
  return bench;
}
