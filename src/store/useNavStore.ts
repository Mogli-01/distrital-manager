// Navegação da UI (que ecrã e separador estão abertos). Não é gravada.

import { create } from 'zustand';

export type Screen = 'start' | 'newGame' | 'load' | 'settings' | 'about' | 'game';
export type Tab = 'home' | 'squad' | 'tactics' | 'competition' | 'club';

interface NavStore {
  screen: Screen;
  tab: Tab;
  /** Ficha de jogador aberta (por cima do separador). */
  playerId: string | null;
  go: (screen: Screen) => void;
  setTab: (tab: Tab) => void;
  openPlayer: (id: string | null) => void;
}

export const useNavStore = create<NavStore>((set) => ({
  screen: 'start',
  tab: 'home',
  playerId: null,
  go: (screen) => set({ screen, playerId: null }),
  setTab: (tab) => set({ tab, playerId: null }),
  openPlayer: (playerId) => set({ playerId }),
}));
