// Formato das gravações: versão e migrações.
// Quando o GameState mudar de forma, sobe SAVE_VERSION e acrescenta uma migração
// em MIGRATIONS que converte a versão anterior na nova.

import { emptyCareer } from './career';
import type { GameState } from './types';

export const SAVE_VERSION = 9;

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
  // v3 -> v4 (Parte 6): pirâmide, séries, taças e época por datas.
  // As gravações antigas continuam com o mundo pequeno que tinham.
  3: (save) => {
    type OldComp = { divisionId: string; fixtures: { round: number; date: string }[]; results: Record<string, unknown> } & Record<string, unknown>;
    const season = (save.season ?? {}) as Record<string, unknown> & { competitions?: OldComp[]; nextRound?: number };
    const divisions = (save.divisions ?? {}) as Record<string, { name?: string }>;
    const comps = season.competitions ?? [];
    const nextRound = season.nextRound ?? 1;
    const playedDates = comps.flatMap((c) => c.fixtures.filter((f) => f.round < nextRound).map((f) => f.date)).sort();
    const rounds = Math.max(0, ...comps.flatMap((c) => c.fixtures.map((f) => f.round)));
    return {
      ...save,
      associations: [],
      cups: [],
      season: {
        ...season,
        date: playedDates.at(-1) ?? '',
        reviewDone: nextRound > Math.ceil(rounds / 2),
        competitions: comps.map((c) => ({
          ...c,
          id: c.divisionId,
          name: divisions[c.divisionId]?.name ?? c.divisionId,
          kind: 'league',
          series: 0,
          detailed: true,
        })),
      },
    };
  },
  // v4 -> v5 (Parte 7): finanças, mercado, prospeção e direção.
  // Os saldos e o orçamento preenchem-se ao carregar (ver completeEconomy).
  4: (save) => ({
    ...save,
    finance: { balances: {}, ledger: [], budget: { wageMonthly: 0, transfer: 0 }, lastMonth: '', negativeMonths: 0 },
    market: { freeAgents: {}, deal: null, incoming: [], nextOfferId: 1, history: [] },
    scouting: { known: {}, scouts: 1, assignments: [] },
    board: { confidence: 60, managerRep: 30, fired: false, offers: [] },
  }),
  // v5 -> v6 (Parte 7A): forma recente dos jogadores.
  // As formações dos adversários escolhem-se ao carregar (ver validateSave).
  5: (save) => ({ ...save, form: {} }),
  // v6 -> v7 (Parte 7C): adeptos, imprensa e história do clube.
  // As rivalidades preenchem-se ao carregar (ver validateSave).
  6: (save) => ({
    ...save,
    fans: { mood: 50, ticket: 'normal' },
    press: { run: [], lastKind: '', lastTitle: '', relations: {}, conference: null },
    rivalries: [],
    clubHistory: {},
  }),
  // v7 -> v8 (Parte 7D): carreira do treinador.
  // O perfil e o percurso constroem-se ao carregar, a partir do histórico (ver completeCareer).
  7: (save) => {
    const { managerRep, ...board } = save.board as { managerRep?: number; offers?: unknown };
    const year = (save.season as { year?: number } | undefined)?.year ?? 2026;
    const career = emptyCareer({ name: String(save.managerName ?? '') }, 5, 50, `${year}-07-01`);
    if (typeof managerRep === 'number') career.profile.reputation = managerRep;
    return { ...save, board: { ...board, offers: [] }, career };
  },
  // v8 -> v9: equipa de juniores desde o início (criada ao carregar, ver validateSave).
  8: (save) => ({ ...save, academies: { year: 0, teams: {} } }),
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
