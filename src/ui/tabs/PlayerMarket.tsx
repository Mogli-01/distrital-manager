// Mercado na ficha do jogador: proposta, observação, renovação, venda,
// empréstimo e dispensa.

import { useState } from 'react';
import type { Player } from '../../data/schemas';
import { displayName } from '../../engine/match/engine';
import {
  askingPrice,
  expiringContracts,
  FREE_CLUB,
  knowledgeOf,
  loanOut,
  makeOffer,
  releaseCost,
  releasePlayer,
  setListed,
  startRenewal,
  startScouting,
  valueOf,
  windowOpen,
  type ClubAnswer,
  type OfferInput,
} from '../../engine/season';
import { useGameStore } from '../../store/useGameStore';
import { useNavStore } from '../../store/useNavStore';
import { money, Segmented } from '../components/common';
import { ContractPanel } from './MarketTab';

export function PlayerMarket({ p }: { p: Player }) {
  const game = useGameStore((s) => s.game)!;
  const mine = p.clubId === game.userClubId && !p.loan;
  const borrowed = p.clubId === game.userClubId && !!p.loan;
  const inDeal = game.market.deal?.playerId === p.id;

  return (
    <>
      <h2>Mercado</h2>
      <dl className="info">
        <dt>Valor</dt>
        <dd>{money(valueOf(game, p))} (estimado)</dd>
        {!mine && !borrowed && p.clubId !== FREE_CLUB && (
          <>
            <dt>O clube pede</dt>
            <dd>{money(askingPrice(game, p))}</dd>
          </>
        )}
        {p.contract.releaseClause !== undefined && (
          <>
            <dt>Cláusula</dt>
            <dd>{money(p.contract.releaseClause)}</dd>
          </>
        )}
        {p.loan && (
          <>
            <dt>Empréstimo</dt>
            <dd>
              do {game.clubs[p.loan.fromClubId]?.shortName ?? 'clube'} até {p.loan.until.slice(0, 4)} ·{' '}
              {Math.round(p.loan.wageShare * 100)}% do salário pago por quem o tem
            </dd>
          </>
        )}
      </dl>
      {inDeal ? <ContractPanel key={p.id} /> : mine ? <OwnActions p={p} /> : !borrowed && <OfferForm p={p} />}
    </>
  );
}

function OwnActions({ p }: { p: Player }) {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const openPlayer = useNavStore((s) => s.openPlayer);
  const [confirm, setConfirm] = useState(false);
  const expiring = expiringContracts(game).some((x) => x.id === p.id);
  const cost = releaseCost(game, p);
  return (
    <div className="card">
      {expiring && <p className="warnings">O contrato acaba no fim da época. Se não renovares, sai livre em junho.</p>}
      <div className="actions wrap">
        <button className="btn primary" disabled={!!game.market.deal} onClick={() => void act((g) => startRenewal(g, p.id))}>
          Renovar contrato
        </button>
        <button className="btn" onClick={() => void act((g) => setListed(g, p.id, !p.listed))}>
          {p.listed ? 'Tirar da lista de vendas' : 'Pôr à venda'}
        </button>
        <button className="btn" disabled={!windowOpen(game)} onClick={() => void act((g) => loanOut(g, p.id)).then((c) => c && openPlayer(null))}>
          Emprestar
        </button>
        {!confirm ? (
          <button className="btn ghost" onClick={() => setConfirm(true)}>
            Dispensar…
          </button>
        ) : (
          <button
            className="btn danger"
            onClick={() => void act((g) => releasePlayer(g, p.id)).then((c) => c !== undefined && openPlayer(null))}
          >
            Confirmar dispensa ({money(cost)})
          </button>
        )}
      </div>
      <p className="muted small">
        Dispensar paga metade do salário que falta até ao fim do contrato. Emprestar só com a janela aberta.
      </p>
    </div>
  );
}

type Kind = OfferInput['kind'];

function OfferForm({ p }: { p: Player }) {
  const game = useGameStore((s) => s.game)!;
  const act = useGameStore((s) => s.act);
  const price = askingPrice(game, p);
  const free = p.clubId === FREE_CLUB;
  const [kind, setKind] = useState<Kind>('transfer');
  const [fee, setFee] = useState(price);
  const [share, setShare] = useState(1);
  const [swap, setSwap] = useState('');
  const [answer, setAnswer] = useState<ClubAnswer | null>(null);
  const known = knowledgeOf(game, p);
  const scouting = game.scouting.assignments.some((a) => a.playerId === p.id);
  const mySquad = Object.values(game.players)
    .filter((x) => x.clubId === game.userClubId && !x.loan)
    .sort((a, b) => a.number - b.number);

  const send = async () => {
    const input: OfferInput = { kind, fee: kind === 'loan' ? 0 : fee, wageShare: share, swapPlayerId: swap || null };
    const r = await act((g) => makeOffer(g, p.id, input));
    if (!r) return;
    setAnswer(r);
    if (r.status === 'counter') setFee(r.fee);
  };

  return (
    <div className="card">
      {known < 1 && (
        <div className="row-actions">
          <span className="muted small">{scouting ? 'Observação em curso.' : 'Atributos aproximados: manda observar para saber ao certo.'}</span>
          {!scouting && (
            <button className="btn" onClick={() => void act((g) => startScouting(g, p))}>
              Observar
            </button>
          )}
        </div>
      )}
      {free ? (
        <>
          <p className="muted small">Jogador livre: não há clube a pagar. Negoceia o contrato diretamente.</p>
          <button className="btn primary wide" disabled={!!game.market.deal} onClick={() => void send()}>
            Negociar contrato
          </button>
        </>
      ) : (
        <>
          {!windowOpen(game) && <p className="warnings">O mercado está fechado: só podes contratar jogadores livres.</p>}
          <Segmented<Kind>
            label="Tipo de proposta"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'transfer', label: 'Compra' },
              { value: 'loan', label: 'Empréstimo' },
              { value: 'swap', label: 'Troca' },
            ]}
          />
          {kind !== 'loan' && (
            <label className="field">
              <span className="muted small">Valor (€){kind === 'swap' ? ' além do jogador' : ''}</span>
              <input type="number" inputMode="numeric" min={0} value={fee} onChange={(e) => setFee(e.target.valueAsNumber || 0)} />
            </label>
          )}
          {kind === 'loan' && (
            <label className="field">
              <span className="muted small">Parte do salário que pagas</span>
              <select className="select" value={share} onChange={(e) => setShare(Number(e.target.value))}>
                {[0.25, 0.5, 0.75, 1].map((v) => (
                  <option key={v} value={v}>
                    {v * 100}% ({money(p.contract.wage * v)}/mês)
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === 'swap' && (
            <label className="field">
              <span className="muted small">Jogador que dás em troca</span>
              <select className="select" value={swap} onChange={(e) => setSwap(e.target.value)}>
                <option value="">Escolhe…</option>
                {mySquad.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.number} {displayName(x)} ({x.position}, {money(valueOf(game, x))})
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="btn primary wide" disabled={!!game.market.deal || !windowOpen(game)} onClick={() => void send()}>
            Enviar proposta
          </button>
        </>
      )}
      {answer && answer.status !== 'accepted' && <p className={answer.status === 'counter' ? 'accent small' : 'bad-text small'}>{answer.message}</p>}
      {game.market.deal && game.market.deal.playerId !== p.id && (
        <p className="muted small">Tens outra negociação em curso (separador Mercado).</p>
      )}
    </div>
  );
}
