// Estado completo de um jogo do modo Carreira. Tem de ser JSON simples
// (sem Map, Set, classes nem funções) para se gravar e carregar.

import type { Club, Division, Fixture, Player } from '../../data/schemas';
import type { RoleId } from '../match/roles';
import type { SetPieces, Tactic } from '../match/types';

export interface StoredResult {
  homeGoals: number;
  awayGoals: number;
}

export interface CompetitionState {
  divisionId: string;
  clubIds: string[];
  fixtures: Fixture[];
  /** Resultados por id do jogo. */
  results: Record<string, StoredResult>;
  /** Equipa da jornada: ids dos 11 jogadores, por número da jornada. */
  teamOfRound: Record<string, string[]>;
}

/** Objetivo da direção para a época. */
export type Objective = 'promotion' | 'title' | 'topHalf' | 'survive';

/**
 * Onze escolhido pelo jogador: `slots[i]` é o jogador no lugar i da formação
 * (FORMATION_SLOTS[formação][i]); null = o jogo escolhe. `bench` até 7.
 */
export interface UserLineup {
  slots: (string | null)[];
  bench: string[];
  /** Função de cada lugar (null = a habitual da posição). */
  roles: (RoleId | null)[];
}

/** Tática guardada pelo jogador (até 3). */
export interface SavedTactic {
  name: string;
  tactic: Tactic;
  roles: (RoleId | null)[];
}

export type TrainingFocus = 'physical' | 'technical' | 'tactical' | 'rest';
export type TrainingIntensity = 'low' | 'normal' | 'high';

export interface Training {
  focus: TrainingFocus;
  intensity: TrainingIntensity;
}

/** Soma das semanas de treino da época (para a evolução no fim da época). */
export interface TrainingLog {
  weeks: number;
  growth: number;
  physical: number;
  technical: number;
  tactical: number;
}

export type Sender = 'board' | 'player' | 'assistant' | 'league';

/** Pedido de conversa de um jogador; `answer` é a resposta escolhida (0-2). */
export interface Talk {
  playerId: string;
  answer: number | null;
  reply?: string;
}

export interface InboxMessage {
  id: number;
  /** Data do jogo (AAAA-MM-DD) em que a mensagem chegou. */
  date: string;
  from: Sender;
  title: string;
  body?: string;
  read: boolean;
  talk?: Talk;
}

/** Dinâmica do balneário do clube do jogador. */
export interface Dressing {
  /** Jogos seguidos sem jogar (estando disponível). */
  benchStreak: Record<string, number>;
  /** Última jornada em que o jogador pediu conversa (época atual). */
  lastTalk: Record<string, number>;
  /** Promessas de minutos: jornada limite. */
  promises: Record<string, number>;
}

export interface SeasonState {
  /** Ano de início (2026 = época 2026/27). */
  year: number;
  seed: number;
  competitions: CompetitionState[];
  /** Próxima jornada a jogar (1 = primeira). */
  nextRound: number;
  finished: boolean;
  objective: Objective;
}

export interface PlayerStatus {
  /** Jornadas que faltam de lesão. */
  injury: number;
  /** Jogos de castigo que faltam. */
  suspension: number;
  /** Amarelos acumulados na época (5 = 1 jogo de castigo). */
  yellows: number;
}

export interface PlayerSeasonStats {
  clubId: string;
  apps: number;
  goals: number;
  assists: number;
  yellows: number;
  reds: number;
  ratingSum: number;
}

export interface TableEntry {
  clubId: string;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

export interface DivisionSummary {
  divisionId: string;
  name: string;
  table: TableEntry[];
  promoted: string[];
  relegated: string[];
}

export interface SeasonSummary {
  year: number;
  divisions: DivisionSummary[];
  topScorers: { playerId: string; name: string; clubName: string; goals: number }[];
  user: { clubId: string; divisionName: string; position: number; objective?: Objective; objectiveMet?: boolean };
}

export interface GameState {
  /** Versão do formato da gravação (ver save.ts). */
  version: number;
  seed: number;
  managerName: string;
  userClubId: string;
  divisions: Record<string, Division>;
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  status: Record<string, PlayerStatus>;
  tactics: Record<string, Tactic>;
  /** Onze e suplentes escolhidos pelo jogador (null = automático). */
  userLineup: UserLineup | null;
  /** Capitão e marcadores de bolas paradas do clube do jogador. */
  setPieces: SetPieces;
  savedTactics: SavedTactic[];
  training: Training;
  trainingLog: TrainingLog;
  /** Escalão de juniores do clube do jogador (fora do plantel). */
  juniors: Record<string, Player>;
  dressing: Dressing;
  /** Variação do geral na última época, por jogador. */
  progress: Record<string, number>;
  season: SeasonState;
  seasonStats: Record<string, PlayerSeasonStats>;
  history: SeasonSummary[];
  /** Caixa de mensagens, da mais recente para a mais antiga. */
  inbox: InboxMessage[];
  nextMessageId: number;
}

/** Um jogo pronto a jogar: quem joga e a seed. */
export interface FixtureSetup {
  fixture: Fixture;
  divisionId: string;
  seed: number;
}
