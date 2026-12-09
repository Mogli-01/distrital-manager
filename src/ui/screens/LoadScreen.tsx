import { useEffect, useRef } from 'react';
import { SLOTS } from '../../store/saveSlots';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { ErrorBanner, Header } from '../components/common';

const when = (iso: string) =>
  new Date(iso).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function LoadScreen() {
  const go = useNavStore((s) => s.go);
  const setTab = useNavStore((s) => s.setTab);
  const slots = useGameStore((s) => s.slots);
  const refreshSlots = useGameStore((s) => s.refreshSlots);
  const load = useGameStore((s) => s.load);
  const removeSlot = useGameStore((s) => s.removeSlot);
  const importFile = useGameStore((s) => s.importFile);
  const free = useGameStore((s) => s.freeSlot());
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refreshSlots();
  }, [refreshSlots]);

  const enterGame = () => {
    if (useGameStore.getState().game) {
      setTab('home');
      go('game');
    }
  };

  return (
    <main className="screen">
      <Header title="Carregar" subtitle="3 gravações neste browser" onBack={() => go('start')} />
      <ErrorBanner />

      <ul className="list">
        {SLOTS.map((slot) => {
          const meta = slots?.[slot];
          return (
            <li key={slot} className="row static">
              <span className="shirt">{slot}</span>
              <span className="row-main">
                {meta ? (
                  <>
                    <span className="row-title">{meta.clubName}</span>
                    <span className="muted small">
                      {meta.managerName} · {meta.season} · jornada {meta.round} · {when(meta.savedAt)}
                    </span>
                  </>
                ) : (
                  <span className="muted">Vazia</span>
                )}
              </span>
              {meta && (
                <>
                  <button
                    className="btn ghost"
                    aria-label={`Apagar gravação ${slot}`}
                    onClick={() => {
                      if (confirm(`Apagar a gravação ${slot} (${meta.clubName})? Não dá para desfazer.`)) void removeSlot(slot);
                    }}
                  >
                    ✕
                  </button>
                  <button className="btn primary" onClick={() => void load(slot).then(enterGame)}>
                    Abrir
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <h2>Ficheiro</h2>
      <button className="btn wide" disabled={free === null} onClick={() => fileInput.current?.click()}>
        Importar gravação (.json)
      </button>
      {free === null && slots && <p className="muted small">Apaga uma gravação para poder importar.</p>}
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file && free !== null) void importFile(file, free).then(enterGame);
        }}
      />
      <p className="muted small footnote">
        As gravações ficam só neste browser. Para não as perderes, exporta de vez em quando em Clube → Gravação.
      </p>
    </main>
  );
}
