// Liga a UI ao modo Carreira: jogo atual, jornadas, gravações.

import { create } from 'zustand';
import {
  answerTalk,
  assistantLineup,
  cleanSetPieces,
  lineupForFormation,
  markAllRead,
  markRead,
  newGame,
  promoteJunior,
  releaseJunior,
  saveTacticSlot,
  setSlotRole,
  advanceToUserMatch,
  playDay,
  startNextSeason,
  userFixture,
  ACHIEVEMENTS,
  type CoachInput,
  type FixtureSetup,
  type GameState,
  type PlayedMatch,
  type SeasonSummary,
  type Training,
  type UserLineup,
} from '../engine/season';
import type { RoleId } from '../engine/match/roles';
import type { MatchOutput, SetPieces, Tactic } from '../engine/match/types';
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
  /** A simular dias de jogo (os botões ficam desligados). */
  busy: boolean;
  /** Jogo do clube do jogador a decorrer no ecrã ao vivo. */
  live: FixtureSetup | null;
  startLive: () => void;
  /** Fim do jogo ao vivo: joga a jornada com este resultado. */
  finishLive: (output: MatchOutput) => Promise<void>;
  setUserLineup: (lineup: UserLineup | null) => Promise<void>;
  setUserTactic: (tactic: Tactic) => Promise<void>;
  setRole: (slotIndex: number, role: RoleId) => Promise<void>;
  setSetPieces: (setPieces: SetPieces) => Promise<void>;
  saveTactic: (index: number, name: string) => Promise<void>;
  applySavedTactic: (index: number) => Promise<void>;
  deleteSavedTactic: (index: number) => Promise<void>;
  applyAssistantLineup: () => Promise<void>;
  setTraining: (training: Training) => Promise<void>;
  promote: (juniorId: string) => Promise<void>;
  release: (juniorId: string) => Promise<void>;
  answer: (messageId: number, option: number) => Promise<void>;
  readMessage: (messageId: number) => Promise<void>;
  readAll: () => Promise<void>;
  /**
   * Ação do motor sobre uma cópia do jogo (mercado, finanças, direção), com gravação.
   * Devolve o resultado, ou undefined se der erro (o erro fica em `error`).
   */
  act: <T>(fn: (g: GameState) => T) => Promise<T | undefined>;
  /** Como `act`, mas para trabalho demorado: mostra que está ocupado. */
  runBusy: (fn: (g: GameState) => void) => Promise<void>;
  /** Continua a gravação mais recente. */
  continueLatest: () => Promise<void>;
  /** Nome do treinador escrito no ecrã inicial, para o próximo jogo novo. */
  managerDraft: string;
  /** Resumo das 3 ranhuras (null enquanto não forem lidas). */
  slots: Record<Slot, SlotMeta | null> | null;
  refreshSlots: () => Promise<void>;
  removeSlot: (slot: Slot) => Promise<void>;
  /** Primeira ranhura vazia, para um jogo novo ou importado. */
  freeSlot: () => Slot | null;
  setManagerDraft: (name: string) => void;
  startNewGame: (clubId: string, managerName: string, slot: Slot, coach?: Omit<CoachInput, 'name'>) => Promise<void>;
  playNextRound: (userOutput?: MatchOutput) => Promise<void>;
  nextSeason: () => Promise<void>;
  saveNow: (slot?: Slot) => Promise<void>;
  load: (slot: Slot) => Promise<void>;
  importFile: (file: File, slot: Slot) => Promise<void>;
  exportFile: () => void;
  quit: () => void;
  clearError: () => void;
  /** Aviso que fica no ecrã mesmo que o painel que o deu se feche. */
  notice: Notice | null;
  /** Resumo da época que acabou, para o ecrã de fim de época. */
  finale: SeasonSummary | null;
  closeFinale: () => void;
  notify: (notice: Notice | null) => void;
}

