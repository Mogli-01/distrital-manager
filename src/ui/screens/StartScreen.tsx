import { useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { ErrorBanner } from '../components/common';

export function StartScreen() {
  const go = useNavStore((s) => s.go);
  const setTab = useNavStore((s) => s.setTab);
  const slots = useGameStore((s) => s.slots);
  const refreshSlots = useGameStore((s) => s.refreshSlots);
  const continueLatest = useGameStore((s) => s.continueLatest);
  const busy = useGameStore((s) => s.busy);

  useEffect(() => {
    void refreshSlots();
  }, [refreshSlots]);

  const saves = Object.values(slots ?? {}).filter((m) => !!m);
  const latest = [...saves].sort((a, b) => b!.savedAt.localeCompare(a!.savedAt))[0];

  return (
    <main className="screen start">
      <div className="logo">
        <span className="logo-ball" aria-hidden>
          ⚽
        </span>
        <h1>Distrital Manager</h1>
        <p className="muted">Do distrital à Liga</p>
      </div>

      <ErrorBanner />

      <nav className="menu">
        {slots === null && <p className="muted small center">A procurar gravações…</p>}
        {latest && (
          <button
            className="btn primary big"
            disabled={busy}
            onClick={() => {
              void continueLatest().then(() => {
                if (useGameStore.getState().game) {
                  setTab('home');
                  go('game');
                }
              });
            }}
          >
            Continuar
            <span className="small">
              {latest.clubName} · {latest.season} · jornada {latest.round}
            </span>
          </button>
        )}
        <button className={latest ? 'btn big' : 'btn primary big'} onClick={() => go('newGame')}>
          Novo jogo
        </button>
        <button className="btn big" onClick={() => go('load')}>
          Carregar
        </button>
        <button className="btn big" onClick={() => go('editor')}>
          Editor
        </button>
        <button className="btn big" onClick={() => go('settings')}>
          Definições
        </button>
        <button className="btn big" onClick={() => go('about')}>
          Sobre
        </button>
      </nav>

      <footer className="footnote muted small">
        Projeto amador e gratuito, sem afiliação a clubes, ligas ou à FPF.
      </footer>
    </main>
  );
}
