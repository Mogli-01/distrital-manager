import { useWorldStore } from '../../store/useWorldStore';
import { Emblem } from '../components/Emblem';
import { ErrorBanner, SavesPanel } from '../components/SavesPanel';

export function ClubListScreen() {
  const world = useWorldStore((s) => s.world);
  const selectClub = useWorldStore((s) => s.selectClub);
  const clubs = [...world.clubs].sort((a, b) => a.name.localeCompare(b.name, 'pt'));

  return (
    <main className="screen">
      <header className="screen-header">
        <h1>Distrital Manager</h1>
        <p className="muted">
          {world.division.name} · {world.season}
        </p>
      </header>

      <ErrorBanner />
      <SavesPanel />

      {world.warnings.length > 0 && (
        <ul className="warnings">
          {world.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <ul className="list">
        {clubs.map((club) => {
          const players = world.playersByClub[club.id] ?? [];
          const real = players.some((p) => p.origin === 'real');
          return (
            <li key={club.id}>
              <button className="row" onClick={() => selectClub(club.id)}>
                <Emblem club={club} size={40} />
                <span className="row-main">
                  <span className="row-title">{club.name}</span>
                  <span className="muted small">
                    {club.town} · {real ? 'plantel real' : 'plantel gerado'}
                  </span>
                </span>
                <span className="badge" title="Reputação">
                  {club.reputation}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <footer className="footnote muted small">
        Projeto amador e gratuito, sem afiliação a clubes, ligas ou à FPF. Estádios, capacidades,
        cores e reputações marcados como estimados. Atributos dos jogadores estimados pelo jogo.
      </footer>
    </main>
  );
}
