import { describe, expect, it } from 'vitest';
import { loadBundledLeague, loadBundledWorld } from '../../data/bundled';
import type { World } from '../../data/loader';
import type { Player } from '../../data/schemas';
import { parseSave } from '../../data/saveFile';
import { overallFor } from '../overall';
import { boardSeasonEnd, fire, takeJob } from './board';
import { managerOffers } from './coachMarket';
import { fairWage, marketValue, revenueOf, wageCap, wageRange } from './economy';
import { attendance, closeMonth, wageBill, maintenanceCost, prizeShare } from './finance';
import { clubPlayers, newGame, playDay, playRestOfSeason, startNextSeason } from './game';
import {
  aiOffersForUser,
  answerIncoming,
  askingPrice,
  completeLoan,
  contractDemand,
  expiringContracts,
  FREE_CLUB,
  loanOut,
  makeOffer,
  cancelDeal,
  offerContract,
  releasePlayer,
  searchPlayers,
  startRenewal,
  windowOpen,
} from './market';
import { attributeRange, knowledgeOf, overallRange, startScouting } from './scouting';
import { serializeGame } from './save';
import type { GameState } from './types';

let cached: World | undefined;
const world = () => (cached ??= loadBundledWorld());
const league = (seed = 1, club = 'grandolense'): GameState =>
  newGame({ world: loadBundledLeague(), userClubId: club, managerName: 'Teste', seed });

const ovr = (p: Player) => overallFor(p.attributes, p.position);
/** Joga até uma data (sem passar do fim da época). */
function playUntil(state: GameState, month: string) {
  while (!state.season.finished && !state.board.fired && state.season.date.slice(0, 7) < month) playDay(state);
}
/** Dinheiro à vontade, para testar o mercado sem limites da direção. */
function rich(state: GameState) {
  state.finance.balances[state.userClubId] = 10_000_000;
  state.finance.budget = { wageMonthly: 1_000_000, transfer: 5_000_000 };
}
const otherPlayer = (state: GameState, rank = 0): Player => {
  const others = Object.values(state.players)
    .filter((p) => p.clubId !== state.userClubId)
    .sort((a, b) => ovr(b) - ovr(a) || a.id.localeCompare(b.id));
  return others[rank]!;
};
const benchPlayer = (state: GameState): Player => {
  const club = otherPlayer(state).clubId;
  const squad = clubPlayers(state, club).sort((a, b) => ovr(b) - ovr(a) || a.id.localeCompare(b.id));
  return squad[squad.length - 1]!;
};

describe('valor de mercado e salários', () => {
  it('o valor sobe com o geral, desce com a idade e com o fim do contrato', () => {
    const s = league();
    const p = structuredClone(clubPlayers(s, s.userClubId)[0]!);
    p.contract.expires = '2030-06-30';
    const base = marketValue(p, 5, 2027);
    const better = structuredClone(p);
    for (const k of Object.keys(better.attributes) as (keyof Player['attributes'])[]) better.attributes[k] += 2;
    expect(marketValue(better, 5, 2027)).toBeGreaterThan(base);
    expect(marketValue({ ...p, age: 33 }, 5, 2027)).toBeLessThan(marketValue({ ...p, age: 24 }, 5, 2027));
    expect(marketValue({ ...p, contract: { ...p.contract, expires: '2027-06-30' } }, 5, 2027)).toBeLessThan(base);
  });

  it('o salário justo fica dentro dos limites de cada divisão', () => {
    const s = league();
    for (const p of Object.values(s.players)) {
      for (let level = 1; level <= 7; level++) {
        const w = fairWage(p, level);
        const [min, max] = wageRange(level);
        expect(w).toBeGreaterThanOrEqual(min);
        expect(w).toBeLessThanOrEqual(max);
      }
    }
  });

  it('nos distritais muitos jogadores recebem quase nada', () => {
    const s = league();
    const wages = Object.values(s.players).map((p) => p.contract.wage);
    const tiny = wages.filter((w) => w <= 50).length;
    expect(tiny / wages.length).toBeGreaterThan(0.3);
    expect(Math.max(...wages)).toBeLessThanOrEqual(wageRange(5)[1]);
  });
});

