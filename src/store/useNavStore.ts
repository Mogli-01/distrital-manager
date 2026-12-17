// Navegação da UI (que ecrã e separador estão abertos). Não é gravada.

import { create } from 'zustand';

export type Screen = 'start' | 'newGame' | 'load' | 'settings' | 'about' | 'game' | 'editor';
export type Tab = 'home' | 'squad' | 'tactics' | 'market' | 'competition' | 'club';

interface NavStore {
  screen: Screen;
  tab: Tab;
  /** Ficha de jogador aberta (por cima do separador). */
  playerId: string | null;
  /** Caixa de mensagens aberta. */
  inbox: boolean;
  /** Ecrã da carreira aberto. */
  career: boolean;
  go: (screen: Screen) => void;
  setTab: (tab: Tab) => void;
  openPlayer: (id: string | null) => void;
  openInbox: (open: boolean) => void;
  openCareer: (open: boolean) => void;
}

export const useNavStore = create<NavStore>((set) => ({
  screen: 'start',
  tab: 'home',
  playerId: null,
  inbox: false,
  career: false,
  go: (screen) => set({ screen, playerId: null, inbox: false, career: false }),
  setTab: (tab) => set({ tab, playerId: null, inbox: false, career: false }),
  openPlayer: (playerId) => set({ playerId }),
  openInbox: (inbox) => set({ inbox, playerId: null, career: false }),
  openCareer: (career) => set({ career, playerId: null, inbox: false }),
}));
