import { useMemo, useState } from 'react';
import { calculateOverall, type Player } from '../../data/schemas';
import { POSITIONS, type Position } from '../../engine/constants';
import { displayName } from '../../engine/match/engine';
import { familiarity } from '../../engine/match/lineup';
import { ROLES, ROLES_BY_POSITION, defaultRole } from '../../engine/match/roles';
import { DEFAULT_TACTIC, MENTALITY_LABELS } from '../../engine/match/tactics';
import type { Formation, SetPieces } from '../../engine/match/types';
import type { RoleId } from '../../engine/match/roles';
import {
  assistantLineup,
  BENCH_SIZE,
  MAX_SAVED_TACTICS,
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
  const setRole = useGameStore((s) => s.setRole);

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

      {selected?.kind === 'slot' && sheet.lineup[selected.index] && (
        <RolePicker
          slot={sheet.lineup[selected.index]!.slot}
          role={sheet.lineup[selected.index]!.role ?? defaultRole(sheet.lineup[selected.index]!.slot)}
          onPick={(role) => {
            void setRole(selected.index, role);
            setSelected(null);
          }}
        />
      )}

      <div className="pitch" role="group" aria-label="Onze inicial">
        <div className="pitch-lines" aria-hidden />
        {sheet.lineup.map((l, i) => {
          const [x, y] = COORDS[sheet.formation][i]!;
          const ref: LineupRef = { kind: 'slot', index: i };
          const fam = familiarity(l.player, l.slot as Position);
          const custom = l.role && l.role !== defaultRole(l.slot);
          return (
            <button
              key={`${i}-${l.player.id}`}
              className={`pitch-slot ${sameRef(selected, ref) ? 'selected' : ''} ${fam < 0.9 ? 'off' : fam < 1 ? 'near' : ''}`}
              style={{ left: `${x}%`, top: `${y}%` }}
              onClick={() => tap(ref)}
              aria-label={`${l.slot}${l.role ? ` (${ROLES[l.role].name})` : ''}: ${displayName(l.player)}`}
            >
              <span className="slot-pos">
                {l.slot}
                {custom && <span className="role-dot" aria-hidden />}
              </span>
              <span className="slot-shirt">{l.player.number}</span>
              <span className="slot-name">{surname(l.player)}</span>
            </button>
          );
        })}
      </div>
      <p className="muted small legend">
        <span className="dot near" /> fora da posição natural · <span className="dot off" /> muito fora de posição ·{' '}
        <span className="role-dot inline" /> função especial. Toca num lugar para mudar a função.
      </p>

      <AssistantCard />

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

      <SetPiecesCard />
      <SavedTactics />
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

function RolePicker({ slot, role, onPick }: { slot: Position; role: RoleId; onPick: (r: RoleId) => void }) {
  const options = ROLES_BY_POSITION[slot];
  if (options.length < 2) return null;
  return (
    <div className="card role-picker">
      <p className="muted small">Função no lugar {slot}</p>
      <div className="role-options">
        {options.map((r) => (
          <button key={r} className={r === role ? 'role-option active' : 'role-option'} onClick={() => onPick(r)}>
            <strong>{ROLES[r].name}</strong>
            <span className="muted small">{ROLES[r].description}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Sugestão de onze do adjunto: mostra quem mudaria e aplica com um toque. */
function AssistantCard() {
  const game = useGameStore((s) => s.game)!;
  const setUserLineup = useGameStore((s) => s.setUserLineup);
  const suggestion = useMemo(() => assistantLineup(game), [game]);
  const current = useMemo(() => teamSheet(game, game.userClubId), [game]);
  const now = new Set(current.lineup.map((l) => l.player.id));
  const wanted = suggestion.slots.filter((id): id is string => !!id);
  const ins = wanted.filter((id) => !now.has(id)).map((id) => game.players[id]!);
  const outs = current.lineup.map((l) => l.player).filter((p) => !wanted.includes(p.id));
  const tired = current.lineup.filter((l) => l.player.fitness < 70).map((l) => l.player);
  return (
    <div className="card">
      <p className="muted small">📋 Sugestão do adjunto</p>
      {ins.length === 0 ? (
        <p className="small">O adjunto concorda com o teu onze.</p>
      ) : (
        <>
          <p className="small">
            Entravam: {ins.map((p) => displayName(p)).join(', ')}. Saíam: {outs.map((p) => displayName(p)).join(', ')}.
          </p>
          <button className="btn secondary wide" onClick={() => void setUserLineup(suggestion)}>
            Usar o onze do adjunto
          </button>
        </>
      )}
      {tired.length > 0 && (
        <p className="muted small">Cansados (condição abaixo de 70%): {tired.map((p) => displayName(p)).join(', ')}.</p>
      )}
    </div>
  );
}

const SET_PIECES: { key: keyof SetPieces; label: string }[] = [
  { key: 'captain', label: 'Capitão' },
  { key: 'penalties', label: 'Penáltis' },
  { key: 'corners', label: 'Cantos' },
  { key: 'freeKicks', label: 'Livres diretos' },
];

function SetPiecesCard() {
  const game = useGameStore((s) => s.game)!;
  const setSetPieces = useGameStore((s) => s.setSetPieces);
  const players = useMemo(
    () =>
      clubPlayers(game, game.userClubId).sort(
        (a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || calculateOverall(b) - calculateOverall(a),
      ),
    [game],
  );
  return (
    <>
      <h2>Capitão e bolas paradas</h2>
      <div className="card form-grid">
        {SET_PIECES.map(({ key, label }) => (
          <label key={key} className="field-row">
            <span>{label}</span>
            <select
              className="select"
              value={game.setPieces[key] ?? ''}
              onChange={(e) => void setSetPieces({ ...game.setPieces, [key]: e.target.value || null })}
            >
              <option value="">Automático</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.position} · {displayName(p)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <p className="muted small">
          Se o escolhido não estiver em campo, a tarefa passa para o melhor jogador em campo. Um capitão com boas
          decisões e compostura ajuda um pouco a equipa.
        </p>
      </div>
    </>
  );
}

function SavedTactics() {
  const game = useGameStore((s) => s.game)!;
  const saveTactic = useGameStore((s) => s.saveTactic);
  const applySaved = useGameStore((s) => s.applySavedTactic);
  const deleteSavedTactic = useGameStore((s) => s.deleteSavedTactic);
  const tactic = game.tactics[game.userClubId] ?? DEFAULT_TACTIC;
  const autoName = `${tactic.formation} ${MENTALITY_LABELS[tactic.mentality].toLowerCase()}`;
  const slots = Array.from({ length: MAX_SAVED_TACTICS }, (_, i) => game.savedTactics[i] ?? null);
  const firstEmpty = slots.findIndex((s) => !s);
  return (
    <>
      <h2>Táticas guardadas</h2>
      <ul className="list">
        {slots.map((saved, i) =>
          saved ? (
            <li key={i} className="saved-tactic">
              <span className="row-main">
                <span className="row-title">{saved.name}</span>
                <span className="muted small">
                  {saved.tactic.formation} · {MENTALITY_LABELS[saved.tactic.mentality]}
                </span>
              </span>
              <button className="btn secondary" onClick={() => void applySaved(i)}>
                Usar
              </button>
              <button className="btn ghost" onClick={() => void saveTactic(i, autoName)} aria-label={`Substituir ${saved.name} pela tática atual`}>
                ↻
              </button>
              <button className="btn ghost" onClick={() => void deleteSavedTactic(i)} aria-label={`Apagar ${saved.name}`}>
                ✕
              </button>
            </li>
          ) : (
            i === firstEmpty && (
              <li key={i}>
                <button className="row empty-slot" onClick={() => void saveTactic(i, autoName)}>
                  + Guardar a tática atual ({autoName})
                </button>
              </li>
            )
          ),
        )}
      </ul>
      <p className="muted small">Guarda a formação, as instruções e as funções. Até {MAX_SAVED_TACTICS} táticas.</p>
    </>
  );
}
