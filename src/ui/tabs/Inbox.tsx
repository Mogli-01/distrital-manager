import { useState } from 'react';
import { SENDER_LABELS, TALK_OPTIONS, type InboxMessage, type Sender } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { dateLabel, EmptyState, Segmented } from '../components/common';

export const SENDER_ICONS: Record<Sender, string> = {
  board: '🏛',
  player: '👤',
  assistant: '📋',
  league: '🏆',
  press: '📰',
  career: '🎓',
};

type Filter = 'all' | Sender;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'board', label: 'Direção' },
  { value: 'player', label: 'Jogadores' },
  { value: 'assistant', label: 'Adjunto' },
  { value: 'league', label: 'Liga' },
  { value: 'press', label: 'Imprensa' },
  { value: 'career', label: 'Carreira' },
];

export function Inbox() {
  const game = useGameStore((s) => s.game)!;
  const readAll = useGameStore((s) => s.readAll);
  const openInbox = useNavStore((s) => s.openInbox);
  const [filter, setFilter] = useState<Filter>('all');
  const messages = game.inbox.filter((m) => filter === 'all' || m.from === filter);
  const unread = game.inbox.some((m) => !m.read);

  return (
    <section>
      <div className="row-actions">
        <button className="btn ghost" onClick={() => openInbox(false)}>
          ← Voltar
        </button>
        {unread && (
          <button className="btn ghost" onClick={() => void readAll()}>
            Marcar tudo como lido
          </button>
        )}
      </div>
      <h2>Mensagens</h2>
      <Segmented value={filter} options={FILTERS} onChange={setFilter} label="Filtrar mensagens" />
      {messages.length === 0 ? (
        <EmptyState
          icon="✉"
          title="Sem mensagens"
          action={filter !== 'all' ? { label: 'Ver todas', onClick: () => setFilter('all') } : undefined}
        >
          A direção, o adjunto e os jogadores escrevem-te depois dos jogos.
        </EmptyState>
      ) : (
        <ul className="inbox">
          {messages.map((m) => (
            <MessageItem key={m.id} message={m} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function MessageItem({ message: m, startOpen = false }: { message: InboxMessage; startOpen?: boolean }) {
  const game = useGameStore((s) => s.game)!;
  const readMessage = useGameStore((s) => s.readMessage);
  const answer = useGameStore((s) => s.answer);
  const openPlayer = useNavStore((s) => s.openPlayer);
  const pendingTalk = m.talk && m.talk.answer === null;
  const [open, setOpen] = useState(startOpen || !!pendingTalk);
  const player = m.talk ? game.players[m.talk.playerId] : undefined;
  const expandable = !!m.body || !!m.talk;

  const toggle = () => {
    if (expandable) setOpen(!open);
    if (!m.read) void readMessage(m.id);
  };

  return (
    <li className={`message ${m.read ? '' : 'unread'} ${pendingTalk ? 'talk' : ''}`}>
      <button className="message-head" onClick={toggle} aria-expanded={expandable ? open : undefined}>
        <span className="message-icon" aria-hidden>
          {SENDER_ICONS[m.from]}
        </span>
        <span className="row-main">
          <span className="row-title">{m.title}</span>
          <span className="muted small">
            {SENDER_LABELS[m.from]} · {dateLabel(m.date)}
          </span>
        </span>
        {!m.read && <span className="unread-dot" aria-label="Por ler" />}
      </button>
      {open && expandable && (
        <div className="message-body">
          {m.body && <p>{m.body}</p>}
          {m.talk && player && (
            <button className="link" onClick={() => openPlayer(player.id)}>
              Ver ficha de {player.name}
            </button>
          )}
          {m.talk &&
            (m.talk.answer === null ? (
              <div className="talk-options">
                {TALK_OPTIONS.map((text, i) => (
                  <button key={i} className="btn secondary wide" onClick={() => void answer(m.id, i)}>
                    {text}
                  </button>
                ))}
              </div>
            ) : (
              <div className="talk-done">
                <p className="muted small">Respondeste: «{TALK_OPTIONS[m.talk.answer]}»</p>
                {m.talk.reply && <p>«{m.talk.reply}»</p>}
              </div>
            ))}
        </div>
      )}
    </li>
  );
}
