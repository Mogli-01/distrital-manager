// Onze do jogador: ver a ficha de jogo efetiva, trocar jogadores e mudar a formação.
// Funções puras: recebem o estado e devolvem um UserLineup novo.

import type { Player } from '../../data/schemas';
import { assignSlots, autoPickBench, slotValue } from '../match/lineup';
import { validRole, type RoleId } from '../match/roles';
import { FORMATION_SLOTS } from '../match/tactics';
import type { Formation, LineupSlot, SetPieces, Tactic } from '../match/types';
import type { GameState, SavedTactic, UserLineup } from './types';

export const BENCH_SIZE = 7;
export const MAX_SAVED_TACTICS = 3;

/** Jogadores por clube. Evita percorrer o mundo inteiro em cada consulta num dia de jogos. */
export type SquadIndex = Map<string, Player[]>;

export function squadIndex(state: GameState): SquadIndex {
  const index: SquadIndex = new Map();
  for (const p of Object.values(state.players)) {
    const list = index.get(p.clubId);
    if (list) list.push(p);
    else index.set(p.clubId, [p]);
  }
  return index;
}

/** Plantel de um clube (pelo índice, se houver). */
export const clubSquad = (state: GameState, clubId: string, index?: SquadIndex): Player[] =>
  index?.get(clubId) ?? Object.values(state.players).filter((p) => p.clubId === clubId);

const free = (state: GameState, id: string) => {
  const s = state.status[id];
  return !s || (s.injury === 0 && s.suspension === 0);
};

export interface TeamSheet {
  formation: Formation;
  /** Um lugar por posição da formação, na ordem de FORMATION_SLOTS. */
  lineup: LineupSlot[];
  bench: Player[];
  /** Jogadores escolhidos que não podem jogar (lesão ou castigo) e foram substituídos. */
  replaced: string[];
}

/**
 * Onze e suplentes que o clube vai usar. Para o clube do jogador respeita
 * `userLineup`; os lugares vazios ou com indisponíveis são preenchidos pelo jogo.
 */
export function teamSheet(
  state: GameState,
  clubId: string,
  formation: Formation = state.tactics[clubId]?.formation ?? '4-4-2',
  index?: SquadIndex,
): TeamSheet {
  const slots = FORMATION_SLOTS[formation];
  const squad = clubSquad(state, clubId, index);
  let pool = squad.filter((p) => free(state, p.id));
  if (pool.length < 11) {
    // Emergência: chama os que estão quase recuperados ou castigados.
    const rest = squad
      .filter((p) => !free(state, p.id))
      .sort((a, b) => {
        const sa = state.status[a.id]!;
        const sb = state.status[b.id]!;
        return sa.injury + sa.suspension - (sb.injury + sb.suspension) || a.id.localeCompare(b.id);
      });
    pool = [...pool, ...rest.slice(0, 11 - pool.length)];
  }
  const inPool = new Set(pool.map((p) => p.id));
  const user = clubId === state.userClubId ? state.userLineup : null;

  const chosen: (Player | null)[] = slots.map((_, i) => {
    const id = user?.slots[i];
    return id && inPool.has(id) ? state.players[id]! : null;
  });
  const replaced = (user?.slots ?? []).filter((id): id is string => !!id && !inPool.has(id) && !!state.players[id]);
  const used = new Set(chosen.filter((p): p is Player => !!p).map((p) => p.id));
  // Os bancos escolhidos pelo jogador só entram no onze se não houver mais ninguém.
  const userBench = new Set(user?.bench ?? []);
  chosen.forEach((p, i) => {
    if (p) return;
    const slot = slots[i]!;
    let best: Player | undefined;
    for (const cand of pool) {
      if (used.has(cand.id)) continue;
      const better =
        !best ||
        Number(userBench.has(best.id)) - Number(userBench.has(cand.id)) > 0 ||
        (userBench.has(best.id) === userBench.has(cand.id) && slotValue(cand, slot) > slotValue(best, slot));
      if (better) best = cand;
    }
    if (best) {
      chosen[i] = best;
      used.add(best.id);
    }
  });
  const lineup: LineupSlot[] = [];
  chosen.forEach((p, i) => {
    if (p) lineup.push({ player: p, slot: slots[i]!, role: validRole(slots[i]!, user?.roles?.[i]) });
  });

  const bench = user
    ? user.bench.filter((id) => inPool.has(id) && !used.has(id)).map((id) => state.players[id]!)
    : autoPickBench(pool, lineup, BENCH_SIZE);
  return { formation, lineup, bench, replaced };
}

/**
 * Ponto de partida para editar: a ficha que o jogo usaria agora (o que se vê no
 * ecrã), já com os indisponíveis trocados.
 */
