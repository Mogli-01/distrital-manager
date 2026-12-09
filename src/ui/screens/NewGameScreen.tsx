import { useEffect, useMemo, useState } from 'react';
import type { Club } from '../../data/schemas';
import { OBJECTIVE_LABELS, objectiveFor } from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { useWorldStore } from '../../store/useWorldStore';
import { ErrorBanner, Header, money } from '../components/common';
import { Emblem } from '../components/Emblem';
import { VirtualList } from '../components/VirtualList';

export function NewGameScreen() {
  const world = useWorldStore((s) => s.world);
  const go = useNavStore((s) => s.go);
  const setTab = useNavStore((s) => s.setTab);
  const managerDraft = useGameStore((s) => s.managerDraft);
  const setManagerDraft = useGameStore((s) => s.setManagerDraft);
  const startNewGame = useGameStore((s) => s.startNewGame);
  const refreshSlots = useGameStore((s) => s.refreshSlots);
  const slots = useGameStore((s) => s.slots);
  const free = useGameStore((s) => s.freeSlot());
  const [selected, setSelected] = useState<Club | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    void refreshSlots();
  }, [refreshSlots]);

  const clubs = useMemo(
    () => [...world.clubs].sort((a, b) => b.reputation - a.reputation || a.name.localeCompare(b.name, 'pt')),
    [world.clubs],
  );
  const objective = selected ? objectiveFor(world.clubs, world.division, selected.id) : null;

  const start = async () => {
    if (!selected || free === null) return;
    setStarting(true);
    await startNewGame(selected.id, managerDraft, free);
    setStarting(false);
    if (useGameStore.getState().game) {
      setTab('home');
      go('game');
    }
  };

  return (
    <main className={`screen ${selected ? 'with-sheet' : ''}`}>
      <Header title="Novo jogo" subtitle={`${world.division.name} · ${world.season}`} onBack={() => go('start')} />
      <ErrorBanner />

      {slots && free === null && (
        <p className="warnings">
          As 3 gravações estão ocupadas. Apaga uma em <button className="link" onClick={() => go('load')}>Carregar</button>{' '}
          para começar um jogo novo.
        </p>
      )}

      <label className="field">
        <span className="muted small">Nome do treinador</span>
        <input value={managerDraft} maxLength={30} placeholder="Treinador" onChange={(e) => setManagerDraft(e.target.value)} />
      </label>

      <h2>Escolhe o clube</h2>
      <VirtualList
        items={clubs}
        rowHeight={64}
        getKey={(c) => c.id}
        render={(club) => (
          <button className={`row ${selected?.id === club.id ? 'selected' : ''}`} onClick={() => setSelected(club)}>
            <Emblem club={club} size={40} />
            <span className="row-main">
              <span className="row-title">{club.name}</span>
              <span className="muted small">
                {club.town} · orçamento {money(club.budget)}
              </span>
            </span>
            <span className="badge" title="Reputação">
              {club.reputation}
            </span>
          </button>
        )}
      />
      <p className="muted small footnote">Reputação e orçamento são estimados pelo jogo.</p>

      {selected && objective && (
        <div className="sheet" role="dialog" aria-label={`Treinar o ${selected.name}`}>
          <div className="sheet-head">
            <Emblem club={selected} size={44} />
            <div className="grow">
              <strong>{selected.name}</strong>
              <p className="muted small">
                Objetivo da direção: <strong className="accent">{OBJECTIVE_LABELS[objective]}</strong>
              </p>
            </div>
            <button className="btn ghost" onClick={() => setSelected(null)} aria-label="Fechar">
              ✕
            </button>
          </div>
          <button className="btn primary wide" disabled={free === null || starting} onClick={() => void start()}>
            {starting ? 'A preparar a época…' : `Treinar o ${selected.shortName}`}
          </button>
        </div>
      )}
    </main>
  );
}
