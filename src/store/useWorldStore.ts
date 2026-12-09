import { create } from 'zustand';
import { loadBundledWorld } from '../data/bundled';
import type { World } from '../data/loader';

interface WorldState {
  world: World;
  selectedClubId: string | null;
  selectClub: (clubId: string | null) => void;
}

export const useWorldStore = create<WorldState>((set) => ({
  world: loadBundledWorld(),
  selectedClubId: null,
  selectClub: (clubId) => set({ selectedClubId: clubId }),
}));
