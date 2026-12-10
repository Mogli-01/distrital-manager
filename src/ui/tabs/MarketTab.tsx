import { useState } from 'react';
import { POSITIONS, type Position } from '../../engine/constants';
import { displayName } from '../../engine/match/engine';
import {
  answerIncoming,
  cancelDeal,
  completeLoan,
  contractDemand,
  findPlayer,
  fireScout,
  hireScout,
  MAX_SCOUTS,
  offerContract,
  rangeText,
  scoutCapacity,
  scoutMonthlyCost,
  scoutVisitCost,
  searchPlayers,
  takeJob,
  wageBill,
  windowLabel,
  type ContractTerms,
  type GameState,
  type MarketFilters,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { dateLabel, EmptyState, money, SearchInput, Segmented } from '../components/common';
import { Emblem } from '../components/Emblem';

type View = 'search' | 'deal' | 'offers' | 'scout';

export function MarketTab() {
  const game = useGameStore((s) => s.game)!;
  const [view, setView] = useState<View>(game.market.deal ? 'deal' : 'search');
  const open = game.market.incoming.filter((o) => o.status === 'open').length;

  return (
    <section>
      <MoneyCard game={game} />
      <Segmented<View>
        label="Mercado"
        value={view}
        onChange={setView}
        options={[
          { value: 'search', label: 'Procurar' },
          { value: 'deal', label: game.market.deal ? 'Negociar •' : 'Negociar' },
          { value: 'offers', label: open > 0 ? `Propostas (${open})` : 'Propostas' },
          { value: 'scout', label: 'Prospeção' },
        ]}
      />
      {view === 'search' && <Search />}
      {view === 'deal' && <DealView onSearch={() => setView('search')} />}
      {view === 'offers' && <Offers />}
      {view === 'scout' && <Scouting />}
    </section>
  );
}

function MoneyCard({ game }: { game: GameState }) {
  const balance = game.finance.balances[game.userClubId] ?? 0;
  const bill = wageBill(game, game.userClubId);
  return (
    <div className="card money-card">
      <p className="muted small">{windowLabel(game)}</p>
      <div className="money-grid">
        <span>
          <strong className={balance < 0 ? 'bad-text' : ''}>{money(balance)}</strong>
          <span className="muted small">Saldo</span>
        </span>
        <span>
          <strong>{money(game.finance.budget.transfer)}</strong>
          <span className="muted small">Para transferências</span>
        </span>
        <span>
          <strong className={bill > game.finance.budget.wageMonthly ? 'bad-text' : ''}>
            {money(bill)} / {money(game.finance.budget.wageMonthly)}
          </strong>
          <span className="muted small">Salários por mês / orçamento</span>
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- pesquisa

const PRICES: { value: string; label: string; max: number | null }[] = [
  { value: 'any', label: 'Qualquer preço', max: null },
  { value: '0', label: 'Só livres (0 €)', max: 0 },
  { value: '1000', label: 'Até 1 mil €', max: 1000 },
  { value: '5000', label: 'Até 5 mil €', max: 5000 },
  { value: '25000', label: 'Até 25 mil €', max: 25_000 },
  { value: '100000', label: 'Até 100 mil €', max: 100_000 },
  { value: '1000000', label: 'Até 1 M€', max: 1_000_000 },
];
const AGES: { value: string; label: string; min?: number; max?: number }[] = [
  { value: 'any', label: 'Qualquer idade' },
  { value: 'u21', label: 'Até 21', max: 21 },
  { value: 'u25', label: 'Até 25', max: 25 },
  { value: '25-30', label: '25 a 30', min: 25, max: 30 },
  { value: 'o30', label: '30 ou mais', min: 30 },
];

function Search() {
  const game = useGameStore((s) => s.game)!;
  const openPlayer = useNavStore((s) => s.openPlayer);
  const [name, setName] = useState('');
  const [listed, setListed] = useState(false);
  const [position, setPosition] = useState<Position | ''>('');
  const [age, setAge] = useState('any');
  const [minOverall, setMinOverall] = useState(0);
  const [price, setPrice] = useState('any');
  const a = AGES.find((x) => x.value === age)!;
  const filters: MarketFilters = {
    name,
    onlyListed: listed,
    position: position || null,
    minAge: a.min,
    maxAge: a.max,
    minOverall: minOverall || undefined,
    maxPrice: PRICES.find((x) => x.value === price)!.max,
  };
  const rows = searchPlayers(game, filters, 50);

  return (
    <>
      <SearchInput value={name} onChange={setName} label="Procurar por nome" />
      <div className="filters">
        <select className="select" value={position} onChange={(e) => setPosition(e.target.value as Position | '')} aria-label="Posição">
          <option value="">Todas as posições</option>
          {POSITIONS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select className="select" value={age} onChange={(e) => setAge(e.target.value)} aria-label="Idade">
          {AGES.map((x) => (
            <option key={x.value} value={x.value}>
              {x.label}
            </option>
          ))}
        </select>
        <select className="select" value={minOverall} onChange={(e) => setMinOverall(Number(e.target.value))} aria-label="Geral mínimo">
          {[0, 30, 35, 40, 45, 50, 55, 60, 65, 70].map((v) => (
            <option key={v} value={v}>
              {v === 0 ? 'Qualquer geral' : `Geral ${v}+`}
            </option>
          ))}
        </select>
        <select className="select" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Preço">
          {PRICES.map((x) => (
            <option key={x.value} value={x.value}>
              {x.label}
            </option>
          ))}
        </select>
      </div>
      <label className="check">
        <input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} /> Só livres ou à venda
      </label>
      <p className="muted small">
        Só aparecem jogadores livres e dos clubes da tua zona. O geral de quem não foi observado é um intervalo.
      </p>
      {rows.length === 0 && (
        <EmptyState
          icon="🔍"
          title="Nenhum jogador com estes filtros"
          action={{
            label: 'Limpar filtros',
            onClick: () => {
              setName('');
              setListed(false);
              setPosition('');
              setAge('any');
              setMinOverall(0);
              setPrice('any');
            },
          }}
        >
          Experimenta um preço mais alto ou outra posição.
        </EmptyState>
      )}
      <ul className="list compact">
        {rows.map((r) => (
          <li key={r.player.id}>
            <button className="row" onClick={() => openPlayer(r.player.id)}>
              <span className="shirt">{r.player.position}</span>
              {game.clubs[r.player.clubId] && <Emblem club={game.clubs[r.player.clubId]!} size={24} />}
              <span className="row-main">
                <span className="row-title">{displayName(r.player)}</span>
                <span className="muted small">
                  {r.player.age} anos · {r.clubName}
                  {r.player.listed ? ' · à venda' : ''}
                </span>
              </span>
              <span className="market-right">
                <span className={r.known >= 1 ? 'badge' : 'badge range'}>{rangeText(r.overall)}</span>
                <span className="muted small">{r.price === 0 ? 'livre' : money(r.price)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------- negociação

function DealView({ onSearch }: { onSearch: () => void }) {
  const game = useGameStore((s) => s.game)!;
  const openPlayer = useNavStore((s) => s.openPlayer);
  const deal = game.market.deal;
  if (!deal) {
    return (
      <EmptyState icon="🤝" title="Não há negociações em curso" action={{ label: 'Procurar jogadores', onClick: onSearch }}>
        Abre a ficha de um jogador para fazer uma proposta, ou renova contrato a partir da ficha de um jogador teu.
      </EmptyState>
    );
  }
  const p = findPlayer(game, deal.playerId);
  return (
    <>
      {p && (
        <button className="row" onClick={() => openPlayer(p.id)}>
          <span className="shirt">{p.position}</span>
          <span className="row-main">
            <span className="row-title">{displayName(p)}</span>
            <span className="muted small">{p.age} anos</span>
          </span>
        </button>
      )}
      <ContractPanel key={deal.playerId} />
    </>
  );
}

const DEAL_LABELS = { transfer: 'Transferência', loan: 'Empréstimo', swap: 'Troca', free: 'Jogador livre', renewal: 'Renovação' };

/** Negociação em curso: contrato com o jogador (ou confirmação do empréstimo). */
export function ContractPanel() {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const deal = game.market.deal;
  const p = deal ? findPlayer(game, deal.playerId) : undefined;
  const start = deal && p ? (deal.ask ?? contractDemand(game, p, deal.kind)) : null;
  const [terms, setTerms] = useState<ContractTerms | null>(start);
  const [reply, setReply] = useState<string | null>(null);
  const notify = useGameStore((s) => s.notify);
  if (!deal) return null;
  if (!p || !start) {
    return (
      <div className="card">
        <p>O jogador já não está disponível.</p>
        <button className="btn" onClick={() => void act((g) => cancelDeal(g))}>
          Fechar negociação
        </button>
      </div>
    );
  }
  const t = terms ?? start;
  const set = (k: keyof ContractTerms, v: number) => setTerms({ ...t, [k]: Number.isFinite(v) ? v : 0 });

  if (deal.kind === 'loan') {
    return (
      <div className="card highlight">
        <strong>Empréstimo aceite pelo clube</strong>
        <p className="pending-note">Ainda não é teu jogador: falta confirmares.</p>
        <p className="muted small">
          {displayName(p)} vem até ao fim da época. Pagas {Math.round(deal.wageShare * 100)}% do salário (
          {money(p.contract.wage * deal.wageShare)}/mês){deal.fee > 0 ? ` e ${money(deal.fee)} de taxa` : ''}.
        </p>
        <div className="actions">
          <button className="btn primary" onClick={() =>
              void act((g) => completeLoan(g)).then((x) => x && notify({ tone: 'good', text: `${displayName(x)} chegou por empréstimo e já está no teu plantel.` }))
            }
          >
            Confirmar empréstimo
          </button>
          <button className="btn ghost" onClick={() => void act((g) => cancelDeal(g))}>
            Desistir
          </button>
        </div>
      </div>
    );
  }

  const send = async () => {
    const r = await act((g) => offerContract(g, t));
    if (!r) return;
    if (r.status === 'counter') {
      setReply(r.message);
      setTerms(r.ask);
      return;
    }
    setReply(null);
    // Este painel fecha-se quando a negociação acaba: o resultado tem de ficar à vista.
    if (r.status === 'signed') {
      notify({ tone: 'good', text: deal.kind === 'renewal' ? `${displayName(p)} renovou contrato.` : `${displayName(p)} assinou e já está no teu plantel.` });
    } else {
      const over = !useGameStore.getState().game?.market.deal;
      notify({ tone: 'bad', text: `${displayName(p)} ${deal.kind === 'renewal' ? 'não renovou' : 'não foi contratado'}. ${r.message}${over ? '' : ' Muda os valores e propõe outra vez.'}` });
    }
  };

  return (
    <div className="card highlight">
      <strong>
        {DEAL_LABELS[deal.kind]}: contrato com {displayName(p)}
      </strong>
      {deal.kind !== 'renewal' && (
        <p className="pending-note">
          {deal.kind === 'free' ? '' : 'O clube aceitou. '}Ainda não é teu jogador: falta ele assinar. Carrega em «Propor contrato».
        </p>
      )}
      <p className="muted small">
        {deal.fee > 0 ? `O clube aceitou ${money(deal.fee)}. ` : ''}Ronda {deal.rounds + 1} de 3. O jogador pede:{' '}
        {money(start.wage)}/mês, {start.years} ano(s), prémio de {money(start.signingBonus)}.
      </p>
      <div className="contract-form">
        <label className="field">
          <span className="muted small">Salário (€/mês)</span>
          <input type="number" inputMode="numeric" min={0} value={t.wage} onChange={(e) => set('wage', e.target.valueAsNumber)} />
        </label>
        <label className="field">
          <span className="muted small">Duração (anos)</span>
          <select className="select" value={t.years} onChange={(e) => set('years', Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="muted small">Prémio de assinatura (€)</span>
          <input type="number" inputMode="numeric" min={0} value={t.signingBonus} onChange={(e) => set('signingBonus', e.target.valueAsNumber)} />
        </label>
        <label className="field">
          <span className="muted small">Cláusula de rescisão (€)</span>
          <input type="number" inputMode="numeric" min={0} value={t.releaseClause} onChange={(e) => set('releaseClause', e.target.valueAsNumber)} />
        </label>
      </div>
      {reply && <p className="accent small">{reply}</p>}
      <div className="actions">
        <button className="btn primary" onClick={() => void send()}>
          Propor contrato
        </button>
        <button className="btn ghost" onClick={() => void act((g) => cancelDeal(g))}>
          Desistir
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- propostas recebidas e histórico

function Offers() {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const openPlayer = useNavStore((s) => s.openPlayer);
  const open = game.market.incoming.filter((o) => o.status === 'open');
  const history = [...game.market.history].reverse().slice(0, 25);
  const clubName = (id: string | null) => (id ? (game.clubs[id]?.shortName ?? 'outro clube') : 'sem clube');

  return (
    <>
      <h2>Propostas pelos teus jogadores</h2>
      {open.length === 0 && (
        <p className="muted small">
          Nenhuma proposta em aberto. Põe jogadores à venda (na ficha do jogador) para atrair interessados durante as janelas.
        </p>
      )}
      <ul className="list">
        {open.map((o) => {
          const p = game.players[o.playerId];
          if (!p) return null;
          return (
            <li key={o.id} className="card">
              <button className="row static-link" onClick={() => openPlayer(p.id)}>
                <span className="row-main">
                  <span className="row-title">{displayName(p)}</span>
                  <span className="muted small">
                    {game.clubs[o.fromClubId]?.name ?? 'Clube'} oferece {money(o.fee)} · {dateLabel(o.date)}
                  </span>
                </span>
              </button>
              <div className="actions">
                <button className="btn primary" onClick={() => void act((g) => answerIncoming(g, o.id, true))}>
                  Aceitar
                </button>
                <button className="btn ghost" onClick={() => void act((g) => answerIncoming(g, o.id, false))}>
                  Recusar
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <h2>Movimentos recentes</h2>
      {history.length === 0 && <p className="muted small">Ainda não houve transferências.</p>}
      <ul className="list compact">
        {history.map((h, i) => (
          <li key={i} className="row static">
            <span className="row-main">
              <span className="row-title">{h.playerName}</span>
              <span className="muted small">
                {clubName(h.fromClubId)} → {h.kind === 'release' ? 'livre' : clubName(h.toClubId)} ·{' '}
                {h.kind === 'loan' ? 'empréstimo' : h.kind === 'release' ? 'saída' : h.fee > 0 ? money(h.fee) : 'a custo zero'}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------- prospeção

function Scouting() {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const openPlayer = useNavStore((s) => s.openPlayer);
  const { scouts, assignments } = game.scouting;
  return (
    <>
      <div className="card">
        <strong>
          {scouts} observador{scouts === 1 ? '' : 'es'}
        </strong>
        <p className="muted small">
          Cada um custa {money(scoutMonthlyCost(game))}/mês e observa até 2 jogadores ao mesmo tempo. Cada observação custa{' '}
          {money(scoutVisitCost(game))} e demora 1 a 2 semanas (menos na tua associação).
        </p>
        <div className="actions">
          <button className="btn" disabled={scouts >= MAX_SCOUTS} onClick={() => void act((g) => hireScout(g))}>
            Contratar observador
          </button>
          <button className="btn ghost" disabled={scouts === 0} onClick={() => void act((g) => fireScout(g))}>
            Dispensar um
          </button>
        </div>
      </div>
      <h2>
        Observações em curso ({assignments.length}/{scoutCapacity(game)})
      </h2>
      {assignments.length === 0 && (
        <EmptyState icon="🔭" title="Ninguém está a ser observado">
          Em Procurar, abre a ficha de um jogador de outro clube e carrega em «Observar».
        </EmptyState>
      )}
      <ul className="list compact">
        {assignments.map((a) => {
          const p = findPlayer(game, a.playerId);
          return (
            <li key={a.playerId}>
              <button className="row" onClick={() => p && openPlayer(p.id)}>
                <span className="row-main">
                  <span className="row-title">{p ? displayName(p) : 'Jogador'}</span>
                  <span className="muted small">Relatório a {dateLabel(a.ready)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------- despedimento

export function FiredScreen() {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const setTab = useNavStore((s) => s.setTab);
  const last = game.inbox.find((m) => m.from === 'board');
  return (
    <section>
      <div className="card bad">
        <strong>Foste despedido</strong>
        <p className="muted small">{last?.body ?? 'A direção perdeu a confiança em ti.'}</p>
      </div>
      <h2>Clubes que te querem</h2>
      <ul className="list">
        {game.board.offers.map((id) => (
          <JobOffer key={id} game={game} clubId={id} onTake={() => void act((g) => takeJob(g, id)).then(() => setTab('home'))} />
        ))}
      </ul>
    </section>
  );
}

export function JobOffer({ game, clubId, onTake }: { game: GameState; clubId: string; onTake: () => void }) {
  const club = game.clubs[clubId];
  if (!club) return null;
  const division = game.divisions[club.divisionId];
  return (
    <li className="card">
      <div className="row static">
        <Emblem club={club} size={40} />
        <span className="row-main">
          <span className="row-title">{club.name}</span>
          <span className="muted small">
            {division?.name} · {club.town}
          </span>
        </span>
      </div>
      <div className="actions">
        <button className="btn primary" onClick={onTake}>
          Aceitar
        </button>
      </div>
    </li>
  );
}

