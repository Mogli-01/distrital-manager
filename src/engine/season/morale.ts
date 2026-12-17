// Moral e balneário: a moral sobe com vitórias e minutos e desce com banco e
// derrotas. Jogadores importantes sem jogar pedem conversa (3 respostas).

import type { Player } from '../../data/schemas';
import type { MatchOutput } from '../match/types';
import { overallFor } from '../overall';
import { addMessage } from './inbox';
import { clubSquad, teamSheet, type SquadIndex } from './lineupEdit';
import { edge } from './coachProfile';
import { rivalryBetween } from './rivalry';
import type { GameState, InboxMessage } from './types';

export const MORALE_BASE = 65;
/** Jogos seguidos no banco até um jogador importante pedir conversa. */
export const BENCH_STREAK_TALK = 3;
/** Jornadas entre dois pedidos de conversa do mesmo jogador. */
const TALK_COOLDOWN = 6;
/** Pedidos de conversa por responder ao mesmo tempo (no máximo). */
export const MAX_PENDING_TALKS = 2;
/** Jornadas para cumprir uma promessa de minutos. */
export const PROMISE_ROUNDS = 3;

const clamp = (v: number) => Math.round(Math.min(100, Math.max(0, v)));

const available = (state: GameState, id: string) => {
  const s = state.status[id];
  return !s || (s.injury === 0 && s.suspension === 0);
};

const byOverall = (a: Player, b: Player) =>
  overallFor(b.attributes, b.position) - overallFor(a.attributes, a.position) || a.id.localeCompare(b.id);

/**
 * Os "importantes": o onze que o adjunto escolheria (os melhores disponíveis para
 * cada lugar da formação). Um terceiro guarda-redes nunca conta como importante.
 */
export function keyPlayers(state: GameState, clubId: string, index?: SquadIndex): Set<string> {
  const auto = clubId === state.userClubId ? { ...state, userLineup: null } : state;
  return new Set(teamSheet(auto, clubId, undefined, index).lineup.map((l) => l.player.id));
}

export function moraleLabel(morale: number): string {
  if (morale >= 80) return 'Excelente';
  if (morale >= 65) return 'Boa';
  if (morale >= 45) return 'Normal';
  if (morale >= 30) return 'Baixa';
  return 'Muito baixa';
}

/** Atualiza a moral dos dois plantéis depois de um jogo. */
export function applyMatchMorale(state: GameState, homeId: string, awayId: string, out: MatchOutput, index?: SquadIndex): void {
  // Num dérbi, ganhar ou perder pesa a dobrar.
  const weight = rivalryBetween(state, homeId, awayId) > 0 ? 2 : 1;
  const sides = [
    { clubId: homeId, gf: out.homeGoals, ga: out.awayGoals },
    { clubId: awayId, gf: out.awayGoals, ga: out.homeGoals },
  ];
  for (const { clubId, gf, ga } of sides) {
    // O treinador motivador puxa a moral para cima; o disciplinador evita amuos no banco.
    const mine = clubId === state.userClubId && !state.board.fired;
    const base = MORALE_BASE + (mine ? edge(state.career.profile, 'motivation') * 0.8 : 0);
    const sulk = mine ? 1 - edge(state.career.profile, 'discipline') * 0.04 : 1;
    const result = (gf > ga ? 3 : gf < ga ? -3 : 0) * weight;
    const important = keyPlayers(state, clubId, index);
    for (const p of clubSquad(state, clubId, index)) {
      const rating = out.ratings[p.id];
      let d: number;
      if (rating !== undefined) {
        d = 1 + result + (rating >= 7.5 ? 2 : rating <= 5.5 ? -2 : 0);
      } else if (!available(state, p.id)) {
        d = result * 0.5;
      } else {
        d = result * 0.5 - (important.has(p.id) ? 3 : 1) * sulk;
      }
      // Puxa devagar para o valor normal, para não ficar preso nos extremos.
      d += (base - p.morale) * 0.05;
      p.morale = clamp(p.morale + d);
    }
  }
}

// ---------------------------------------------------------------- conversas

