// Definições do aparelho (não fazem parte da gravação), guardadas no localStorage.

import { create } from 'zustand';

export type MatchSpeed = 1 | 2 | 4;
/** Jogo em 2D completo, só os lances importantes, ou só o relato. */
export type MatchView = 'full' | 'key' | 'text';

export interface Settings {
  /** "Continuar" abre o jogo ao vivo (senão simula logo). */
  liveMatches: boolean;
  matchSpeed: MatchSpeed;
  /** No jogo ao vivo, o adjunto faz as substituições por cansaço. */
  assistantSubs: boolean;
  matchView: MatchView;
  sounds: boolean;
  vibration: boolean;
}

const KEY = 'distrital-manager:settings';
const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const DEFAULTS: Settings = {
  liveMatches: true,
  matchSpeed: 2,
  assistantSubs: true,
  matchView: calm ? 'text' : 'full',
  sounds: false,
  vibration: false,
};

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
    const { update: _update, ...settings } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // Sem localStorage (modo privado): as definições valem só nesta sessão.
    }
  },
}));
