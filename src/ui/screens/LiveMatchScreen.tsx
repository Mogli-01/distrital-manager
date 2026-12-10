// Jogo ao vivo: o motor avança minuto a minuto (stepMatch) e o jogador pode
// pausar para fazer substituições ou mudar a tática.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createMatch,
  currentClock,
  displayName,
  finishMatch,
  liveTeam,
  MAX_SUBS,
  stepMatch,
  type MatchState,
} from '../../engine/match/engine';
import { PITCH_LABELS, strictnessLabel, WEATHER_LABELS } from '../../engine/match/context';
import { shotMap } from '../../engine/match/pitch';
import type { Intervention, MatchEvent, MatchOutput, Side, Tactic, TeamStats } from '../../engine/match/types';
import { buildMatchInput, matchContext } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { useSettingsStore, type MatchSpeed } from '../../store/useSettingsStore';
import { Bar, Segmented } from '../components/common';
import { Emblem } from '../components/Emblem';
import { TacticOptions } from '../components/TacticOptions';

/** Milissegundos por minuto de jogo a 1x (90 minutos ≈ 1 minuto e meio). */
const MS_PER_MINUTE = 1000;
const MAX_FEED = 80;

const ICONS: Partial<Record<MatchEvent['type'], string>> = {
  goal: '⚽',
  yellow: '🟨',
  red: '🟥',
  injury: '✚',
  substitution: '⇄',
  penalty: '◎',
  penaltyMiss: '✕',
  save: '🧤',
  tactic: '▦',
  halftime: '⏸',
  fulltime: '🏁',
  kickoff: '▶',
  extraTime: '⏱',
  shootout: '◎',
};

/** Últimos eventos, do mais recente para o mais antigo, com o índice como chave estável. */
const feedOf = (m: MatchState) =>
  m.events
    .map((e, i) => ({ e, i }))
    .slice(-MAX_FEED)
    .reverse();

const clockText = (minute: number, extra: number) => `${minute}${extra ? `+${extra}` : ''}'`;

