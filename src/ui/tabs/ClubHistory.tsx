// História do clube: recordes, hall da fama, títulos, épocas e linha do tempo.

import { useState } from 'react';
import {
  emptyHistory,
  HALL_APPS,
  HALL_GOALS,
  moodLabel,
  OBJECTIVE_LABELS,
  seasonLabel,
  setTicketPolicy,
  TICKETS,
  type MatchRecord,
  type TicketPolicy,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { Bar, EmptyState, Segmented } from '../components/common';
import { TeamOfYear } from '../screens/SeasonFinale';

const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' });

/** Termómetro dos adeptos e preço dos bilhetes. */
export function FansCard() {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const { mood, ticket } = game.fans;
  return (
    <>
      <h2>Adeptos</h2>
      <div className="card">
        <strong>{moodLabel(mood)}</strong>
        <div className="board-meter">
          <span aria-hidden>🌡</span> <Bar value={mood} max={100} tone="auto" /> {Math.round(mood)}%
        </div>
        <p className="muted small">
          Sobe com vitórias (as dos dérbis valem mais) e desce com derrotas e vendas de jogadores queridos. Mexe na assistência, nas
          quotas e na paciência da direção.
        </p>
        <p className="setting-title">Preço dos bilhetes</p>
        <Segmented<TicketPolicy>
          label="Preço dos bilhetes"
          value={ticket}
          onChange={(v) => void act((g) => setTicketPolicy(g, v))}
          options={(Object.keys(TICKETS) as TicketPolicy[]).map((value) => ({ value, label: TICKETS[value].label }))}
        />
        <p className="muted small">
          {ticket === 'low'
            ? 'Mais gente e adeptos contentes, mas menos dinheiro por bilhete.'
            : ticket === 'high'
              ? 'Mais dinheiro por bilhete, mas menos gente e adeptos a resmungar.'
              : 'O preço habitual na tua divisão.'}
        </p>
      </div>
    </>
  );
}

const ROWS = 8;

export function HistoryView() {
  const game = useGameStore((s) => s.game)!;
  const [by, setBy] = useState<'goals' | 'apps'>('goals');
  const h = game.clubHistory[game.userClubId] ?? emptyHistory();
  const seasons = [...game.history].reverse();
  const awards = game.history.at(-1)?.awards;
  const players = Object.entries(h.players)
    .filter(([, r]) => r[by] > 0)
    .sort((a, b) => b[1][by] - a[1][by] || a[1].name.localeCompare(b[1].name, 'pt'))
    .slice(0, ROWS);
  const match = (r: MatchRecord | null) => (r ? `${r.gf}-${r.ga} com ${r.rival} (${longDate(r.date)})` : 'Ainda sem registo');

  return (
    <>
      <h2>Recordes desde que chegaste</h2>
      <dl className="info">
        <dt>Maior vitória</dt>
        <dd>{match(h.bestWin)}</dd>
        <dt>Pior derrota</dt>
        <dd>{match(h.worstLoss)}</dd>
        <dt>Mais público</dt>
        <dd>{h.topCrowd ? `${h.topCrowd.people.toLocaleString('pt-PT')} pessoas com ${h.topCrowd.rival}` : 'Ainda sem registo'}</dd>
        <dt>Melhor série</dt>
        <dd>{h.bestStreak > 0 ? `${h.bestStreak} ${h.bestStreak > 1 ? 'vitórias seguidas' : 'vitória'}` : 'Ainda sem registo'}</dd>
      </dl>

      <h2>{by === 'goals' ? 'Melhores marcadores' : 'Mais jogos'}</h2>
      <Segmented
        label="Ordenar por"
        value={by}
        onChange={setBy}
        options={[
          { value: 'goals', label: 'Golos' },
          { value: 'apps', label: 'Jogos' },
        ]}
      />
      {players.length === 0 ? (
        <p className="muted small">Aparecem aqui depois dos primeiros jogos.</p>
      ) : (
        <ol className="ranking">
          {players.map(([id, r], i) => (
            <li key={id}>
              <span className="muted">{i + 1}.</span>
              <span className="ellipsis grow">{r.name}</span>
              <strong>{r[by]}</strong>
            </li>
          ))}
        </ol>
      )}

      <h2>Títulos</h2>
      {h.titles.length === 0 ? (
        <EmptyState icon="🏆" title="A vitrina ainda está vazia">
          Ganha a liga ou uma taça e o troféu fica aqui para sempre.
        </EmptyState>
      ) : (
        <ul className="list compact">
          {h.titles.map((t, i) => (
            <li key={i} className="row static">
              <span aria-hidden>🏆</span>
              <span className="row-main">
                <span className="row-title">{t.name}</span>
              </span>
              <span className="muted small">{seasonLabel(t.year)}</span>
            </li>
          ))}
        </ul>
      )}

      <h2>Hall da fama</h2>
      {h.hall.length === 0 ? (
        <p className="muted small">
          Entra quem fizer {HALL_APPS} jogos ou {HALL_GOALS} golos pelo clube, ou for o melhor jogador da liga.
        </p>
      ) : (
        <ul className="list compact">
          {h.hall.map((x) => (
            <li key={x.playerId} className="row static">
              <span aria-hidden>⭐</span>
              <span className="row-main">
                <span className="row-title">{x.name}</span>
                <span className="muted small">{x.text}</span>
              </span>
              <span className="muted small">{seasonLabel(x.year)}</span>
            </li>
          ))}
        </ul>
      )}

      <h2>Épocas</h2>
      {seasons.length === 0 ? (
        <p className="muted small">No fim de cada época fica aqui o lugar em que acabaste.</p>
      ) : (
        <ul className="list">
          {seasons.map((s) => (
            <li key={s.year} className="row static">
              <span className="shirt small">{seasonLabel(s.year)}</span>
              <span className="row-main">
                <span className="row-title">
                  {s.user.position}.º · {s.user.divisionName}
                </span>
                {s.user.objective && (
                  <span className="muted small">
                    {OBJECTIVE_LABELS[s.user.objective]}: {s.user.objectiveMet ? 'cumprido' : 'falhado'}
                  </span>
                )}
              </span>
              {s.user.objectiveMet !== undefined && (
                <span className={`result-badge ${s.user.objectiveMet ? 'f-V' : 'f-D'}`}>{s.user.objectiveMet ? '✓' : '✕'}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {awards && (
        <>
          <h2>Equipa do ano da última época</h2>
          <TeamOfYear team={awards.team} />
        </>
      )}

      <h2>Linha do tempo</h2>
      {h.timeline.length === 0 ? (
        <p className="muted small">Os grandes momentos do clube vão aparecer aqui.</p>
      ) : (
        <ol className="timeline">
          {[...h.timeline].reverse().map((t, i) => (
            <li key={i}>
              <span aria-hidden>{t.icon}</span>
              <span className="grow">{t.text}</span>
              <span className="muted small">{seasonLabel(t.year)}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
