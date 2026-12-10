// Motor de simulação de jogos, minuto a minuto.
// TypeScript puro e determinístico: mesma seed + mesmo input = mesmo output.
//
// Modelo: a bola está sempre numa zona do campo (grelha de 6 x 4) e cada minuto
// tem várias ações (passe, drible, cruzamento, remate). Cada ação compara os
// atributos de quem tem a bola com os de quem defende essa zona, e a força dos
// setores das duas equipas. Pelo meio há faltas, cartões, penáltis, cantos,
// contra-ataques, lesões, cansaço, substituições e decisões dos treinadores.

import type { Player } from '../../data/schemas';
import type { Position } from '../constants';
import { createRng, deriveSeed, type Rng } from '../rng';
import { ambience, comment, type CommentaryKey } from './commentary';
import { coachTactic, sameTactic } from './coach';
import { contextEffect, type ContextEffect } from './context';
import { assignSlots, slotValue } from './lineup';
import { COLS, framePlayers, layoutSpots, pointIn, ROWS, toPitch, zoneOf, zonePresence, type Spot } from './pitch';
import { ROLES, validRole, type RoleId } from './roles';
import { FORMATION_SLOTS, tacticModifiers } from './tactics';
import type {
  GoalType,
  Intervention,
  MatchContext,
  MatchEvent,
  MatchEventType,
  MatchInput,
  MatchOutput,
  SetPieces,
  Shot,
  Side,
  Tactic,
  TeamStats,
  Touch,
} from './types';

export const MAX_SUBS = 5;

/** Pesos do modelo. Afinados pelos testes de calibração (ver calibration.test.ts). */
export const PARAMS = {
  homeAdvantage: 1.085,
  /** Ações com bola por minuto. */
  actions: 6,
  /** Acerto do passe por zona (da própria área à área adversária). */
  passBase: [0.9, 0.87, 0.82, 0.76, 0.68, 0.62] as readonly number[],
  dribbleBase: [0.84, 0.78, 0.7, 0.62, 0.55, 0.5] as readonly number[],
  forward: 0.46,
  forwardRisk: 0.07,
  longBall: 0.1,
  dribble: 0.2,
  /** Peso da diferença de atributos num duelo, do nível absoluto e da força dos setores. */
  duelSkill: 0.001,
  /** Nas divisões de cima falha-se menos passes; perto da área, defende-se melhor. */
  levelControl: 0.08,
  levelDefence: 0.09,
  edge: 0.02,
  edgeMid: 0.18,
  /** Valor médio dos jogadores de um nível distrital (escala 1-100). */
  levelRef: 51,
  /** Recuperar logo a bola perdida, quem domina o meio-campo (mais nas divisões de cima). */
  regain: 2,
  crossBase: 0.27,
  counter: 0.2,
  shotBox: 0.5,
  shotLong: 0.15,
  onTargetBox: 0.42,
  goalBox: 0.3,
  onTargetLong: 0.29,
  goalLong: 0.17,
  onTargetFinish: 0.008,
  onTargetRatio: 0.06,
  goalSkill: 0.012,
  counterGoal: 0.08,
  ownGoal: 0.006,
  assistChance: 0.85,
  blockedToCorner: 0.28,
  saveToCorner: 0.3,
  crossToCorner: 0.25,
  cornerHeader: 0.24,
  headerOnTarget: 0.33,
  headerGoal: 0.28,
  foulRate: 0.042,
  yellowPerFoul: 0.12,
  redPerFoul: 0.002,
  /** Falta dentro da área que o árbitro assinala. */
  penaltyInBox: 0.22,
  penaltyOnTarget: 0.9,
  penaltyGoal: 0.82,
  /** Livre direto à baliza depois de uma falta perto da área. */
  freeKickShot: 0.2,
  freeKickOnTarget: 0.36,
  freeKickGoal: 0.2,
  /** Efeito da liderança do capitão (decisões + compostura) na força da equipa, por ponto acima de 20. */
  captainLead: 0.0005,
  /** Efeito máximo da forma recente no rendimento. */
  form: 0.03,
  /** Craque: quanto melhor do que a média da equipa tem de ser, e o bónus nos jogos apertados. */
  starGap: 1.12,
  starFinish: 2,
  injuryRate: 0.0014,
  fatigueBase: 0.24,
  subWindows: [58, 66, 74, 82] as readonly number[],
  subFitness: 70,
};

// ---------------------------------------------------------------- estado

interface OnPitch {
  player: Player;
  slot: Position;
  role: RoleId;
  /** Valor do jogador neste lugar, sem cansaço (calculado ao entrar). */
  base: number;
  fitness: number;
  yellows: number;
  /** Lugar no campo e presença em cada zona, com e sem bola. */
  spot: Spot;
  zoneAtt: Float64Array;
  zoneDef: Float64Array;
  /** Craque da equipa. */
  star: boolean;
}

interface TeamState {
  side: Side;
  name: string;
  onPitch: OnPitch[];
  bench: Player[];
  /** Jogadores que já saíram (não podem voltar a entrar). */
  out: Set<string>;
  subsUsed: number;
  tactic: Tactic;
  autoSubs: boolean;
  setPieces: SetPieces;
  stats: Omit<TeamStats, 'possession'>;
  /** Ações com bola (para a posse). */
  possession: number;
  form: Record<string, number>;
  /** Tática com que começou (a IA decide a partir dela). */
  baseTactic: Tactic;
  aiCoach: boolean;
  /** Quão atrevido é o treinador (0-1). */
  boldness: number;
  /** Lesionados que saíram e ainda podem ser substituídos. */
  hurt: OnPitch[];
}

/** Onde está a bola, no referencial de quem a tem (col 5 = área adversária). */
interface Ball {
  side: Side;
  col: number;
  row: number;
  /** Ações de contra-ataque que restam. */
  counter: number;
  /** Último jogador a passar a bola (para a assistência). */
  passer: OnPitch | null;
}

export interface MatchState {
  readonly seed: number;
  readonly neutralVenue: boolean;
  /** Eliminatória: empate dá prolongamento e penáltis. */
  readonly knockout: boolean;
  /** Já se está no prolongamento. */
  extraTime: boolean;
  /** Resultado do desempate por penáltis. */
  shootout: { home: number; away: number } | null;
  readonly rng: Rng;
  readonly textRng: Rng;
  readonly context: MatchContext | undefined;
  readonly teams: Record<Side, TeamState>;
  /** Duração de cada parte com a compensação. */
  readonly halfLength: readonly [number, number];
  /** Minutos já jogados (passos dados). */
  step: number;
  readonly events: MatchEvent[];
  readonly ratingDelta: Map<string, number>;
  /** Quem entrou em campo (para dar nota). */
  readonly appeared: Map<string, Side>;
  readonly players: Map<string, Player>;
  readonly effect: ContextEffect;
  /** Qualidade do jogo (1 = distrital): em cima, quem é melhor domina mais a bola. */
  level: number;
  ball: Ball;
  /** Toques da jogada atual e todos os do último minuto. */
  play: Touch[];
  minuteTouches: Touch[];
  readonly shots: Shot[];
  /** Condição física de quem já saiu de campo, no momento em que saiu. */
  readonly exitFitness: Map<string, number>;
  finished: boolean;
}