describe('mercado', () => {
  it('janelas: verão (julho-agosto) e inverno (janeiro)', () => {
    const s = league();
    expect(windowOpen(s, '2026-07-15')).toBe(true);
    expect(windowOpen(s, '2026-08-31')).toBe(true);
    expect(windowOpen(s, '2026-09-01')).toBe(false);
    expect(windowOpen(s, '2027-01-20')).toBe(true);
    expect(windowOpen(s, '2027-03-01')).toBe(false);
  });

  it('há jogadores livres e a pesquisa filtra por posição, idade, geral e preço', () => {
    const s = league();
    expect(Object.keys(s.market.freeAgents).length).toBeGreaterThan(30);
    const gks = searchPlayers(s, { position: 'GR', maxAge: 28 });
    expect(gks.length).toBeGreaterThan(0);
    for (const r of gks) {
      expect(r.player.position === 'GR' || r.player.secondaryPositions.includes('GR')).toBe(true);
      expect(r.player.age).toBeLessThanOrEqual(28);
    }
    const cheap = searchPlayers(s, { maxPrice: 0 });
    expect(cheap.every((r) => r.price === 0 && r.player.clubId === FREE_CLUB)).toBe(true);
    const good = searchPlayers(s, { minOverall: 45 });
    expect(good.every((r) => r.overall[1] >= 45)).toBe(true);
  });

  it('comprar: o clube aceita, o jogador assina e o dinheiro muda de mãos', () => {
    const s = league();
    rich(s);
    const target = otherPlayer(s, 3);
    const seller = target.clubId;
    const sellerBefore = s.finance.balances[seller]!;
    const price = askingPrice(s, target);
    expect(makeOffer(s, target.id, { kind: 'transfer', fee: Math.round(price * 0.3) }).status).toBe('rejected');
    const answer = makeOffer(s, target.id, { kind: 'transfer', fee: price });
    expect(answer.status).toBe('accepted');
    const want = contractDemand(s, target, 'transfer');
    const signed = offerContract(s, want);
    expect(signed.status).toBe('signed');
    expect(s.players[target.id]!.clubId).toBe(s.userClubId);
    expect(s.finance.balances[seller]).toBe(sellerBefore + price);
    expect(s.finance.balances[s.userClubId]).toBe(10_000_000 - price - want.signingBonus);
    expect(s.market.history.at(-1)?.toClubId).toBe(s.userClubId);
    expect(knowledgeOf(s, s.players[target.id]!)).toBe(1);
  });

  it('negociação: contraproposta do jogador e desistência ao fim de 3 rondas', () => {
    const s = league();
    rich(s);
    const target = otherPlayer(s, 5);
    makeOffer(s, target.id, { kind: 'transfer', fee: askingPrice(s, target) });
    const want = contractDemand(s, target, 'transfer');
    const low = { ...want, wage: Math.round(want.wage * 0.85), signingBonus: 0 };
    const first = offerContract(s, low);
    expect(first.status).toBe('counter');
    offerContract(s, low);
    const third = offerContract(s, low);
    expect(third.status).toBe('rejected');
    expect(s.market.deal).toBeNull();
    expect(s.players[target.id]!.clubId).not.toBe(s.userClubId);
  });

  it('a direção trava salários acima do orçamento', () => {
    const s = league();
    s.finance.budget.wageMonthly = wageBill(s, s.userClubId);
    const free = Object.values(s.market.freeAgents).find((p) => contractDemand(s, p, 'free').wage > 0)!;
    makeOffer(s, free.id, { kind: 'transfer', fee: 0 });
    const r = offerContract(s, contractDemand(s, free, 'free'));
    expect(r.status).toBe('rejected');
  });

  it('jogadores livres assinam com o mercado fechado; transferências não', () => {
    const s = league();
    rich(s);
    playUntil(s, '2026-10');
    expect(windowOpen(s)).toBe(false);
    expect(() => makeOffer(s, otherPlayer(s).id, { kind: 'transfer', fee: 1 })).toThrow(/fechado/);
    const free = Object.values(s.market.freeAgents)[0]!;
    expect(makeOffer(s, free.id, { kind: 'transfer', fee: 0 }).status).toBe('accepted');
    expect(offerContract(s, contractDemand(s, free, 'free')).status).toBe('signed');
    expect(s.players[free.id]?.clubId).toBe(s.userClubId);
    expect(s.market.freeAgents[free.id]).toBeUndefined();
  });

  it('empréstimo: titulares não; suplentes sim, com parte do salário, e voltam no fim da época', () => {
    const s = league();
    rich(s);
    expect(makeOffer(s, otherPlayer(s).id, { kind: 'loan', fee: 0, wageShare: 1 }).status).toBe('rejected');
    const p = benchPlayer(s);
    expect(makeOffer(s, p.id, { kind: 'loan', fee: 0, wageShare: 0.3 }).status).toBe('rejected');
    expect(makeOffer(s, p.id, { kind: 'loan', fee: 0, wageShare: 0.5 }).status).toBe('accepted');
    const from = p.clubId;
    completeLoan(s);
    expect(s.players[p.id]!.clubId).toBe(s.userClubId);
    expect(s.players[p.id]!.loan).toEqual({ fromClubId: from, until: '2027-06-30', wageShare: 0.5 });
    s.board.confidence = 100;
    playRestOfSeason(s);
    startNextSeason(s);
    expect(s.players[p.id]?.clubId ?? s.market.freeAgents[p.id]?.clubId).not.toBe(s.userClubId);
    expect(s.players[p.id]?.loan).toBeUndefined();
  });

  it('troca: o jogador do plantel conta para o valor e vai para o outro clube', () => {
    const s = league();
    rich(s);
    const target = otherPlayer(s, 8);
    const seller = target.clubId;
    const mine = clubPlayers(s, s.userClubId).sort((a, b) => ovr(b) - ovr(a))[0]!;
    const fee = Math.round(askingPrice(s, target) * 0.6);
    const answer = makeOffer(s, target.id, { kind: 'swap', fee, swapPlayerId: mine.id });
    if (answer.status === 'counter') {
      const again = makeOffer(s, target.id, { kind: 'swap', fee: answer.fee, swapPlayerId: mine.id });
      expect(again.status).toBe('accepted');
    } else expect(answer.status).toBe('accepted');
    expect(offerContract(s, contractDemand(s, target, 'swap')).status).toBe('signed');
    expect(s.players[mine.id]!.clubId).toBe(seller);
    expect(s.players[target.id]!.clubId).toBe(s.userClubId);
  });

  it('aceitar a contraproposta de um clube fecha sempre o negócio', () => {
    const s = league();
    rich(s);
    const mine = clubPlayers(s, s.userClubId).sort((a, b) => ovr(b) - ovr(a))[0]!;
    let counters = 0;
    for (let i = 0; i < 12; i++) {
      const target = otherPlayer(s, i);
      for (const kind of ['transfer', 'swap'] as const) {
        const fee = Math.round(askingPrice(s, target) * (kind === 'swap' ? 0.55 : 0.8));
        const swapPlayerId = kind === 'swap' ? mine.id : null;
        const answer = makeOffer(s, target.id, { kind, fee, swapPlayerId });
        if (answer.status === 'accepted') cancelDeal(s);
        if (answer.status !== 'counter') continue;
        counters++;
        expect(makeOffer(s, target.id, { kind, fee: answer.fee, swapPlayerId }).status).toBe('accepted');
        cancelDeal(s);
      }
    }
    expect(counters).toBeGreaterThan(0);
  });

  it('vender: os clubes da IA fazem propostas e aceitar dá dinheiro', () => {
    const s = league();
    for (const p of clubPlayers(s, s.userClubId)) p.listed = true;
    aiOffersForUser(s, '2026-07-20');
    const offer = s.market.incoming.find((o) => o.status === 'open');
    expect(offer).toBeDefined();
    const before = s.finance.balances[s.userClubId]!;
    answerIncoming(s, offer!.id, true);
    expect(s.players[offer!.playerId]?.clubId).not.toBe(s.userClubId);
    expect(s.finance.balances[s.userClubId]).toBe(before + offer!.fee);
  });

  it('emprestar e dispensar jogadores do plantel', () => {
    const s = league();
    const squad = clubPlayers(s, s.userClubId).sort((a, b) => ovr(a) - ovr(b));
    const out = squad[0]!;
    const club = loanOut(s, out.id);
    expect(s.players[out.id]!.clubId).toBe(club);
    expect(s.players[out.id]!.loan?.fromClubId).toBe(s.userClubId);
    const gone = squad[1]!;
    const before = s.finance.balances[s.userClubId]!;
    const cost = releasePlayer(s, gone.id);
    expect(s.market.freeAgents[gone.id]?.clubId).toBe(FREE_CLUB);
    expect(s.finance.balances[s.userClubId]).toBe(before - cost);
  });

  it('renovar contrato e saída em fim de contrato de quem não renova', () => {
    const s = league();
    const expiring = expiringContracts(s);
    expect(expiring.length).toBeGreaterThan(1);
    const keep = expiring[0]!;
    const want = startRenewal(s, keep.id);
    s.finance.budget.wageMonthly = 1_000_000;
    expect(offerContract(s, want).status).toBe('signed');
    expect(s.players[keep.id]!.contract.expires > '2027-06-30').toBe(true);
    s.board.confidence = 100;
    playRestOfSeason(s);
    startNextSeason(s);
    expect(s.players[keep.id]?.clubId).toBe(s.userClubId);
    const leaver = expiring[1]!;
    expect(s.players[leaver.id]?.clubId).not.toBe(s.userClubId);
  });
});

