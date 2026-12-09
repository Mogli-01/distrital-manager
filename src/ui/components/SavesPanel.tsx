import { useEffect, useRef } from 'react';
import { SLOTS } from '../../store/saveSlots';
import { useGameStore } from '../../store/useGameStore';

const when = (iso: string) =>
  new Date(iso).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Ecrã inicial: as 3 gravações, importar ficheiro e nome do treinador. */
export function SavesPanel() {
  const slots = useGameStore((s) => s.slots);
  const refreshSlots = useGameStore((s) => s.refreshSlots);
  const load = useGameStore((s) => s.load);
  const removeSlot = useGameStore((s) => s.removeSlot);
  const importFile = useGameStore((s) => s.importFile);
  const freeSlot = useGameStore((s) => s.freeSlot);
  const managerDraft = useGameStore((s) => s.managerDraft);
  const setManagerDraft = useGameStore((s) => s.setManagerDraft);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refreshSlots();
  }, [refreshSlots]);

  const free = slots ? freeSlot() : null;

  return (
    <section>
      <h2>Gravações</h2>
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
                    onClick={() => {
                      if (confirm(`Apagar a gravação ${slot} (${meta.clubName})? Não dá para desfazer.`)) void removeSlot(slot);
                    }}
                    aria-label={`Apagar gravação ${slot}`}
                  >
                    ✕
                  </button>
                  <button className="btn primary" onClick={() => void load(slot)}>
                    Continuar
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <div className="actions">
        <button className="btn" disabled={free === null} onClick={() => fileInput.current?.click()}>
          Importar .json
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file && free !== null) void importFile(file, free);
          }}
        />
      </div>

      <h2>Novo jogo</h2>
      {free === null && slots && <p className="warnings">As 3 gravações estão ocupadas. Apaga uma para começar um jogo novo.</p>}
      <label className="field">
        <span className="muted small">Nome do treinador</span>
        <input
          value={managerDraft}
          maxLength={30}
          placeholder="Treinador"
          onChange={(e) => setManagerDraft(e.target.value)}
        />
      </label>
      <p className="muted small" style={{ margin: '8px 4px' }}>
        Escolhe o clube que vais treinar:
      </p>
    </section>
  );
}

export function ErrorBanner() {
  const error = useGameStore((s) => s.error);
  const clearError = useGameStore((s) => s.clearError);
  if (!error) return null;
  return (
    <div className="warnings error" role="alert">
      <span>{error}</span>
      <button className="btn ghost" onClick={clearError} aria-label="Fechar aviso">
        ✕
      </button>
    </div>
  );
}