/** Vista de uma equipa durante o jogo (para o ecrã ao vivo). */
export interface LiveTeamView {
  name: string;
  onPitch: { player: Player; slot: Position; role: RoleId; fitness: number; yellows: number }[];
  /** Lesionados que saíram e ainda podem ser substituídos. */
  hurt: { player: Player; slot: Position }[];
  bench: Player[];
  subsUsed: number;
  tactic: Tactic;
  goals: number;
}

export function liveTeam(s: MatchState, side: Side): LiveTeamView {
  const t = s.teams[side];
  return {
    name: t.name,
    onPitch: t.onPitch.map((op) => ({ player: op.player, slot: op.slot, role: op.role, fitness: op.fitness, yellows: op.yellows })),
    hurt: t.hurt.map((op) => ({ player: op.player, slot: op.slot })),
    bench: t.bench.filter((p) => !t.out.has(p.id)),
    subsUsed: t.subsUsed,
    tactic: { ...t.tactic },
    goals: t.stats.goals,
  };
}

/** Unidades de ataque e defesa de um 4-4-2 (ver SECTOR_SHARE), para normalizar. */
const ATT_NORM = 3.0;
const DEF_NORM = 4.4;

const other = (side: Side): Side => (side === 'home' ? 'away' : 'home');
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function displayName(p: Player): string {
  return p.anonymized ? `Jogador ${p.number}` : p.name;
}

function enter(team: TeamState, s: MatchState, player: Player, slot: Position, role?: RoleId): OnPitch {
  s.appeared.set(player.id, team.side);
  s.players.set(player.id, player);
  return {
    player,
    slot,
    role: validRole(slot, role),
    base: slotValue(player, slot) * formFactor(team, player),
    fitness: player.fitness,
    yellows: 0,
    spot: { x: 50, y: 50 },
    zoneAtt: NO_ZONES,
    zoneDef: NO_ZONES,
    star: false,
  };
}

const NO_ZONES = new Float64Array(COLS * ROWS);
const formFactor = (team: TeamState, p: Player) => 1 + PARAMS.form * clamp(team.form[p.id] ?? 0, -1, 1);

/** Lugares no campo e craques: volta a calcular-se quando muda quem está em campo. */
function refreshLayout(team: TeamState): void {
  const spots = layoutSpots(team.onPitch.map((op) => op.slot));
  let sum = 0;
  team.onPitch.forEach((op, i) => {
    op.spot = spots[i]!;
    op.zoneAtt = zonePresence(op.spot, op.slot, true);
    op.zoneDef = zonePresence(op.spot, op.slot, false);
    sum += op.base;
  });
  const mean = sum / Math.max(1, team.onPitch.length);
  for (const op of team.onPitch) op.star = op.slot !== 'GR' && op.base >= mean * PARAMS.starGap;
}

/** Contribuição do jogador para defesa, meio e ataque, conforme a função. */
const shareOf = (op: OnPitch) => ROLES[op.role].share;

export function createMatch(input: MatchInput, seed: number): MatchState {
  const rng = createRng(seed);
  const s: MatchState = {
    seed,
    neutralVenue: input.neutralVenue ?? false,
    knockout: input.knockout ?? false,
    extraTime: false,
    shootout: null,
    rng,
    textRng: createRng(deriveSeed(seed, 'commentary')),
    teams: {} as Record<Side, TeamState>,
    halfLength: [45 + rng.int(0, 3), 45 + rng.int(1, 5)],
    step: 0,
    events: [],
    ratingDelta: new Map(),
    appeared: new Map(),
    players: new Map(),
    context: input.context,
    effect: contextEffect(input.context),
    level: 1,
    ball: { side: 'home', col: 2, row: 1, counter: 0, passer: null },
    play: [],
    minuteTouches: [],
    shots: [],
    exitFitness: new Map(),
    finished: false,
  };
  for (const side of ['home', 'away'] as const) {
    const t = input[side];
    if (t.lineup.length !== 11) throw new Error(`${t.name}: o onze tem de ter 11 jogadores`);
    const team: TeamState = {
      side,
      name: t.name,
      onPitch: [],
      bench: [...t.bench],
      out: new Set(),
      subsUsed: 0,
      tactic: { ...t.tactic },
      autoSubs: t.autoSubs ?? true,
      setPieces: { ...t.setPieces },
      stats: { goals: 0, shots: 0, shotsOnTarget: 0, corners: 0, fouls: 0, yellows: 0, reds: 0, xg: 0, passes: 0, passesCompleted: 0, duels: 0, duelsWon: 0 },
      possession: 0,
      form: t.form ?? {},
      baseTactic: { ...t.tactic },
      aiCoach: t.aiCoach ?? false,
      boldness: createRng(deriveSeed(seed, `coach-${side}`)).next(),
      hurt: [],
    };
    s.teams[side] = team;
    team.onPitch = t.lineup.map((l) => enter(team, s, l.player, l.slot, l.role));
    refreshLayout(team);
    t.bench.forEach((p) => s.players.set(p.id, p));
  }
  const all = [...s.teams.home.onPitch, ...s.teams.away.onPitch];
  s.level = all.reduce((sum, op) => sum + op.base, 0) / all.length / PARAMS.levelRef;
  return s;
}

// ---------------------------------------------------------------- relógio

/** Minuto do relógio e compensação de um passo (0 = primeiro minuto). */
function clockAt(s: MatchState, step: number): { minute: number; extra: number; half: 1 | 2 | 3 | 4 } {
  const [h1, h2] = s.halfLength;
  if (step >= h1 + h2) {
    // Prolongamento: 2 partes de 15 minutos, sem compensação.
    const m = 91 + (step - h1 - h2);
    return { minute: m, extra: 0, half: m <= 105 ? 3 : 4 };
  }
  if (step < h1) {
    const m = step + 1;
    return { minute: Math.min(m, 45), extra: Math.max(0, m - 45), half: 1 };
  }
  const m = 46 + (step - h1);
  return { minute: Math.min(m, 90), extra: Math.max(0, m - 90), half: 2 };
}

export function totalSteps(s: MatchState): number {
  return s.halfLength[0] + s.halfLength[1] + (s.extraTime ? EXTRA_TIME : 0);
}

/** Minuto atual para mostrar no ecrã (ex.: "45+2'"). */
export function currentClock(s: MatchState): { minute: number; extra: number } {
  const { minute, extra } = clockAt(s, Math.max(0, s.step - 1));
  return { minute, extra };
}