export interface Notice {
  tone: 'good' | 'bad';
  text: string;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Aviso no ecrã quando uma ação desbloqueia conquistas. */
function unlocked(before: GameState, after: GameState): { notice?: Notice } {
  const fresh = ACHIEVEMENTS.filter((a) => after.career.profile.achievements[a.id] && !before.career.profile.achievements[a.id]);
  if (fresh.length === 0) return {};
  return { notice: { tone: 'good', text: `🏅 ${fresh.length > 1 ? 'Conquistas' : 'Conquista'}: ${fresh.map((a) => a.title).join(', ')}` } };
}
/** Deixa o browser desenhar antes de trabalho pesado (o ecrã nunca congela sem aviso). */
const yieldToBrowser = () => new Promise<void>((r) => setTimeout(r, 0));

export const useGameStore = create<GameStore>((set, get) => {
  /** Aplica uma alteração a uma cópia do jogo e grava automaticamente. */
  const update = async (change: (g: GameState) => Partial<GameStore> | void) => {
    const current = get().game;
    if (!current) return;
    try {
      const next = structuredClone(current);
      const extra = change(next) ?? {};
      set({ game: next, ...unlocked(current, next), ...extra, error: null });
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
    notice: null,
    finale: null,
    closeFinale: () => set({ finale: null }),
    notify: (notice) => set({ notice }),
    busy: false,
    live: null,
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

    startNewGame: async (clubId, managerName, slot, coach) => {
      const world = useWorldStore.getState().world;
      const game = newGame({ world, userClubId: clubId, managerName, coach, seed: Date.now() >>> 0 });
      set({ game, slot, lastMatch: null, lastSummary: null, error: null });
      await saveToSlot(slot, game);
      await get().refreshSlots();
    },

    playNextRound: async (userOutput) => {
      if (get().busy) return;
      set({ busy: true, notice: null });
      await yieldToBrowser();
      await update((g) => {
        // Se o jogador não joga no próximo dia, avança até ao seu próximo jogo.
        const played = userFixture(g) ? playDay(g, userOutput) : advanceToUserMatch(g);
        const mine = played.find(
          (m) => m.setup.fixture.homeClubId === g.userClubId || m.setup.fixture.awayClubId === g.userClubId,
        );
        return { lastMatch: mine ?? null, lastSummary: null };
      });
      set({ busy: false });
    },

    nextSeason: async () => {
      if (get().busy) return;
      set({ busy: true });
      await yieldToBrowser();
      await update((g) => {
        const summary = startNextSeason(g);
        return { lastSummary: summary, finale: summary, lastMatch: null };
      });
      set({ busy: false });
    },

    startLive: () => {
      const g = get().game;
      const setup = g ? userFixture(g) : undefined;
      if (setup) set({ live: setup });
    },

    finishLive: async (output) => {
      set({ live: null });
      await get().playNextRound(output);
    },

    setUserLineup: (lineup) =>
      update((g) => {
        g.userLineup = lineup;
      }),

    setUserTactic: (tactic) =>
      update((g) => {
        const current = g.tactics[g.userClubId];
        if (current?.formation !== tactic.formation && g.userLineup) {
          g.userLineup = lineupForFormation(g, tactic.formation);
        }
        g.tactics[g.userClubId] = { ...tactic };
      }),

    setRole: (slotIndex, role) =>
      update((g) => {
        g.userLineup = setSlotRole(g, slotIndex, role);
      }),

    setSetPieces: (setPieces) =>
      update((g) => {
        g.setPieces = cleanSetPieces(g, setPieces);
      }),

    saveTactic: (index, name) =>
      update((g) => {
        g.savedTactics = saveTacticSlot(g, index, name);
      }),

    applySavedTactic: (index) =>
      update((g) => {
        const saved = g.savedTactics[index];
        if (!saved) throw new Error('Essa tática não existe');
        const current = g.tactics[g.userClubId];
        if (current?.formation !== saved.tactic.formation) g.userLineup = lineupForFormation(g, saved.tactic.formation);
        g.tactics[g.userClubId] = { ...saved.tactic };
        g.userLineup = { ...(g.userLineup ?? assistantLineup(g)), roles: [...saved.roles] };
      }),

    deleteSavedTactic: (index) =>
      update((g) => {
        g.savedTactics = g.savedTactics.filter((_, i) => i !== index);
      }),

    applyAssistantLineup: () =>
      update((g) => {
        g.userLineup = assistantLineup(g);
      }),

    setTraining: (training) =>
      update((g) => {
        g.training = { ...training };
      }),

    promote: (juniorId) =>
      update((g) => {
        promoteJunior(g, juniorId);
      }),

    release: (juniorId) =>
      update((g) => {
        releaseJunior(g, juniorId);
      }),

    answer: (messageId, option) =>
      update((g) => {
        answerTalk(g, messageId, option);
      }),

    readMessage: (messageId) =>
      update((g) => {
        markRead(g, messageId);
      }),

    readAll: () =>
      update((g) => {
        markAllRead(g);
      }),

    act: async (fn) => {
      const current = get().game;
      if (!current) return undefined;
      try {
        const next = structuredClone(current);
        const result = fn(next);
        set({ game: next, ...unlocked(current, next), error: null });
        await saveToSlot(get().slot, next);
        return result;
      } catch (e) {
        set({ error: message(e) });
        return undefined;
      }
    },

    runBusy: async (fn) => {
      if (get().busy) return;
      set({ busy: true, notice: null });
      await yieldToBrowser();
      await update((g) => fn(g));
      set({ busy: false });
    },

    continueLatest: async () => {
      await get().refreshSlots();
      const slots = get().slots;
      const latest = Object.values(slots ?? {})
        .filter((m): m is SlotMeta => !!m)
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt))[0];
      if (latest) await get().load(latest.slot);
    },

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
      set({ game: null, lastMatch: null, lastSummary: null, finale: null, live: null });
      void get().refreshSlots();
    },
    clearError: () => set({ error: null }),
  };
});
