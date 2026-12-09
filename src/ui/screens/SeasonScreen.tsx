import { useState } from 'react';
import type { Club } from '../../data/schemas';
import {
  competitionOf,
  DEFAULT_RELEGATION,
  leaders,
  seasonLabel,
  standings,
  totalRounds,
  userFixture,
  type GameState,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { Emblem } from '../components/Emblem';
import { ErrorBanner } from '../components/SavesPanel';

type Tab = 'round' | 'table' | 'results' | 'stats' | 'save';
const TABS: { id: Tab; label: string }[] = [
  { id: 'round', label: 'Jornada' },
  { id: 'table', label: 'Tabela' },
  { id: 'results', label: 'Jogos' },
  { id: 'stats', label: 'Números' },
  { id: 'save', label: 'Gravar' },
];

const dateLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short' });

export function SeasonScreen() {
  const game = useGameStore((s) => s.game)!;
  const [tab, setTab] = useState<Tab>('round');
  const club = game.clubs[game.userClubId]!;
  const division = game.divisions[club.divisionId]!;
  const rounds = totalRounds(game);
  const played = Math.min(game.season.nextRound - 1, rounds);

  return (
    <main className="screen">
      <header className="screen-header with-back">
        <Emblem club={club} size={48} />
        <div>
          <h1>{club.shortName}</h1>
          <p className="muted small">
            {division.name} · {seasonLabel(game.season.year)} · jornada {played}/{rounds}
          </p>
        </div>
      </header>

      <ErrorBanner />

      <nav className="tabs" aria-label="Secções">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'tab active' : 'tab'} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'round' && <RoundTab game={game} />}
      {tab === 'table' && <TableTab game={game} />}
      {tab === 'results' && <ResultsTab game={game} />}
      {tab === 'stats' && <StatsTab game={game} />}
      {tab === 'save' && <SaveTab game={game} />}
    </main>
  );
}

// ---------------------------------------------------------------- Jornada

function RoundTab({ game }: { game: GameState }) {
  const playNextRound = useGameStore((s) => s.playNextRound);
  const nextSeason = useGameStore((s) => s.nextSeason);
  const lastMatch = useGameStore((s) => s.lastMatch);
  const lastSummary = useGameStore((s) => s.lastSummary);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const next = userFixture(game);
  const table = standings(game, game.clubs[game.userClubId]!.divisionId);
  const position = table.findIndex((r) => r.clubId === game.userClubId) + 1;

  return (
    <section>
      {lastSummary && (
        <div className="card highlight">
          <strong>Época {seasonLabel(lastSummary.year)} terminada</strong>
          <p>
            Ficaste em {lastSummary.user.position}.º na {lastSummary.user.divisionName}.
          </p>
          {lastSummary.topScorers[0] && (
            <p className="muted small">
              Melhor marcador: {lastSummary.topScorers[0].name} ({lastSummary.topScorers[0].clubName}),{' '}
              {lastSummary.topScorers[0].goals} golos
            </p>
          )}
        </div>
      )}

      {lastMatch && <LastMatch game={game} />}

      {game.season.finished ? (
        <div className="card">
          <strong>A época acabou!</strong>
          <p>
            Terminaste em {position}.º lugar. Na próxima época aplicam-se as subidas e descidas, os jogadores
            ficam um ano mais velhos e sobem jovens da formação.
          </p>
          <button className="btn primary wide" disabled={busy} onClick={() => void run(nextSeason)}>
            Começar época {seasonLabel(game.season.year + 1)}
          </button>
        </div>
      ) : next ? (
        <div className="card">
          <p className="muted small">
            Próximo jogo · jornada {next.fixture.round} · {dateLabel(next.fixture.date)}
          </p>
          <Fixture game={game} home={next.fixture.homeClubId} away={next.fixture.awayClubId} />
          <button className="btn primary wide" disabled={busy} onClick={() => void run(playNextRound)}>
            Simular jornada
          </button>
          <p className="muted small">O jogo ao vivo e as escolhas de onze e tática chegam numa próxima versão.</p>
        </div>
      ) : (
        <div className="card">
          <p>Sem jogo nesta jornada (folga).</p>
          <button className="btn primary wide" disabled={busy} onClick={() => void run(playNextRound)}>
            Avançar jornada
          </button>
        </div>
      )}

      <h2>Notícias</h2>
      <ul className="news">
        {game.news.slice(0, 12).map((n, i) => (
          <li key={i}>{n}</li>
        ))}
      </ul>
    </section>
  );
}

