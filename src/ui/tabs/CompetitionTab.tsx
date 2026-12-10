import { useMemo, useState } from 'react';
import {
  compById,
  competitionOf,
  DEFAULT_RELEGATION,
  knockoutRoundName,
  leaders,
  positionHistory,
  standingsOf,
  userCalendar,
  userNextFixture,
  type CompetitionState,
  type GameState,
  type StoredResult,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { PositionChart } from '../components/charts';
import { dateLabel, EmptyState, Segmented } from '../components/common';
import { Emblem } from '../components/Emblem';

type Sub = 'table' | 'calendar' | 'results' | 'stats' | 'pyramid';

/** Provas agrupadas para o seletor: as do jogador, as nacionais e as de cada associação. */
function competitionGroups(game: GameState): { label: string; comps: CompetitionState[] }[] {
  const comps = game.season.competitions;
  const mine = comps.filter((c) => c.clubIds.includes(game.userClubId));
  const national = comps.filter((c) => {
    const d = c.divisionId ? game.divisions[c.divisionId] : null;
    return d ? d.association === null : !c.id.startsWith('taca-distrital-');
  });
  const groups = [
    { label: 'As minhas provas', comps: mine },
    { label: 'Provas nacionais', comps: national },
  ];
  for (const a of game.associations) {
    const list = comps.filter((c) => {
      const d = c.divisionId ? game.divisions[c.divisionId] : null;
      return d ? d.association === a.name : c.id === `taca-distrital-${a.id}`;
    });
    if (list.length > 0) groups.push({ label: a.name, comps: list });
  }
  return groups.filter((g) => g.comps.length > 0);
}

export function CompetitionTab() {
  const game = useGameStore((s) => s.game)!;
  const [sub, setSub] = useState<Sub>('table');
  const mine = competitionOf(game, game.userClubId)?.id ?? game.season.competitions[0]!.id;
  const [compId, setCompId] = useState(mine);
  const comp = compById(game, compId) ?? compById(game, mine)!;
  const groups = useMemo(() => competitionGroups(game), [game]);

  return (
    <section>
      <Segmented<Sub>
        label="Competição"
        value={sub}
        options={[
          { value: 'table', label: comp.knockout ? 'Quadro' : 'Tabela' },
          { value: 'calendar', label: 'Agenda' },
          { value: 'results', label: 'Jogos' },
          { value: 'stats', label: 'Números' },
          { value: 'pyramid', label: 'Pirâmide' },
        ]}
        onChange={setSub}
      />
      {(sub === 'table' || sub === 'results' || sub === 'stats') && (
        <select className="select" value={comp.id} onChange={(e) => setCompId(e.target.value)} aria-label="Prova">
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.comps.map((c) => (
                <option key={`${g.label}-${c.id}`} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
      <div className="sub-content">
        {sub === 'table' && (comp.knockout ? <Knockout key={comp.id} game={game} comp={comp} /> : <Table game={game} comp={comp} />)}
        {sub === 'calendar' && <Calendar game={game} />}
        {sub === 'results' &&
          (comp.knockout ? <Knockout key={comp.id} game={game} comp={comp} /> : <Rounds key={comp.id} game={game} comp={comp} />)}
        {sub === 'stats' && <Stats game={game} comp={comp} />}
        {sub === 'pyramid' && (
          <Pyramid
            game={game}
            onOpen={(id) => {
              setCompId(id);
              setSub('table');
            }}
          />
        )}
      </div>
    </section>
  );
}

function scoreText(r: StoredResult): string {
  const base = `${r.homeGoals} – ${r.awayGoals}`;
  if (r.penalties) return `${base} (g.p. ${r.penalties.home}-${r.penalties.away})`;
  return r.extraTime ? `${base} a.p.` : base;
}

function Table({ game, comp }: { game: GameState; comp: CompetitionState }) {
  const division = comp.divisionId ? game.divisions[comp.divisionId] : undefined;
  const rows = useMemo(() => standingsOf(game, comp), [game, comp]);
  const history = useMemo(() => positionHistory(game, comp, game.userClubId), [game, comp]);
  if (!division) return null;
  const stage = comp.kind === 'stage';
  const up = stage ? (division.promotionStage?.promoted ?? 0) : division.promotionSpots;
  const playoff = stage ? 0 : (division.promotionStage?.fromEachSeries ?? 0);
  const relegation = stage ? 0 : (division.relegationSpots ?? DEFAULT_RELEGATION);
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
            const zone =
              i < up ? 'up' : i < up + playoff ? 'playoff' : relegation > 0 && i >= rows.length - relegation ? 'down' : '';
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
        {up > 0 && (
          <>
            <span className="dot up" /> sobe{' '}
          </>
        )}
        {playoff > 0 && (
          <>
            · <span className="dot playoff" /> {division.promotionStage!.name.toLowerCase()}{' '}
          </>
        )}
        {relegation > 0 && (
          <>
            · <span className="dot down" /> desce
          </>
        )}
        {!comp.detailed && ' · só resultados (simulação rápida)'}
      </p>
      {history.length > 1 && (
        <>
          <h2>O teu lugar ao longo da época</h2>
          <PositionChart positions={history} teams={rows.length} />
        </>
      )}
    </>
  );
}

/** Eliminatórias (taças e playoffs de subida), uma de cada vez. */
function Knockout({ game, comp }: { game: GameState; comp: CompetitionState }) {
  const ko = comp.knockout!;
  const played = Math.max(1, ko.round);
  const [chosen, setRound] = useState(played);
  const round = Math.min(chosen, played);
  const fixtures = comp.fixtures.filter((f) => f.round === round);
  const winners = ko.winners;
  return (
    <>
      {winners.length > 0 && (
        <div className="card highlight">
          <strong>
            {comp.kind === 'cup' ? '🏆 Vencedor: ' : '⬆ Sobem: '}
            {winners.map((id) => game.clubs[id]?.name ?? id).join(', ')}
          </strong>
        </div>
      )}
      {ko.round === 0 ? (
        <p className="muted">
          {ko.dates[0] ? `A primeira eliminatória joga-se a ${dateLabel(ko.dates[0])}. ` : ''}
          {comp.clubIds.length} clubes inscritos.
        </p>
      ) : (
        <>
          <div className="stepper">
            <button className="btn" disabled={round <= 1} onClick={() => setRound(round - 1)} aria-label="Eliminatória anterior">
              ‹
            </button>
            <span>
              {knockoutRoundName(comp, round)} · {fixtures[0] ? dateLabel(fixtures[0].date) : ''}
            </span>
            <button
              className="btn"
              disabled={round >= played}
              onClick={() => setRound(round + 1)}
              aria-label="Eliminatória seguinte"
            >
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
                  <span className="score small">{r ? scoreText(r) : '–'}</span>
                  <span className="team-cell">
                    {a && <Emblem club={a} size={22} />}
                    <span className="ellipsis">{a?.shortName}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          {round === ko.round && ko.byes.length > 0 && (
            <p className="muted small">Isento: {ko.byes.map((id) => game.clubs[id]?.shortName ?? id).join(', ')}</p>
          )}
        </>
      )}
    </>
  );
}

/** Todos os jogos do clube do jogador na época: ligas, fases e taças. */
function Calendar({ game }: { game: GameState }) {
  const entries = useMemo(() => userCalendar(game), [game]);
  const next = userNextFixture(game)?.fixture.id;
  if (entries.length === 0) {
    return (
      <EmptyState icon="📅" title="Sem jogos marcados">
        O calendário da tua equipa aparece aqui assim que a época começar.
      </EmptyState>
    );
  }
  return (
    <ul className="list">
      {entries.map(({ setup, result: r, label }) => {
        const f = setup.fixture;
        const home = f.homeClubId === game.userClubId;
        const opp = game.clubs[home ? f.awayClubId : f.homeClubId];
        const gf = r ? (home ? r.homeGoals : r.awayGoals) : 0;
        const ga = r ? (home ? r.awayGoals : r.homeGoals) : 0;
        const pens = r?.penalties ? (home ? r.penalties.home > r.penalties.away : r.penalties.away > r.penalties.home) : null;
        const res = r ? (gf > ga || pens === true ? 'V' : gf < ga || pens === false ? 'D' : 'E') : null;
        const isNext = f.id === next;
        return (
          <li key={f.id} className={`row static ${isNext ? 'me' : ''}`}>
            {opp && <Emblem club={opp} size={28} />}
            <span className="row-main">
              <span className="row-title">
                {home ? 'vs' : '@'} {opp?.shortName}
              </span>
              <span className="muted small ellipsis">
                {dateLabel(f.date)} · {label}
              </span>
            </span>
            {r ? (
              <span className={`result-badge f-${res}`}>
                {gf}-{ga}
                {r.penalties ? '*' : ''}
              </span>
            ) : (
              <span className="muted small">{isNext ? 'próximo' : ''}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Rounds({ game, comp }: { game: GameState; comp: CompetitionState }) {
  const openPlayer = useNavStore((s) => s.openPlayer);
  const max = Math.max(1, ...comp.fixtures.map((f) => f.round));
  const lastPlayed = Math.max(1, ...comp.fixtures.filter((f) => comp.results[f.id]).map((f) => f.round));
  const [round, setRound] = useState(Math.min(lastPlayed, max));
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
                    {p && game.clubs[p.clubId] && <Emblem club={game.clubs[p.clubId]!} size={24} />}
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

function Stats({ game, comp }: { game: GameState; comp: CompetitionState }) {
  const divisionId = comp.divisionId ?? game.clubs[game.userClubId]!.divisionId;
  if (!comp.detailed && comp.divisionId) {
    return (
      <EmptyState icon="📊" title="Sem números nesta prova">
        Fica longe da tua divisão e é simulada só pelo resultado. Escolhe uma das tuas provas em cima.
      </EmptyState>
    );
  }
  const blocks = [
    { title: 'Marcadores', rows: leaders(game, 'goals', { divisionId }) },
    { title: 'Assistências', rows: leaders(game, 'assists', { divisionId }) },
    { title: 'Nota média (mín. 5 jogos)', rows: leaders(game, 'rating', { divisionId }) },
    { title: 'Cartões (vermelho = 3)', rows: leaders(game, 'cards', { divisionId }) },
  ];
  return (
    <>
      <p className="muted small">{game.divisions[divisionId]?.name} · todas as provas</p>
      {blocks.map((b) => (
        <div key={b.title}>
          <h2>{b.title}</h2>
          {b.rows.length === 0 ? (
            <p className="muted small">Ainda sem dados: aparecem depois dos primeiros jogos.</p>
          ) : (
            <ol className="ranking">
              {b.rows.slice(0, 5).map((r) => (
                <li key={r.playerId} className={r.clubId === game.userClubId ? 'me' : ''}>
                  {game.clubs[r.clubId] && <Emblem club={game.clubs[r.clubId]!} size={20} />}
                  <span className="ellipsis grow">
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

/** A pirâmide: divisões por nível, séries e regras de subida e descida. */
function Pyramid({ game, onOpen }: { game: GameState; onOpen: (compId: string) => void }) {
  const userDiv = game.clubs[game.userClubId]!.divisionId;
  const [assoc, setAssoc] = useState(game.clubs[game.userClubId]!.association);
  const divisions = Object.values(game.divisions)
    .filter((d) => d.association === null || d.association === assoc || game.associations.length === 0)
    .sort((a, b) => a.level - b.level);
  const rule = (d: (typeof divisions)[number]) => {
    const parts: string[] = [];
    const series = d.series > 1 ? ' por série' : '';
    if (d.promotionSpots > 0) parts.push(`sobem ${d.promotionSpots}${series}`);
    if (d.promotionStage) {
      parts.push(
        `${d.promotionStage.fromEachSeries}${series} vão à ${d.promotionStage.name.toLowerCase()} (sobem ${d.promotionStage.promoted})`,
      );
    }
    const down = d.relegationSpots ?? DEFAULT_RELEGATION;
    if (down > 0 && (d.divisionBelow || d.relegateToAssociation)) {
      parts.push(`descem ${down}${series}${d.relegateToAssociation ? ' para os distritais' : ''}`);
    }
    return parts.join(' · ');
  };
  return (
    <>
      {game.associations.length > 0 && (
        <select className="select" value={assoc} onChange={(e) => setAssoc(e.target.value)} aria-label="Associação">
          {game.associations.map((a) => (
            <option key={a.id} value={a.name}>
              {a.name}
            </option>
          ))}
        </select>
      )}
      <ul className="list">
        {divisions.map((d) => {
          const first = game.season.competitions.find((c) => c.kind === 'league' && c.divisionId === d.id);
          return (
            <li key={d.id}>
              <button
                className={`row ${d.id === userDiv ? 'selected' : ''}`}
                disabled={!first}
                onClick={() => first && onOpen(first.id)}
              >
                <span className="shirt small">{d.level}</span>
                <span className="row-main">
                  <span className="row-title">{d.name}</span>
                  <span className="muted small">
                    {d.teamCount} equipas{d.series > 1 ? ` em ${d.series} séries` : ''} · {rule(d) || 'sem subidas nem descidas'}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="muted small footnote">
        Números de equipas, séries, subidas e descidas são valores de exemplo, a confirmar (ver docs/formato-dados.md).
      </p>
    </>
  );
}
