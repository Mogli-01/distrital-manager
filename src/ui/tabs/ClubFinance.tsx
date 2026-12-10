// Finanças (contas por mês) e Direção (confiança, orçamento, propostas).

import { useState } from 'react';
import {
  confidenceLabel,
  declineOffers,
  OBJECTIVE_LABELS,
  takeJob,
  wageBill,
  type ExpenseKey,
  type GameState,
  type IncomeKey,
  type MonthLedger,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { Bar, money } from '../components/common';
import { JobOffer } from './MarketTab';

const INCOME: Record<IncomeKey, string> = {
  gate: 'Bilheteira',
  members: 'Quotas de sócios',
  sponsors: 'Patrocínios',
  prizes: 'Prémios',
  sales: 'Vendas',
};
const EXPENSE: Record<ExpenseKey, string> = {
  wages: 'Salários',
  travel: 'Deslocações',
  maintenance: 'Manutenção',
  scouting: 'Prospeção',
  transfers: 'Transferências',
  bonuses: 'Prémios de assinatura',
};
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const total = (r: Partial<Record<string, number>>) => Object.values(r).reduce<number>((a, v) => a + (v ?? 0), 0);

export function FinanceView() {
  const game = useGameStore((s) => s.game)!;
  const ledger = game.finance.ledger.slice(-12);
  const [selected, setSelected] = useState<string | null>(null);
  const month = ledger.find((l) => l.month === selected) ?? ledger.at(-1);
  const balance = game.finance.balances[game.userClubId] ?? 0;
  const bill = wageBill(game, game.userClubId);

  return (
    <>
      <dl className="info">
        <dt>Saldo</dt>
        <dd className={balance < 0 ? 'bad-text' : ''}>{money(balance)}</dd>
        <dt>Salários</dt>
        <dd className={bill > game.finance.budget.wageMonthly ? 'bad-text' : ''}>
          {money(bill)}/mês (orçamento {money(game.finance.budget.wageMonthly)})
        </dd>
        <dt>Transferências</dt>
        <dd>{money(game.finance.budget.transfer)} disponíveis</dd>
      </dl>

      <h2>Receitas e despesas por mês</h2>
      {ledger.length === 0 ? (
        <p className="muted small">As contas do primeiro mês fecham depois do primeiro jogo.</p>
      ) : (
        <MonthChart ledger={ledger} selected={month?.month ?? ''} onSelect={setSelected} />
      )}
      {month && <MonthDetail l={month} />}
      <p className="muted small footnote">Valores estimados pelo jogo a partir da divisão e da reputação do clube, não dados reais.</p>
    </>
  );
}

/** Gráfico de barras simples: receitas (verde) e despesas (vermelho) de cada mês. Toca num mês para ver o detalhe. */
function MonthChart({ ledger, selected, onSelect }: { ledger: MonthLedger[]; selected: string; onSelect: (m: string) => void }) {
  const max = Math.max(1, ...ledger.flatMap((l) => [total(l.income), total(l.expense)]));
  const H = 120;
  return (
    <div className="month-chart" role="group" aria-label="Receitas e despesas por mês">
      {ledger.map((l) => {
        const inc = total(l.income);
        const exp = total(l.expense);
        return (
          <button
            key={l.month}
            className={l.month === selected ? 'month-col active' : 'month-col'}
            onClick={() => onSelect(l.month)}
            aria-label={`${monthName(l.month)}: receitas ${money(inc)}, despesas ${money(exp)}`}
          >
            <span className="month-bars" style={{ height: H }}>
              <span className="mbar in" style={{ height: (inc / max) * H }} />
              <span className="mbar out" style={{ height: (exp / max) * H }} />
            </span>
            <span className="muted tiny">{monthName(l.month).split(' ')[0]}</span>
          </button>
        );
      })}
    </div>
  );
}

function MonthDetail({ l }: { l: MonthLedger }) {
  const inc = total(l.income);
  const exp = total(l.expense);
  return (
    <div className="card">
      <strong>
        {monthName(l.month)}: <span className={inc - exp < 0 ? 'bad-text' : 'accent'}>{money(inc - exp)}</span>
      </strong>
      <dl className="info flat">
        {(Object.keys(INCOME) as IncomeKey[]).map((k) =>
          l.income[k] ? (
            <Line key={k} label={INCOME[k]} value={l.income[k]!} />
          ) : null,
        )}
        {(Object.keys(EXPENSE) as ExpenseKey[]).map((k) =>
          l.expense[k] ? <Line key={k} label={EXPENSE[k]} value={-l.expense[k]!} /> : null,
        )}
      </dl>
    </div>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <>
      <dt>{label}</dt>
      <dd className={value < 0 ? 'bad-text' : ''}>{money(value)}</dd>
    </>
  );
}

export function BoardView() {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const { confidence, managerRep, offers } = game.board;
  return (
    <>
      <div className="card">
        <strong>Confiança da direção: {confidenceLabel(confidence)}</strong>
        <div className="board-meter">
          <Bar value={confidence} max={100} tone="auto" /> {Math.round(confidence)}%
        </div>
        <p className="muted small">
          Sobe com vitórias, objetivos cumpridos e contas em dia; desce com derrotas, salários acima do orçamento e saldo negativo.
          Abaixo de 15% ou com 6 meses seguidos no vermelho, és despedido.
        </p>
      </div>
      <dl className="info">
        <dt>Objetivo</dt>
        <dd>{OBJECTIVE_LABELS[game.season.objective]}</dd>
        <dt>Reputação</dt>
        <dd>{Math.round(managerRep)} (decide que clubes te querem)</dd>
        <dt>Contas</dt>
        <dd className={game.finance.negativeMonths > 0 ? 'bad-text' : ''}>
          {game.finance.negativeMonths > 0 ? `${game.finance.negativeMonths} mês(es) seguidos no vermelho` : 'Em dia'}
        </dd>
      </dl>
      <Offers game={game} offers={offers} onTake={(id) => void act((g) => takeJob(g, id))} onDecline={() => void act((g) => declineOffers(g))} />
    </>
  );
}

function Offers({ game, offers, onTake, onDecline }: { game: GameState; offers: string[]; onTake: (id: string) => void; onDecline: () => void }) {
  if (offers.length === 0) return null;
  return (
    <>
      <h2>Propostas para ti</h2>
      <ul className="list">
        {offers.map((id) => (
          <JobOffer key={id} game={game} clubId={id} onTake={() => onTake(id)} />
        ))}
      </ul>
      <button className="btn ghost wide" onClick={onDecline}>
        Recusar todas e ficar
      </button>
    </>
  );
}
