// Fim de época: prémios da liga e, se houver subida ou título, festa.

import { useEffect } from 'react';
import { seasonLabel, type AwardEntry } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { Emblem } from '../components/Emblem';
import { playGoal, vibrate } from '../feedback';

const PIECES = 28;
const SHADES = ['var(--accent)', 'var(--white)', 'var(--warn)', 'var(--side-home)'];

export function SeasonFinale() {
  const game = useGameStore((s) => s.game)!;
  const s = useGameStore((st) => st.finale)!;
  const closeFinale = useGameStore((st) => st.closeFinale);
  const club = game.clubs[game.userClubId]!;
  const titles = s.titles ?? [];
  const party = !!s.user.promoted || titles.length > 0;

  useEffect(() => {
    window.scrollTo(0, 0);
    if (!party) return;
    playGoal(true);
    vibrate([100, 60, 100, 60, 250]);
  }, [party]);

  const headline = s.user.promoted ? 'SUBIMOS!' : titles.length > 0 ? 'CAMPEÕES!' : s.user.relegated ? 'Descida de divisão' : 'Fim de época';

  return (
    <main className="screen live finale view-in">
      {party && (
        <div className="confetti" aria-hidden>
          {Array.from({ length: PIECES }, (_, i) => (
            <span
              key={i}
              style={{
                left: `${(i * 37) % 100}%`,
                background: SHADES[i % SHADES.length],
                animationDelay: `${(i % 9) * 0.35}s`,
                animationDuration: `${3 + (i % 5) * 0.5}s`,
              }}
            />
          ))}
        </div>
      )}
      <div className="finale-hero">
        <Emblem club={club} size={112} />
        <p className="muted small">Época {seasonLabel(s.year)}</p>
        <h1>{headline}</h1>
        <p>
          {club.name}: {s.user.position}.º lugar, {s.user.divisionName}.
        </p>
        {s.user.promoted && <p className="accent">Buzinas na rua, cachecóis ao alto: para o ano joga-se na divisão de cima.</p>}
        {titles.map((t) => (
          <p key={t} className="accent">
            🏆 {t}
          </p>
        ))}
        {s.user.objective && <p className="muted small">Objetivo da direção {s.user.objectiveMet ? 'cumprido' : 'falhado'}.</p>}
      </div>

      {s.awards && (
        <>
          <h2>Prémios da liga</h2>
          <div className="card">
            <Award label="Melhor jogador" icon="🥇" entry={s.awards.best} />
            {s.awards.young && <Award label="Melhor jovem (até 21)" icon="🌱" entry={s.awards.young} />}
            {s.awards.scorer && <Award label="Melhor marcador" icon="⚽" entry={s.awards.scorer} />}
          </div>
          <h2>Equipa do ano</h2>
          <TeamOfYear team={s.awards.team} />
        </>
      )}

      <div className="continue-bar at-bottom">
        <button className="btn primary continue-btn" onClick={closeFinale}>
          Seguir para {seasonLabel(s.year + 1)}
        </button>
      </div>
    </main>
  );
}

function Award({ label, icon, entry }: { label: string; icon: string; entry: AwardEntry }) {
  const game = useGameStore((s) => s.game)!;
  const club = game.clubs[entry.clubId];
  return (
    <div className="row static award">
      <span className="message-icon" aria-hidden>
        {icon}
      </span>
      {club && <Emblem club={club} size={28} />}
      <span className="row-main">
        <span className="muted small">{label}</span>
        <span className={`row-title ${entry.clubId === game.userClubId ? 'accent' : ''}`}>{entry.name}</span>
      </span>
      <span className="muted small">{entry.value}</span>
    </div>
  );
}

export function TeamOfYear({ team }: { team: readonly AwardEntry[] }) {
  const game = useGameStore((s) => s.game)!;
  return (
    <ul className="list compact">
      {team.map((e) => {
        const club = game.clubs[e.clubId];
        return (
          <li key={e.playerId} className="row static">
            <span className="shirt small">{e.position}</span>
            {club && <Emblem club={club} size={24} />}
            <span className="row-main">
              <span className={`row-title ${e.clubId === game.userClubId ? 'accent' : ''}`}>{e.name}</span>
            </span>
            <span className="muted small">{e.value}</span>
          </li>
        );
      })}
    </ul>
  );
}