function LastMatch({ game }: { game: GameState }) {
  const m = useGameStore((s) => s.lastMatch)!;
  const f = m.setup.fixture;
  const goals = m.output.events.filter((e) => e.type === 'goal');
  const name = (id?: string) => (id ? (game.players[id]?.name ?? '?') : '?');
  return (
    <div className="card">
      <p className="muted small">Último jogo · jornada {f.round}</p>
      <Fixture game={game} home={f.homeClubId} away={f.awayClubId} score={[m.output.homeGoals, m.output.awayGoals]} />
      {goals.length > 0 && (
        <ul className="goals small">
          {goals.map((g, i) => (
            <li key={i} className={g.side === 'home' ? 'home' : 'away'}>
              ⚽ {name(g.playerId)} {g.minute}'
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Fixture({ game, home, away, score }: { game: GameState; home: string; away: string; score?: [number, number] }) {
  const h = game.clubs[home];
  const a = game.clubs[away];
  return (
    <div className="fixture">
      <TeamSide club={h} />
      <span className="score">{score ? `${score[0]} – ${score[1]}` : 'vs'}</span>
      <TeamSide club={a} />
    </div>
  );
}

function TeamSide({ club }: { club?: Club }) {
  if (!club) return <span className="team">?</span>;
  return (
    <span className="team">
      <Emblem club={club} size={36} />
      <span className="small">{club.shortName}</span>
    </span>
  );
}

// ---------------------------------------------------------------- Tabela

function TableTab({ game }: { game: GameState }) {
  const comps = game.season.competitions;
  const mine = competitionOf(game, game.userClubId)?.divisionId ?? comps[0]!.divisionId;
  const [divisionId, setDivisionId] = useState(mine);
  const division = game.divisions[divisionId]!;
  const rows = standings(game, divisionId);
  const relegation = division.relegationSpots ?? DEFAULT_RELEGATION;

  return (
    <section>
      <DivisionPicker game={game} value={divisionId} onChange={setDivisionId} />
      <table className="table">
        <thead>
          <tr>
            <th>#</th>
            <th className="left">Equipa</th>
            <th>J</th>
            <th>DG</th>
            <th>P</th>
            <th className="hide-narrow">Forma</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const zone = i < division.promotionSpots ? 'up' : i >= rows.length - relegation ? 'down' : '';
            return (
              <tr key={r.clubId} className={`${zone} ${r.clubId === game.userClubId ? 'me' : ''}`}>
                <td>{i + 1}</td>
                <td className="left ellipsis">{game.clubs[r.clubId]?.shortName ?? r.clubId}</td>
                <td>{r.played}</td>
                <td>{r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}</td>
                <td>
                  <strong>{r.points}</strong>
                </td>
                <td className="hide-narrow form">
                  {r.form.map((f, k) => (
                    <span key={k} className={`f-${f}`}>
                      {f}
                    </span>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small legend">
        <span className="dot up" /> sobe · <span className="dot down" /> desce
        {division.relegationSpots === null ? ` (${relegation} descidas, a confirmar)` : ''}
      </p>
    </section>
  );
}

function DivisionPicker({ game, value, onChange }: { game: GameState; value: string; onChange: (id: string) => void }) {
  const comps = game.season.competitions;
  if (comps.length < 2) return null;
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      {comps.map((c) => (
        <option key={c.divisionId} value={c.divisionId}>
          {game.divisions[c.divisionId]?.name}
        </option>
      ))}
    </select>
  );
}

// ---------------------------------------------------------------- Jogos

function ResultsTab({ game }: { game: GameState }) {
  const mine = competitionOf(game, game.userClubId)?.divisionId ?? game.season.competitions[0]!.divisionId;
  const [divisionId, setDivisionId] = useState(mine);
  const comp = game.season.competitions.find((c) => c.divisionId === divisionId)!;
  const max = Math.max(...comp.fixtures.map((f) => f.round));
  const [round, setRound] = useState(Math.min(Math.max(1, game.season.nextRound - 1), max));
  const fixtures = comp.fixtures.filter((f) => f.round === round);
  const best = comp.teamOfRound[String(round)] ?? [];

  return (
    <section>
      <DivisionPicker game={game} value={divisionId} onChange={setDivisionId} />
      <div className="stepper">
        <button className="btn" disabled={round <= 1} onClick={() => setRound(round - 1)} aria-label="Jornada anterior">
          ‹
        </button>
        <span>
          Jornada {round} · {fixtures[0] ? dateLabel(fixtures[0].date) : ''}
        </span>
        <button className="btn" disabled={round >= max} onClick={() => setRound(round + 1)} aria-label="Jornada seguinte">
          ›
        </button>
      </div>
      <ul className="list">
        {fixtures.map((f) => {
          const r = comp.results[f.id];
          const me = f.homeClubId === game.userClubId || f.awayClubId === game.userClubId;
          return (
            <li key={f.id} className={`row static result ${me ? 'me' : ''}`}>
              <span className="ellipsis right">{game.clubs[f.homeClubId]?.shortName}</span>
              <span className="score">{r ? `${r.homeGoals} – ${r.awayGoals}` : '–'}</span>
              <span className="ellipsis">{game.clubs[f.awayClubId]?.shortName}</span>
            </li>
          );
        })}
      </ul>
      {best.length > 0 && (
        <>
          <h2>Equipa da jornada</h2>
          <ul className="list">
            {best.map((id) => {
              const p = game.players[id];
              return (
                <li key={id} className="row static">
                  <span className="shirt small">{p?.position}</span>
                  <span className="row-main">
                    <span className="row-title">{p?.name ?? id}</span>
                    <span className="muted small">{p ? game.clubs[p.clubId]?.shortName : ''}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Números

function StatsTab({ game }: { game: GameState }) {
  const divisionId = game.clubs[game.userClubId]!.divisionId;
  const blocks = [
    { title: 'Marcadores', rows: leaders(game, 'goals', { divisionId }), unit: 'golos' },
    { title: 'Assistências', rows: leaders(game, 'assists', { divisionId }), unit: 'assist.' },
    { title: 'Nota média (mín. 5 jogos)', rows: leaders(game, 'rating', { divisionId }), unit: '' },
    { title: 'Cartões (vermelho = 3)', rows: leaders(game, 'cards', { divisionId }), unit: 'pts' },
  ];
  return (
    <section>
      {blocks.map((b) => (
        <div key={b.title}>
          <h2>{b.title}</h2>
          {b.rows.length === 0 ? (
            <p className="muted small">Ainda sem dados.</p>
          ) : (
            <ol className="ranking">
              {b.rows.slice(0, 5).map((r) => (
                <li key={r.playerId} className={r.clubId === game.userClubId ? 'me' : ''}>
                  <span className="ellipsis">
                    {r.name} <span className="muted small">· {r.clubName}</span>
                  </span>
                  <strong>
                    {r.value} {b.unit}
                  </strong>
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
      {game.history.length > 0 && (
        <>
          <h2>Épocas anteriores</h2>
          <ul className="list">
            {[...game.history].reverse().map((h) => (
              <li key={h.year} className="row static">
                <span className="row-main">
                  <span className="row-title">{seasonLabel(h.year)}</span>
                  <span className="muted small">
                    {h.user.position}.º na {h.user.divisionName}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Gravar

function SaveTab({ game }: { game: GameState }) {
  const slot = useGameStore((s) => s.slot);
  const saveNow = useGameStore((s) => s.saveNow);
  const exportFile = useGameStore((s) => s.exportFile);
  const quit = useGameStore((s) => s.quit);
  const [saved, setSaved] = useState(false);
  return (
    <section>
      <div className="card">
        <p>
          Treinador: <strong>{game.managerName}</strong>
        </p>
        <p className="muted small">
          Gravação {slot}. O jogo grava sozinho depois de cada jornada.
        </p>
        <div className="actions">
          <button
            className="btn primary"
            onClick={() => void saveNow().then(() => setSaved(true))}
          >
            {saved ? 'Gravado ✓' : 'Gravar agora'}
          </button>
          <button className="btn" onClick={exportFile}>
            Exportar .json
          </button>
        </div>
        <p className="muted small">
          O ficheiro exportado serve de cópia de segurança e pode ser importado noutro browser.
        </p>
      </div>
      <button className="btn wide" onClick={quit}>
        Sair para o menu
      </button>
    </section>
  );
}
