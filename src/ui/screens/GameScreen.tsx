import { useEffect } from 'react';
import { leagueProgress, seasonLabel } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore, type Tab } from '../../store/useNavStore';
import { ContinueBar } from '../components/ContinueBar';
import { ErrorBanner } from '../components/common';
import { Emblem } from '../components/Emblem';
import { ClubTab } from '../tabs/ClubTab';
import { CompetitionTab } from '../tabs/CompetitionTab';
import { HomeTab } from '../tabs/HomeTab';
import { Career, UnemployedScreen } from '../tabs/Career';
import { MarketTab } from '../tabs/MarketTab';
import { Inbox } from '../tabs/Inbox';
import { PlayerSheet } from '../tabs/PlayerSheet';
import { SquadTab } from '../tabs/SquadTab';
import { TacticsTab } from '../tabs/TacticsTab';
import { clubAccent, inkOn } from '../theme';
import { useSwipe } from '../useSwipe';
import { LiveMatchScreen } from './LiveMatchScreen';
import { SeasonFinale } from './SeasonFinale';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Início', icon: '⌂' },
  { id: 'squad', label: 'Plantel', icon: '👥' },
  { id: 'tactics', label: 'Táticas', icon: '▦' },
  { id: 'market', label: 'Mercado', icon: '⇄' },
  { id: 'competition', label: 'Provas', icon: '🏆' },
  { id: 'club', label: 'Clube', icon: '🛡' },
];

export function GameScreen() {
  const game = useGameStore((s) => s.game);
  const live = useGameStore((s) => s.live);
  const finale = useGameStore((s) => s.finale);
  const tab = useNavStore((s) => s.tab);
  const setTab = useNavStore((s) => s.setTab);
  const playerId = useNavStore((s) => s.playerId);
  const go = useNavStore((s) => s.go);
  const inbox = useNavStore((s) => s.inbox);
  const openInbox = useNavStore((s) => s.openInbox);
  const career = useNavStore((s) => s.career);
  const openCareer = useNavStore((s) => s.openCareer);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, playerId, live, inbox, career]);

  // A cor de destaque da app é a do clube do jogador.
  const colors = game?.clubs[game.userClubId]?.colors;
  const accent = colors ? clubAccent(colors) : null;
  useEffect(() => {
    if (!accent) return;
    const root = document.documentElement.style;
    root.setProperty('--accent', accent);
    root.setProperty('--accent-ink', inkOn(accent));
    return () => {
      root.removeProperty('--accent');
      root.removeProperty('--accent-ink');
    };
  }, [accent]);

  const openPlayer = useNavStore((s) => s.openPlayer);
  const move = (by: number) => {
    if (playerId) return by < 0 ? openPlayer(null) : undefined;
    if (inbox) return by < 0 ? openInbox(false) : undefined;
    if (career) return by < 0 ? openCareer(false) : undefined;
    const next = TABS[TABS.findIndex((t) => t.id === tab) + by];
    if (next) setTab(next.id);
  };
  const swipe = useSwipe(
    () => move(1),
    () => move(-1),
  );

  useEffect(() => {
    if (!game) go('start');
  }, [game, go]);

  if (!game) return null;
  if (live) return <LiveMatchScreen />;
  if (finale) return <SeasonFinale />;

  const club = game.clubs[game.userClubId]!;
  const division = game.divisions[club.divisionId]!;
  const { played, total } = leagueProgress(game);
  const offers = game.board.offers.length;
  const unread = game.inbox.filter((m) => !m.read).length;

  return (
    <div className="game">
      <main className="screen" {...swipe}>
        {/* A ficha do jogador tem o seu próprio cabeçalho. */}
        {!playerId && (
        <header className="screen-header with-back compact">
          <Emblem club={club} size={40} />
          <div className="grow">
            <h1>{club.shortName}</h1>
            <p className="muted small">
              {division.name} · {seasonLabel(game.season.year)} · J{played}/{total}
            </p>
          </div>
          <button
            className={career ? 'icon-btn active' : 'icon-btn'}
            onClick={() => openCareer(!career)}
            aria-label={offers > 0 ? `Carreira, ${offers} proposta${offers > 1 ? 's' : ''}` : 'Carreira'}
          >
            <span aria-hidden>🎓</span>
            {offers > 0 && <span className="unread-badge">{offers}</span>}
          </button>
          <button
            className={inbox ? 'icon-btn active' : 'icon-btn'}
            onClick={() => openInbox(!inbox)}
            aria-label={unread > 0 ? `Mensagens, ${unread} por ler` : 'Mensagens'}
          >
            <span aria-hidden>✉</span>
            {unread > 0 && <span className="unread-badge">{unread > 99 ? '99+' : unread}</span>}
          </button>
        </header>
        )}
        <ErrorBanner />

        {game.board.fired ? (
          <UnemployedScreen />
        ) : playerId ? (
          <div key={playerId} className="view-in">
            <PlayerSheet playerId={playerId} />
          </div>
        ) : inbox ? (
          <div className="view-in">
            <Inbox />
          </div>
        ) : career ? (
          <div className="view-in">
            <Career />
          </div>
        ) : (
          <div key={tab} className="view-in">
            {tab === 'home' && <HomeTab />}
            {tab === 'squad' && <SquadTab />}
            {tab === 'tactics' && <TacticsTab />}
            {tab === 'market' && <MarketTab />}
            {tab === 'competition' && <CompetitionTab />}
            {tab === 'club' && <ClubTab />}
          </div>
        )}
      </main>

      {!game.board.fired && <ContinueBar />}
      {!game.board.fired && (
      <nav className="bottom-bar" aria-label="Separadores">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id && !playerId && !inbox && !career ? 'bottom-tab active' : 'bottom-tab'}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            <span className="bottom-icon" aria-hidden>
              {t.icon}
            </span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      )}
    </div>
  );
}
