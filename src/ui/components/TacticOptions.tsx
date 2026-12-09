import { FORMATIONS, type Level3, type Mentality, type Tactic } from '../../engine/match/types';
import { LEVEL_LABELS, MENTALITY_LABELS } from '../../engine/match/tactics';
import { Segmented } from './common';

const MENTALITY_SHORT: Record<Mentality, string> = { [-2]: 'M. def.', [-1]: 'Def.', 0: 'Equil.', 1: 'Ofens.', 2: 'M. of.' };
const levels = (key: keyof typeof LEVEL_LABELS) =>
  ([-1, 0, 1] as const).map((v) => ({ value: v as Level3, label: LEVEL_LABELS[key][v] }));

/** Formação, mentalidade, pressão, ritmo e largura. */
export function TacticOptions({
  tactic,
  onChange,
  showFormation = true,
}: {
  tactic: Tactic;
  onChange: (t: Tactic) => void;
  showFormation?: boolean;
}) {
  return (
    <div className="tactic-options">
      {showFormation && (
        <div className="opt">
          <span className="muted small">Formação</span>
          <Segmented
            label="Formação"
            value={tactic.formation}
            options={FORMATIONS.map((f) => ({ value: f, label: f }))}
            onChange={(formation) => onChange({ ...tactic, formation })}
          />
        </div>
      )}
      <div className="opt">
        <span className="muted small">
          Mentalidade: <strong>{MENTALITY_LABELS[tactic.mentality]}</strong>
        </span>
        <Segmented<Mentality>
          label="Mentalidade"
          value={tactic.mentality}
          options={([-2, -1, 0, 1, 2] as const).map((v) => ({ value: v, label: MENTALITY_SHORT[v] }))}
          onChange={(mentality) => onChange({ ...tactic, mentality })}
        />
      </div>
      <div className="opt">
        <span className="muted small">Pressão</span>
        <Segmented label="Pressão" value={tactic.pressing} options={levels('pressing')} onChange={(pressing) => onChange({ ...tactic, pressing })} />
      </div>
      <div className="opt">
        <span className="muted small">Ritmo</span>
        <Segmented label="Ritmo" value={tactic.tempo} options={levels('tempo')} onChange={(tempo) => onChange({ ...tactic, tempo })} />
      </div>
      <div className="opt">
        <span className="muted small">Largura</span>
        <Segmented label="Largura" value={tactic.width} options={levels('width')} onChange={(width) => onChange({ ...tactic, width })} />
      </div>
    </div>
  );
}
