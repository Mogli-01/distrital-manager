// Formato das gravações: versão e migrações.
// Quando o GameState mudar de forma, sobe SAVE_VERSION e acrescenta uma migração
// em MIGRATIONS que converte a versão anterior na nova.

import type { GameState } from './types';

export const SAVE_VERSION = 3;

type RawSave = Record<string, unknown> & { version?: unknown };
export type Migration = (save: RawSave) => RawSave;

/** MIGRATIONS[n] converte uma gravação da versão n para a versão n + 1. */
export const MIGRATIONS: Record<number, Migration> = {
  // v1 -> v2 (Parte 4): onze escolhido pelo jogador e objetivo da direção.
  1: (save) => ({
    ...save,
    userLineup: null,
    season: { objective: 'topHalf', ...(save.season as Record<string, unknown>) },
  }),
  // v2 -> v3 (Parte 5): funções, bolas paradas, treino, juniores, balneário e caixa de mensagens.
  2: (save) => {
    const { news, ...rest } = save;
    const lineup = save.userLineup as { slots: unknown[]; bench: unknown[] } | null;
    const year = (save.season as { year?: number } | undefined)?.year ?? 2026;
    const old = Array.isArray(news) ? (news as unknown[]).filter((n): n is string => typeof n === 'string') : [];
    return {
      ...rest,
      userLineup: lineup ? { ...lineup, roles: lineup.slots.map(() => null) } : null,
      setPieces: {},
      savedTactics: [],
      training: { focus: 'technical', intensity: 'normal' },
      trainingLog: { weeks: 0, growth: 0, physical: 0, technical: 0, tactical: 0 },
      juniors: {},
      dressing: { benchStreak: {}, lastTalk: {}, promises: {} },
      progress: {},
      inbox: old.map((title, i) => ({ id: old.length - i, date: `${year}-08-01`, from: 'league', title, read: true })),
      nextMessageId: old.length + 1,
    };
  },
};

export class SaveError extends Error {}

/** Aplica as migrações necessárias até à versão atual. Não valida o conteúdo. */
export function migrateSave(
  raw: unknown,
  migrations: Record<number, Migration> = MIGRATIONS,
  target = SAVE_VERSION,
): RawSave {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SaveError('O ficheiro não é uma gravação válida.');
  }
  let save = raw as RawSave;
  const version = save.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    throw new SaveError('A gravação não tem versão.');
  }
  if (version > target) {
    throw new SaveError(`Esta gravação é de uma versão mais recente do jogo (v${version}). Atualiza o jogo.`);
  }
  for (let v = version; v < target; v++) {
    const migrate = migrations[v];
    if (!migrate) throw new SaveError(`Não há forma de converter gravações da versão ${v}.`);
    save = { ...migrate(save), version: v + 1 };
  }
  return save;
}

export function serializeGame(state: GameState): string {
  return JSON.stringify({ ...state, version: SAVE_VERSION });
}
