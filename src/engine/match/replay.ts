// Repetição de um minuto de jogo: sequência de posições da bola e dos jogadores
// para o campo 2D. Só dados; quem desenha é a UI.

import type { MatchState } from './engine';
import { framePlayers, type Spot } from './pitch';
import type { MatchEvent, MatchEventType, PlayerPosition, Side, Touch } from './types';

export interface ReplayKey {
  /** Milissegundos (a 1x) até a bola chegar aqui. */
  ms: number;
  ball: Spot;
  side: Side;
  players: PlayerPosition[];
  /** Índice do evento (em match.events) que se revela ao chegar aqui. */
  event?: number;
  fx?: 'goal' | 'yellow' | 'red';
  /** Jogador do efeito (marcador, quem vê o cartão). */
  playerId?: string;
}

export type ReplayMode = 'full' | 'key';

/** Lances que se veem no modo "só lances importantes". */
const IMPORTANT: ReadonlySet<MatchEventType> = new Set(['goal', 'save', 'penalty', 'penaltyMiss', 'red', 'shootout']);
/** Toques mostrados antes de um lance importante. */
const LEAD = 6;
/** Duração máxima dos toques de um minuto, a 1x. */
const MAX_MINUTE_MS = 2600;

export const isImportant = (e: MatchEvent): boolean => IMPORTANT.has(e.type);

/**
 * Passos do último minuto jogado. `from` é o índice do primeiro evento desse minuto.
 * No modo 'key' devolve só os lances importantes (vazio se não houve nenhum).
 */
export function minuteReplay(match: MatchState, from: number, mode: ReplayMode): ReplayKey[] {
  const touches = match.minuteTouches;
  const events = match.events.slice(from);
  const keys: ReplayKey[] = [];
  const frame = (side: Side) => match.teams[side].onPitch.map((op) => ({ id: op.player.id, slot: op.slot, spot: op.spot }));
  const teams = { home: frame('home'), away: frame('away') };
  let last: Spot = { x: touches[0]?.x ?? 50, y: touches[0]?.y ?? 50 };

  const add = (ball: Spot, side: Side, ms: number, extra: Partial<ReplayKey> = {}, onBall?: string) => {
    keys.push({ ms, ball, side, players: extra.players ?? framePlayers(teams, ball, side, onBall, match.seed), ...extra });
    last = ball;
  };
  const addTouch = (t: Touch) => {
    const d = Math.hypot(t.x - last.x, (t.y - last.y) * 0.65);
    add({ x: t.x, y: t.y }, t.side, Math.min(620, Math.max(180, 140 + d * 7)), {}, t.playerId);
  };
  const addEvent = (e: MatchEvent, index: number) => {
    const side = e.side ?? match.ball.side;
    const goalX = side === 'home' ? 100 : 0;
    const hold = (ms: number, extra: Partial<ReplayKey> = {}) => add(last, side, ms, { players: e.positions, event: index, ...extra });
    switch (e.type) {
      case 'goal':
        if (e.goalType === 'penalty') add(e.ball, side, 300);
        add({ x: goalX, y: 47 + (index % 3) * 3 }, side, 320);
        hold(1700, { fx: 'goal', playerId: e.playerId, event: undefined });
        keys[keys.length - 2]!.event = index;
        break;
      case 'save':
      case 'penaltyMiss':
        add({ x: side === 'home' ? 97 : 3, y: 49 + (index % 2) * 2 }, side, 300, { event: index });
        hold(500, { event: undefined });
        break;
      case 'shot':
        add({ x: goalX, y: index % 2 ? 36 : 64 }, side, 320, { event: index });
        hold(350, { event: undefined });
        break;
      case 'shootout':
        add({ x: side === 'home' ? 89 : 11, y: 50 }, side, 450);
        hold(450);
        break;
      case 'yellow':
      case 'red':
        hold(e.type === 'red' ? 1200 : 800, { fx: e.type, playerId: e.playerId });
        break;
      case 'penalty':
        add({ x: side === 'home' ? 89 : 11, y: 50 }, side, 400, { event: index, players: e.positions });
        hold(600, { event: undefined });
        break;
      case 'corner':
        add(e.ball, side, 350, { event: index, players: e.positions });
        break;
      case 'kickoff':
        add(e.ball, side, 600, { event: index, players: e.positions });
        break;
      case 'foul':
        hold(250);
        break;
      default:
        hold(60);
    }
  };

  const marks = events.map((e) => Math.min(e.touch ?? touches.length, touches.length));
  const wanted = (t: number) =>
    mode === 'full' || events.some((e, i) => isImportant(e) && t < marks[i]! && t >= marks[i]! - LEAD);

  if (mode === 'key' && !events.some(isImportant)) return [];
  let touchMs = 0;
  for (let t = 0; t <= touches.length; t++) {
    events.forEach((e, i) => {
      if (marks[i] === t && (mode === 'full' || isImportant(e) || e.type === 'yellow')) addEvent(e, from + i);
    });
    if (t < touches.length && wanted(t)) {
      addTouch(touches[t]!);
      touchMs += keys.at(-1)!.ms;
    }
  }
  if (mode === 'full' && touchMs > MAX_MINUTE_MS) {
    const k = MAX_MINUTE_MS / touchMs;
    for (const key of keys) if (key.event === undefined && !key.fx) key.ms *= k;
  }
  return keys;
}

/** Posições de arranque, para desenhar o campo antes do primeiro minuto. */
export function kickoffFrame(match: MatchState): ReplayKey {
  const frame = (side: Side) => match.teams[side].onPitch.map((op) => ({ id: op.player.id, slot: op.slot, spot: op.spot }));
  const ball = { x: 50, y: 50 };
  return { ms: 1, ball, side: 'home', players: framePlayers({ home: frame('home'), away: frame('away') }, ball, null, undefined, match.seed) };
}
