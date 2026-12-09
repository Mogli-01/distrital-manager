import { useEffect } from 'react';
import { seasonLabel, totalRounds } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore, type Tab } from '../../store/useNavStore';
import { ErrorBanner } from '../components/common';
import { Emblem } from '../components/Emblem';
import { ClubTab } from '../tabs/ClubTab';
import { CompetitionTab } from '../tabs/CompetitionTab';
import { HomeTab } from '../tabs/HomeTab';
import { PlayerSheet } from '../tabs/PlayerSheet';
import { SquadTab } from '../tabs/SquadTab';
import { TacticsTab } from '../tabs/TacticsTab';
import { LiveMatchScreen } from './LiveMatchScreen';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Início', icon: '⌂' },
  { id: 'squad', label: 'Plantel', icon: '👥' },
  { id: 'tactics', label: 'Táticas', icon: '▦' },
  { id: 'competition', label: 'Competição', icon: '🏆' },
  { id: 'club', label: 'Clube', icon: '🛡' },
];

export function GameScreen() {
  const game = useGameStore((s) => s.game);
  const live = useGameStore((s) => s.live);
  const tab = useNavStore((s) => s.tab);
  const setTab = useNavStore((s) => s.setTab);
  const playerId = useNavStore((s) => s.playerId);
  const go = useNavStore((s) => s.go);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, playerId, live]);

  useEffect(() => {
    if (!game) go('start');
  }, [game, go]);

  if (!game) return null;
  if (live) return <LiveMatchScreen />;

  const club = game.clubs[game.userClubId]!;
  const division = game.divisions[club.divisionId]!;
  const played = Math.min(game.season.nextRound - 1, totalRounds(game));

  return (
    <div className="game">
      <main className="screen">
        <header className="screen-header with-back compact">
          <Emblem club={club} size={40} />
          <div className="grow">
            <h1>{club.shortName}</h1>
            <p className="muted small">
              {division.name} · {seasonLabel(game.season.year)} · J{played}/{totalRounds(game)}
            </p>
          </div>
        </header>
        <ErrorBanner />

        {playerId ? (
          <PlayerSheet playerId={playerId} />
        ) : (
          <>
            {tab === 'home' && <HomeTab />}
            {tab === 'squad' && <SquadTab />}
            {tab === 'tactics' && <TacticsTab />}
            {tab === 'competition' && <CompetitionTab />}
            {tab === 'club' && <ClubTab />}
          </>
        )}
      </main>

      <nav className="bottom-bar" aria-label="Separadores">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id && !playerId ? 'bottom-tab active' : 'bottom-tab'}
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
    </div>
  );
}
