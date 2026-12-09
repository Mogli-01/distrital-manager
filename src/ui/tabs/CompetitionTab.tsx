import { useMemo, useState } from 'react';
import {
  competitionOf,
  DEFAULT_RELEGATION,
  leaders,
  standings,
  type GameState,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { dateLabel, Segmented } from '../components/common';
import { Emblem } from '../components/Emblem';

type Sub = 'table' | 'calendar' | 'results' | 'stats';

export function CompetitionTab() {
  const game = useGameStore((s) => s.game)!;
  const [sub, setSub] = useState<Sub>('table');
  const mine = competitionOf(game, game.userClubId)?.divisionId ?? game.season.competitions[0]!.divisionId;
  const [divisionId, setDivisionId] = useState(mine);
  const comps = game.season.competitions;
  const valid = comps.some((c) => c.divisionId === divisionId) ? divisionId : mine;

  return (
    <section>
      <Segmented<Sub>
        label="Competição"
        value={sub}
        options={[
          { value: 'table', label: 'Tabela' },
          { value: 'calendar', label: 'Calendário' },
          { value: 'results', label: 'Jornadas' },
          { value: 'stats', label: 'Números' },
        ]}
        onChange={setSub}
      />
      {comps.length > 1 && sub !== 'calendar' && (
        <select className="select" value={valid} onChange={(e) => setDivisionId(e.target.value)} aria-label="Divisão">
          {comps.map((c) => (
            <option key={c.divisionId} value={c.divisionId}>
              {game.divisions[c.divisionId]?.name}
            </option>
          ))}
        </select>
      )}
      <div className="sub-content">
        {sub === 'table' && <Table game={game} divisionId={valid} />}
        {sub === 'calendar' && <Calendar game={game} />}
        {sub === 'results' && <Rounds game={game} divisionId={valid} />}
        {sub === 'stats' && <Stats game={game} divisionId={valid} />}
      </div>
    </section>
  );
}

function Table({ game, divisionId }: { game: GameState; divisionId: string }) {
  const division = game.divisions[divisionId]!;
  const rows = useMemo(() => standings(game, divisionId), [game, divisionId]);
  const relegation = division.relegationSpots ?? DEFAULT_RELEGATION;
  return (
    <>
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
            const club = game.clubs[r.clubId];
            return (
              <tr key={r.clubId} className={`${zone} ${r.clubId === game.userClubId ? 'me' : ''}`}>
                <td>{i + 1}</td>
                <td className="left">
                  <span className="team-cell">
                    {club && <Emblem club={club} size={22} />}
                    <span className="ellipsis">{club?.shortName ?? r.clubId}</span>
                  </span>
                </td>
                <td>{r.played}</td>
                <td>{r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}</td>
                <td>
                  <strong>{r.points}</strong>
                </td>
                <td className="hide-narrow">
                  <span className="form">
                    {r.form.map((f, k) => (
                      <span key={k} className={`f-${f}`}>
                        {f}
                      </span>
                    ))}
                  </span>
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
    </>
  );
}

/** Todos os jogos do clube do jogador na época. */
function Calendar({ game }: { game: GameState }) {
  const comp = competitionOf(game, game.userClubId);
  if (!comp) return <p className="muted">Sem jogos.</p>;
  const fixtures = comp.fixtures
    .filter((f) => f.homeClubId === game.userClubId || f.awayClubId === game.userClubId)
    .sort((a, b) => a.round - b.round);
  return (
    <ul className="list">
      {fixtures.map((f) => {
        const home = f.homeClubId === game.userClubId;
        const opp = game.clubs[home ? f.awayClubId : f.homeClubId];
        const r = comp.results[f.id];
        const gf = r ? (home ? r.homeGoals : r.awayGoals) : 0;
        const ga = r ? (home ? r.awayGoals : r.homeGoals) : 0;
        const res = r ? (gf > ga ? 'V' : gf === ga ? 'E' : 'D') : null;
        const next = f.round === game.season.nextRound;
        return (
          <li key={f.id} className={`row static ${next ? 'me' : ''}`}>
            <span className="shirt small">J{f.round}</span>
            {opp && <Emblem club={opp} size={28} />}
            <span className="row-main">
              <span className="row-title">
                {home ? 'vs' : '@'} {opp?.shortName}
              </span>
              <span className="muted small">
                {dateLabel(f.date)} · {home ? 'casa' : 'fora'}
              </span>
            </span>
            {r ? (
              <span className={`result-badge f-${res}`}>
                {gf}-{ga}
              </span>
            ) : (
              <span className="muted small">{next ? 'próximo' : ''}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Rounds({ game, divisionId }: { game: GameState; divisionId: string }) {
  const openPlayer = useNavStore((s) => s.openPlayer);
  const comp = game.season.competitions.find((c) => c.divisionId === divisionId)!;
  const max = Math.max(...comp.fixtures.map((f) => f.round));
  const [round, setRound] = useState(Math.min(Math.max(1, game.season.nextRound - 1), max));
  const fixtures = comp.fixtures.filter((f) => f.round === round);
  const best = comp.teamOfRound[String(round)] ?? [];
  return (
    <>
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
          const h = game.clubs[f.homeClubId];
          const a = game.clubs[f.awayClubId];
          return (
            <li key={f.id} className={`row static result ${me ? 'me' : ''}`}>
              <span className="team-cell right">
                <span className="ellipsis">{h?.shortName}</span>
                {h && <Emblem club={h} size={22} />}
              </span>
              <span className="score">{r ? `${r.homeGoals} – ${r.awayGoals}` : '–'}</span>
              <span className="team-cell">
                {a && <Emblem club={a} size={22} />}
                <span className="ellipsis">{a?.shortName}</span>
              </span>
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
              const mine = p?.clubId === game.userClubId;
              return (
                <li key={id}>
                  <button className="row" disabled={!mine} onClick={() => mine && openPlayer(id)}>
                    <span className="shirt small">{p?.position}</span>
                    <span className="row-main">
                      <span className="row-title">{p?.name ?? id}</span>
                      <span className="muted small">{p ? game.clubs[p.clubId]?.shortName : ''}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

function Stats({ game, divisionId }: { game: GameState; divisionId: string }) {
  const blocks = [
    { title: 'Marcadores', rows: leaders(game, 'goals', { divisionId }), unit: '' },
    { title: 'Assistências', rows: leaders(game, 'assists', { divisionId }), unit: '' },
    { title: 'Nota média (mín. 5 jogos)', rows: leaders(game, 'rating', { divisionId }), unit: '' },
    { title: 'Cartões (vermelho = 3)', rows: leaders(game, 'cards', { divisionId }), unit: '' },
  ];
  return (
    <>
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
                  <strong>{r.value}</strong>
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </>
  );
}