// ---------------------------------------------------------------- força das equipas

function effective(op: OnPitch): number {
  const morale = op.player.morale;
  return op.base * (0.72 + 0.28 * (op.fitness / 100)) * (0.94 + 0.12 * (morale / 100));
}

interface Strength {
  def: number;
  mid: number;
  att: number;
  chance: number;
  fatigue: number;
  fouls: number;
  corners: number;
}

function strength(s: MatchState, side: Side): Strength {
  const team = s.teams[side];
  const mods = tacticModifiers(team.tactic);
  let def = 0;
  let mid = 0;
  let att = 0;
  for (const op of team.onPitch) {
    const e = effective(op);
    if (op.slot === 'GR') {
      def += 0.5 * e;
      continue;
    }
    const share = shareOf(op);
    def += share.def * e;
    mid += share.mid * e;
    att += share.att * e;
  }
  const home = side === 'home' && !s.neutralVenue ? 1 + (PARAMS.homeAdvantage - 1) * s.effect.home : 1;
  // Um bom capitão em campo dá um pequeno impulso à equipa.
  const cap = captainOf(team);
  const lead = cap ? 1 + PARAMS.captainLead * (leadership(cap.player) - 20) : 1;
  const k = home * lead;
  return {
    def: Math.max(1, def * mods.def * k),
    mid: Math.max(1, mid * mods.mid * k),
    att: Math.max(1, att * mods.att * k),
    chance: mods.chance,
    fatigue: mods.fatigue * s.effect.fatigue,
    fouls: mods.fouls * s.effect.fouls,
    corners: mods.corners,
  };
}

// ---------------------------------------------------------------- eventos e notas

function rate(s: MatchState, playerId: string | undefined, delta: number) {
  if (!playerId) return;
  s.ratingDelta.set(playerId, (s.ratingDelta.get(playerId) ?? 0) + delta);
}

function push(
  s: MatchState,
  type: MatchEventType,
  key: CommentaryKey,
  opts: { side?: Side; p?: Player; a?: Player; at?: Spot; play?: Touch[]; goalType?: GoalType } = {},
) {
  const { minute, extra } = clockAt(s, s.step);
  const ball = opts.at ?? (CENTRE_SPOT.has(type) ? { x: 50, y: 50 } : ballSpot(s));
  const point = { x: Math.round(ball.x), y: Math.round(ball.y) };
  s.events.push({
    minute,
    extra,
    type,
    side: opts.side,
    playerId: opts.p?.id,
    secondPlayerId: opts.a?.id,
    text: `${comment(s.textRng, key, {
      p: opts.p ? displayName(opts.p) : undefined,
      a: opts.a ? displayName(opts.a) : undefined,
      t: opts.side ? s.teams[opts.side].name : undefined,
    })}${ambience(s.textRng, s.context, type, opts.side)}`,
    touch: s.minuteTouches.length,
    ball: point,
    zone: zoneOf(point),
    positions: framePlayers(
      { home: frame(s.teams.home), away: frame(s.teams.away) },
      point,
      CENTRE_SPOT.has(type) ? null : s.ball.side,
      ON_BALL.has(type) ? opts.p?.id : undefined,
      s.seed + s.events.length * 7919,
    ),
    ...(opts.play ? { play: opts.play } : {}),
    ...(opts.goalType ? { goalType: opts.goalType } : {}),
  });
}

const ON_BALL: ReadonlySet<MatchEventType> = new Set(['goal', 'shot', 'save', 'corner', 'foul', 'penaltyMiss']);
const CENTRE_SPOT: ReadonlySet<MatchEventType> = new Set(['kickoff', 'halftime', 'fulltime', 'extraTime']);
const frame = (team: TeamState) => team.onPitch.map((op) => ({ id: op.player.id, slot: op.slot, spot: op.spot }));

/** Centro da zona da bola, no campo. */
const ballSpot = (s: MatchState): Spot => toPitch(s.ball.side, pointIn(s.ball.col, s.ball.row, 0.5, 0.5));

function pickWeighted(rng: Rng, list: readonly OnPitch[], weight: (op: OnPitch) => number): OnPitch | undefined {
  if (list.length === 0) return undefined;
  const options = list.map((op) => ({ value: op, weight: Math.max(0.0001, weight(op)) }));
  return rng.weighted(options);
}

const goalkeeper = (team: TeamState) => team.onPitch.find((op) => op.slot === 'GR');
const outfield = (team: TeamState) => team.onPitch.filter((op) => op.slot !== 'GR');
const fitFactor = (op: OnPitch) => 0.8 + 0.2 * (op.fitness / 100);

// ---------------------------------------------------------------- substituições

function bestBenchFor(team: TeamState, slot: Position): Player | undefined {
  const wantGk = slot === 'GR';
  let best: Player | undefined;
  for (const p of team.bench) {
    if ((p.position === 'GR') !== wantGk) continue;
    if (!best || slotValue(p, slot) > slotValue(best, slot)) best = p;
  }
  if (!best && !wantGk) {
    for (const p of team.bench) if (!best || slotValue(p, slot) > slotValue(best, slot)) best = p;
  }
  return best;
}

function substitute(s: MatchState, team: TeamState, outOp: OnPitch, inPlayer: Player): void {
  const idx = team.onPitch.indexOf(outOp);
  s.exitFitness.set(outOp.player.id, outOp.fitness);
  team.onPitch[idx] = enter(team, s, inPlayer, outOp.slot, outOp.role);
  team.bench = team.bench.filter((p) => p.id !== inPlayer.id);
  refreshLayout(team);
  team.out.add(outOp.player.id);
  team.subsUsed++;
  push(s, 'substitution', 'substitution', { side: team.side, p: outOp.player, a: inPlayer });
}

/** Tira um jogador de campo (expulsão ou lesão sem substituição). */
function removeFromPitch(s: MatchState, team: TeamState, op: OnPitch): void {
  s.exitFitness.set(op.player.id, op.fitness);
  team.onPitch = team.onPitch.filter((x) => x !== op);
  team.out.add(op.player.id);
  if (op.slot === 'GR' && team.onPitch.length > 0) {
    // Sem guarda-redes em campo: entra o suplente (sai um jogador de campo) ou vai um para a baliza.
    const benchGk = team.subsUsed < MAX_SUBS ? team.bench.find((p) => p.position === 'GR') : undefined;
    if (benchGk) {
      const worst = [...team.onPitch].sort((a, b) => effective(a) - effective(b))[0]!;
      worst.slot = 'GR';
      substitute(s, team, worst, benchGk);
    } else {
      const keeper = [...team.onPitch].sort((a, b) => slotValue(b.player, 'GR') - slotValue(a.player, 'GR'))[0]!;
      keeper.slot = 'GR';
      keeper.base = slotValue(keeper.player, 'GR');
    }
  }
  refreshLayout(team);
}

