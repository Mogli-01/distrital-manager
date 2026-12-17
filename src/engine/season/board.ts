// Direção: confiança no treinador (resultados e finanças), despedimento,
// propostas de outros clubes e mudança de clube.

import { roundMoney } from './economy';
import { levelOfClub, setBudget, wageBill } from './finance';
import { recordArrival } from './clubHistory';
import { emptyFans } from './fans';
import { emptyPress } from './press';
import { celebrate, closeSpell, missingLicence, openSpell, resetStaff } from './career';
import { createOffer, managerOffers, offerDeadline } from './coachMarket';
import { changeReputation, type ExitReason } from './coachProfile';
import { addMessage, currentDate } from './inbox';
import { emptyMarket } from './market';
import { objectiveFor } from './objectives';
import { fillJuniors } from './juniors';
import { ensureSquad } from './pyramid';
import type { BoardState, GameState, SeasonSummary } from './types';

export const START_CONFIDENCE = 60;
export const FIRE_CONFIDENCE = 15;
/** Meses seguidos com saldo negativo até ao despedimento. */
export const FIRE_NEGATIVE_MONTHS = 6;

const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));

export function emptyBoard(): BoardState {
  return { confidence: START_CONFIDENCE, fired: false, offers: [] };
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
  if (missingLicence(state)) change(state, -1);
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

/** Saída do clube: o treinador fica à espera de uma proposta para continuar. */
export function fire(state: GameState, reason: string, how: ExitReason = 'sacked'): void {
  if (state.board.fired) return;
  state.board.fired = true;
  closeSpell(state, how);
  const penalty = how === 'sacked' ? -8 : how === 'resigned' ? -2 : 0;
  changeReputation(state.career.profile, penalty, levelOfClub(state, state.userClubId), currentDate(state));
  unemployedOffers(state);
  const club = state.clubs[state.userClubId]?.name ?? 'O clube';
  const title = how === 'sacked' ? `${club} despediu-te` : how === 'resigned' ? `Deixaste o ${club}` : `Acabou o teu contrato com o ${club}`;
  addMessage(state, 'board', title, { body: reason });
}

/** Propostas para quem está sem clube. */
export function unemployedOffers(state: GameState, key = ''): void {
  state.board.offers = managerOffers(state, 'down', 3, key).map((c) => createOffer(state, c, offerDeadline(state)));
}

/** O treinador demite-se. */
export function resign(state: GameState): void {
  if (state.board.fired) throw new Error('Já não tens clube.');
  fire(state, 'Saíste por tua vontade. Escolhe o teu próximo clube.', 'resigned');
}

/** Fim de época: objetivo, subida ou descida mexem na confiança e na reputação. */
export function boardSeasonEnd(state: GameState, summary: SeasonSummary, cupsWon: number): void {
  if (state.board.fired) return;
  const u = summary.user;
  let delta = u.objectiveMet ? 15 : -20;
  let rep = u.objectiveMet ? (exceeded(summary) ? 7 : 4) : -4;
  if (u.promoted) {
    delta += 15;
    rep += 8;
  }
  if (u.relegated) {
    delta -= 20;
    rep -= 6;
  }
  delta += cupsWon * 8;
  // Cada título, seja a liga ou uma taça.
  rep += Math.max(cupsWon, summary.titles?.length ?? 0) * 4;
  // Uma época inteira sem a licença exigida.
  if (missingLicence(state) && !state.career.course) delta -= 15;
  changeReputation(state.career.profile, rep, levelOfClub(state, state.userClubId), `${state.season.year + 1}-06-30`);
  change(state, delta);
  checkFiring(state, 'season');
  if (state.board.fired) return;
  if (state.board.confidence < START_CONFIDENCE) state.board.confidence = Math.max(state.board.confidence, 35);
}

/** Fez mais do que a direção pedia? */
function exceeded(summary: SeasonSummary): boolean {
  const { objective, position, promoted } = summary.user;
  if (objective === 'topHalf') return !!promoted;
  const teams = summary.divisions?.[0]?.table.length ?? 0;
  return objective === 'survive' && position <= Math.ceil(teams / 2);
}

/** No arranque da época nova: propostas para quem ficou sem clube ou fez uma boa época. */
export function seasonOffers(state: GameState, summary: SeasonSummary): void {
  if (state.board.fired) {
    unemployedOffers(state);
    return;
  }
  const deadline = `${state.season.year}-08-31`;
  const clubs = summary.user.objectiveMet ? managerOffers(state, 'up') : [];
  state.board.offers = clubs.map((c) => createOffer(state, c, deadline));
  if (clubs.length === 0) return;
  addMessage(state, 'career', `${clubs.length === 1 ? 'Um clube quer' : `${clubs.length} clubes querem`} contratar-te`, {
    body: `${clubs.map((c) => c.name).join(', ')}. Vê as propostas em Carreira. Tens até 31 de agosto para responder.`,
  });
}

/** Aceita uma proposta: o treinador muda de clube (a meio ou no fim da época). */
export function takeJob(state: GameState, clubId: string): void {
  const offer = state.board.offers.find((o) => o.clubId === clubId);
  if (!offer) throw new Error('Este clube não te fez proposta.');
  const club = state.clubs[clubId];
  if (!club) throw new Error('Clube não encontrado.');
  const old = state.clubs[state.userClubId];
  closeSpell(state, 'moved');
  state.userClubId = clubId;
  ensureSquad(state, clubId);
  state.userLineup = null;
  state.setPieces = {};
  state.juniors = {};
  fillJuniors(state);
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
  // As conversas com jogadores do clube antigo ficam para trás.
  state.inbox = state.inbox.filter((m) => !m.talk || m.talk.answer !== null);
  // Quem entra a meio da época (janeiro a junho) tem contrato a partir da época seguinte.
  const firstSeason = Number(currentDate(state).slice(5, 7)) < 7 ? state.season.year + 1 : state.season.year;
  state.career.contract = { wage: offer.wage, until: firstSeason + offer.years };
  state.career.profile.records.seasonMatches = 0;
  state.career.profile.records.seasonLosses = 0;
  openSpell(state);
  resetStaff(state);
  recordArrival(state);
  celebrate(state);
  addMessage(state, 'board', `Bem-vindo ao ${club.name}, ${state.managerName}!`, {
    body: `${old ? `Deixas o ${old.name}. ` : ''}Orçamento salarial: ${state.finance.budget.wageMonthly.toLocaleString('pt-PT')} €/mês.`,
  });
}

/** Recusa uma proposta. */
export function declineOffer(state: GameState, clubId: string): void {
  state.board.offers = state.board.offers.filter((o) => o.clubId !== clubId);
}