describe('prospeção', () => {
  it('jogadores de fora aparecem como intervalos que contêm o valor real', () => {
    const s = newGame({ world: world(), userClubId: 'grandolense', managerName: 'T', seed: 3 });
    const far = Object.values(s.players).find((p) => s.clubs[p.clubId]!.divisionId !== s.clubs[s.userClubId]!.divisionId)!;
    expect(knowledgeOf(s, far)).toBe(0);
    const [lo, hi] = attributeRange(s, far, 'passing');
    expect(hi - lo).toBeGreaterThanOrEqual(4);
    expect(far.attributes.passing).toBeGreaterThanOrEqual(lo);
    expect(far.attributes.passing).toBeLessThanOrEqual(hi);
    const o = overallRange(s, far);
    expect(ovr(far)).toBeGreaterThanOrEqual(o[0]);
    expect(ovr(far)).toBeLessThanOrEqual(o[1]);
    // Os do próprio plantel conhecem-se.
    const mine = clubPlayers(s, s.userClubId)[0]!;
    expect(attributeRange(s, mine, 'passing')).toEqual([mine.attributes.passing, mine.attributes.passing]);
  });

  it('observar custa dinheiro e tempo; depois os atributos ficam exatos', () => {
    const s = newGame({ world: world(), userClubId: 'grandolense', managerName: 'T', seed: 3 });
    const far = Object.values(s.players).find((p) => s.clubs[p.clubId]!.divisionId !== s.clubs[s.userClubId]!.divisionId)!;
    const before = s.finance.balances[s.userClubId]!;
    startScouting(s, far);
    expect(s.finance.balances[s.userClubId]).toBeLessThan(before);
    expect(() => startScouting(s, far)).toThrow();
    playDay(s);
    playDay(s);
    playDay(s);
    expect(s.scouting.known[far.id]).toBe(1);
    expect(attributeRange(s, far, 'passing')).toEqual([far.attributes.passing, far.attributes.passing]);
    expect(s.inbox.some((m) => m.title.includes(far.name))).toBe(true);
  });
});

