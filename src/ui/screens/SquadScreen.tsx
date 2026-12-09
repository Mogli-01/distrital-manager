import { calculateOverall, type Club, type Player } from '../../data/schemas';
import { POSITIONS } from '../../engine/constants';
import { useGameStore } from '../../store/useGameStore';
import { useWorldStore } from '../../store/useWorldStore';
import { Emblem } from '../components/Emblem';

const ESTIMATED_LABEL = ' (estimado)';

function ClubInfo({ club }: { club: Club }) {
  const est = (field: Club['estimated'][number]) => (club.estimated.includes(field) ? ESTIMATED_LABEL : '');
  return (
    <dl className="info">
      <dt>Localidade</dt>
      <dd>{club.town}</dd>
      <dt>Estádio</dt>
      <dd>
        {club.stadium}
        {est('stadium')}
      </dd>
      <dt>Capacidade</dt>
      <dd>
        {club.capacity.toLocaleString('pt-PT')}
        {est('capacity')}
      </dd>
      <dt>Orçamento</dt>
      <dd>
        {club.budget.toLocaleString('pt-PT')} €{est('budget')}
      </dd>
    </dl>
  );
}

function PlayerRow({ player }: { player: Player }) {
  return (
    <li className="row static">
      <span className="shirt">{player.number}</span>
      <span className="row-main">
        <span className="row-title">{player.anonymized ? `Jogador ${player.number}` : player.name}</span>
        <span className="muted small">
          {player.position} · {player.age} anos · {player.nationality}
          {player.origin === 'generated' ? ' · gerado' : ''}
        </span>
      </span>
      <span className="badge" title="Geral (estimado)">
        {calculateOverall(player)}
      </span>
    </li>
  );
}

export function SquadScreen({ clubId }: { clubId: string }) {
  const world = useWorldStore((s) => s.world);
  const selectClub = useWorldStore((s) => s.selectClub);
  const startNewGame = useGameStore((s) => s.startNewGame);
  const managerDraft = useGameStore((s) => s.managerDraft);
  const free = useGameStore((s) => s.freeSlot());
  const club = world.clubs.find((c) => c.id === clubId);
  if (!club) return null;

  const start = () => {
    if (free === null) return;
    void startNewGame(club.id, managerDraft, free).then(() => selectClub(null));
  };

  const players = [...(world.playersByClub[club.id] ?? [])].sort(
    (a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || a.number - b.number,
  );

  return (
    <main className="screen">
      <header className="screen-header with-back">
        <button className="back" onClick={() => selectClub(null)} aria-label="Voltar à lista de clubes">
          ←
        </button>
        <Emblem club={club} size={48} />
        <div>
          <h1>{club.shortName}</h1>
          <p className="muted small">{club.name}</p>
        </div>
      </header>

      <ClubInfo club={club} />

      <button className="btn primary wide" disabled={free === null} onClick={start}>
        Treinar este clube
      </button>
      {free === null && <p className="muted small">As 3 gravações estão ocupadas: apaga uma no ecrã inicial.</p>}

      <h2>Plantel ({players.length})</h2>
      <ul className="list">
        {players.map((p) => (
          <PlayerRow key={p.id} player={p} />
        ))}
      </ul>

      <footer className="footnote muted small">
        Os atributos e o geral são estimativas do jogo, não dados reais.
      </footer>
    </main>
  );
}
