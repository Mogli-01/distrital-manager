import type { Player } from '../../data/schemas';
import type { Position } from '../constants';
import type { RoleId } from './roles';

export type Side = 'home' | 'away';

export const FORMATIONS = ['4-4-2', '4-3-3', '4-2-3-1', '3-5-2', '5-3-2'] as const;
export type Formation = (typeof FORMATIONS)[number];

/** -1 = baixo, 0 = normal, 1 = alto. */
export type Level3 = -1 | 0 | 1;
/** -2 = muito defensiva … 2 = muito ofensiva. */
export type Mentality = -2 | -1 | 0 | 1 | 2;

export interface Tactic {
  formation: Formation;
  mentality: Mentality;
  pressing: Level3;
  tempo: Level3;
  width: Level3;
}

export interface LineupSlot {
  player: Player;
  slot: Position;
  /** Função no lugar (por defeito, a habitual da posição). */
  role?: RoleId;
}

export interface TeamInput {
  clubId: string;
  name: string;
  /** 11 jogadores, cada um num lugar da formação. */
  lineup: LineupSlot[];
  /** Suplentes (até 7). */
  bench: Player[];
  tactic: Tactic;
  /** O motor faz substituições sozinho (equipas da IA). Por defeito: true. */
  autoSubs?: boolean;
  /** Capitão e marcadores de bolas paradas (ids). Vazio = o motor escolhe o melhor em campo. */
  setPieces?: SetPieces;
  /** Treinador da IA: muda a tática durante o jogo. Por defeito: false. */
  aiCoach?: boolean;
  /** Forma recente de cada jogador (-1 = péssima, 1 = excelente). */
  form?: Record<string, number>;
}

export type Weather = 'sun' | 'clouds' | 'rain' | 'wind';
export type Pitch = 'grass' | 'synthetic' | 'dirt';

/** Circunstâncias do jogo. */
export interface MatchContext {
  referee: string;
  /** Rigor do árbitro (1 = normal; mais alto = mais cartões). */
  strictness: number;
  weather: Weather;
  pitch: Pitch;
  /** 0 = jogo normal, 1 = jogo grande, 2 = dérbi. */
  tension: 0 | 1 | 2;
  /** Rivalidade entre os clubes (0 a 3), para o relato e o ambiente. */
  rivalry?: 0 | 1 | 2 | 3;
  attendance: number;
  /** Público comparado com o normal da divisão (1 = normal). */
  crowd: number;
}

export interface SetPieces {
  captain?: string | null;
  penalties?: string | null;
  corners?: string | null;
  freeKicks?: string | null;
}

export interface MatchInput {
  home: TeamInput;
  away: TeamInput;
  /** Campo neutro: sem vantagem de jogar em casa. */
  neutralVenue?: boolean;
  /** Eliminatória: se acabar empatado há prolongamento (2 x 15) e penáltis. */
  knockout?: boolean;
  context?: MatchContext;
}

/** Zona do campo (grelha de 6 x 4), da baliza da casa (col 0) à de fora (col 5). */
export interface BallZone {
  col: number;
  row: number;
}

/** Posição de um jogador no campo (x, y de 0 a 100). */
export interface PlayerPosition {
  id: string;
  side: Side;
  x: number;
  y: number;
}

/** Toque na bola (para desenhar a jogada). */
export interface Touch {
  playerId: string;
  side: Side;
  x: number;
  y: number;
  action: 'pass' | 'longBall' | 'dribble' | 'cross' | 'shot' | 'tackle';
}

export type GoalType = 'openPlay' | 'counter' | 'setPiece' | 'header' | 'penalty' | 'ownGoal';

/** Um remate (mapa de remates). */
export interface Shot {
  minute: number;
  side: Side;
  playerId: string;
  x: number;
  y: number;
  zone: BallZone;
  /** Golos esperados (0-1). */
  xg: number;
  result: 'goal' | 'saved' | 'missed';
}

export type MatchEventType =
  | 'kickoff'
  | 'halftime'
  | 'fulltime'
  | 'extraTime'
  | 'shootout'
  | 'goal'
  | 'shot'
  | 'save'
  | 'corner'
  | 'foul'
  | 'yellow'
  | 'red'
  | 'injury'
  | 'penalty'
  | 'penaltyMiss'
  | 'substitution'
  | 'tactic';

export interface MatchEvent {
  /** Minuto do relógio (1-90). */
  minute: number;
  /** Minutos de compensação (ex.: 45+2 → minute 45, extra 2). */
  extra: number;
  type: MatchEventType;
  side?: Side;
  /** Jogador principal (marcador, quem sai, quem comete a falta…). */
  playerId?: string;
  /** Segundo jogador (assistência, quem entra…). */
  secondPlayerId?: string;
  text: string;
  /** Bola no campo (x, y de 0 a 100) e a zona em que está. */
  ball: { x: number; y: number };
  zone: BallZone;
  /** Posições aproximadas de quem está em campo. */
  positions: PlayerPosition[];
  /** Toques na bola já dados nesse minuto quando aconteceu (para a repetição em 2D). */
  touch: number;
  /** Toques que levaram ao lance (remates e golos). */
  play?: Touch[];
  /** Como foi o golo. Num autogolo, `playerId` é quem marcou na própria baliza. */
  goalType?: GoalType;
}

export interface TeamStats {
  goals: number;
  possession: number;
  shots: number;
  shotsOnTarget: number;
  corners: number;
  fouls: number;
  yellows: number;
  reds: number;
  /** Golos esperados. */
  xg: number;
  passes: number;
  passesCompleted: number;
  duels: number;
  duelsWon: number;
}

export interface MatchOutput {
  homeGoals: number;
  awayGoals: number;
  events: MatchEvent[];
  stats: Record<Side, TeamStats>;
  /** Nota de 1 a 10 de cada jogador que entrou em campo. */
  ratings: Record<string, number>;
  /** Todos os remates, por ordem. */
  shots: Shot[];
  /** Condição física (0-100) no fim do jogo de cada jogador que entrou em campo. */
  fitness: Record<string, number>;
  /** Houve prolongamento. */
  extraTime?: boolean;
  /** Desempate por penáltis (golos de cada equipa no desempate). */
  penalties?: { home: number; away: number };
}

export type Intervention =
  | { type: 'substitution'; side: Side; outId: string; inId: string }
  | { type: 'tactic'; side: Side; tactic: Tactic };
