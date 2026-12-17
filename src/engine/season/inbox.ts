// Caixa de mensagens: direção, jogadores, adjunto e notícias da liga.

import type { GameState, InboxMessage, Sender, Talk } from './types';

export const MAX_MESSAGES = 80;

export const SENDER_LABELS: Record<Sender, string> = {
  board: 'Direção',
  player: 'Jogador',
  assistant: 'Adjunto',
  league: 'Liga',
  press: 'Imprensa',
  career: 'Carreira',
};

/** Data "atual" do jogo: a do último dia de jogos (ou o início da época). */
export function currentDate(state: GameState): string {
  return state.season.date || `${state.season.year}-07-01`;
}

export function addMessage(
  state: GameState,
  from: Sender,
  title: string,
  opts: { body?: string; talk?: Talk } = {},
): InboxMessage {
  const message: InboxMessage = {
    id: state.nextMessageId++,
    date: currentDate(state),
    from,
    title,
    read: false,
    ...(opts.body ? { body: opts.body } : {}),
    ...(opts.talk ? { talk: opts.talk } : {}),
  };
  state.inbox.unshift(message);
  // Pedidos de conversa por responder não se perdem.
  while (state.inbox.length > MAX_MESSAGES) {
    const idx = findLastIndex(state.inbox, (m) => !(m.talk && m.talk.answer === null));
    if (idx < 0) break;
    state.inbox.splice(idx, 1);
  }
  return message;
}

function findLastIndex<T>(list: readonly T[], pred: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (pred(list[i]!)) return i;
  return -1;
}

export const unreadCount = (state: GameState) => state.inbox.filter((m) => !m.read).length;

export function markRead(state: GameState, id: number): void {
  const m = state.inbox.find((x) => x.id === id);
  if (m) m.read = true;
}

export function markAllRead(state: GameState): void {
  for (const m of state.inbox) m.read = true;
}