describe('finanças', () => {
  it('a assistência nunca passa da lotação e o mês fica nas contas', () => {
    const s = league();
    for (const c of Object.values(s.clubs)) {
      for (let i = 0; i < 5; i++) expect(attendance(s, c.id, s.userClubId, i)).toBeLessThanOrEqual(c.capacity);
    }
    closeMonth(s, '2026-07');
    const l = s.finance.ledger.find((x) => x.month === '2026-07')!;
    expect(l.income.sponsors).toBeGreaterThan(0);
    expect(l.expense.wages).toBe(wageBill(s, s.userClubId));
  });

  it('uma época enche as contas mensais com bilheteira, deslocações e prémios', () => {
    const s = league();
    s.board.confidence = 100;
    playRestOfSeason(s);
    const months = s.finance.ledger.map((l) => l.month);
    expect(months.length).toBeGreaterThanOrEqual(8);
    const sum = (k: 'gate' | 'travel') => s.finance.ledger.reduce((a, l) => a + (l.income[k as 'gate'] ?? l.expense[k as 'travel'] ?? 0), 0);
    expect(sum('gate')).toBeGreaterThan(0);
    expect(sum('travel')).toBeGreaterThan(0);
  });
});

describe('direção', () => {
  it('meses seguidos no vermelho levam ao despedimento, com propostas de outros clubes', () => {
    const s = league();
    s.finance.balances[s.userClubId] = -1_000_000;
    playUntil(s, '2027-03');
    expect(s.board.fired).toBe(true);
    expect(s.board.offers.length).toBeGreaterThan(0);
    expect(() => playDay(s)).toThrow(/despedido/);
    const next = s.board.offers[0]!.clubId;
    takeJob(s, next);
    expect(s.userClubId).toBe(next);
    expect(s.board.fired).toBe(false);
    expect(clubPlayers(s, next).length).toBeGreaterThanOrEqual(16);
    playDay(s);
  });

  it('a confiança sobe e desce com os resultados', () => {
    const s = league();
    const start = s.board.confidence;
    const before = structuredClone(s.board);
    const rep = s.career.profile.reputation;
    boardSeasonEnd(s, { user: { objectiveMet: true, promoted: true } } as never, 1);
    expect(s.board.confidence).toBeGreaterThan(start);
    expect(s.career.profile.reputation).toBeGreaterThan(rep);
    s.board = before;
    boardSeasonEnd(s, { user: { objectiveMet: false, relegated: true } } as never, 0);
    expect(s.board.confidence).toBeLessThan(start);
  });

  it('um treinador com boa reputação recebe propostas de divisões acima', () => {
    const s = newGame({ world: world(), userClubId: 'grandolense', managerName: 'T', seed: 4 });
    s.career.profile.reputation = 70;
    s.career.profile.licence = 4;
    const offers = managerOffers(s, 'up');
    expect(offers.length).toBeGreaterThan(0);
    const level = (id: string) => s.divisions[s.clubs[id]!.divisionId]!.level;
    for (const c of offers) expect(level(c.id)).toBeLessThan(level(s.userClubId));
    fire(s, 'Teste.');
    for (const o of s.board.offers) expect(level(o.clubId)).toBeGreaterThanOrEqual(level(s.userClubId));
  });
});