/** Substituições da IA (ou do adjunto): cansaço, risco de expulsão e, se perde, sangue novo no ataque. */
function autoSubstitutions(s: MatchState, team: TeamState): void {
  const diff = team.stats.goals - s.teams[other(team.side)].stats.goals;
  const need = (op: OnPitch) => {
    let score = Math.max(0, (PARAMS.subFitness - op.fitness) / 10);
    if (op.yellows > 0) score += 0.35 * s.effect.cards * (shareOf(op).def >= 0.45 ? 1 : 0.4);
    if (team.aiCoach && diff < 0 && shareOf(op).att >= 0.5 && (s.ratingDelta.get(op.player.id) ?? 0) < 0.2) score += 0.3;
    return score;
  };
  const out = outfield(team)
    .map((op) => ({ op, score: need(op) }))
    .filter((x) => x.score > 0 && (x.op.fitness < PARAMS.subFitness || x.score >= 0.3))
    .sort((a, b) => b.score - a.score || a.op.player.id.localeCompare(b.op.player.id))
    .slice(0, 2);
  for (const { op } of out) {
    if (team.subsUsed >= MAX_SUBS) return;
    const incoming = bestBenchFor(team, op.slot);
    if (!incoming) continue;
    // Por cartões ou resultado só vale a pena se o suplente não for muito pior.
    if (op.fitness >= PARAMS.subFitness && slotValue(incoming, op.slot) < effective(op) * 0.85) continue;
    substitute(s, team, op, incoming);
  }
}

/** O treinador da IA olha para o resultado e muda a tática. */
function coachCheck(s: MatchState, team: TeamState, minute: number): void {
  const rival = s.teams[other(team.side)];
  const want = coachTactic(team.baseTactic, {
    minute,
    diff: team.stats.goals - rival.stats.goals,
    men: team.onPitch.length,
    rivalMen: rival.onPitch.length,
    boldness: team.boldness,
  });
  if (sameTactic(want, team.tactic)) return;
  const before = team.tactic;
  // Para fechar atrás, troca um avançado por um defesa, se houver no banco.
  if (want.formation === '5-3-2' && before.formation !== '5-3-2' && team.subsUsed < MAX_SUBS) {
    const forward = outfield(team).filter((op) => shareOf(op).att >= 0.7).sort((a, b) => a.fitness - b.fitness)[0];
    const defender = team.bench.filter((p) => p.position === 'DC').sort((a, b) => slotValue(b, 'DC') - slotValue(a, 'DC'))[0];
    if (forward && defender) substitute(s, team, forward, defender);
  }
  team.tactic = want;
  if (want.formation !== before.formation) reassignFormation(team);
  const key: CommentaryKey =
    want.mentality > before.mentality ? 'coachAttack' : want.mentality < before.mentality ? 'coachDefend' : 'tactic';
  push(s, 'tactic', key, { side: team.side });
}

function reassignFormation(team: TeamState): void {
  const slots = FORMATION_SLOTS[team.tactic.formation];
  const byId = new Map(team.onPitch.map((op) => [op.player.id, op]));
  const assigned = assignSlots(team.onPitch.map((op) => op.player), slots);
  team.onPitch = assigned.map(({ player, slot }) => {
    const op = byId.get(player.id)!;
    return { ...op, slot, role: validRole(slot, null), base: slotValue(player, slot) * formFactor(team, player) };
  });
  refreshLayout(team);
}

function applyIntervention(s: MatchState, iv: Intervention): void {
  const team = s.teams[iv.side];
  if (iv.type === 'tactic') {
    const formationChanged = iv.tactic.formation !== team.tactic.formation;
    team.tactic = { ...iv.tactic };
    if (formationChanged) reassignFormation(team);
    push(s, 'tactic', 'tactic', { side: iv.side });
    return;
  }
  if (team.subsUsed >= MAX_SUBS) throw new Error('Já foram feitas as 5 substituições');
  const outOp = team.onPitch.find((op) => op.player.id === iv.outId);
  const inPlayer = team.bench.find((p) => p.id === iv.inId);
  if (!inPlayer || team.out.has(inPlayer.id)) throw new Error('O jogador que entra não está no banco');
  if (outOp) {
    substitute(s, team, outOp, inPlayer);
    return;
  }
  // Quem saiu lesionado ainda pode ser substituído.
  const hurt = team.hurt.find((op) => op.player.id === iv.outId);
  if (!hurt) throw new Error('O jogador que sai não está em campo');
  team.hurt = team.hurt.filter((op) => op !== hurt);
  team.onPitch.push(enter(team, s, inPlayer, hurt.slot, hurt.role));
  team.bench = team.bench.filter((p) => p.id !== inPlayer.id);
  team.subsUsed++;
  refreshLayout(team);
  push(s, 'substitution', 'substitution', { side: team.side, p: hurt.player, a: inPlayer });
}

// ---------------------------------------------------------------- lances

type ShotKind = 'box' | 'long' | 'header' | 'penalty' | 'freeKick';

/** Probabilidade base de acertar na baliza e de marcar, por tipo de remate (o produto é o xG). */
function shotBase(kind: ShotKind): [number, number] {
  switch (kind) {
    case 'penalty':
      return [PARAMS.penaltyOnTarget, PARAMS.penaltyGoal];
    case 'freeKick':
      return [PARAMS.freeKickOnTarget, PARAMS.freeKickGoal];
    case 'header':
      return [PARAMS.headerOnTarget, PARAMS.headerGoal];
    case 'long':
      return [PARAMS.onTargetLong, PARAMS.goalLong];
    case 'box':
      return [PARAMS.onTargetBox, PARAMS.goalBox];
  }
}

const GOAL_TYPE: Record<ShotKind, GoalType> = {
  box: 'openPlay', long: 'openPlay', header: 'header', penalty: 'penalty', freeKick: 'setPiece',
};

function setBall(s: MatchState, side: Side, col: number, row: number, counter = 0): void {
  if (side !== s.ball.side) s.play = [];
  s.ball = { side, col, row, counter, passer: null };
}

/** Ponto do remate no referencial de quem ataca. */
function shotSpot(s: MatchState, kind: ShotKind): Spot {
  if (kind === 'penalty') return { x: 89, y: 50 };
  const u = s.rng.next();
  const v = s.rng.next();
  if (kind === 'header' || kind === 'box') return { x: 86 + u * 10, y: 34 + v * 32 };
  return { x: 70 + u * 13, y: 28 + v * 44 };
}

/** Jogo apertado no fim: é aí que os craques aparecem. */
const clutch = (s: MatchState) =>
  clockAt(s, s.step).minute >= 70 && Math.abs(s.teams.home.stats.goals - s.teams.away.stats.goals) <= 1;

