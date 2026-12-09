import { useNavStore } from '../../store/useNavStore';
import { useSettingsStore, type MatchSpeed } from '../../store/useSettingsStore';
import { Header, Segmented } from '../components/common';

export function SettingsScreen() {
  const go = useNavStore((s) => s.go);
  const { liveMatches, matchSpeed, assistantSubs, update } = useSettingsStore();

  return (
    <main className="screen">
      <Header title="Definições" onBack={() => go('start')} />

      <div className="card">
        <p className="setting-title">Os teus jogos</p>
        <Segmented
          label="Os teus jogos"
          value={liveMatches ? 'live' : 'quick'}
          options={[
            { value: 'live', label: 'Ao vivo' },
            { value: 'quick', label: 'Só resultado' },
          ]}
          onChange={(v) => update({ liveMatches: v === 'live' })}
        />
        <p className="muted small">O que acontece quando tocas em "Continuar" antes de um jogo da tua equipa.</p>
      </div>

      <div className="card">
        <p className="setting-title">Velocidade do jogo ao vivo</p>
        <Segmented<MatchSpeed>
          label="Velocidade"
          value={matchSpeed}
          options={[
            { value: 1, label: '1x' },
            { value: 2, label: '2x' },
            { value: 4, label: '4x' },
          ]}
          onChange={(v) => update({ matchSpeed: v })}
        />
      </div>

      <div className="card">
        <p className="setting-title">Substituições por cansaço no jogo ao vivo</p>
        <Segmented
          label="Substituições"
          value={assistantSubs ? 'auto' : 'manual'}
          options={[
            { value: 'auto', label: 'O adjunto faz' },
            { value: 'manual', label: 'Faço eu' },
          ]}
          onChange={(v) => update({ assistantSubs: v === 'auto' })}
        />
      </div>

      <p className="muted small footnote">As definições ficam guardadas neste aparelho.</p>
    </main>
  );
}
