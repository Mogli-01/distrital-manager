import { useEffect, useMemo, useState } from 'react';
import type { Club, Division } from '../../data/schemas';
import {
  jobOffers,
  MAX_COACH_AGE,
  MIN_COACH_AGE,
  NATIONALITIES,
  OBJECTIVE_LABELS,
  objectiveFor,
  STYLE_LABELS,
  type CoachStyle,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { useWorldStore } from '../../store/useWorldStore';
import { ErrorBanner, Header, money, Segmented } from '../components/common';
import { Emblem } from '../components/Emblem';
import { VirtualList } from '../components/VirtualList';

/** Grupo da primeira escolha: uma associação ou as divisões nacionais. */
const NATIONAL = '__nacional__';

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
  const [group, setGroup] = useState('AF Setúbal');
  const [divisionId, setDivisionId] = useState('af-setubal-1div');
  const [selected, setSelected] = useState<Club | null>(null);
  const [starting, setStarting] = useState(false);
  const [unemployed, setUnemployed] = useState(false);
  const [age, setAge] = useState(38);
  const [nationality, setNationality] = useState('PT');
  const [style, setStyle] = useState<CoachStyle>('balanced');
  const [offerSeed] = useState(() => Date.now() >>> 0);

  useEffect(() => {
    void refreshSlots();
  }, [refreshSlots]);

  const divisionsOf = (g: string): Division[] =>
    world.divisions
      .filter((d) => (g === NATIONAL ? d.association === null : d.association === g))
      .sort((a, b) => a.level - b.level);
  const divisions = divisionsOf(group);
  const division = divisions.find((d) => d.id === divisionId) ?? divisions[0];

  const chooseGroup = (g: string) => {
    setGroup(g);
    setDivisionId(divisionsOf(g)[0]?.id ?? '');
    setSelected(null);
  };

  const clubs = useMemo(
    () =>
      world.clubs
        .filter((c) => c.divisionId === division?.id)
        .sort((a, b) => b.reputation - a.reputation || a.name.localeCompare(b.name, 'pt')),
    [world.clubs, division?.id],
  );
  const offers = useMemo(() => jobOffers(world, offerSeed), [world, offerSeed]);
  const divisionById = (id: string) => world.divisions.find((d) => d.id === id);
  const objective = selected
    ? objectiveFor(
        world.clubs.filter((c) => c.divisionId === selected.divisionId),
        divisionById(selected.divisionId)!,
        selected.id,
      )
    : null;

  const start = async () => {
    if (!selected || free === null) return;
    setStarting(true);
    await startNewGame(selected.id, managerDraft, free, { age, nationality, style });
    setStarting(false);
    if (useGameStore.getState().game) {
      setTab('home');
      go('game');
    }
  };

  const clubRow = (club: Club) => (
    <button className={`row ${selected?.id === club.id ? 'selected' : ''}`} onClick={() => setSelected(club)}>
      <Emblem club={club} size={40} />
      <span className="row-main">
        <span className="row-title">{club.name}</span>
        <span className="muted small">
          {unemployed ? `${divisionById(club.divisionId)?.name} · ` : `${club.town} · `}orçamento {money(club.budget)}
        </span>
      </span>
      <span className="badge" title="Reputação">
        {club.reputation}
      </span>
    </button>
  );

  return (
    <main className={`screen ${selected ? 'with-sheet' : ''}`}>
      <Header title="Novo jogo" subtitle={`Época ${world.season}`} onBack={() => go('start')} />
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
      <div className="field-row">
        <label className="field">
          <span className="muted small">Idade</span>
          <select className="select" value={age} onChange={(e) => setAge(Number(e.target.value))}>
            {Array.from({ length: MAX_COACH_AGE - MIN_COACH_AGE + 1 }, (_, i) => MIN_COACH_AGE + i).map((a) => (
              <option key={a} value={a}>
                {a} anos
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="muted small">Nacionalidade</span>
          <select className="select" value={nationality} onChange={(e) => setNationality(e.target.value)}>
            {Object.entries(NATIONALITIES).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted small">Estilo preferido</p>
      <Segmented<CoachStyle>
        label="Estilo preferido"
        value={style}
        onChange={setStyle}
        options={(Object.keys(STYLE_LABELS) as CoachStyle[]).map((value) => ({ value, label: STYLE_LABELS[value] }))}
      />

      <Segmented
        label="Como começar"
        value={unemployed ? 'offers' : 'club'}
        options={[
          { value: 'club', label: 'Escolher clube' },
          { value: 'offers', label: 'Desempregado' },
        ]}
        onChange={(v) => {
          setUnemployed(v === 'offers');
          setSelected(null);
        }}
      />

      {unemployed ? (
        <>
          <p className="muted small">
            Sem clube, recebes propostas de clubes pequenos dos distritais. Escolhe uma para começar a carreira.
          </p>
          <h2>Propostas recebidas</h2>
          <div className="list">{offers.map((c) => <div key={c.id}>{clubRow(c)}</div>)}</div>
        </>
      ) : (
        <>
          <label className="field">
            <span className="muted small">Associação</span>
            <select className="select" value={group} onChange={(e) => chooseGroup(e.target.value)}>
              <option value={NATIONAL}>Provas nacionais</option>
              {world.associations.map((a) => (
                <option key={a.id} value={a.name}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="muted small">Divisão</span>
            <select className="select" value={division?.id ?? ''} onChange={(e) => { setDivisionId(e.target.value); setSelected(null); }}>
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>

          <h2>Escolhe o clube</h2>
          <VirtualList items={clubs} rowHeight={64} getKey={(c) => c.id} render={clubRow} />
        </>
      )}
      <p className="muted small footnote">
        Reputação e orçamento são estimados pelo jogo. Os clubes fora da I Divisão da AF Setúbal são fictícios: podes
        trocá-los por clubes reais no Editor.
      </p>

      {selected && objective && (
        <div className="sheet" role="dialog" aria-label={`Treinar o ${selected.name}`}>
          <div className="sheet-head">
            <Emblem club={selected} size={44} />
            <div className="grow">
              <strong>{selected.name}</strong>
              <p className="muted small">
                {divisionById(selected.divisionId)?.name} · Objetivo:{' '}
                <strong className="accent">{OBJECTIVE_LABELS[objective]}</strong>
              </p>
            </div>
            <button className="btn ghost" onClick={() => setSelected(null)} aria-label="Fechar">
              ✕
            </button>
          </div>
          <button className="btn primary wide" disabled={free === null || starting} onClick={() => void start()}>
            {starting ? 'A preparar a época…' : unemployed ? `Aceitar a proposta do ${selected.shortName}` : `Treinar o ${selected.shortName}`}
          </button>
        </div>
      )}
    </main>
  );
}