function shoot(s: MatchState, side: Side, ratio: number, kind: ShotKind, taker?: OnPitch, crosser?: OnPitch): void {
  const { rng } = s;
  const att = s.teams[side];
  const defSide = other(side);
  const def = s.teams[defSide];
  const counter = s.ball.side === side && s.ball.counter > 0 && kind === 'box';
  const late = clutch(s);
  const starWeight = (op: OnPitch) => (late && op.star ? 1.35 : 1);
  const shooters = outfield(att).filter((op) => op !== crosser);
  const shooter =
    taker ??
    (kind === 'header'
      ? pickWeighted(rng, shooters, (op) =>
          op.player.attributes.heading * (0.3 + shareOf(op).att + shareOf(op).def * 0.4) * (ROLES[op.role].header ?? 1) * starWeight(op))
      : pickWeighted(rng, shooters, (op) =>
          op.player.attributes.shooting * (0.08 + shareOf(op).att + 0.25 * shareOf(op).mid) * (ROLES[op.role].shot ?? 1) * starWeight(op)));
  if (!shooter) return;

  const direct = kind === 'penalty' || kind === 'freeKick';
  let assister: OnPitch | undefined = crosser;
  if (!assister && !direct && s.ball.passer && s.ball.passer !== shooter && rng.next() < PARAMS.assistChance) {
    assister = s.ball.passer;
  }

  const a = shooter.player.attributes;
  const finish =
    ((kind === 'header' ? a.heading * 2 + a.composure : a.shooting * 2 + a.composure) / 3) * fitFactor(shooter) +
    (late && shooter.star ? PARAMS.starFinish : 0);
  const gk = goalkeeper(def);
  const g = gk?.player.attributes;
  const gkSkill = gk && g ? ((g.reflexes * 2 + g.oneOnOne) / 3) * fitFactor(gk) : 1;

  const [baseOn, normalGoal] = shotBase(kind);
  const baseGoal = normalGoal + (counter ? PARAMS.counterGoal : 0);
  const spot = shotSpot(s, kind);
  const at = toPitch(side, spot);
  const point = { x: Math.round(at.x), y: Math.round(at.y) };
  const xg = baseOn * baseGoal;
  touch(s, side, shooter, 'shot', spot);
  const play = direct ? undefined : s.play.slice(-6);
  const shot: Shot = {
    minute: clockAt(s, s.step).minute,
    side,
    playerId: shooter.player.id,
    ...point,
    zone: zoneOf(point),
    xg: Math.round(xg * 100) / 100,
    result: 'missed',
  };
  s.shots.push(shot);
  att.stats.shots++;
  att.stats.xg += xg;
  const ev = { side, p: shooter.player, at, play };

  const pOn =
    kind === 'penalty'
      ? baseOn
      : baseOn + PARAMS.onTargetFinish * (finish - 9 * s.level) + (direct ? 0 : PARAMS.onTargetRatio * clamp(ratio - 1, -1, 1));

  if (rng.next() >= clamp(pOn, 0.12, 0.95)) {
    rate(s, shooter.player.id, kind === 'penalty' ? -0.6 : -0.05);
    push(
      s,
      kind === 'penalty' ? 'penaltyMiss' : 'shot',
      kind === 'penalty' ? 'penaltyMiss' : kind === 'header' ? 'missHeader' : kind === 'freeKick' ? 'missFreeKick' : kind === 'long' ? 'missLong' : 'miss',
      ev,
    );
    setBall(s, defSide, 0, 1 + rng.int(0, 1));
    if (!direct && kind !== 'header' && rng.next() < PARAMS.blockedToCorner) corner(s, side, ratio);
    return;
  }

  att.stats.shotsOnTarget++;
  const pGoal = clamp(baseGoal + PARAMS.goalSkill * (finish - gkSkill) + s.effect.slip, 0.04, 0.95);
  if (rng.next() < pGoal) {
    shot.result = 'goal';
    att.stats.goals++;
    const key: CommentaryKey =
      kind === 'penalty' ? 'goalPenalty'
        : kind === 'freeKick' ? 'goalFreeKick'
          : kind === 'header' ? 'goalHeader'
            : counter ? 'goalCounter'
              : assister ? 'goalAssisted' : 'goal';
    push(s, 'goal', key, { ...ev, a: assister?.player, goalType: counter ? 'counter' : GOAL_TYPE[kind] });
    rate(s, shooter.player.id, 1.1);
    rate(s, assister?.player.id, 0.6);
    rate(s, gk?.player.id, -0.35);
    for (const op of def.onPitch) if (shareOf(op).def >= 0.7) rate(s, op.player.id, -0.12);
    setBall(s, defSide, 2, 1);
    return;
  }

  shot.result = 'saved';
  rate(s, shooter.player.id, 0.15);
  rate(s, gk?.player.id, 0.3);
  if (kind === 'penalty') {
    push(s, 'penaltyMiss', 'penaltySaved', { ...ev, a: gk?.player });
    rate(s, shooter.player.id, -0.6);
    setBall(s, defSide, 0, 1 + rng.int(0, 1));
    return;
  }
  push(s, 'save', kind === 'header' ? 'saveHeader' : kind === 'freeKick' ? 'saveFreeKick' : 'save', { ...ev, a: gk?.player });
  setBall(s, defSide, 0, 1 + rng.int(0, 1));
  if (rng.next() < PARAMS.saveToCorner) corner(s, side, ratio);
}

function ownGoal(s: MatchState, side: Side, unlucky: OnPitch): void {
  s.teams[side].stats.goals++;
  push(s, 'goal', 'ownGoal', { side, p: unlucky.player, at: toPitch(side, { x: 96, y: 50 }), goalType: 'ownGoal' });
  rate(s, unlucky.player.id, -1);
  setBall(s, other(side), 2, 1);
}

function corner(s: MatchState, side: Side, ratio: number): void {
  const team = s.teams[side];
  team.stats.corners++;
  const taker = takerFor(team, 'corners');
  const left = s.rng.next() < 0.5;
  const flag = { x: 100, y: left ? 0 : 100 };
  setBall(s, side, 5, left ? 0 : 3);
  push(s, 'corner', 'corner', { side, p: taker?.player, at: toPitch(side, flag) });
  // Um bom marcador de cantos cria mais cabeceamentos perigosos.
  const quality = taker ? clamp(1 + 0.01 * (taker.player.attributes.crossing - 12), 0.85, 1.1) : 1;
  if (s.rng.next() < PARAMS.cornerHeader * quality) {
    if (taker) touch(s, side, taker, 'cross', flag);
    shoot(s, side, ratio, 'header', undefined, taker);
  } else turnover(s, 0.5);
}

type SetPieceKind = 'penalties' | 'corners' | 'freeKicks';

const SET_PIECE_SKILL: Record<SetPieceKind, (p: Player) => number> = {
  penalties: (p) => p.attributes.shooting + p.attributes.composure,
  corners: (p) => p.attributes.crossing * 2 + p.attributes.passing,
  freeKicks: (p) => p.attributes.shooting * 2 + p.attributes.crossing + p.attributes.composure,
};