describe('economia a longo prazo', () => {
  it('10 épocas: nenhum clube com saldo infinito e salários dentro dos limites da divisão', () => {
    const s = newGame({ world: world(), userClubId: 'grandolense', managerName: 'T', seed: 7 });
    for (let i = 0; i < 10; i++) {
      playRestOfSeason(s);
      startNextSeason(s);
      for (const [id, balance] of Object.entries(s.finance.balances)) {
        expect(Number.isFinite(balance), id).toBe(true);
        const club = s.clubs[id]!;
        const level = s.divisions[club.divisionId]!.level;
        const revenue = revenueOf(level, club.reputation);
        // Os clubes da IA ficam perto da sua receita; o do jogador (sem gestão) tem mais folga.
        const limit = id === s.userClubId ? revenue * 8 + 100_000 : revenue * 4 + 50_000;
        expect(Math.abs(balance), `${club.name}: ${balance}`).toBeLessThan(limit);
      }
      for (const p of Object.values(s.players)) {
        const level = s.divisions[s.clubs[p.clubId]!.divisionId]!.level;
        expect(p.contract.wage, `${p.name} (nível ${level})`).toBeLessThanOrEqual(wageCap(level));
      }
    }
  }, 120_000);
});

describe('gravação v5', () => {
  it('grava e carrega com finanças, mercado, prospeção e direção', () => {
    const s = league();
    rich(s);
    const free = Object.values(s.market.freeAgents)[0]!;
    makeOffer(s, free.id, { kind: 'transfer', fee: 0 });
    playDay(s);
    const loaded = parseSave(serializeGame(s));
    expect(loaded).toEqual(JSON.parse(serializeGame(s)));
  });

  it('uma gravação v4 ganha economia ao carregar', () => {
    const s = league();
    playDay(s);
    const raw = JSON.parse(serializeGame(s)) as Record<string, unknown>;
    delete raw.finance;
    delete raw.market;
    delete raw.scouting;
    delete raw.board;
    raw.version = 4;
    const loaded = parseSave(JSON.stringify(raw));
    expect(Object.keys(loaded.finance.balances).length).toBe(Object.keys(loaded.clubs).length);
    expect(Object.keys(loaded.market.freeAgents).length).toBeGreaterThan(0);
    expect(loaded.finance.budget.wageMonthly).toBeGreaterThan(0);
    playDay(loaded);
  });
});

describe('manutenção do estádio', () => {
  it('um estádio enorme não arruína um clube da II Divisão', () => {
    expect(maintenanceCost(21_498, 6, 30_000)).toBe(1000);
    expect(maintenanceCost(500, 6, 30_000)).toBeLessThan(1000);
  });
});

describe('prémios de liga', () => {
  it('nos distritais o prémio é pequeno; nas ligas profissionais é maior', () => {
    expect(prizeShare(6)).toBeLessThan(prizeShare(3));
    expect(prizeShare(3)).toBeLessThan(prizeShare(1));
    // Campeão distrital: menos de 10% da receita de um clube médio da divisão.
    expect(prizeShare(5) * 1.6).toBeLessThan(0.1);
  });
});
