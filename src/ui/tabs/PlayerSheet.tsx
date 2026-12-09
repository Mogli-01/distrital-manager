import { calculateOverall } from '../../data/schemas';
import { ATTRIBUTE_GROUPS } from '../../engine/constants';
import { displayName } from '../../engine/match/engine';
import { averageRating, MAX_SQUAD, moraleLabel } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { Bar, Header } from '../components/common';
import { ATTRIBUTE_GROUP_NAMES, ATTRIBUTE_NAMES, FOOT_NAMES, POSITION_NAMES } from '../labels';
import { StatusIcons } from './SquadTab';

export function PlayerSheet({ playerId }: { playerId: string }) {
  const game = useGameStore((s) => s.game)!;
  const openPlayer = useNavStore((s) => s.openPlayer);
  const promote = useGameStore((s) => s.promote);
  const release = useGameStore((s) => s.release);
  const junior = game.juniors[playerId];
  const p = game.players[playerId] ?? junior;
  if (!p) {
    return (
      <section>
        <Header title="Jogador" onBack={() => openPlayer(null)} />
        <p className="muted">Este jogador já não está no clube.</p>
      </section>
    );
  }
  const st = game.seasonStats[p.id];
  const status = game.status[p.id];
  const groups = (p.position === 'GR'
    ? (['goalkeeping', 'mental', 'physical', 'technical'] as const)
    : (['technical', 'mental', 'physical'] as const));
  const club = game.clubs[p.clubId];

  return (
    <section>
      <Header
        title={
          <>
            <span className="muted">{p.number}</span> {displayName(p)}
          </>
        }
        subtitle={`${POSITION_NAMES[p.position]} · ${club?.shortName ?? ''}${junior ? ' (juniores)' : ''}`}
        onBack={() => openPlayer(null)}
        right={
          <span className="badge big" title="Geral (estimado)">
            {calculateOverall(p)}
          </span>
        }
      />

      {status && (status.injury > 0 || status.suspension > 0) && (
        <p className="warnings">
          <StatusIcons game={game} playerId={p.id} />{' '}
          {status.injury > 0 && `Lesionado durante mais ${status.injury} jornada(s). `}
          {status.suspension > 0 && `Castigado por ${status.suspension} jogo(s).`}
        </p>
      )}

      {junior && (
        <div className="actions">
          <button
            className="btn primary"
            disabled={Object.values(game.players).filter((x) => x.clubId === game.userClubId).length >= MAX_SQUAD}
            onClick={() => void promote(p.id)}
          >
            Subir ao plantel
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              void release(p.id);
              openPlayer(null);
            }}
          >
            Dispensar
          </button>
        </div>
      )}

      <dl className="info">
        <dt>Idade</dt>
        <dd>{p.age} anos</dd>
        <dt>Nacionalidade</dt>
        <dd>{p.nationality}</dd>
        <dt>Pé</dt>
        <dd>{FOOT_NAMES[p.preferredFoot]}</dd>
        {p.secondaryPositions.length > 0 && (
          <>
            <dt>Também joga</dt>
            <dd>{p.secondaryPositions.join(', ')}</dd>
          </>
        )}
        <dt>Condição</dt>
        <dd className="meter">
          <Bar value={p.fitness} max={100} tone="auto" /> {p.fitness}%
        </dd>
        <dt>Moral</dt>
        <dd className="meter">
          <Bar value={p.morale} max={100} tone="auto" /> {moraleLabel(p.morale)}
        </dd>
        {game.progress[p.id] !== undefined && game.progress[p.id] !== 0 && (
          <>
            <dt>Última época</dt>
            <dd className={game.progress[p.id]! > 0 ? 'r-good' : 'r-bad'}>
              {game.progress[p.id]! > 0 ? '+' : ''}
              {game.progress[p.id]} no geral
            </dd>
          </>
        )}
        <dt>Potencial</dt>
        <dd>{p.potential} (estimado)</dd>
        <dt>Contrato</dt>
        <dd>
          até {new Date(p.contract.expires).getFullYear()} ·{' '}
          {p.contract.wage > 0 ? `${p.contract.wage.toLocaleString('pt-PT')} €/mês (estimado)` : 'amador'}
        </dd>
      </dl>

      <h2>Época</h2>
      <div className="stat-grid">
        <Stat label="Jogos" value={st?.apps ?? 0} />
        <Stat label="Golos" value={st?.goals ?? 0} />
        <Stat label="Assist." value={st?.assists ?? 0} />
        <Stat label="Amarelos" value={st?.yellows ?? 0} />
        <Stat label="Nota" value={averageRating(game, p.id) ?? '—'} />
      </div>

      {groups.map((g) => (
        <div key={g}>
          <h2>{ATTRIBUTE_GROUP_NAMES[g]}</h2>
          <ul className="attrs">
            {ATTRIBUTE_GROUPS[g].map((key) => (
              <li key={key}>
                <span className="attr-name">{ATTRIBUTE_NAMES[key]}</span>
                <Bar value={p.attributes[key]} max={20} tone="auto" />
                <strong className="attr-value">{p.attributes[key]}</strong>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="muted small footnote">
        Os atributos são estimativas do jogo a partir da divisão e da posição, não dados reais.
      </p>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="stat">
      <strong>{value}</strong>
      <span className="muted small">{label}</span>
    </div>
  );
}
