import { useMemo } from 'react';
import type { Club } from '../../data/schemas';
import {
  fixtureLabel,
  OBJECTIVE_LABELS,
  opponentReport,
  seasonLabel,
  standings,
  teamSheet,
  userCalendar,
  userFixture,
  userNextFixture,
  type FixtureSetup,
  type GameState,
} from '../../engine/season';
import { displayName } from '../../engine/match/engine';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { dateLabel } from '../components/common';
import { Emblem } from '../components/Emblem';
import { MessageItem } from './Inbox';

export function HomeTab() {
  const game = useGameStore((s) => s.game)!;
  const busy = useGameStore((s) => s.busy);
  const playNextRound = useGameStore((s) => s.playNextRound);
  const nextSeason = useGameStore((s) => s.nextSeason);
  const startLive = useGameStore((s) => s.startLive);
  const lastSummary = useGameStore((s) => s.lastSummary);
  const liveMatches = useSettingsStore((s) => s.liveMatches);
  const setTab = useNavStore((s) => s.setTab);
  const openInbox = useNavStore((s) => s.openInbox);
  const pendingTalks = game.inbox.filter((m) => m.talk && m.talk.answer === null);

  const next = userFixture(game);
  const upcoming = useMemo(() => userNextFixture(game), [game]);
  const table = useMemo(() => standings(game, game.clubs[game.userClubId]!.divisionId), [game]);
  const position = table.findIndex((r) => r.clubId === game.userClubId) + 1;
  const replaced = useMemo(() => teamSheet(game, game.userClubId).replaced, [game]);

  const onContinue = () => {
    if (game.season.finished) return void nextSeason();
    if (next && liveMatches) return startLive();
    void playNextRound();
  };

  const mainLabel = game.season.finished
    ? `Começar época ${seasonLabel(game.season.year + 1)}`
    : busy
      ? 'A jogar…'
      : next
        ? 'Continuar'
        : upcoming
          ? 'Avançar até ao próximo jogo'
          : 'Avançar até ao fim da época';

  return (
    <section>
      {lastSummary && <SeasonEndCard />}

      {game.season.finished ? (
        <div className="card highlight">
          <strong>A época acabou!</strong>
          <p>
            Terminaste em {position}.º. Objetivo: {OBJECTIVE_LABELS[game.season.objective].toLowerCase()}.
          </p>
          <p className="muted small">
            Na época seguinte aplicam-se as subidas e descidas, os jogadores ficam um ano mais velhos e sobem jovens da
            formação.
          </p>
        </div>
      ) : upcoming ? (
        <NextMatchCard game={game} setup={upcoming} today={!!next} />
      ) : (
        <div className="card">
          <p>A tua equipa já não tem jogos esta época. Faltam jogos de outras provas.</p>
        </div>
      )}

      {replaced.length > 0 && !game.season.finished && (
        <p className="warnings">
          {replaced.map((id) => displayName(game.players[id]!)).join(', ')}{' '}
          {replaced.length > 1 ? 'não podem' : 'não pode'} jogar: o adjunto escolhe quem entra.{' '}
          <button className="link" onClick={() => setTab('tactics')}>
            Ver táticas
          </button>
        </p>
      )}

      <button className="btn primary big-continue" disabled={busy} onClick={onContinue}>
        {mainLabel}
        {!game.season.finished && next && !busy && (
          <span className="small">{liveMatches ? 'jogo ao vivo' : 'só o resultado'}</span>
        )}
      </button>
      {!game.season.finished && next && (
        <button
          className="btn ghost wide"
          disabled={busy}
          onClick={() => (liveMatches ? void playNextRound() : startLive())}
        >
          {liveMatches ? 'Simular sem ver o jogo' : 'Ver o jogo ao vivo'}
        </button>
      )}

      {pendingTalks.length > 0 && (
        <>
          <h2>Querem falar contigo</h2>
          <ul className="inbox">
            {pendingTalks.map((m) => (
              <MessageItem key={m.id} message={m} />
            ))}
          </ul>
        </>
      )}

      {!game.season.finished && next && <ScoutReport game={game} />}

      <LastResults game={game} />

      <div className="row-actions">
        <h2>Mensagens</h2>
        <button className="link" onClick={() => openInbox(true)}>
          Ver todas
        </button>
      </div>
      <ul className="inbox">
        {game.inbox
          .filter((m) => !(m.talk && m.talk.answer === null))
          .slice(0, 5)
          .map((m) => (
            <MessageItem key={m.id} message={m} />
          ))}
      </ul>
    </section>
  );
}

function NextMatchCard({ game, setup, today }: { game: GameState; setup: FixtureSetup; today: boolean }) {
  const f = setup.fixture;
  const home = f.homeClubId === game.userClubId;
  return (
    <div className="card">
      <p className="muted small">
        {today ? '' : 'Próximo jogo · '}
        {fixtureLabel(game, setup)}
      </p>
      <p className="muted small">
        {dateLabel(f.date)} · {home ? 'em casa' : 'fora'}
        {setup.knockout ? ' · eliminatória (prolongamento e penáltis se houver empate)' : ''}
      </p>
      <Fixture game={game} home={f.homeClubId} away={f.awayClubId} />
    </div>
  );
}