/** Marcador escolhido, se estiver em campo; senão, o melhor jogador de campo para isso. */
function takerFor(team: TeamState, kind: SetPieceKind): OnPitch | undefined {
  const chosen = team.setPieces[kind];
  const field = outfield(team);
  const op = chosen ? field.find((o) => o.player.id === chosen) : undefined;
  if (op) return op;
  let best: OnPitch | undefined;
  for (const o of field) if (!best || SET_PIECE_SKILL[kind](o.player) > SET_PIECE_SKILL[kind](best.player)) best = o;
  return best;
}

const leadership = (p: Player) => p.attributes.decisions + p.attributes.composure;

/** O capitão escolhido, se estiver em campo; senão, o melhor líder em campo. */
function captainOf(team: TeamState): OnPitch | undefined {
  const chosen = team.setPieces.captain;
  const op = chosen ? team.onPitch.find((o) => o.player.id === chosen) : undefined;
  if (op) return op;
  let best: OnPitch | undefined;
  for (const o of team.onPitch) if (!best || leadership(o.player) > leadership(best.player)) best = o;
  return best;
}

function foul(s: MatchState, attSide: Side, defSide: Side, ratio: number, fouler: OnPitch): void {
  const { rng } = s;
  const def = s.teams[defSide];
  def.stats.fouls++;
  rate(s, fouler.player.id, -0.05);

  const { col, row } = s.ball;
  const central = isCentral(row);
  const isPenalty = col === 5 && central && rng.next() < PARAMS.penaltyInBox;
  if (isPenalty) push(s, 'penalty', 'penalty', { side: attSide, p: fouler.player });
  else push(s, 'foul', 'foul', { side: defSide, p: fouler.player });

  const cards = s.effect.cards;
  const card = rng.next();
  if (card < PARAMS.redPerFoul * cards) {
    def.stats.reds++;
    push(s, 'red', 'red', { side: defSide, p: fouler.player });
    rate(s, fouler.player.id, -1.5);
    removeFromPitch(s, def, fouler);
  } else if (card < PARAMS.redPerFoul * cards + PARAMS.yellowPerFoul * cards * (isPenalty ? 2 : 1) * (fouler.yellows ? 0.4 : 1)) {
    fouler.yellows++;
    def.stats.yellows++;
    rate(s, fouler.player.id, -0.4);
    if (fouler.yellows >= 2) {
      def.stats.reds++;
      push(s, 'red', 'secondYellow', { side: defSide, p: fouler.player });
      rate(s, fouler.player.id, -1.1);
      removeFromPitch(s, def, fouler);
    } else {
      push(s, 'yellow', 'yellow', { side: defSide, p: fouler.player });
    }
  }

  const att = s.teams[attSide];
  if (isPenalty) {
    const taker = takerFor(att, 'penalties');
    if (taker) shoot(s, attSide, ratio, 'penalty', taker);
  } else if (col >= 4 && central && rng.next() < PARAMS.freeKickShot) {
    // Livre direto perigoso.
    const taker = takerFor(att, 'freeKicks');
    if (taker) shoot(s, attSide, ratio, 'freeKick', taker);
  }
}

function injury(s: MatchState, side: Side): void {
  const team = s.teams[side];
  const victim = pickWeighted(s.rng, team.onPitch, (op) => 1.5 - op.fitness / 100);
  if (!victim) return;
  push(s, 'injury', 'injury', { side, p: victim.player });
  // Sem substituições automáticas, o treinador escolhe quem entra (exceto o guarda-redes, que é urgente).
  const auto = team.autoSubs || victim.slot === 'GR';
  const incoming = auto && team.subsUsed < MAX_SUBS ? bestBenchFor(team, victim.slot) : undefined;
  if (incoming) substitute(s, team, victim, incoming);
  else {
    removeFromPitch(s, team, victim);
    if (!auto) team.hurt.push(victim);
  }
}

function tire(team: TeamState, mods: number): void {
  for (const op of team.onPitch) {
    const stamina = op.player.attributes.stamina;
    const drain =
      PARAMS.fatigueBase * mods * (1.35 - 0.035 * stamina) * (op.slot === 'GR' ? 0.3 : 1) * (ROLES[op.role].fatigue ?? 1);
    op.fitness = Math.max(0, op.fitness - drain);
  }
}

// ---------------------------------------------------------------- passo

type Strengths = Record<Side, Strength>;

/** Espaço de trabalho reutilizado (evita criar listas em cada ação). */
const WEIGHTS = new Float64Array(11);

/** Escolhe um jogador pela presença na zona (índice no referencial da equipa dele). */
function pickInZone(s: MatchState, team: TeamState, zone: number, attacking: boolean): OnPitch {
  const list = team.onPitch;
  const n = list.length;
  const advanced = zone >= 4 * ROWS;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const op = list[i]!;
    const share = shareOf(op);
    const role = attacking ? (advanced ? 0.2 + share.att + 0.3 * share.mid : 1) : 0.3 + share.def + 0.4 * share.mid;
    const w = (attacking ? op.zoneAtt[zone]! : op.zoneDef[zone]!) * role;
    WEIGHTS[i] = w;
    total += w;
  }
  let roll = s.rng.next() * total;
  for (let i = 0; i < n; i++) {
    roll -= WEIGHTS[i]!;
    if (roll < 0) return list[i]!;
  }
  return list[n - 1]!;
}

/** Regista um toque na bola. `spot` no referencial da equipa; por defeito, dentro da zona da bola. */
function touch(s: MatchState, side: Side, op: OnPitch, action: Touch['action'], spot?: Spot): void {
  const n = s.minuteTouches.length;
  const p = toPitch(side, spot ?? pointIn(s.ball.col, s.ball.row, (n * 0.37) % 1, (n * 0.61) % 1));
  const t: Touch = { playerId: op.player.id, side, x: Math.round(p.x), y: Math.round(p.y), action };
  s.play.push(t);
  s.minuteTouches.push(t);
}

/** A bola muda de equipa no mesmo sítio do campo; se quem a perdeu estava lançado, pode dar contra-ataque. */
function turnover(s: MatchState, counterFactor = 1, winner?: OnPitch): void {
  const { side, col, row } = s.ball;
  const next = other(side);
  const ready = 1 + 0.25 * s.teams[next].tactic.tempo + 0.2 * Math.max(0, s.teams[side].tactic.mentality);
  const counter = col >= 3 && s.rng.next() < PARAMS.counter * counterFactor * ready ? 4 : 0;
  setBall(s, next, COLS - 1 - col, ROWS - 1 - row, counter);
  if (winner) touch(s, next, winner, 'tackle');
}

const isCentral = (row: number) => row === 1 || row === 2;

