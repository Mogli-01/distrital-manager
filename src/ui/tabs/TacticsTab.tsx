import { useMemo, useState } from 'react';
import { calculateOverall, type Player } from '../../data/schemas';
import { POSITIONS, type Position } from '../../engine/constants';
import { displayName } from '../../engine/match/engine';
import { familiarity } from '../../engine/match/lineup';
import { DEFAULT_TACTIC } from '../../engine/match/tactics';
import type { Formation } from '../../engine/match/types';
import {
  BENCH_SIZE,
  clubPlayers,
  isAvailable,
  removeFromBench,
  swapInLineup,
  teamSheet,
  type LineupRef,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { TacticOptions } from '../components/TacticOptions';
import { StatusIcons } from './SquadTab';

/** Posição de cada lugar no campo (x, y em %; y = 0 é a baliza adversária). */
const BACK4: [number, number][] = [[50, 91], [13, 71], [37, 76], [63, 76], [87, 71]];
const COORDS: Record<Formation, [number, number][]> = {
  '4-4-2': [...BACK4, [13, 45], [37, 50], [63, 50], [87, 45], [37, 17], [63, 17]],
  '4-3-3': [...BACK4, [27, 49], [50, 57], [73, 49], [15, 22], [50, 15], [85, 22]],
  '4-2-3-1': [...BACK4, [36, 57], [64, 57], [15, 34], [50, 36], [85, 34], [50, 13]],
  '3-5-2': [[50, 91], [25, 75], [50, 78], [75, 75], [10, 46], [31, 47], [50, 58], [69, 47], [90, 46], [37, 17], [63, 17]],
  '5-3-2': [[50, 91], [9, 65], [29, 75], [50, 78], [71, 75], [91, 65], [27, 47], [50, 55], [73, 47], [37, 17], [63, 17]],
};

const sameRef = (a: LineupRef | null, b: LineupRef) =>
  !!a &&
  a.kind === b.kind &&
  (a.kind === 'reserve' ? a.playerId === (b as { playerId: string }).playerId : a.index === (b as { index: number }).index);

const surname = (p: Player) => {
  const n = displayName(p).split(' ');
  return n.length > 1 ? n[n.length - 1]! : n[0]!;
};

export function TacticsTab() {
  const game = useGameStore((s) => s.game)!;
  const setUserLineup = useGameStore((s) => s.setUserLineup);
  const setUserTactic = useGameStore((s) => s.setUserTactic);
  const [selected, setSelected] = useState<LineupRef | null>(null);

  const tactic = game.tactics[game.userClubId] ?? DEFAULT_TACTIC;
  const sheet = useMemo(() => teamSheet(game, game.userClubId), [game]);
  const reserves = useMemo(() => {
    const used = new Set([...sheet.lineup.map((l) => l.player.id), ...sheet.bench.map((p) => p.id)]);
    return clubPlayers(game, game.userClubId)
      .filter((p) => !used.has(p.id))
      .sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || calculateOverall(b) - calculateOverall(a));
  }, [game, sheet]);

  const tap = (ref: LineupRef) => {
    if (sameRef(selected, ref)) return setSelected(null);
    if (!selected) return setSelected(ref);
    void setUserLineup(swapInLineup(game, selected, ref));
    setSelected(null);
  };

  const selectedPlayer = (() => {
    if (!selected) return null;
    if (selected.kind === 'slot') return sheet.lineup[selected.index]?.player ?? null;
    if (selected.kind === 'bench') return sheet.bench[selected.index] ?? null;
    return game.players[selected.playerId] ?? null;
  })();

  return (
    <section>
      <p className={`hint ${selected ? 'active' : ''}`}>
        {selectedPlayer
          ? `${displayName(selectedPlayer)} selecionado: toca noutro jogador ou lugar para trocar.`
          : 'Toca num jogador e depois noutro para os trocar.'}
      </p>

      <div className="pitch" role="group" aria-label="Onze inicial">
        <div className="pitch-lines" aria-hidden />
        {sheet.lineup.map((l, i) => {
          const [x, y] = COORDS[sheet.formation][i]!;
          const ref: LineupRef = { kind: 'slot', index: i };
          const fam = familiarity(l.player, l.slot as Position);
          return (
            <button
              key={`${i}-${l.player.id}`}
              className={`pitch-slot ${sameRef(selected, ref) ? 'selected' : ''} ${fam < 0.9 ? 'off' : fam < 1 ? 'near' : ''}`}
              style={{ left: `${x}%`, top: `${y}%` }}
              onClick={() => tap(ref)}
              aria-label={`${l.slot}: ${displayName(l.player)}`}
            >
              <span className="slot-pos">{l.slot}</span>
              <span className="slot-shirt">{l.player.number}</span>
              <span className="slot-name">{surname(l.player)}</span>
            </button>
          );
        })}
      </div>
      <p className="muted small legend">
        <span className="dot near" /> fora da posição natural · <span className="dot off" /> muito fora de posição
      </p>

      <div className="row-actions">
        <h2>
          Suplentes ({sheet.bench.length}/{BENCH_SIZE})
        </h2>
        {game.userLineup && (
          <button className="btn ghost small" onClick={() => void setUserLineup(null)}>
            Repor automático
          </button>
        )}
      </div>
      <ul className="list">
        {sheet.bench.map((p, i) => {
          const ref: LineupRef = { kind: 'bench', index: i };
          return (
            <li key={p.id} className="with-action">
              <PickRow label={`S${i + 1}`} player={p} selected={sameRef(selected, ref)} onClick={() => tap(ref)} />
              <button
                className="btn ghost"
                aria-label={`Tirar ${displayName(p)} dos suplentes`}
                onClick={() => {
                  void setUserLineup(removeFromBench(game, i));
                  setSelected(null);
                }}
              >
                ✕
              </button>
            </li>
          );
        })}
        {sheet.bench.length < BENCH_SIZE && (
          <li>
            <button
              className={`row empty-slot ${sameRef(selected, { kind: 'bench', index: sheet.bench.length }) ? 'selected' : ''}`}
              onClick={() => tap({ kind: 'bench', index: sheet.bench.length })}
            >
              + lugar livre no banco
            </button>
          </li>
        )}
      </ul>

      <h2>Fora da convocatória ({reserves.length})</h2>
      <ul className="list">
        {reserves.map((p) => {
          const ref: LineupRef = { kind: 'reserve', playerId: p.id };
          const free = isAvailable(game, p.id);
          return (
            <li key={p.id}>
              <PickRow
                label={p.position}
                player={p}
                selected={sameRef(selected, ref)}
                disabled={!free}
                onClick={() => free && tap(ref)}
              />
            </li>
          );
        })}
      </ul>

      <h2>Instruções</h2>
      <div className="card">
        <TacticOptions tactic={tactic} onChange={(t) => void setUserTactic(t)} />
      </div>
    </section>
  );

  function PickRow({ label, player, selected: sel, disabled, onClick }: { label: string; player: Player; selected: boolean; disabled?: boolean; onClick: () => void }) {
    return (
      <button className={`row pick ${sel ? 'selected' : ''}`} disabled={disabled} onClick={onClick}>
        <span className="shirt small">{label}</span>
        <span className="row-main">
          <span className="row-title">
            {displayName(player)} <StatusIcons game={game} playerId={player.id} />
          </span>
          <span className="muted small">
            {player.position} · cond. {player.fitness}%
          </span>
        </span>
        <span className="badge">{calculateOverall(player)}</span>
      </button>
    );
  }
}
