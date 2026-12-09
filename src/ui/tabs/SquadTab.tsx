import { useMemo } from 'react';
import { calculateOverall, type Player } from '../../data/schemas';
import { POSITIONS } from '../../engine/constants';
import { displayName } from '../../engine/match/engine';
import { clubPlayers, teamSheet, type GameState } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { Bar } from '../components/common';
import { GROUP_NAMES, GROUP_OF, type PositionGroup } from '../labels';

const GROUPS: PositionGroup[] = ['gk', 'def', 'mid', 'att'];

export function SquadTab() {
  const game = useGameStore((s) => s.game)!;
  const openPlayer = useNavStore((s) => s.openPlayer);

  const { groups, role } = useMemo(() => {
    const players = clubPlayers(game, game.userClubId).sort(
      (a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || calculateOverall(b) - calculateOverall(a),
    );
    const sheet = teamSheet(game, game.userClubId);
    const role = new Map<string, 'T' | 'S'>();
    sheet.lineup.forEach((l) => role.set(l.player.id, 'T'));
    sheet.bench.forEach((p) => role.set(p.id, 'S'));
    const groups = GROUPS.map((g) => ({ g, players: players.filter((p) => GROUP_OF[p.position] === g) }));
    return { groups, role };
  }, [game]);

  const total = groups.reduce((s, g) => s + g.players.length, 0);

  return (
    <section>
      <p className="muted small legend-line">
        {total} jogadores · <span className="role T">T</span> titular · <span className="role S">S</span> suplente ·
        geral estimado
      </p>
      {groups.map(({ g, players }) => (
        <div key={g}>
          <h2>
            {GROUP_NAMES[g]} ({players.length})
          </h2>
          <ul className="list">
            {players.map((p) => (
              <li key={p.id}>
                <PlayerRow game={game} player={p} role={role.get(p.id)} onClick={() => openPlayer(p.id)} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export function StatusIcons({ game, playerId }: { game: GameState; playerId: string }) {
  const s = game.status[playerId];
  if (!s) return null;
  return (
    <>
      {s.injury > 0 && (
        <span className="status inj" title={`Lesionado: ${s.injury} jornada(s)`}>
          ✚{s.injury}
        </span>
      )}
      {s.suspension > 0 && (
        <span className="status ban" title={`Castigado: ${s.suspension} jogo(s)`}>
          ▮{s.suspension}
        </span>
      )}
    </>
  );
}

function PlayerRow({ game, player, role, onClick }: { game: GameState; player: Player; role?: 'T' | 'S'; onClick: () => void }) {
  return (
    <button className="row player-row" onClick={onClick}>
      <span className="shirt">{player.number}</span>
      <span className="row-main">
        <span className="row-title">
          {role && <span className={`role ${role}`}>{role}</span>} {displayName(player)} <StatusIcons game={game} playerId={player.id} />
        </span>
        <span className="muted small meters">
          <span>{player.position}</span>
          <span>{player.age}a</span>
          <span className="meter" title={`Condição ${player.fitness}%`}>
            cond. <Bar value={player.fitness} max={100} tone="auto" />
          </span>
          <span title="Moral">moral {player.morale}</span>
        </span>
      </span>
      <span className="badge" title="Geral (estimado)">
        {calculateOverall(player)}
      </span>
    </button>
  );
}
