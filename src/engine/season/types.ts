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

export interface SeasonState {
  /** Ano de início (2026 = época 2026/27). */
  year: number;
  seed: number;
  competitions: CompetitionState[];
  /** Próxima jornada a jogar (1 = primeira). */
  nextRound: number;
  finished: boolean;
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
  user: { clubId: string; divisionName: string; position: number };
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
