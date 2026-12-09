// Definições do aparelho (não fazem parte da gravação), guardadas no localStorage.

import { create } from 'zustand';

export type MatchSpeed = 1 | 2 | 4;

export interface Settings {
  /** "Continuar" abre o jogo ao vivo (senão simula logo). */
  liveMatches: boolean;
  matchSpeed: MatchSpeed;
  /** No jogo ao vivo, o adjunto faz as substituições por cansaço. */
  assistantSubs: boolean;
}

const KEY = 'distrital-manager:settings';
const DEFAULTS: Settings = { liveMatches: true, matchSpeed: 2, assistantSubs: true };

function read(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

interface SettingsStore extends Settings {
  update: (patch: Partial<Settings>) => void;
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...read(),
  update: (patch) => {
    set(patch);
    const { liveMatches, matchSpeed, assistantSubs } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ liveMatches, matchSpeed, assistantSubs }));
    } catch {
      // Sem localStorage (modo privado): as definições valem só nesta sessão.
    }
  },
}));
