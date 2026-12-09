// Liga a UI ao modo Carreira: jogo atual, jornadas, gravações.

import { create } from 'zustand';
import {
  newGame,
  playRound,
  startNextSeason,
  type GameState,
  type PlayedMatch,
  type SeasonSummary,
} from '../engine/season';
import { useWorldStore } from './useWorldStore';
import {
  deleteSlot,
  exportToFile,
  importFromFile,
  listSlots,
  loadFromSlot,
  saveToSlot,
  SLOTS,
  type Slot,
  type SlotMeta,
} from './saveSlots';

interface GameStore {
  game: GameState | null;
  slot: Slot;
  /** Resultado do último jogo do clube do jogador. */
  lastMatch: PlayedMatch | null;
  lastSummary: SeasonSummary | null;
  error: string | null;
  /** Nome do treinador escrito no ecrã inicial, para o próximo jogo novo. */
  managerDraft: string;
  /** Resumo das 3 ranhuras (null enquanto não forem lidas). */
  slots: Record<Slot, SlotMeta | null> | null;
  refreshSlots: () => Promise<void>;
  removeSlot: (slot: Slot) => Promise<void>;
  /** Primeira ranhura vazia, para um jogo novo ou importado. */
  freeSlot: () => Slot | null;
  setManagerDraft: (name: string) => void;
  startNewGame: (clubId: string, managerName: string, slot: Slot) => Promise<void>;
  playNextRound: () => Promise<void>;
  nextSeason: () => Promise<void>;
  saveNow: (slot?: Slot) => Promise<void>;
  load: (slot: Slot) => Promise<void>;
  importFile: (file: File, slot: Slot) => Promise<void>;
  exportFile: () => void;
  quit: () => void;
  clearError: () => void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useGameStore = create<GameStore>((set, get) => {
  /** Aplica uma alteração a uma cópia do jogo e grava automaticamente. */
  const update = async (change: (g: GameState) => Partial<GameStore> | void) => {
    const current = get().game;
    if (!current) return;
    try {
      const next = structuredClone(current);
      const extra = change(next) ?? {};
      set({ game: next, ...extra, error: null });
      await saveToSlot(get().slot, next);
    } catch (e) {
      set({ error: message(e) });
    }
  };

  return {
    game: null,
    slot: 1,
    lastMatch: null,
    lastSummary: null,
    error: null,
    managerDraft: '',
    slots: null,
    refreshSlots: async () => {
      try {
        set({ slots: await listSlots() });
      } catch (e) {
        set({ error: `Não foi possível ler as gravações: ${message(e)}` });
      }
    },
    removeSlot: async (slot) => {
      await deleteSlot(slot);
      await get().refreshSlots();
    },
    freeSlot: () => {
      const slots = get().slots;
      return slots ? (SLOTS.find((s) => !slots[s]) ?? null) : null;
    },
    setManagerDraft: (managerDraft) => set({ managerDraft }),

    startNewGame: async (clubId, managerName, slot) => {
      const world = useWorldStore.getState().world;
      const game = newGame({ world, userClubId: clubId, managerName, seed: Date.now() >>> 0 });
      set({ game, slot, lastMatch: null, lastSummary: null, error: null });
      await saveToSlot(slot, game);
      await get().refreshSlots();
    },

    playNextRound: () =>
      update((g) => {
        const played = playRound(g);
        const mine = played.find(
          (m) => m.setup.fixture.homeClubId === g.userClubId || m.setup.fixture.awayClubId === g.userClubId,
        );
        return { lastMatch: mine ?? null };
      }),

    nextSeason: () => update((g) => ({ lastSummary: startNextSeason(g), lastMatch: null })),

    saveNow: async (slot) => {
      const g = get().game;
      if (!g) return;
      const target = slot ?? get().slot;
      await saveToSlot(target, g);
      set({ slot: target });
      await get().refreshSlots();
    },

    load: async (slot) => {
      try {
        set({ game: await loadFromSlot(slot), slot, lastMatch: null, lastSummary: null, error: null });
      } catch (e) {
        set({ error: message(e) });
      }
    },

    importFile: async (file, slot) => {
      try {
        const game = await importFromFile(file);
        set({ game, slot, lastMatch: null, lastSummary: null, error: null });
        await saveToSlot(slot, game);
        await get().refreshSlots();
      } catch (e) {
        set({ error: message(e) });
      }
    },

    exportFile: () => {
      const g = get().game;
      if (g) exportToFile(g);
    },

    quit: () => {
      set({ game: null, lastMatch: null, lastSummary: null });
      void get().refreshSlots();
    },
    clearError: () => set({ error: null }),
  };
});