export function currentUserLineup(state: GameState): UserLineup {
  const sheet = teamSheet(state, state.userClubId);
  const slots = FORMATION_SLOTS[sheet.formation];
  return {
    slots: slots.map((_, i) => sheet.lineup[i]?.player.id ?? null),
    bench: sheet.bench.map((p) => p.id),
    roles: slots.map((_, i) => state.userLineup?.roles?.[i] ?? null),
  };
}

/** Muda a função de um lugar do onze. */
export function setSlotRole(state: GameState, index: number, role: RoleId): UserLineup {
  const l = currentUserLineup(state);
  const slot = FORMATION_SLOTS[state.tactics[state.userClubId]?.formation ?? '4-4-2'][index];
  if (!slot) throw new Error('Lugar inválido');
  l.roles[index] = validRole(slot, role) === role ? role : null;
  return l;
}

/** Capitão e marcadores: só ficam ids de jogadores do clube. */
export function cleanSetPieces(state: GameState, sp: SetPieces): SetPieces {
  const ok = (id: string | null | undefined) => (id && state.players[id]?.clubId === state.userClubId ? id : null);
  return { captain: ok(sp.captain), penalties: ok(sp.penalties), corners: ok(sp.corners), freeKicks: ok(sp.freeKicks) };
}

/** Guarda a tática atual (formação, instruções e funções) num dos 3 espaços. */
export function saveTacticSlot(state: GameState, index: number, name: string): SavedTactic[] {
  if (!Number.isInteger(index) || index < 0 || index >= MAX_SAVED_TACTICS) throw new Error('Espaço inválido');
  const tactic: Tactic = { ...state.tactics[state.userClubId]! };
  const list = [...state.savedTactics];
  const entry: SavedTactic = {
    name: name.trim().slice(0, 24) || `Tática ${index + 1}`,
    tactic,
    roles: [...currentUserLineup(state).roles],
  };
  if (index >= list.length) list.push(entry);
  else list[index] = entry;
  return list;
}

export type LineupRef = { kind: 'slot'; index: number } | { kind: 'bench'; index: number } | { kind: 'reserve'; playerId: string };

function idAt(l: UserLineup, ref: LineupRef): string | null {
  if (ref.kind === 'slot') return l.slots[ref.index] ?? null;
  if (ref.kind === 'bench') return l.bench[ref.index] ?? null;
  return ref.playerId;
}

function put(l: UserLineup, ref: LineupRef, id: string | null) {
  if (ref.kind === 'slot') l.slots[ref.index] = id;
  else if (ref.kind === 'bench') {
    if (id) l.bench[ref.index] = id;
    else l.bench.splice(ref.index, 1);
  }
}

/**
 * Troca dois jogadores (lugar do onze, suplente ou fora da convocatória).
 * Ex.: tocar num lugar e depois num jogador do banco põe-no no onze.
 */
export function swapInLineup(state: GameState, a: LineupRef, b: LineupRef): UserLineup {
  const l = currentUserLineup(state);
  const idA = idAt(l, a);
  const idB = idAt(l, b);
  if (a.kind === 'reserve' && b.kind === 'reserve') return l;
  // Um jogador de fora a entrar no banco cheio substitui; no banco com espaço, junta-se.
  if (a.kind === 'reserve' || b.kind === 'reserve') {
    const [target, incoming] = a.kind === 'reserve' ? [b, idA] : [a, idB];
    if (!incoming) return l;
    if (target.kind === 'bench' && target.index >= l.bench.length) {
      if (l.bench.length < BENCH_SIZE) l.bench.push(incoming);
      return l;
    }
    put(l, target, incoming);
    return l;
  }
  put(l, a, idB);
  put(l, b, idA);
  l.bench = l.bench.filter((id): id is string => !!id);
  return l;
}

/** Tira um suplente da convocatória. */
export function removeFromBench(state: GameState, index: number): UserLineup {
  const l = currentUserLineup(state);
  l.bench.splice(index, 1);
  return l;
}

/** Muda a formação mantendo os mesmos 11, redistribuídos pelos lugares novos. */
export function lineupForFormation(state: GameState, formation: Formation): UserLineup {
  const l = currentUserLineup(state);
  const players = l.slots.filter((id): id is string => !!id && !!state.players[id]).map((id) => state.players[id]!);
  const slots = FORMATION_SLOTS[formation];
  const assigned = assignSlots(players, slots);
  const taken = new Set<number>();
  const newSlots: (string | null)[] = slots.map(() => null);
  for (const a of assigned) {
    const i = slots.findIndex((s, k) => s === a.slot && !taken.has(k));
    taken.add(i);
    newSlots[i] = a.player.id;
  }
  return { slots: newSlots, bench: l.bench, roles: slots.map(() => null) };
}
