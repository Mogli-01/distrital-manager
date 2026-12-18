import { useMemo, useState } from 'react';
import { calculateOverall, type Player } from '../../data/schemas';
import { POSITIONS } from '../../engine/constants';
import { displayName } from '../../engine/match/engine';
import {
  clubPlayers,
  describeTraining,
  FOCUS_LABELS,
  fold,
  isAvailable,
  INTENSITY_LABELS,
  JUNIOR_MAX_AGE,
  MAX_GRADUATES,
  MAX_SQUAD,
  teamSheet,
  type GameState,
  type TrainingFocus,
  type TrainingIntensity,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { Bar, EmptyState, SearchInput, Segmented } from '../components/common';
import { GROUP_NAMES, GROUP_OF, type PositionGroup } from '../labels';

const GROUPS: PositionGroup[] = ['gk', 'def', 'mid', 'att'];

type View = 'squad' | 'juniors' | 'training';

export function SquadTab() {
  const game = useGameStore((s) => s.game)!;
  const [view, setView] = useState<View>('squad');
  const juniors = Object.keys(game.juniors).length;
  return (
    <section>
      <Segmented
        value={view}
        label="Vista do plantel"
        onChange={setView}
        options={[
          { value: 'squad', label: 'Plantel' },
          { value: 'juniors', label: `Juniores (${juniors})` },
          { value: 'training', label: 'Treino' },
        ]}
      />
      {view === 'squad' && <SquadList />}
      {view === 'juniors' && <Juniors />}
      {view === 'training' && <TrainingPanel />}
    </section>
  );
}

const FOCI: TrainingFocus[] = ['physical', 'technical', 'tactical', 'rest'];
const INTENSITIES: TrainingIntensity[] = ['low', 'normal', 'high'];

const FOCUS_HELP: Record<TrainingFocus, string> = {
  physical: 'Velocidade, resistência e força. Atrasa a quebra física dos veteranos.',
  technical: 'Passe, remate, drible, cabeceamento, desarme e cruzamento.',
  tactical: 'Decisões, posicionamento, trabalho de equipa e compostura.',
  rest: 'Treinos leves: o plantel recupera a condição física.',
};

function TrainingPanel() {
  const game = useGameStore((s) => s.game)!;
  const setTraining = useGameStore((s) => s.setTraining);
  const t = game.training;
  const squad = clubPlayers(game, game.userClubId);
  const avgFitness = squad.length ? Math.round(squad.reduce((s, p) => s + p.fitness, 0) / squad.length) : 0;
  return (
    <div>
      <h2>Foco da semana</h2>
      <Segmented
        value={t.focus}
        label="Foco do treino"
        onChange={(focus) => void setTraining({ ...t, focus })}
        options={FOCI.map((f) => ({ value: f, label: FOCUS_LABELS[f] }))}
      />
      <p className="muted small">{FOCUS_HELP[t.focus]}</p>
      {t.focus !== 'rest' && (
        <>
          <h2>Intensidade</h2>
          <Segmented
            value={t.intensity}
            label="Intensidade do treino"
            onChange={(intensity) => void setTraining({ ...t, intensity })}
            options={INTENSITIES.map((i) => ({ value: i, label: INTENSITY_LABELS[i] }))}
          />
        </>
      )}
      <div className="card">
        <p>{describeTraining(t)}</p>
        <p className="muted small">
          Condição média do plantel: {avgFitness}%. O treino conta para a evolução dos jovens (até 23 anos), que é
          feita no fim da época.
        </p>
      </div>
    </div>
  );
}

function Juniors() {
  const game = useGameStore((s) => s.game)!;
  const openPlayer = useNavStore((s) => s.openPlayer);
  const promote = useGameStore((s) => s.promote);
  const juniors = Object.values(game.juniors).sort((a, b) => b.potential - a.potential || a.name.localeCompare(b.name, 'pt'));
  const full = clubPlayers(game, game.userClubId).length >= MAX_SQUAD;
  return (
    <div>
      <p className="muted small">
        O símbolo ≈ indica uma idade estimada. Todos os anos chegam mais 3 a 6 jovens. Ficam nos juniores até aos {JUNIOR_MAX_AGE} anos; depois sobem
        ao plantel os {MAX_GRADUATES} mais promissores (se houver lugar) e os outros saem. {full && `O plantel está cheio (${MAX_SQUAD}).`}
      </p>
      {juniors.length === 0 ? (
        <EmptyState icon="🌱" title="Não há juniores">
          Chegam mais jovens da formação no fim da época. Até lá, o treino ajuda os jovens do plantel a crescer.
        </EmptyState>
      ) : (
        <ul className="list">
          {juniors.map((p) => (
            <li key={p.id} className="with-action">
              <button className="row player-row" onClick={() => openPlayer(p.id)}>
                <span className="shirt">{p.number}</span>
                <span className="row-main">
                  <span className="row-title">{displayName(p)}</span>
                  <span className="muted small meters">
                    <span>{p.position}</span>
                    <span>{p.ageEstimated && '≈'}{p.age}a</span>
                    <span>potencial {potentialLabel(p.potential - calculateOverall(p))}</span>
                  </span>
                </span>
                <span className="badge" title="Geral (estimado)">
                  {calculateOverall(p)}
                </span>
              </button>
              <button className="btn secondary" disabled={full} onClick={() => void promote(p.id)}>
                Subir
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** O potencial é uma estimativa do adjunto, não um número exato. */
function potentialLabel(gap: number): string {
  if (gap >= 15) return '★★★';
  if (gap >= 8) return '★★';
  return '★';
}

function SquadList() {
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
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<PositionGroup | 'all'>('all');
  const [filter, setFilter] = useState<'all' | 'lineup' | 'out' | 'contract'>('all');
  const year = game.season.year + 1;
  const matches = (p: Player) => {
    if (query && !fold(displayName(p)).includes(fold(query).trim())) return false;
    if (filter === 'lineup') return role.has(p.id);
    if (filter === 'out') return !isAvailable(game, p.id);
    if (filter === 'contract') return new Date(p.contract.expires).getFullYear() <= year;
    return true;
  };
  const shown = groups
    .filter(({ g }) => group === 'all' || g === group)
    .map(({ g, players }) => ({ g, players: players.filter(matches) }))
    .filter(({ players }) => players.length > 0);

  return (
    <div>
      <p className="muted small legend-line">
        {total} jogadores · <span className="role T">T</span> titular · <span className="role S">S</span> suplente ·
        geral estimado
      </p>
      <SearchInput value={query} onChange={setQuery} label="Procurar jogador" />
      <div className="filters">
        <select className="select" value={group} onChange={(e) => setGroup(e.target.value as PositionGroup | 'all')} aria-label="Posição">
          <option value="all">Todas as posições</option>
          {GROUPS.map((g) => (
            <option key={g} value={g}>
              {GROUP_NAMES[g]}
            </option>
          ))}
        </select>
        <select className="select" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Mostrar">
          <option value="all">Todos</option>
          <option value="lineup">Convocados</option>
          <option value="out">Lesionados e castigados</option>
          <option value="contract">Contrato a acabar</option>
        </select>
      </div>
      {shown.length === 0 && (
        <EmptyState
          icon="🔍"
          title="Nenhum jogador encontrado"
          action={{
            label: 'Limpar filtros',
            onClick: () => {
              setQuery('');
              setGroup('all');
              setFilter('all');
            },
          }}
        >
          {filter === 'out' ? 'Boas notícias: não tens ninguém lesionado nem castigado.' : 'Experimenta outro nome ou menos filtros.'}
        </EmptyState>
      )}
      {shown.map(({ g, players }) => (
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
    </div>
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
          <span>{player.ageEstimated && '≈'}{player.age}a</span>
          <span className="meter" title={`Condição ${player.fitness}%`}>
            cond. <Bar value={player.fitness} max={100} tone="auto" />
          </span>
          <span title="Moral">{moraleIcon(player.morale)} moral</span>
        </span>
      </span>
      <span className="badge" title="Geral (estimado)">
        {calculateOverall(player)}
      </span>
    </button>
  );
}

function moraleIcon(m: number): string {
  if (m >= 75) return '😀';
  if (m >= 55) return '🙂';
  if (m >= 40) return '😐';
  return '☹️';
}