/** Uma ação de quem tem a bola: falta, remate, cruzamento, drible ou passe. */
function playAction(s: MatchState, str: Strengths): void {
  const { rng } = s;
  const { side, col, row } = s.ball;
  const att = s.teams[side];
  const def = s.teams[other(side)];
  const A = str[side];
  const D = str[other(side)];
  att.possession++;

  // Ataque e defesa normalizados pela formação de referência (4-4-2), para o rácio ser 1 entre equipas iguais.
  const ratio = A.att / ATT_NORM / (D.def / DEF_NORM);
  const finalThird = col >= 4;
  const edge = finalThird
    ? clamp(Math.log(ratio) * PARAMS.edge, -0.22, 0.22)
    : clamp(Math.log(A.mid / D.mid) * PARAMS.edgeMid * s.level * s.level, -0.15, 0.15);
  const carrier = pickInZone(s, att, col * ROWS + row, true);
  const rival = pickInZone(s, def, (COLS - 1 - col) * ROWS + (ROWS - 1 - row), false);
  const a = carrier.player.attributes;
  const d = rival.player.attributes;

  // Falta de quem defende: a bola fica com quem ataca.
  if (rival.slot !== 'GR' && rng.next() < PARAMS.foulRate * D.fouls * (rival.yellows ? 0.6 : 1)) {
    foul(s, side, other(side), ratio, rival);
    return;
  }

  const central = isCentral(row);
  if (finalThird && carrier.slot !== 'GR') {
    if (central && col === 5 && rng.next() < PARAMS.shotBox) return shoot(s, side, ratio, 'box');
    if (central && col === 4 && rng.next() < PARAMS.shotLong * A.chance) return shoot(s, side, ratio, 'long');
    if (!central && rng.next() < (col === 5 ? 0.55 : 0.25)) return cross(s, side, ratio, A, carrier, rival, edge);
  }

  const counter = s.ball.counter > 0;
  const tech = (finalThird ? -PARAMS.levelDefence : PARAMS.levelControl) * (s.level - 1);
  const skill = (own: number, theirs: number) =>
    PARAMS.duelSkill * (own - theirs) + tech + edge + s.effect.control + (counter ? 0.08 : 0);
  const forward = rng.next() < (counter ? 0.85 : PARAMS.forward * A.chance);

  if (carrier.slot !== 'GR' && rng.next() < PARAMS.dribble + 0.012 * (a.dribbling - a.passing)) {
    att.stats.duels++;
    def.stats.duels++;
    touch(s, side, carrier, 'dribble');
    const p = PARAMS.dribbleBase[col]! + skill((a.dribbling * 2 + a.pace) / 3, (d.tackling * 2 + d.positioning) / 3);
    if (rng.next() < clamp(p, 0.12, 0.96)) {
      att.stats.duelsWon++;
      advance(s, forward ? 1 : 0);
    } else {
      def.stats.duelsWon++;
      rate(s, rival.player.id, 0.02);
      turnover(s, 1, rival);
    }
    return;
  }

  const long = col <= 2 && rng.next() < PARAMS.longBall * (1 + 0.5 * att.tactic.tempo);
  att.stats.passes++;
  touch(s, side, carrier, long ? 'longBall' : 'pass');
  const risk = long ? 0.24 : forward ? PARAMS.forwardRisk : -0.05;
  const p = PARAMS.passBase[col]! - risk + skill((a.passing * 2 + a.decisions) / 3, (d.positioning * 2 + d.tackling) / 3);
  if (rng.next() < clamp(p, 0.15, 0.98)) {
    att.stats.passesCompleted++;
    s.ball.passer = carrier;
    advance(s, long ? 2 : forward ? (counter && col < 4 ? 2 : 1) : rng.next() < 0.3 ? -1 : 0);
  } else if (col > 0 && col <= 3 && rng.next() < PARAMS.regain * s.level * s.level * Math.log(A.mid / D.mid)) {
    // Perde-a e recupera-a logo a seguir, um pouco mais atrás.
    s.ball.col--;
    s.ball.passer = null;
  } else turnover(s, 1, rival);
}

/** Move a bola: avança `cols` colunas e pode mudar de corredor. */
function advance(s: MatchState, cols: number): void {
  const { ball } = s;
  const width = s.teams[ball.side].tactic.width;
  const roll = s.rng.next();
  let row = ball.row;
  if (roll < 0.22) row--;
  else if (roll < 0.44) row++;
  // Perto da área a equipa procura o meio, ou fica nas alas se jogar larga.
  else if (ball.col >= 3 && roll < 0.6 - 0.1 * width) row = row <= 1 ? 1 : 2;
  ball.row = clamp(row, 0, ROWS - 1);
  ball.col = clamp(ball.col + cols, 0, COLS - 1);
  if (ball.counter > 0) ball.counter--;
}

function cross(s: MatchState, side: Side, ratio: number, A: Strength, carrier: OnPitch, rival: OnPitch, edge: number): void {
  const { rng } = s;
  const att = s.teams[side];
  const def = s.teams[other(side)];
  touch(s, side, carrier, 'cross');
  att.stats.passes++;
  att.stats.duels++;
  def.stats.duels++;
  const p =
    PARAMS.crossBase +
    0.012 * (carrier.player.attributes.crossing - rival.player.attributes.positioning) +
    0.6 * edge +
    s.effect.cross;
  if (rng.next() < clamp(p, 0.08, 0.6)) {
    att.stats.passesCompleted++;
    att.stats.duelsWon++;
    s.ball.passer = carrier;
    s.ball.col = 5;
    s.ball.row = 1 + rng.int(0, 1);
    shoot(s, side, ratio, rng.next() < 0.7 ? 'header' : 'box', undefined, carrier);
    return;
  }
  def.stats.duelsWon++;
  if (rival.slot !== 'GR' && rng.next() < PARAMS.ownGoal) return ownGoal(s, side, rival);
  if (rng.next() < PARAMS.crossToCorner * A.corners) return corner(s, side, ratio);
  turnover(s, 1, rival);
}

function playMinute(s: MatchState): void {
  const { rng } = s;
  const str: Strengths = { home: strength(s, 'home'), away: strength(s, 'away') };
  for (let i = 0; i < PARAMS.actions; i++) playAction(s, str);

  for (const side of ['home', 'away'] as const) {
    const risk = PARAMS.injuryRate * s.effect.injuries * (1 + 0.3 * s.teams[side].tactic.pressing);
    if (rng.next() < risk) injury(s, side);
  }
  tire(s.teams.home, str.home.fatigue);
  tire(s.teams.away, str.away.fatigue);
}

/**
 * Joga um minuto. As intervenções (substituições, táticas) aplicam-se no início
 * do minuto. Devolve os eventos desse minuto.
 */
