import { create } from 'zustand';
import { loadBundledWorld } from '../data/bundled';
import type { World } from '../data/loader';

interface WorldState {
  world: World;
}

/** Dados de partida (liga e plantéis incluídos no jogo), para criar jogos novos. */
export const useWorldStore = create<WorldState>(() => ({
  world: loadBundledWorld(),
}));
