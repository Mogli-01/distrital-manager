// Estado completo de um jogo do modo Carreira. Tem de ser JSON simples
// (sem Map, Set, classes nem funções) para se gravar e carregar.

import type { Club, Division, Fixture, Player } from '../../data/schemas';
import type { Tactic } from '../match/types';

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
  season: SeasonState;
  seasonStats: Record<string, PlayerSeasonStats>;
  history: SeasonSummary[];
  /** Mensagens recentes (subidas, lesões, castigos…), da mais recente para a mais antiga. */
  news: string[];
}

/** Um jogo pronto a jogar: quem joga e a seed. */
export interface FixtureSetup {
  fixture: Fixture;
  divisionId: string;
  seed: number;
}