export function stepMatch(s: MatchState, interventions: readonly Intervention[] = []): MatchEvent[] {
  if (s.finished) return [];
  const from = s.events.length;
  s.minuteTouches = [];
  if (s.step === 0) push(s, 'kickoff', 'kickoff');
  for (const iv of interventions) applyIntervention(s, iv);

  const { minute, extra, half } = clockAt(s, s.step);
  if (half === 2 && extra === 0 && PARAMS.subWindows.includes(minute)) {
    for (const side of ['home', 'away'] as const) if (s.teams[side].autoSubs) autoSubstitutions(s, s.teams[side]);
  }
  // A cada 5 minutos da segunda parte, os treinadores da IA olham para o jogo.
  if (half >= 2 && extra === 0 && minute >= 50 && minute % 5 === 0) {
    for (const side of ['home', 'away'] as const) if (s.teams[side].aiCoach) coachCheck(s, s.teams[side], minute);
  }

  playMinute(s);

  const played = s.step + 1;
  if (played === s.halfLength[0]) {
    push(s, 'halftime', 'halftime');
    setBall(s, 'away', 2, 1);
    for (const t of Object.values(s.teams)) for (const op of t.onPitch) op.fitness = Math.min(100, op.fitness + 5);
  }
  const level = s.teams.home.stats.goals === s.teams.away.stats.goals;
  if (s.knockout && !s.extraTime && level && played === s.halfLength[0] + s.halfLength[1]) {
    s.extraTime = true;
    push(s, 'extraTime', 'extraTime');
    for (const t of Object.values(s.teams)) for (const op of t.onPitch) op.fitness = Math.min(100, op.fitness + 3);
  }
  if (played === totalSteps(s)) {
    if (s.knockout && level) penaltyShootout(s);
    push(s, 'fulltime', 'fulltime');
    s.finished = true;
  }
  s.step = played;
  return s.events.slice(from);
}

const EXTRA_TIME = 30;

/** Desempate por penáltis: 5 para cada lado e depois morte súbita. */
function penaltyShootout(s: MatchState): void {
  const rng = createRng(deriveSeed(s.seed, 'shootout'));
  push(s, 'shootout', 'shootoutStart');
  const takers = (side: Side) => {
    const field = [...outfield(s.teams[side])].sort(
      (a, b) =>
        b.player.attributes.shooting + b.player.attributes.composure -
          (a.player.attributes.shooting + a.player.attributes.composure) || a.player.id.localeCompare(b.player.id),
    );
    const gk = goalkeeper(s.teams[side]);
    return gk ? [...field, gk] : field;
  };
  const order = { home: takers('home'), away: takers('away') };
  const score = { home: 0, away: 0 };
  const kick = (side: Side, n: number) => {
    const list = order[side];
    if (list.length === 0) return;
    const taker = list[n % list.length]!;
    const gk = goalkeeper(s.teams[other(side)]);
    const a = taker.player.attributes;
    const save = gk ? gk.player.attributes.reflexes + gk.player.attributes.oneOnOne : 20;
    const p = clamp(0.74 + 0.012 * (a.shooting + a.composure - 22) - 0.008 * (save - 22), 0.5, 0.92);
    const r = rng.next();
    if (r < p) {
      score[side]++;
      push(s, 'shootout', 'shootoutScored', { side, p: taker.player });
      rate(s, taker.player.id, 0.1);
    } else if (r < p + (1 - p) * 0.6 && gk) {
      push(s, 'shootout', 'shootoutSaved', { side, p: taker.player, a: gk.player });
      rate(s, gk.player.id, 0.3);
      rate(s, taker.player.id, -0.3);
    } else {
      push(s, 'shootout', 'shootoutMissed', { side, p: taker.player });
      rate(s, taker.player.id, -0.3);
    }
  };
  for (let n = 0; n < 5; n++) {
    kick('home', n);
    if (score.home > score.away + (5 - n) || score.away > score.home + (4 - n)) break;
    kick('away', n);
    if (score.home > score.away + (4 - n) || score.away > score.home + (4 - n)) break;
  }
  for (let n = 5; score.home === score.away && n < 40; n++) {
    kick('home', n);
    kick('away', n);
  }
  if (score.home === score.away) score.home++; // nunca acontece na prática; garante um vencedor
  s.shootout = score;
  const winner: Side = score.home > score.away ? 'home' : 'away';
  push(s, 'shootout', 'shootoutWin', { side: winner });
}

// ---------------------------------------------------------------- resultado

const round2 = (v: number) => Math.round(v * 100) / 100;

export function finishMatch(s: MatchState): MatchOutput {
  while (!s.finished) stepMatch(s);
  const { home, away } = s.teams;
  const totalPoss = home.possession + away.possession || 1;
  const homePoss = Math.round((100 * home.possession) / totalPoss);

  const ratingRng = createRng(deriveSeed(s.seed, 'ratings'));
  const ratings: Record<string, number> = {};
  const goals = { home: home.stats.goals, away: away.stats.goals };
  for (const [id, side] of s.appeared) {
    const diff = goals[side] - goals[other(side)];
    const result = diff > 0 ? 0.4 : diff < 0 ? -0.3 : 0;
    const player = s.players.get(id)!;
    const conceded = goals[other(side)];
    const cleanSheet = conceded === 0 ? (player.position === 'GR' ? 0.4 : 0.15) : 0;
    const noise = (ratingRng.next() - 0.5) * 0.6;
    const r = 6 + (s.ratingDelta.get(id) ?? 0) + result + cleanSheet + noise;
    ratings[id] = Math.round(clamp(r, 1, 10) * 10) / 10;
  }

  const fitness: Record<string, number> = {};
  for (const id of s.appeared.keys()) fitness[id] = Math.round(s.exitFitness.get(id) ?? 100);
  for (const op of [...home.onPitch, ...away.onPitch]) fitness[op.player.id] = Math.round(op.fitness);

  return {
    homeGoals: home.stats.goals,
    awayGoals: away.stats.goals,
    events: [...s.events],
    stats: {
      home: { ...home.stats, xg: round2(home.stats.xg), possession: homePoss },
      away: { ...away.stats, xg: round2(away.stats.xg), possession: 100 - homePoss },
    },
    ratings,
    shots: [...s.shots],
    fitness,
    ...(s.extraTime ? { extraTime: true } : {}),
    ...(s.shootout ? { penalties: { ...s.shootout } } : {}),
  };
}

/** Quem passa numa eliminatória (golos e, se preciso, penáltis). */
export function knockoutWinner(r: { homeGoals: number; awayGoals: number; penalties?: { home: number; away: number } }): Side {
  if (r.homeGoals !== r.awayGoals) return r.homeGoals > r.awayGoals ? 'home' : 'away';
  if (!r.penalties) throw new Error('Eliminatória empatada sem penáltis');
  return r.penalties.home > r.penalties.away ? 'home' : 'away';
}

/** Simula o jogo inteiro de uma vez. Igual a chamar stepMatch até ao fim. */
export function simulateMatch(input: MatchInput, seed: number): MatchOutput {
  return finishMatch(createMatch(input, seed));
}
