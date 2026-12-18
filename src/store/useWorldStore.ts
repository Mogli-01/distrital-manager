// Dados do mundo para jogos novos: os incluídos no jogo, com as alterações do
// Editor e dos pacotes importados (guardadas no IndexedDB deste browser).

import { del, get as idbGet, set as idbSet } from 'idb-keyval';
import { create } from 'zustand';
import { bundledFiles, loadBundledWorld } from '../data/bundled';
import type { JuniorEntry } from '../data/juniors';
import type { World } from '../data/loader';
import type { Club, SquadEntry } from '../data/schemas';
import {
  applyPackage,
  editorDataFrom,
  exportPackage,
  packageFileName,
  parsePackage,
  updateClub,
  updateJuniors,
  updateSquad,
  worldFromEditor,
  type EditorData,
  type ExportTarget,
} from '../data/packages';

const KEY = 'distrital-manager:world';

interface WorldState {
  world: World;
  /** Há alterações do Editor ou de pacotes. */
  edited: boolean;
  /** Dados editáveis (só preparados quando o Editor abre). */
  data: EditorData | null;
  /** Lê as alterações guardadas (no arranque da app). */
  init: () => Promise<void>;
  /** Dados para o Editor (os guardados ou os originais). */
  editorData: () => EditorData;
  /** Guarda dados novos do Editor. */
  save: (data: EditorData) => Promise<void>;
  saveClub: (club: Club) => Promise<void>;
  saveSquad: (clubId: string, squad: SquadEntry[]) => Promise<void>;
  saveJuniors: (clubId: string, team: JuniorEntry[]) => Promise<void>;
  importFile: (file: File) => Promise<{ summary: string; warnings: string[] }>;
  exportFile: (target: ExportTarget) => void;
  reset: () => Promise<void>;
}

export const useWorldStore = create<WorldState>((set, get) => ({
  world: loadBundledWorld(),
  edited: false,
  data: null,

  init: async () => {
    try {
      const stored = await idbGet<EditorData>(KEY);
      if (stored) set({ data: stored, world: worldFromEditor(stored), edited: true });
    } catch {
      // Dados guardados inválidos (ex.: de uma versão antiga): ficam os originais.
      await del(KEY);
    }
  },

  editorData: () => {
    const current = get().data;
    if (current) return current;
    const data = editorDataFrom(bundledFiles());
    set({ data });
    return data;
  },

  save: async (data) => {
    const world = worldFromEditor(data);
    set({ data, world, edited: true });
    await idbSet(KEY, data);
  },

  saveClub: (club) => get().save(updateClub(get().editorData(), club)),
  saveSquad: (clubId, squad) => get().save(updateSquad(get().editorData(), clubId, squad)),
  saveJuniors: (clubId, team) => get().save(updateJuniors(get().editorData(), clubId, team)),

  importFile: async (file) => {
    const pkg = parsePackage(await file.text());
    const result = applyPackage(get().editorData(), pkg);
    await get().save(result.data);
    return { summary: result.summary, warnings: result.warnings };
  },

  exportFile: (target) => {
    const pkg = exportPackage(get().editorData(), target);
    const url = URL.createObjectURL(new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = packageFileName(pkg);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  reset: async () => {
    await del(KEY);
    set({ world: loadBundledWorld(), data: null, edited: false });
  },
}));