export const TALK_OPTIONS = [
  'Vais ter a tua oportunidade nos próximos jogos.',
  'Tens de mostrar mais nos treinos.',
  'Neste momento há outros à tua frente.',
] as const;

/**
 * Depois de cada jogo do clube do jogador: conta jogos no banco, cria pedidos
 * de conversa e verifica promessas.
 */
export function updateDressingRoom(state: GameState, out: MatchOutput): void {
  const d = state.dressing;
  const round = state.season.nextRound;
  const important = keyPlayers(state, state.userClubId);
  let pendingTalks = state.inbox.filter((m) => m.talk && m.talk.answer === null).length;
  for (const p of clubSquad(state, state.userClubId)) {
    const played = out.ratings[p.id] !== undefined;
    d.benchStreak[p.id] = played || !available(state, p.id) ? 0 : (d.benchStreak[p.id] ?? 0) + 1;

    const deadline = d.promises[p.id];
    if (deadline !== undefined) {
      if (played) delete d.promises[p.id];
      else if (round >= deadline) {
        delete d.promises[p.id];
        p.morale = clamp(p.morale - 12);
        addMessage(state, 'player', `${p.name}: "Prometeste-me minutos e continuo no banco."`, {
          body: 'A promessa não foi cumprida. A moral do jogador caiu.',
        });
      }
    }

    const pending = state.inbox.some((m) => m.talk?.playerId === p.id && m.talk.answer === null);
    const last = d.lastTalk[p.id];
    if (
      pendingTalks < MAX_PENDING_TALKS &&
      important.has(p.id) &&
      (d.benchStreak[p.id] ?? 0) >= BENCH_STREAK_TALK &&
      !pending &&
      d.promises[p.id] === undefined &&
      (last === undefined || round - last >= TALK_COOLDOWN)
    ) {
      d.lastTalk[p.id] = round;
      pendingTalks++;
      addMessage(state, 'player', `${p.name} quer falar contigo`, {
        body: `"Mister, estou há ${d.benchStreak[p.id]} jogos sem jogar. Acho que mereço mais minutos."`,
        talk: { playerId: p.id, answer: null },
      });
    }
  }
}

export interface TalkResult {
  morale: number;
  reply: string;
}

/** Efeito de cada resposta (determinístico, depende da idade e do estatuto do jogador). */
export function talkEffect(state: GameState, player: Player, answer: number): TalkResult {
  const rank = clubSquad(state, player.clubId).sort(byOverall).findIndex((p) => p.id === player.id);
  if (answer === 0) return { morale: 10, reply: 'Obrigado, mister. Vou estar pronto.' };
  if (answer === 1) {
    return player.age <= 23
      ? { morale: 5, reply: 'Percebo. Vou trabalhar ainda mais.' }
      : { morale: -6, reply: 'Trabalho tanto como os outros. Não concordo.' };
  }
  return rank < 5
    ? { morale: -10, reply: 'Sou dos melhores do plantel. Isto não é justo.' }
    : { morale: 2, reply: 'Pelo menos foi sincero comigo.' };
}

/** Responde a um pedido de conversa. Devolve a mensagem atualizada. */
export function answerTalk(state: GameState, messageId: number, answer: number): InboxMessage {
  const message = state.inbox.find((m) => m.id === messageId);
  if (!message?.talk) throw new Error('Esta mensagem não é um pedido de conversa');
  if (message.talk.answer !== null) throw new Error('Já respondeste a esta conversa');
  if (!Number.isInteger(answer) || answer < 0 || answer >= TALK_OPTIONS.length) throw new Error('Resposta inválida');
  const player = state.players[message.talk.playerId];
  message.read = true;
  if (!player || player.clubId !== state.userClubId) {
    message.talk = { ...message.talk, answer, reply: 'O jogador já não está no clube.' };
    return message;
  }
  const effect = talkEffect(state, player, answer);
  player.morale = clamp(player.morale + effect.morale);
  if (answer === 0) state.dressing.promises[player.id] = state.season.nextRound + PROMISE_ROUNDS - 1;
  state.dressing.benchStreak[player.id] = 0;
  message.talk = { ...message.talk, answer, reply: effect.reply };
  return message;
}
