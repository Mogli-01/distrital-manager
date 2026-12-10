// Gravações no IndexedDB (3 ranhuras) e exportar/importar ficheiro .json.

import { del, get, set } from 'idb-keyval';
import { parseSave } from '../data/saveFile';
import { leagueProgress, seasonLabel, serializeGame, type GameState } from '../engine/season';

export const SLOTS = [1, 2, 3] as const;
export type Slot = (typeof SLOTS)[number];

export interface SlotMeta {
  slot: Slot;
  managerName: string;
  clubName: string;
  season: string;
  round: number;
  savedAt: string;
}

interface StoredSlot {
  meta: SlotMeta;
  data: string;
}

const key = (slot: Slot) => `distrital-manager:save:${slot}`;

function metaOf(state: GameState, slot: Slot): SlotMeta {
  return {
    slot,
    managerName: state.managerName,
    clubName: state.clubs[state.userClubId]?.name ?? state.userClubId,
    season: seasonLabel(state.season.year),
    round: leagueProgress(state).played,
    savedAt: new Date().toISOString(),
  };
}

export async function listSlots(): Promise<Record<Slot, SlotMeta | null>> {
  const entries = await Promise.all(SLOTS.map(async (s) => [s, ((await get<StoredSlot>(key(s))) ?? null)?.meta ?? null] as const));
  return Object.fromEntries(entries) as Record<Slot, SlotMeta | null>;
}

export async function saveToSlot(slot: Slot, state: GameState): Promise<void> {
  const stored: StoredSlot = { meta: metaOf(state, slot), data: serializeGame(state) };
  await set(key(slot), stored);
}

export async function loadFromSlot(slot: Slot): Promise<GameState> {
  const stored = await get<StoredSlot>(key(slot));
  if (!stored) throw new Error('Esta ranhura está vazia.');
  return parseSave(stored.data);
}

export async function deleteSlot(slot: Slot): Promise<void> {
  await del(key(slot));
}

/** Descarrega a gravação como ficheiro .json. */
export function exportToFile(state: GameState): void {
  const club = state.clubs[state.userClubId]?.shortName ?? 'jogo';
  const name = `distrital-manager-${club}-${seasonLabel(state.season.year).replace('/', '-')}-j${leagueProgress(state).played}.json`
    .toLowerCase()
    .replace(/\s+/g, '-');
  const url = URL.createObjectURL(new Blob([serializeGame(state)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function importFromFile(file: File): Promise<GameState> {
  return parseSave(await file.text());
}
