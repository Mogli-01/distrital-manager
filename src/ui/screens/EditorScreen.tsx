import { useMemo, useRef, useState } from 'react';
import type { JuniorEntry } from '../../data/juniors';
import { juniorsOf } from '../../data/packages';
import type { Club, SquadEntry } from '../../data/schemas';
import { POSITIONS, type Position } from '../../engine/constants';
import { useNavStore } from '../../store/useNavStore';
import { useWorldStore } from '../../store/useWorldStore';
import { Header, Segmented } from '../components/common';
import { Emblem } from '../components/Emblem';

type Scope = 'world' | 'association' | 'division';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function EditorScreen() {
  const go = useNavStore((s) => s.go);
  const store = useWorldStore();
  const data = useMemo(() => store.editorData(), [store]);
  const [assoc, setAssoc] = useState('AF Setúbal');
  const [divisionId, setDivisionId] = useState('af-setubal-1div');
  const [clubId, setClubId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const divisions = data.pyramid.divisions
    .filter((d) => d.association === (assoc === '' ? null : assoc))
    .sort((a, b) => a.level - b.level);
  const division = divisions.find((d) => d.id === divisionId) ?? divisions[0];
  const clubs = data.clubs
    .filter((c) => c.divisionId === division?.id)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  const club = clubId ? data.clubs.find((c) => c.id === clubId) : undefined;

  if (club) {
    return (
      <ClubEditor
        key={club.id}
        club={club}
        squad={data.squads[club.id] ?? []}
        juniorTeam={juniorsOf(data)[club.id] ?? []}
        onBack={() => setClubId(null)}
      />
    );
  }

  const chooseAssoc = (a: string) => {
    setAssoc(a);
    const first = data.pyramid.divisions.filter((d) => d.association === (a === '' ? null : a)).sort((x, y) => x.level - y.level)[0];
    setDivisionId(first?.id ?? '');
  };

  return (
    <main className="screen">
      <Header title="Editor" subtitle="Nomes, cores, estádios e plantéis" onBack={() => go('start')} />
      <p className="muted small">
        As alterações valem para os jogos novos; os jogos já gravados não mudam. Os atributos dos jogadores são sempre
        estimados pelo jogo.
      </p>
      {notice && <p className={notice.ok ? 'card highlight small' : 'warnings'}>{notice.text}</p>}

      <Packages assoc={assoc} divisionId={division?.id ?? ''} onNotice={setNotice} />

      <h2>Clubes</h2>
      <select className="select" value={assoc} onChange={(e) => chooseAssoc(e.target.value)} aria-label="Associação">
        <option value="">Provas nacionais</option>
        {data.pyramid.associations.map((a) => (
          <option key={a.id} value={a.name}>
            {a.name}
          </option>
        ))}
      </select>
      <select className="select" value={division?.id ?? ''} onChange={(e) => setDivisionId(e.target.value)} aria-label="Divisão">
        {divisions.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      <ul className="list">
        {clubs.map((c) => (
          <li key={c.id}>
            <button className="row" onClick={() => setClubId(c.id)}>
              <Emblem club={c} size={36} />
              <span className="row-main">
                <span className="row-title">{c.name}</span>
                <span className="muted small">
                  {c.stadium} · {data.squads[c.id] ? `${data.squads[c.id]!.length} jogadores` : 'plantel gerado pelo jogo'}
                </span>
              </span>
              <span aria-hidden>›</span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}

/** Importar e exportar pacotes .json; repor os dados originais. */
function Packages({
  assoc,
  divisionId,
  onNotice,
}: {
  assoc: string;
  divisionId: string;
  onNotice: (n: { ok: boolean; text: string } | null) => void;
}) {
  const { importFile, exportFile, reset, edited } = useWorldStore();
  const [scope, setScope] = useState<Scope>('division');
  const input = useRef<HTMLInputElement>(null);

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const r = await importFile(file);
      onNotice({ ok: true, text: `Pacote importado. ${r.summary}${r.warnings.length ? ` Avisos: ${r.warnings.join(' ')}` : ''}` });
    } catch (e) {
      onNotice({ ok: false, text: message(e) });
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  const onExport = () => {
    try {
      if (scope === 'association' && !assoc) throw new Error('Escolhe uma associação na lista de clubes.');
      exportFile({ scope, ...(scope === 'association' ? { id: assoc } : scope === 'division' ? { id: divisionId } : {}) });
      onNotice(null);
    } catch (e) {
      onNotice({ ok: false, text: message(e) });
    }
  };

  return (
    <div className="card">
      <strong>Pacotes da comunidade (.json)</strong>
      <p className="muted small">Partilha ou recebe dados de uma divisão, de uma associação ou do mundo inteiro.</p>
      <Segmented<Scope>
        label="O que exportar"
        value={scope}
        options={[
          { value: 'division', label: 'Divisão' },
          { value: 'association', label: 'Associação' },
          { value: 'world', label: 'Mundo' },
        ]}
        onChange={setScope}
      />
      <div className="actions">
        <button className="btn" onClick={onExport}>
          Exportar
        </button>
        <button className="btn" onClick={() => input.current?.click()}>
          Importar…
        </button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => void onImport(e.target.files?.[0])}
        />
      </div>
      {edited && (
        <button
          className="btn ghost wide"
          onClick={() => {
            if (window.confirm('Apagar todas as alterações do Editor e dos pacotes importados?')) {
              void reset().then(() => onNotice({ ok: true, text: 'Dados originais repostos.' }));
            }
          }}
        >
          Repor dados originais
        </button>
      )}
    </div>
  );
}

const blankPlayer = (squad: readonly SquadEntry[]): SquadEntry => {
  const taken = new Set(squad.map((p) => p.number));
  let number = 1;
  while (taken.has(number) && number < 99) number++;
  return { name: '', number, position: 'MC', age: 22, nationality: 'Portugal', anonymized: false };
};

interface ClubEditorProps {
  club: Club;
  squad: SquadEntry[];
  juniorTeam: JuniorEntry[];
  onBack: () => void;
}

function ClubEditor({ club, squad, juniorTeam, onBack }: ClubEditorProps) {
  const { saveClub, saveSquad, saveJuniors } = useWorldStore();
  const [draft, setDraft] = useState<Club>(club);
  const [players, setPlayers] = useState<SquadEntry[]>(squad);
  const [juniors, setJuniors] = useState<JuniorEntry[]>(juniorTeam);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const field = <K extends keyof Club>(key: K, value: Club[K]) => {
    const estimated = draft.estimated.filter((e) => e !== key);
    setDraft({ ...draft, [key]: value, estimated });
  };
  const setPlayer = (i: number, patch: Partial<SquadEntry>) =>
    setPlayers(players.map((p, k) => (k === i ? { ...p, ...patch } : p)));

  const saveAll = async () => {
    try {
      await saveClub(draft);
      await saveSquad(club.id, players.filter((p) => p.name.trim() !== '').map((p) => ({ ...p, name: p.name.trim() })));
      await saveJuniors(club.id, juniors);
      setNotice({ ok: true, text: 'Guardado. Vale para os jogos novos.' });
    } catch (e) {
      setNotice({ ok: false, text: message(e) });
    }
  };

  return (
    <main className="screen">
      <Header title={draft.shortName || 'Clube'} subtitle="Editar clube" onBack={onBack} />
      <div className="club-hero">
        <Emblem club={draft} size={64} />
      </div>
      {notice && <p className={notice.ok ? 'card highlight small' : 'warnings'}>{notice.text}</p>}

      <label className="field">
        <span className="muted small">Nome</span>
        <input value={draft.name} maxLength={60} onChange={(e) => field('name', e.target.value)} />
      </label>
      <label className="field">
        <span className="muted small">Nome curto (até 14 letras)</span>
        <input value={draft.shortName} maxLength={14} onChange={(e) => field('shortName', e.target.value)} />
      </label>
      <label className="field">
        <span className="muted small">Localidade</span>
        <input value={draft.town} onChange={(e) => field('town', e.target.value)} />
      </label>
      <label className="field">
        <span className="muted small">Estádio</span>
        <input value={draft.stadium} onChange={(e) => field('stadium', e.target.value)} />
      </label>
      <label className="field">
        <span className="muted small">Lotação</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          value={draft.capacity}
          onChange={(e) => field('capacity', Math.max(1, Math.round(Number(e.target.value) || 1)))}
        />
      </label>
      <div className="field-row">
        <span className="muted small">Cor principal</span>
        <input
          type="color"
          className="color-input"
          value={draft.colors.primary}
          onChange={(e) => field('colors', { ...draft.colors, primary: e.target.value })}
          aria-label="Cor principal"
        />
        <span className="muted small">Cor secundária</span>
        <input
          type="color"
          className="color-input"
          value={draft.colors.secondary}
          onChange={(e) => field('colors', { ...draft.colors, secondary: e.target.value })}
          aria-label="Cor secundária"
        />
      </div>

      <h2>Plantel ({players.length})</h2>
      <p className="muted small">
        {players.length === 0
          ? 'Sem plantel real: o jogo gera jogadores fictícios. Acrescenta jogadores para usar nomes reais.'
          : '«Anonimizar» mostra «Jogador <número>» em vez do nome.'}
      </p>
      <ul className="list">
        {players.map((p, i) => (
          <li key={i} className="card squad-edit">
            <input
              className="squad-name"
              value={p.name}
              placeholder="Nome do jogador"
              aria-label="Nome do jogador"
              onChange={(e) => setPlayer(i, { name: e.target.value })}
            />
            <div className="squad-fields">
              <label>
                <span className="muted small">N.º</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={99}
                  value={p.number}
                  onChange={(e) => setPlayer(i, { number: Math.min(99, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
                />
              </label>
              <label>
                <span className="muted small">Posição</span>
                <select value={p.position} onChange={(e) => setPlayer(i, { position: e.target.value as Position })}>
                  {POSITIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="muted small">Idade</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={15}
                  max={50}
                  value={p.age}
                  onChange={(e) => setPlayer(i, { age: Math.min(50, Math.max(15, Math.round(Number(e.target.value) || 15))) })}
                />
              </label>
            </div>
            <div className="actions">
              <label className="check">
                <input type="checkbox" checked={p.anonymized} onChange={(e) => setPlayer(i, { anonymized: e.target.checked })} />
                Anonimizar
              </label>
              <button className="btn ghost" onClick={() => setPlayers(players.filter((_, k) => k !== i))}>
                Remover
              </button>
            </div>
          </li>
        ))}
      </ul>
      <button className="btn wide" onClick={() => setPlayers([...players, blankPlayer(players)])}>
        + Acrescentar jogador
      </button>

      {juniors.length > 0 && (
        <>
          <h2>Juniores reais ({juniors.length})</h2>
          <p className="muted small">O jogo estima as idades em falta e completa os plantéis curtos com jogadores fictícios.</p>
          <ul className="list">
            {juniors.map((p, i) => (
              <li key={p.number} className="card squad-edit">
                <strong>{p.name}</strong>
                <span className="muted small">
                  {p.position} · {p.age === undefined ? 'Idade desconhecida' : `${p.age} anos`} · n.º {p.number}
                </span>
                <div className="actions">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={p.anonymized}
                      onChange={(e) => setJuniors(juniors.map((x, k) => (k === i ? { ...x, anonymized: e.target.checked } : x)))}
                    />
                    Anonimizar
                  </label>
                  <button className="btn ghost" onClick={() => setJuniors(juniors.filter((_, k) => k !== i))}>
                    Remover
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <button className="btn primary wide" onClick={() => void saveAll()}>
        Guardar
      </button>
    </main>
  );
}
