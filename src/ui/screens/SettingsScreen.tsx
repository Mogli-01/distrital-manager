import { useNavStore } from '../../store/useNavStore';
import { useSettingsStore, type MatchSpeed, type MatchView } from '../../store/useSettingsStore';
import { Header, Segmented } from '../components/common';

export const MATCH_VIEWS: readonly { value: MatchView; label: string }[] = [
  { value: 'full', label: 'Jogo 2D' },
  { value: 'key', label: 'Só lances' },
  { value: 'text', label: 'Só texto' },
];

export function SettingsScreen() {
  const go = useNavStore((s) => s.go);
  const back = useNavStore((s) => s.back);
  const { liveMatches, matchSpeed, assistantSubs, matchView, sounds, vibration, update } = useSettingsStore();

  return (
    <main className="screen">
      <Header title="Definições" onBack={() => go(back === 'game' ? 'game' : 'start')} />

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

      <div className="card">
        <p className="setting-title">Como ver o jogo</p>
        <Segmented<MatchView> label="Como ver o jogo" value={matchView} options={MATCH_VIEWS} onChange={(v) => update({ matchView: v })} />
      </div>

      <div className="card">
        <p className="setting-title">Som e vibração</p>
        <label className="check">
          <input type="checkbox" checked={sounds} onChange={(e) => update({ sounds: e.target.checked })} /> Sons (apito, golos e bancada)
        </label>
        <label className="check">
          <input type="checkbox" checked={vibration} onChange={(e) => update({ vibration: e.target.checked })} /> Vibrar nos golos
        </label>
        <p className="muted small">
          Ficam desligados se o telemóvel pedir "reduzir movimento". A vibração não funciona no iPhone.
        </p>
      </div>

      <p className="muted small footnote">As definições ficam guardadas neste aparelho.</p>
    </main>
  );
}
