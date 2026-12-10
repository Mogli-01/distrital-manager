// Direção: confiança no treinador (resultados e finanças), despedimento,
// propostas de outros clubes e mudança de clube.

import type { Club } from '../../data/schemas';
import { createRng, deriveSeed } from '../rng';
import { roundMoney } from './economy';
import { levelOfClub, setBudget, wageBill } from './finance';
import { recordArrival } from './clubHistory';
import { emptyFans } from './fans';
import { emptyPress } from './press';
import { addMessage } from './inbox';
import { emptyMarket } from './market';
import { objectiveFor } from './objectives';
import { ensureSquad } from './pyramid';
import type { BoardState, GameState, SeasonSummary } from './types';

export const START_CONFIDENCE = 60;
export const FIRE_CONFIDENCE = 15;
/** Meses seguidos com saldo negativo até ao despedimento. */
export const FIRE_NEGATIVE_MONTHS = 6;

const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));

/** Reputação inicial do treinador pelo nível do clube. */
export const startingManagerRep = (level: number) => clamp(20 + (7 - level) * 8);

export function emptyBoard(level = 5): BoardState {
  return { confidence: START_CONFIDENCE, managerRep: startingManagerRep(level), fired: false, offers: [] };
}

export function confidenceLabel(c: number): string {
  if (c >= 80) return 'Total';
  if (c >= 60) return 'Boa';
  if (c >= 40) return 'Razoável';
  if (c >= 25) return 'Fraca';
  return 'Muito fraca';
}

function change(state: GameState, delta: number) {
  state.board.confidence = Math.round(clamp(state.board.confidence + delta) * 10) / 10;
}

const WEIGHTS: Record<GameState['season']['objective'], [number, number]> = {
  survive: [2.5, 1.5],
  topHalf: [2, 2],
  promotion: [1.5, 2.5],
  title: [1.5, 3],
};

/** Depois de cada jogo do clube do jogador. */
export function boardAfterMatch(state: GameState, goalsFor: number, goalsAgainst: number, knockout: boolean): void {
  if (state.board.fired) return;
  const diff = goalsFor - goalsAgainst;
  // Quem luta para não descer é menos castigado pelas derrotas (e mais elogiado pelas vitórias).
  const [win, loss] = WEIGHTS[state.season.objective];
  const delta = diff > 0 ? win : diff < 0 ? -loss : 0;
  change(state, knockout ? delta / 2 : delta);
  checkFiring(state, 'results');
}

/** No fecho de cada mês: as contas pesam na confiança. */
export function boardMonth(state: GameState, month: string): void {
  if (state.board.fired) return;
  const id = state.userClubId;
  const balance = state.finance.balances[id] ?? 0;
  const overBudget = wageBill(state, id) > state.finance.budget.wageMonthly * 1.05;
  if (balance < 0) change(state, -3);
  else if (!overBudget) change(state, 0.5);
  if (overBudget) change(state, -2);
  // Bancada contente segura o treinador; bancada revoltada pede a cabeça dele.
  if (state.fans.mood >= 75) change(state, 1);
  else if (state.fans.mood <= 25) change(state, -1.5);
  const neg = state.finance.negativeMonths;
  if (neg === 3) {
    addMessage(state, 'board', 'A direção está preocupada com as contas', {
      body: `Fechámos ${neg} meses seguidos com saldo negativo. Se continuar assim, a direção toma medidas.`,
    });
  }
  if (month.endsWith('-12')) contractWarning(state);
  checkFiring(state, 'money');
}

function contractWarning(state: GameState) {
  const end = `${state.season.year + 1}-06-30`;
  const names = Object.values(state.players)
    .filter((p) => p.clubId === state.userClubId && !p.loan && p.contract.expires <= end)
    .map((p) => p.name);
  if (names.length === 0) return;
  addMessage(state, 'assistant', `${names.length} contrato${names.length > 1 ? 's' : ''} a acabar no fim da época`, {
    body: `${names.join(', ')}. Renova no Mercado quem quiseres manter; os outros saem livres em junho.`,
  });
}

function checkFiring(state: GameState, cause: 'results' | 'money' | 'season') {
  if (state.board.fired) return;
  const money = state.finance.negativeMonths >= FIRE_NEGATIVE_MONTHS;
  const results = state.board.confidence <= FIRE_CONFIDENCE;
  if (!money && !results) return;
  if (cause === 'money' && !money) return;
  fire(state, money ? 'As contas estão no vermelho há demasiado tempo.' : 'Os resultados não convencem a direção.');
}

/** Despedimento: o treinador tem de escolher uma das propostas. */
export function fire(state: GameState, reason: string): void {
  state.board.fired = true;
  state.board.managerRep = clamp(state.board.managerRep - 8);
  state.board.offers = managerOffers(state, 'down').map((c) => c.id);
  const club = state.clubs[state.userClubId]?.name ?? 'O clube';
  addMessage(state, 'board', `${club} despediu-te`, {
    body: `${reason} Tens ${state.board.offers.length} propostas de outros clubes: escolhe uma para continuar.`,
  });
}

