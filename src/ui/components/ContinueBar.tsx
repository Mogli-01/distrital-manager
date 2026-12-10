// Botão "Continuar", sempre visível por cima dos separadores, com o que falta tratar.

import { useMemo } from 'react';
import { displayName } from '../../engine/match/engine';
import { findPlayer, matchReadiness, seasonLabel, userFixture, userNextFixture } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { useSettingsStore } from '../../store/useSettingsStore';

export function ContinueBar() {
  const game = useGameStore((s) => s.game)!;
  const busy = useGameStore((s) => s.busy);
  const playNextRound = useGameStore((s) => s.playNextRound);
  const nextSeason = useGameStore((s) => s.nextSeason);
  const startLive = useGameStore((s) => s.startLive);
  const liveMatches = useSettingsStore((s) => s.liveMatches);
  const setTab = useNavStore((s) => s.setTab);

  const over = game.season.finished;
  const today = useMemo(() => userFixture(game), [game]);
  const upcoming = useMemo(() => userNextFixture(game), [game]);
  const issues = useMemo(() => (!over && today ? matchReadiness(game) : []), [game, over, today]);
  const deal = game.market.deal;
  const dealPlayer = deal && deal.kind !== 'renewal' ? findPlayer(game, deal.playerId) : undefined;
  const blocked = issues.some((i) => i.level === 'block');

  const label = busy
    ? 'A jogar…'
    : over
      ? `Começar época ${seasonLabel(game.season.year + 1)}`
      : today
        ? 'Continuar'
        : upcoming
          ? 'Avançar até ao próximo jogo'
          : 'Avançar até ao fim da época';
  const rival = today && game.clubs[today.fixture.homeClubId === game.userClubId ? today.fixture.awayClubId : today.fixture.homeClubId];

  const onContinue = () => {
    if (over) void nextSeason().then(() => setTab('home'));
    else if (today && liveMatches) startLive();
    else void playNextRound().then(() => setTab('home'));
  };

  return (
    <div className="continue-bar">
      {dealPlayer && !busy && (
        <button className="continue-warn" onClick={() => setTab('market')}>
          <span className="ellipsis">⚠ {displayName(dealPlayer)} ainda não assinou</span>
          <span>Negociar</span>
        </button>
      )}
      {issues.length > 0 && !busy && (
        <button className={`continue-warn ${blocked ? 'blocked' : ''}`} onClick={() => setTab('tactics')}>
          <span className="ellipsis">⚠ {issues[0]!.text}</span>
          <span>{issues.length > 1 ? `+${issues.length - 1} · Rever` : 'Rever'}</span>
        </button>
      )}
      <button className="btn primary continue-btn" disabled={busy || blocked} onClick={onContinue} aria-busy={busy}>
        {busy && <span className="spinner" aria-hidden />}
        {label}
        {rival && !busy && <span className="small">vs {rival.shortName}</span>}
      </button>
    </div>
  );
}