const FORM_CLASS = { V: 'f-V', E: 'f-E', D: 'f-D' } as const;

/** Relatório do adjunto sobre o próximo adversário. */
function ScoutReport({ game }: { game: GameState }) {
  const report = useMemo(() => opponentReport(game), [game]);
  const openPlayer = useNavStore((s) => s.openPlayer);
  if (!report) return null;
  const club = game.clubs[report.clubId]!;
  return (
    <div className="card scout">
      <p className="muted small">📋 Relatório do adjunto</p>
      <div className="scout-head">
        <Emblem club={club} size={32} />
        <strong className="grow">{club.shortName}</strong>
        {report.position && <span className="muted small">{report.position}.º</span>}
      </div>
      <dl className="scout-grid">
        <dt>Formação provável</dt>
        <dd>{report.formation}</dd>
        <dt>Forma</dt>
        <dd>
          {report.form.length === 0
            ? '—'
            : report.form.map((l, i) => (
                <span key={i} className={`result-badge mini ${FORM_CLASS[l]}`}>
                  {l}
                </span>
              ))}
        </dd>
        <dt>Golos</dt>
        <dd>
          {report.goalsFor} marcados, {report.goalsAgainst} sofridos
        </dd>
        {report.danger && (
          <>
            <dt>Perigo</dt>
            <dd>
              <button className="link" onClick={() => openPlayer(report.danger!.player.id)}>
                {displayName(report.danger.player)}
              </button>{' '}
              <span className="muted small">({report.danger.reason})</span>
            </dd>
          </>
        )}
      </dl>
      <p className="small">«{report.advice}»</p>
    </div>
  );
}

function SeasonEndCard() {
  const s = useGameStore((st) => st.lastSummary)!;
  return (
    <div className={`card ${s.user.objectiveMet ? 'highlight' : 'bad'}`}>
      <strong>Época {seasonLabel(s.year)} terminada</strong>
      {s.user.promoted && <p className="accent">⬆ Subida de divisão!</p>}
      {s.user.relegated && <p className="bad-text">⬇ Descida de divisão.</p>}
      <p>
        {s.user.position}.º na {s.user.divisionName}.{' '}
        {s.user.objective &&
          (s.user.objectiveMet ? 'Objetivo da direção cumprido.' : 'Objetivo da direção falhado.')}
      </p>
      {s.topScorers[0] && (
        <p className="muted small">
          Melhor marcador: {s.topScorers[0].name} ({s.topScorers[0].clubName}), {s.topScorers[0].goals} golos
        </p>
      )}
    </div>
  );
}

function LastResults({ game }: { game: GameState }) {
  const mine = useMemo(
    () =>
      userCalendar(game)
        .filter((x) => x.result)
        .reverse()
        .slice(0, 5),
    [game],
  );
  if (mine.length === 0) return null;
  return (
    <>
      <h2>Últimos resultados</h2>
      <ul className="list">
        {mine.map(({ setup, result, label }) => {
          const f = setup.fixture;
          const r = result!;
          const home = f.homeClubId === game.userClubId;
          const gf = home ? r.homeGoals : r.awayGoals;
          const ga = home ? r.awayGoals : r.homeGoals;
          const pens = r.penalties ? (home ? r.penalties.home > r.penalties.away : r.penalties.away > r.penalties.home) : null;
          const res = gf > ga || pens === true ? 'V' : gf < ga || pens === false ? 'D' : 'E';
          const opp = game.clubs[home ? f.awayClubId : f.homeClubId];
          return (
            <li key={f.id} className="row static">
              <span className={`result-badge f-${res}`}>{res}</span>
              {opp && <Emblem club={opp} size={28} />}
              <span className="row-main">
                <span className="row-title">
                  {home ? 'vs' : '@'} {opp?.shortName}
                </span>
                <span className="muted small ellipsis">{label}</span>
              </span>
              <strong>
                {r.homeGoals} – {r.awayGoals}
                {r.penalties && (
                  <span className="muted small">
                    {' '}
                    (g.p. {r.penalties.home}-{r.penalties.away})
                  </span>
                )}
                {r.extraTime && !r.penalties && <span className="muted small"> (a.p.)</span>}
              </strong>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function Fixture({ game, home, away, score }: { game: GameState; home: string; away: string; score?: [number, number] }) {
  return (
    <div className="fixture">
      <TeamSide club={game.clubs[home]} />
      <span className="score">{score ? `${score[0]} – ${score[1]}` : 'vs'}</span>
      <TeamSide club={game.clubs[away]} />
    </div>
  );
}

function TeamSide({ club }: { club?: Club }) {
  if (!club) return <span className="team">?</span>;
  return (
    <span className="team">
      <Emblem club={club} size={44} />
      <span className="small">{club.shortName}</span>
    </span>
  );
}