/** Fim de época: objetivo, subida ou descida mexem na confiança e na reputação. */
export function boardSeasonEnd(state: GameState, summary: SeasonSummary, cupsWon: number): void {
  const u = summary.user;
  let delta = u.objectiveMet ? 15 : -20;
  let rep = u.objectiveMet ? 4 : -4;
  if (u.promoted) {
    delta += 15;
    rep += 8;
  }
  if (u.relegated) {
    delta -= 20;
    rep -= 6;
  }
  delta += cupsWon * 8;
  rep += cupsWon * 4;
  state.board.managerRep = clamp(state.board.managerRep + rep);
  change(state, delta);
  checkFiring(state, 'season');
  if (state.board.fired) return;
  if (state.board.confidence < START_CONFIDENCE) state.board.confidence = Math.max(state.board.confidence, 35);
  // Propostas de clubes maiores para o treinador.
  const offers = u.objectiveMet ? managerOffers(state, 'up') : [];
  state.board.offers = offers.map((c) => c.id);
  if (offers.length > 0) {
    addMessage(state, 'board', `${offers.length === 1 ? 'Um clube quer' : `${offers.length} clubes querem`} contratar-te`, {
      body: `${offers.map((c) => c.name).join(', ')}. Vê as propostas no separador Clube (Direção). Se não responderes, ficam sem efeito no início da época.`,
    });
  }
}

/** Nível mais alto a que a reputação do treinador chega. */
export const reachLevel = (rep: number) => clamp(7 - Math.floor(rep / 14), 1, 7);

/**
 * Clubes interessados no treinador. "up": clubes de divisões acima (até onde a
 * reputação chega); "down": depois de um despedimento, clubes do mesmo nível ou abaixo.
 */
export function managerOffers(state: GameState, dir: 'up' | 'down', count = 3): Club[] {
  const level = levelOfClub(state, state.userClubId);
  const reach = reachLevel(state.board.managerRep);
  const [lo, hi] = dir === 'up' ? [Math.max(reach, 1), level - 1] : [level, Math.min(7, level + 1)];
  const others = Object.values(state.clubs)
    .filter((c) => c.id !== state.userClubId)
    .sort((a, b) => a.reputation - b.reputation || a.id.localeCompare(b.id));
  let candidates = others.filter((c) => {
    const l = levelOfClub(state, c.id);
    return l >= lo && l <= hi;
  });
  // Despedido: há sempre quem queira um treinador (nem que seja de mais longe).
  if (candidates.length === 0 && dir === 'down') candidates = others;
  if (candidates.length === 0) return [];
  const rng = createRng(deriveSeed(state.seed, `manager-offers:${dir}:${state.season.year}:${state.season.date}`));
  // Os clubes mais modestos de cada nível são os que se interessam.
  const pool = candidates.slice(0, Math.max(count * 3, Math.ceil(candidates.length / 3)));
  const wanted = dir === 'up' ? (rng.next() < 0.5 ? 1 : 2) : count;
  const picked: Club[] = [];
  while (picked.length < wanted && pool.length > 0) picked.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]!);
  return picked;
}

/** Aceita uma proposta: o treinador muda de clube (a meio ou no fim da época). */
export function takeJob(state: GameState, clubId: string): void {
  if (!state.board.offers.includes(clubId)) throw new Error('Este clube não te fez proposta.');
  const club = state.clubs[clubId];
  if (!club) throw new Error('Clube não encontrado.');
  const old = state.clubs[state.userClubId];
  state.userClubId = clubId;
  ensureSquad(state, clubId);
  state.userLineup = null;
  state.setPieces = {};
  state.juniors = {};
  state.dressing = { benchStreak: {}, lastTalk: {}, promises: {} };
  state.market = { ...emptyMarket(), freeAgents: state.market.freeAgents, history: state.market.history };
  state.scouting.assignments = [];
  state.finance.ledger = [];
  state.finance.negativeMonths = 0;
  state.finance.balances[clubId] ??= roundMoney(0);
  setBudget(state);
  state.season.objective = objectiveFor(
    Object.values(state.clubs).filter((c) => c.divisionId === club.divisionId),
    state.divisions[club.divisionId]!,
    clubId,
  );
  state.board = { ...state.board, confidence: START_CONFIDENCE, fired: false, offers: [] };
  state.fans = emptyFans();
  state.press = emptyPress();
  recordArrival(state);
  addMessage(state, 'board', `Bem-vindo ao ${club.name}, ${state.managerName}!`, {
    body: `${old ? `Deixas o ${old.name}. ` : ''}Orçamento salarial: ${state.finance.budget.wageMonthly.toLocaleString('pt-PT')} €/mês.`,
  });
}

/** Recusa as propostas em aberto (só quando não foi despedido). */
export function declineOffers(state: GameState): void {
  if (state.board.fired) throw new Error('Foste despedido: tens de escolher um clube.');
  state.board.offers = [];
}