export function LiveMatchScreen() {
  const game = useGameStore((s) => s.game)!;
  const setup = useGameStore((s) => s.live)!;
  const finishLive = useGameStore((s) => s.finishLive);
  const setTab = useNavStore((s) => s.setTab);
  const { matchSpeed, assistantSubs, update: updateSettings } = useSettingsStore();

  const side: Side = setup.fixture.homeClubId === game.userClubId ? 'home' : 'away';
  const matchRef = useRef<MatchState | null>(null);
  if (!matchRef.current) {
    const input = buildMatchInput(game, setup);
    input[side].autoSubs = assistantSubs;
    matchRef.current = createMatch(input, setup.seed);
  }
  const match = matchRef.current;
  const context = useMemo(() => matchContext(game, setup), [game, setup]);

  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<MatchSpeed>(matchSpeed);
  const [output, setOutput] = useState<MatchOutput | null>(null);
  const [panel, setPanel] = useState<'subs' | 'tactic'>('subs');
  const [pending, setPending] = useState<Intervention[]>([]);
  const pendingRef = useRef<Intervention[]>([]);
  pendingRef.current = pending;
  const [, force] = useState(0);

  const step = useCallback(() => {
    if (match.finished) return;
    let events: MatchEvent[];
    try {
      events = stepMatch(match, pendingRef.current);
    } catch {
      events = stepMatch(match);
    }
    if (pendingRef.current.length) setPending([]);
    const userHurt = events.some((e) => e.type === 'injury' && e.side === side) && !assistantSubs;
    if (events.some((e) => e.type === 'halftime' || e.type === 'extraTime') || userHurt) setPlaying(false);
    if (match.finished) {
      setPlaying(false);
      setOutput(finishMatch(match));
    }
    force((n) => n + 1);
  }, [match, side, assistantSubs]);

  useEffect(() => {
    if (!playing || output) return;
    const id = setInterval(step, MS_PER_MINUTE / speed);
    return () => clearInterval(id);
  }, [playing, speed, step, output]);

  const skipToEnd = () => {
    let first = true;
    while (!match.finished) {
      try {
        stepMatch(match, first ? pendingRef.current : []);
      } catch {
        stepMatch(match);
      }
      first = false;
    }
    setPending([]);
    setPlaying(false);
    setOutput(finishMatch(match));
  };

  const home = liveTeam(match, 'home');
  const away = liveTeam(match, 'away');
  const clock = match.finished ? 'Final' : match.step === 0 ? "0'" : (() => {
    const c = currentClock(match);
    return clockText(c.minute, c.extra);
  })();
  const homeClub = game.clubs[setup.fixture.homeClubId]!;
  const awayClub = game.clubs[setup.fixture.awayClubId]!;

  return (
    <main className="screen live">
      <div className="live-top">
        <div className="scoreboard" role="status" aria-live="polite">
          <span className="sb-team">
            <Emblem club={homeClub} size={36} />
            <span className="small ellipsis">{homeClub.shortName}</span>
          </span>
          <span className="sb-score">
            <strong>
              {home.goals} – {away.goals}
            </strong>
            {match.shootout && (
              <span className="small">
                g.p. {match.shootout.home}-{match.shootout.away}
              </span>
            )}
            <span className={`sb-clock ${playing ? 'running' : ''}`}>{clock}</span>
          </span>
          <span className="sb-team">
            <Emblem club={awayClub} size={36} />
            <span className="small ellipsis">{awayClub.shortName}</span>
          </span>
        </div>

        {match.step === 0 || !playing ? (
          <p className="muted small center">
            {context.tension === 2 ? 'Dérbi · ' : context.tension === 1 ? 'Jogo grande · ' : ''}
            {WEATHER_LABELS[context.weather]} · {PITCH_LABELS[context.pitch]} · {context.attendance.toLocaleString('pt-PT')} pessoas
            <br />
            Árbitro: {context.referee} ({strictnessLabel(context.strictness)})
          </p>
        ) : null}
        {!output && (
          <div className="live-controls">
            <button className="btn primary" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pausa' : 'Continuar'}>
              {playing ? '❚❚ Pausa' : '▶ Jogar'}
            </button>
            <Segmented<MatchSpeed>
              label="Velocidade"
              value={speed}
              options={[
                { value: 1, label: '1x' },
                { value: 2, label: '2x' },
                { value: 4, label: '4x' },
              ]}
              onChange={(v) => {
                setSpeed(v);
                updateSettings({ matchSpeed: v });
              }}
            />
            <button className="btn" onClick={skipToEnd}>
              ⏭ Fim
            </button>
          </div>
        )}
      </div>

      {!playing && !output && (
        <PausePanel
          match={match}
          side={side}
          panel={panel}
          setPanel={setPanel}
          pending={pending}
          setPending={setPending}
        />
      )}

      {output && (
        <MatchReport
          output={output}
          match={match}
          homeName={homeClub.shortName}
          awayName={awayClub.shortName}
          userSide={side}
          onContinue={() => {
            void finishLive(output);
            setTab('home');
          }}
        />
      )}

      <h2>Relato</h2>
      <ul className="feed">
        {feedOf(match).map(({ e, i }) => (
          <li key={i} className={`ev ev-${e.type} ${e.side === side ? 'mine' : e.side ? 'theirs' : ''}`}>
            <span className="ev-min">{clockText(e.minute, e.extra)}</span>
            <span className="ev-icon" aria-hidden>
              {ICONS[e.type] ?? '·'}
            </span>
            <span className="ev-text">{e.text}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}

// ---------------------------------------------------------------- pausa

function PausePanel({
  match,
  side,
  panel,
  setPanel,
  pending,
  setPending,
}: {
  match: MatchState;
  side: Side;
  panel: 'subs' | 'tactic';
  setPanel: (p: 'subs' | 'tactic') => void;
  pending: Intervention[];
  setPending: (p: Intervention[]) => void;
}) {
  const team = liveTeam(match, side);
  const [outId, setOutId] = useState<string | null>(null);
  const pendingSubs = pending.filter((p): p is Extract<Intervention, { type: 'substitution' }> => p.type === 'substitution');
  const pendingTactic = pending.find((p): p is Extract<Intervention, { type: 'tactic' }> => p.type === 'tactic');
  const subsLeft = MAX_SUBS - team.subsUsed - pendingSubs.length;
  const involved = new Set(pendingSubs.flatMap((s) => [s.outId, s.inId]));
  const tactic: Tactic = pendingTactic?.tactic ?? team.tactic;

  const addSub = (inId: string) => {
    if (!outId || subsLeft <= 0) return;
    setPending([...pending, { type: 'substitution', side, outId, inId }]);
    setOutId(null);
  };

  return (
    <div className="card pause-panel">
      <Segmented
        label="Durante a pausa"
        value={panel}
        options={[
          { value: 'subs', label: `Substituições (${subsLeft})` },
          { value: 'tactic', label: 'Tática' },
        ]}
        onChange={setPanel}
      />

      {panel === 'subs' ? (
        <>
          {pendingSubs.length > 0 && (
            <ul className="pending">
              {pendingSubs.map((s, i) => (
                <li key={i}>
                  ⇄ sai {name(match, s.outId)}, entra {name(match, s.inId)}
                  <button
                    className="btn ghost"
                    aria-label="Cancelar substituição"
                    onClick={() => setPending(pending.filter((p) => p !== s))}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          {subsLeft <= 0 ? (
            <p className="muted small">Já não há substituições disponíveis.</p>
          ) : (
            <p className="hint active">{outId ? `Quem entra para o lugar de ${name(match, outId)}?` : 'Quem sai?'}</p>
          )}
          {!outId ? (
            <ul className="list compact">
              {team.hurt
                .filter((h) => !involved.has(h.player.id))
                .map((h) => (
                  <li key={h.player.id}>
                    <button className="row" disabled={subsLeft <= 0} onClick={() => setOutId(h.player.id)}>
                      <span className="shirt small">{h.slot}</span>
                      <span className="row-main">
                        <span className="row-title">✚ {displayName(h.player)}</span>
                        <span className="muted small">Lesionado: a equipa está com menos um</span>
                      </span>
                    </button>
                  </li>
                ))}
              {team.onPitch.map((op) => (
                <li key={op.player.id}>
                  <button
                    className="row"
                    disabled={subsLeft <= 0 || involved.has(op.player.id)}
                    onClick={() => setOutId(op.player.id)}
                  >
                    <span className="shirt small">{op.slot}</span>
                    <span className="row-main">
                      <span className="row-title">
                        {displayName(op.player)} {op.yellows > 0 && '🟨'}
                      </span>
                      <span className="muted small meter">
                        <Bar value={op.fitness} max={100} tone="auto" /> {Math.round(op.fitness)}%
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="list compact">
              {team.bench
                .filter((p) => !involved.has(p.id))
                .map((p) => (
                  <li key={p.id}>
                    <button className="row" onClick={() => addSub(p.id)}>
                      <span className="shirt small">{p.position}</span>
                      <span className="row-main">
                        <span className="row-title">{displayName(p)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              <li>
                <button className="btn ghost wide" onClick={() => setOutId(null)}>
                  Cancelar
                </button>
              </li>
            </ul>
          )}
        </>
      ) : (
        <TacticOptions
          tactic={tactic}
          onChange={(t) => setPending([...pending.filter((p) => p.type !== 'tactic'), { type: 'tactic', side, tactic: t }])}
        />
      )}
      {pending.length > 0 && <p className="muted small">As alterações entram quando o jogo recomeçar.</p>}
    </div>
  );
}

const name = (match: MatchState, id: string) => {
  const p = match.players.get(id);
  return p ? displayName(p) : '?';
};

// ---------------------------------------------------------------- fim

const pct = (part: number, total: number) => (total > 0 ? `${Math.round((100 * part) / total)}%` : '—');

const STAT_ROWS: { label: string; value: (t: TeamStats) => string | number }[] = [
  { label: 'Posse de bola', value: (t) => `${t.possession}%` },
  { label: 'Golos esperados (xG)', value: (t) => t.xg.toFixed(2).replace('.', ',') },
  { label: 'Remates', value: (t) => t.shots },
  { label: 'Remates à baliza', value: (t) => t.shotsOnTarget },
  { label: 'Passes certos', value: (t) => pct(t.passesCompleted, t.passes) },
  { label: 'Duelos ganhos', value: (t) => t.duelsWon },
  { label: 'Cantos', value: (t) => t.corners },
  { label: 'Faltas', value: (t) => t.fouls },
  { label: 'Amarelos', value: (t) => t.yellows },
  { label: 'Vermelhos', value: (t) => t.reds },
];

/** Remates por zona: cada equipa ataca para a direita. */
function ShotMap({ output, side, name }: { output: MatchOutput; side: Side; name: string }) {
  const map = shotMap(output.shots, side);
  return (
    <div>
      <p className="muted small">{name} →</p>
      <div className="shot-map" role="img" aria-label={`Remates do ${name} por zona`}>
        {map.flatMap((row, r) =>
          row.map((c, i) => (
            <span key={`${r}-${i}`} className={c.goals ? 'goal' : c.shots ? 'shot' : ''}>
              {c.shots || ''}
              {c.goals ? ` (${c.goals}⚽)` : ''}
            </span>
          )),
        )}
      </div>
    </div>
  );
}

function MatchReport({
  output,
  match,
  homeName,
  awayName,
  userSide,
  onContinue,
}: {
  output: MatchOutput;
  match: MatchState;
  homeName: string;
  awayName: string;
  userSide: Side;
  onContinue: () => void;
}) {
  const ratings = useMemo(() => {
    const bySide: Record<Side, { id: string; rating: number }[]> = { home: [], away: [] };
    for (const [id, side] of match.appeared) bySide[side].push({ id, rating: output.ratings[id] ?? 6 });
    for (const s of ['home', 'away'] as const) bySide[s].sort((a, b) => b.rating - a.rating);
    return bySide;
  }, [match, output]);
  const motm = [...ratings.home, ...ratings.away].sort((a, b) => b.rating - a.rating)[0];

  return (
    <div className="card report">
      <button className="btn primary big-continue" onClick={onContinue}>
        Continuar
      </button>
      {motm && (
        <p className="center">
          Melhor em campo: <strong>{name(match, motm.id)}</strong> ({motm.rating.toFixed(1)})
        </p>
      )}
      <table className="table stats-table">
        <thead>
          <tr>
            <th>{homeName}</th>
            <th />
            <th>{awayName}</th>
          </tr>
        </thead>
        <tbody>
          {STAT_ROWS.map((r) => (
            <tr key={r.label}>
              <td>
                {r.value(output.stats.home)}
              </td>
              <td className="muted small">{r.label}</td>
              <td>
                {r.value(output.stats.away)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Mapa de remates</h2>
      <div className="shot-maps">
        <ShotMap output={output} side="home" name={homeName} />
        <ShotMap output={output} side="away" name={awayName} />
      </div>
      <h2>Notas</h2>
      <div className="ratings">
        {(['home', 'away'] as const).map((s) => (
          <ul key={s} className={`ratings-col ${s === userSide ? 'mine' : ''}`}>
            <li className="muted small">{s === 'home' ? homeName : awayName}</li>
            {ratings[s].map((r) => (
              <li key={r.id}>
                <span className="ellipsis">{name(match, r.id)}</span>
                <strong className={r.rating >= 7.5 ? 'r-good' : r.rating < 6 ? 'r-bad' : ''}>{r.rating.toFixed(1)}</strong>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}
