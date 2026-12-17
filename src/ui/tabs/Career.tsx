// Carreira do treinador: perfil e licenças, equipa técnica, percurso e conquistas.

import { useState } from 'react';
import {
  ACHIEVEMENTS,
  achievementPercent,
  achievementProgress,
  COACH_ATTRIBUTES,
  COACH_ATTRIBUTE_HINTS,
  COACH_ATTRIBUTE_LABELS,
  coachTotals,
  contractText,
  declineOffer,
  fireStaff,
  hireStaff,
  LICENCE_NAMES,
  LICENCE_SCOPE,
  missingLicence,
  NATIONALITIES,
  negotiateOffer,
  nextCourse,
  OBJECTIVE_LABELS,
  resign,
  severance,
  staffBudget,
  staffCandidates,
  staffCost,
  STAFF_HINTS,
  STAFF_LABELS,
  STAFF_ROLES,
  startCourse,
  STYLE_LABELS,
  takeJob,
  waitForOffers,
  type ExitReason,
  type JobOffer,
  type NegotiationAsk,
  type StaffMember,
  type StaffRole,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { ReputationChart } from '../components/charts';
import { Bar, dateLabel, money, Segmented } from '../components/common';
import { Emblem } from '../components/Emblem';

type View = 'profile' | 'staff' | 'path' | 'achievements';

const fullDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' });

export function Career() {
  const openCareer = useNavStore((s) => s.openCareer);
  const [view, setView] = useState<View>('profile');
  return (
    <section>
      <div className="row-actions">
        <button className="btn ghost" onClick={() => openCareer(false)}>
          ← Voltar
        </button>
      </div>
      <h2>Carreira</h2>
      <Segmented<View>
        label="Carreira"
        value={view}
        onChange={setView}
        options={[
          { value: 'profile', label: 'Perfil' },
          { value: 'staff', label: 'Equipa' },
          { value: 'path', label: 'Percurso' },
          { value: 'achievements', label: 'Conquistas' },
        ]}
      />
      {view === 'profile' && <ProfileView />}
      {view === 'staff' && <StaffView />}
      {view === 'path' && <PathView />}
      {view === 'achievements' && <AchievementsView />}
    </section>
  );
}

// ---------------------------------------------------------------- perfil

function ProfileView() {
  const game = useGameStore((s) => s.game)!;
  const { profile: p, contract } = game.career;
  return (
    <>
      <JobOffers />
      <div className="card">
        <strong>{p.name}</strong>
        <p className="muted small">
          {p.age} anos · Nacionalidade: {NATIONALITIES[p.nationality] ?? p.nationality} · Estilo: {STYLE_LABELS[p.style]}
        </p>
        <div className="board-meter">
          Reputação <Bar value={p.reputation} max={100} tone="auto" /> <strong>{Math.round(p.reputation)}</strong>
        </div>
        <p className="muted small">Sobe com títulos, subidas e objetivos cumpridos. Decide que clubes te querem.</p>
      </div>

      <h2>Atributos</h2>
      <ul className="list compact">
        {COACH_ATTRIBUTES.map((k) => (
          <li key={k} className="row static">
            <span className="row-main">
              <span className="row-title">{COACH_ATTRIBUTE_LABELS[k]}</span>
              <span className="muted small">{COACH_ATTRIBUTE_HINTS[k]}</span>
            </span>
            <span className="coach-attr">
              <Bar value={p.attributes[k]} max={20} tone="auto" />
              <strong>{Math.floor(p.attributes[k])}</strong>
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small footnote">De 1 a 20. Melhoram devagar com os jogos que orientas.</p>

      <LicenceCard />

      <h2>Contrato</h2>
      <dl className="info">
        <dt>Salário</dt>
        <dd>{money(contract.wage)}/mês</dd>
        <dt>Até</dt>
        <dd>junho de {contract.until}</dd>
        <dt>Poupanças</dt>
        <dd>{money(p.savings)}</dd>
      </dl>
      <ResignButton />
    </>
  );
}

function LicenceCard() {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const { profile: p, course } = game.career;
  const next = nextCourse(p);
  const missing = missingLicence(game);
  return (
    <>
      <h2>Licença</h2>
      <div className="card">
        <strong>🎓 {LICENCE_NAMES[p.licence]}</strong>
        <p className="muted small">Podes treinar: {LICENCE_SCOPE[p.licence]}.</p>
        {missing && (
          <p className="bad-text">
            A tua divisão exige a {LICENCE_NAMES[missing]}. Enquanto não a tiveres, a confiança da direção desce todos os meses.
          </p>
        )}
        {course ? (
          <p>
            A tirar a {LICENCE_NAMES[course.level]}. Acaba a {fullDate(course.ready)}. Até lá, o adjunto orienta parte dos treinos.
          </p>
        ) : next ? (
          <>
            <p>
              Próxima: {LICENCE_NAMES[next.level]} ({LICENCE_SCOPE[next.level]}). Custa {money(next.cost)} e demora {next.weeks} semanas.
            </p>
            <div className="actions">
              <button className="btn" disabled={p.savings < next.cost} onClick={() => void act((g) => startCourse(g))}>
                Tirar o curso ({money(next.cost)})
              </button>
            </div>
            {p.savings < next.cost && <p className="muted small">Faltam-te {money(next.cost - p.savings)}. O teu salário entra todos os meses.</p>}
          </>
        ) : (
          <p className="muted small">Tens a licença mais alta.</p>
        )}
      </div>
    </>
  );
}

function ResignButton() {
  const act = useGameStore((s) => s.act);
  const [sure, setSure] = useState(false);
  if (!sure) {
    return (
      <button className="btn ghost wide" onClick={() => setSure(true)}>
        Demitir-me
      </button>
    );
  }
  return (
    <div className="card bad">
      <p>Queres mesmo deixar o clube? Ficas sem equipa até aceitares outra proposta.</p>
      <div className="actions">
        <button className="btn danger" onClick={() => void act((g) => resign(g))}>
          Sim, demito-me
        </button>
        <button className="btn" onClick={() => setSure(false)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- propostas

/** Propostas de clubes para o treinador (no perfil e quando está sem clube). */
export function JobOffers() {
  const game = useGameStore((s) => s.game)!;
  const offers = game.board.offers.filter((o) => game.clubs[o.clubId]);
  if (offers.length === 0) return null;
  return (
    <>
      <h2>Propostas para ti</h2>
      <ul className="list">
        {offers.map((o) => (
          <OfferCard key={o.clubId} offer={o} />
        ))}
      </ul>
    </>
  );
}

function OfferCard({ offer }: { offer: JobOffer }) {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const notify = useGameStore((s) => s.notify);
  const setTab = useNavStore((s) => s.setTab);
  const club = game.clubs[offer.clubId]!;
  const fired = game.board.fired;
  const ask = (what: NegotiationAsk) =>
    void act((g) => negotiateOffer(g, offer.clubId, what)).then((a) => {
      if (a) notify({ tone: a.status === 'improved' ? 'good' : 'bad', text: a.message });
    });
  return (
    <li className="card">
      <div className="row static">
        <Emblem club={club} size={40} />
        <span className="row-main">
          <span className="row-title">{club.name}</span>
          <span className="muted small">
            {game.divisions[club.divisionId]?.name} · {club.town}
          </span>
        </span>
      </div>
      <dl className="info flat">
        <dt>Contrato</dt>
        <dd>{contractText(offer)}</dd>
        <dt>Objetivo</dt>
        <dd>{OBJECTIVE_LABELS[offer.objective]}</dd>
        {!fired && (
          <>
            <dt>Prazo</dt>
            <dd>{dateLabel(offer.expires)}</dd>
          </>
        )}
      </dl>
      <div className="actions">
        <button className="btn primary" onClick={() => void act((g) => takeJob(g, offer.clubId)).then(() => setTab('home'))}>
          Aceitar
        </button>
        <button className="btn" onClick={() => void act((g) => declineOffer(g, offer.clubId))}>
          Recusar
        </button>
      </div>
      {offer.negotiated ? (
        <p className="muted small">Já negociaste. É pegar ou largar.</p>
      ) : (
        <div className="actions">
          <button className="btn ghost" onClick={() => ask('wage')}>
            Pedir mais salário
          </button>
          <button className="btn ghost" onClick={() => ask('years')}>
            Pedir mais um ano
          </button>
        </div>
      )}
    </li>
  );
}

/** Sem clube: escolher uma proposta ou esperar por outras. */
export function UnemployedScreen() {
  const game = useGameStore((s) => s.game)!;
  const runBusy = useGameStore((s) => s.runBusy);
  const busy = useGameStore((s) => s.busy);
  const [path, setPath] = useState(false);
  const end = game.career.profile.spells.at(-1)?.end;
  const last = game.inbox.find((m) => m.from === 'board');
  return (
    <section>
      <div className={end === 'sacked' ? 'card bad' : 'card'}>
        <strong>{end === 'resigned' ? 'Estás sem clube' : end === 'expired' ? 'O teu contrato acabou' : 'Foste despedido'}</strong>
        <p className="muted small">{last?.body ?? 'A tua carreira continua noutro clube.'}</p>
        <p className="muted small">
          Reputação: {Math.round(game.career.profile.reputation)} · {LICENCE_NAMES[game.career.profile.licence]}
        </p>
      </div>
      <JobOffers />
      <button className="btn wide" disabled={busy} aria-busy={busy} onClick={() => void runBusy((g) => waitForOffers(g))}>
        {busy ? 'A passar o tempo…' : 'Esperar por outras propostas (4 semanas)'}
      </button>
      <p className="muted small">O tempo passa sem ti no banco, e a tua reputação desce um ponto por cada espera.</p>
      <button className="btn ghost wide" onClick={() => setPath(!path)} aria-expanded={path}>
        {path ? 'Esconder o percurso' : 'Ver o meu percurso'}
      </button>
      {path && <PathView />}
    </section>
  );
}

// ---------------------------------------------------------------- equipa técnica

function StaffView() {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const [open, setOpen] = useState<StaffRole | null>(null);
  return (
    <>
      <p className="muted small">
        Salários: {money(staffCost(game))} de {money(staffBudget(game))} por mês que a direção autoriza.
      </p>
      {STAFF_ROLES.map((role) => {
        const current = game.career.staff[role];
        return (
          <div key={role} className="card">
            <strong>{STAFF_LABELS[role]}</strong>
            <p className="muted small">{STAFF_HINTS[role]}</p>
            {current ? <StaffRow m={current} /> : <p className="muted">Cargo vago</p>}
            <div className="actions">
              <button className="btn" onClick={() => setOpen(open === role ? null : role)} aria-expanded={open === role}>
                {open === role ? 'Fechar' : current ? 'Procurar substituto' : 'Contratar'}
              </button>
              {current && (
                <button className="btn ghost" onClick={() => void act((g) => fireStaff(g, role))}>
                  Dispensar ({money(severance(current))})
                </button>
              )}
            </div>
            {open === role &&
              staffCandidates(game, role).map((m) => (
                <StaffRow
                  key={m.id}
                  m={m}
                  onHire={() =>
                    void act((g) => {
                      hireStaff(g, role, m.id);
                      return true;
                    }).then((ok) => (ok ? setOpen(null) : window.scrollTo({ top: 0, behavior: 'smooth' })))
                  }
                />
              ))}
          </div>
        );
      })}
    </>
  );
}

function StaffRow({ m, onHire }: { m: StaffMember; onHire?: () => void }) {
  return (
    <div className="row static staff-row">
      <span className="shirt small">{m.ability}</span>
      <span className="row-main">
        <span className="row-title">{m.name}</span>
        <span className="muted small">
          Qualidade {m.ability} em 20 · {money(m.wage)}/mês
        </span>
      </span>
      {onHire && (
        <button className="btn primary" onClick={onHire} aria-label={`Contratar ${m.name}`}>
          Contratar
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- percurso

const END_LABELS: Record<ExitReason, string> = {
  sacked: 'Despedimento',
  resigned: 'Demissão',
  expired: 'Fim de contrato',
  moved: 'Mudança de clube',
};

function PathView() {
  const game = useGameStore((s) => s.game)!;
  const p = game.career.profile;
  const t = coachTotals(p);
  const titles = p.spells.flatMap((s) => s.titles.map((x) => ({ ...x, club: s.clubName })));
  return (
    <>
      <div className="stat-grid four">
        {(
          [
            [t.matches, 'Jogos'],
            [t.wins, 'Vitórias'],
            [t.matches > 0 ? `${Math.round((t.wins / t.matches) * 100)}%` : '—', 'De vitórias'],
            [t.titles, 'Títulos'],
          ] as const
        ).map(([value, label]) => (
          <div key={label} className="stat">
            <strong>{value}</strong>
            <span className="muted small">{label}</span>
          </div>
        ))}
      </div>

      <h2>Reputação ao longo do tempo</h2>
      {p.reputationLog.length > 1 ? (
        <ReputationChart log={p.reputationLog} />
      ) : (
        <p className="muted small">O gráfico começa no fim da tua primeira época.</p>
      )}

      <h2>Clubes</h2>
      <ul className="list">
        {[...p.spells].reverse().map((s, i) => {
          const club = game.clubs[s.clubId];
          return (
            <li key={i} className="row static">
              {club && <Emblem club={club} size={36} />}
              <span className="row-main">
                <span className="row-title">{s.clubName}</span>
                <span className="muted small">
                  {s.from.slice(0, 4)} – {s.to ? s.to.slice(0, 4) : 'hoje'} · {s.divisionName}
                </span>
                <span className="muted small">
                  {s.matches} {s.matches === 1 ? 'jogo' : 'jogos'}: {s.wins}V {s.draws}E {s.losses}D · {s.goalsFor}-{s.goalsAgainst}
                  {s.end ? ` · ${END_LABELS[s.end]}` : ''}
                </span>
              </span>
            </li>
          );
        })}
      </ul>

      <h2>Títulos</h2>
      {titles.length === 0 ? (
        <p className="muted small">Ainda nenhum. O primeiro é o que sabe melhor.</p>
      ) : (
        <ul className="list compact">
          {titles.reverse().map((x, i) => (
            <li key={i} className="row static">
              <span aria-hidden>🏆</span>
              <span className="row-main">
                <span className="row-title">{x.name}</span>
                <span className="muted small">{x.club}</span>
              </span>
              <span className="muted small">{x.year + 1}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ---------------------------------------------------------------- conquistas

function AchievementsView() {
  const p = useGameStore((s) => s.game)!.career.profile;
  const done = ACHIEVEMENTS.filter((a) => p.achievements[a.id]);
  const missing = ACHIEVEMENTS.filter((a) => !p.achievements[a.id]).sort((a, b) => achievementProgress(b, p) - achievementProgress(a, p));
  const percent = achievementPercent(p);
  return (
    <>
      <div className="card">
        <strong>
          {done.length} de {ACHIEVEMENTS.length} conquistas
        </strong>
        <div className="board-meter">
          <Bar value={percent} max={100} tone="good" /> {percent}%
        </div>
      </div>
      <h2>Desbloqueadas</h2>
      {done.length === 0 && <p className="muted small">Ganha um jogo para desbloquear a primeira.</p>}
      <ul className="list compact">
        {done.map((a) => (
          <li key={a.id} className="row static">
            <span className="message-icon" aria-hidden>
              {a.icon}
            </span>
            <span className="row-main">
              <span className="row-title">{a.title}</span>
              <span className="muted small">{a.text}</span>
            </span>
            <span className="muted small">{p.achievements[a.id]!.slice(0, 4)}</span>
          </li>
        ))}
      </ul>
      <h2>Por desbloquear</h2>
      <ul className="list compact">
        {missing.map((a) => {
          const value = Math.floor(achievementProgress(a, p) * a.goal);
          return (
            <li key={a.id} className="row static">
              <span className="message-icon locked" aria-hidden>
                {a.icon}
              </span>
              <span className="row-main">
                <span className="row-title">{a.title}</span>
                <span className="muted small">{a.text}</span>
              </span>
              {a.goal > 1 && (
                <span className="muted small">
                  {value}/{a.goal}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
