import { create } from 'zustand';
import { loadWorld, type World } from '../data/loader';

interface WorldState {
  world: World;
  selectedClubId: string | null;
  selectClub: (clubId: string | null) => void;
}

export const useWorldStore = create<WorldState>((set) => ({
  world: loadWorld(),
  selectedClubId: null,
  selectClub: (clubId) => set({ selectedClubId: clubId }),
}));
