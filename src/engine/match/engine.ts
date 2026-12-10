// Motor de simulação de jogos, minuto a minuto.
// TypeScript puro e determinístico: mesma seed + mesmo input = mesmo output.
//
// Modelo: em cada minuto, o meio-campo decide quem tem a bola; o ataque de
// quem a tem contra a defesa do outro decide se há oportunidade; o rematador
// contra o guarda-redes decide se é golo. Pelo meio há faltas, cartões,
// penáltis, cantos, lesões, cansaço e substituições.

import type { Player } from '../../data/schemas';
import type { Position } from '../constants';
import { createRng, deriveSeed, type Rng } from '../rng';
import { comment, type CommentaryKey } from './commentary';
import { assignSlots, slotValue } from './lineup';
import { ROLES, validRole, type RoleId } from './roles';
import { FORMATION_SLOTS, tacticModifiers } from './tactics';
import type {
  Intervention,
  MatchEvent,
  MatchEventType,
  MatchInput,
  MatchOutput,
  SetPieces,
  Side,
  Tactic,
  TeamStats,
} from './types';

export const MAX_SUBS = 5;

/** Pesos do modelo. Afinados pelos testes de calibração (ver calibration.test.ts). */
export const PARAMS = {
  homeAdvantage: 1.085,
  possessionExp: 1.1,
  chanceBase: 0.27,
  chanceExp: 1.1,
  onTargetBase: 0.38,
  onTargetFinish: 0.008,
  onTargetRatio: 0.08,
  goalBase: 0.315,
  goalSkill: 0.012,
  assistChance: 0.7,
  blockedToCorner: 0.28,
  saveToCorner: 0.3,
  cornerBase: 0.03,
  cornerHeader: 0.24,
  headerOnTarget: 0.33,
  headerGoal: 0.28,
  foulRate: 0.25,
  yellowPerFoul: 0.12,
  redPerFoul: 0.002,
  penaltyPerFoul: 0.012,
  penaltyOnTarget: 0.9,
  penaltyGoal: 0.82,
  /** Livre direto à baliza depois de uma falta (que não seja penálti). */
  freeKickShot: 0.03,
  freeKickOnTarget: 0.36,
  freeKickGoal: 0.2,
  /** Efeito da liderança do capitão (decisões + compostura) na força da equipa, por ponto acima de 20. */
  captainLead: 0.0005,
  injuryRate: 0.0014,
  fatigueBase: 0.24,
  subWindows: [60, 70, 80] as readonly number[],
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
  possessionMinutes: number;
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
  /** Condição física de quem já saiu de campo, no momento em que saiu. */
  readonly exitFitness: Map<string, number>;
  finished: boolean;
}

/** Vista de uma equipa durante o jogo (para o ecrã ao vivo). */
export interface LiveTeamView {
  name: string;
  onPitch: { player: Player; slot: Position; role: RoleId; fitness: number; yellows: number }[];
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
  return { player, slot, role: validRole(slot, role), base: slotValue(player, slot), fitness: player.fitness, yellows: 0 };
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
      stats: { goals: 0, shots: 0, shotsOnTarget: 0, corners: 0, fouls: 0, yellows: 0, reds: 0 },
      possessionMinutes: 0,
    };
    s.teams[side] = team;
    team.onPitch = t.lineup.map((l) => enter(team, s, l.player, l.slot, l.role));
    t.bench.forEach((p) => s.players.set(p.id, p));
  }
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
  const home = side === 'home' && !s.neutralVenue ? PARAMS.homeAdvantage : 1;
  // Um bom capitão em campo dá um pequeno impulso à equipa.
  const cap = captainOf(team);
  const lead = cap ? 1 + PARAMS.captainLead * (leadership(cap.player) - 20) : 1;
  const k = home * lead;
  return {
    def: Math.max(1, def * mods.def * k),
    mid: Math.max(1, mid * mods.mid * k),
    att: Math.max(1, att * mods.att * k),
    chance: mods.chance,
    fatigue: mods.fatigue,
    fouls: mods.fouls,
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
  opts: { side?: Side; p?: Player; a?: Player } = {},
) {
  const { minute, extra } = clockAt(s, s.step);
  s.events.push({
    minute,
    extra,
    type,
    side: opts.side,
    playerId: opts.p?.id,
    secondPlayerId: opts.a?.id,
    text: comment(s.textRng, key, {
      p: opts.p ? displayName(opts.p) : undefined,
      a: opts.a ? displayName(opts.a) : undefined,
      t: opts.side ? s.teams[opts.side].name : undefined,
    }),
  });
}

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
}

function autoSubstitutions(s: MatchState, team: TeamState): void {
  const tired = outfield(team)
    .filter((op) => op.fitness < PARAMS.subFitness)
    .sort((a, b) => a.fitness - b.fitness)
    .slice(0, 2);
  for (const op of tired) {
    if (team.subsUsed >= MAX_SUBS) return;
    const incoming = bestBenchFor(team, op.slot);
    if (incoming) substitute(s, team, op, incoming);
  }
}

function reassignFormation(team: TeamState): void {
  const slots = FORMATION_SLOTS[team.tactic.formation];
  const byId = new Map(team.onPitch.map((op) => [op.player.id, op]));
  const assigned = assignSlots(team.onPitch.map((op) => op.player), slots);
  team.onPitch = assigned.map(({ player, slot }) => {
    const op = byId.get(player.id)!;
    return { ...op, slot, role: validRole(slot, null), base: slotValue(player, slot) };
  });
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
  if (!outOp) throw new Error('O jogador que sai não está em campo');
  const inPlayer = team.bench.find((p) => p.id === iv.inId);
  if (!inPlayer || team.out.has(inPlayer.id)) throw new Error('O jogador que entra não está no banco');
  substitute(s, team, outOp, inPlayer);
}

// ---------------------------------------------------------------- lances

type ShotKind = 'open' | 'header' | 'penalty' | 'freeKick';

function shoot(s: MatchState, side: Side, ratio: number, kind: ShotKind, taker?: OnPitch, crosser?: OnPitch): void {
  const { rng } = s;
  const att = s.teams[side];
  const def = s.teams[other(side)];
  const shooters = outfield(att);
  const shooter =
    taker ??
    (kind === 'header'
      ? pickWeighted(rng, shooters.filter((op) => op !== crosser), (op) =>
          op.player.attributes.heading * (0.3 + shareOf(op).att + shareOf(op).def * 0.4) * (ROLES[op.role].header ?? 1))
      : pickWeighted(rng, shooters, (op) =>
          op.player.attributes.shooting * (0.08 + shareOf(op).att + 0.25 * shareOf(op).mid) * (ROLES[op.role].shot ?? 1)));
  if (!shooter) return;

  let assister: OnPitch | undefined = crosser;
  if (!assister && kind !== 'penalty' && kind !== 'freeKick' && rng.next() < PARAMS.assistChance) {
    const others = shooters.filter((op) => op !== shooter);
    assister = pickWeighted(rng, others, (op) =>
      kind === 'header'
        ? op.player.attributes.crossing * (0.2 + shareOf(op).mid + shareOf(op).att)
        : op.player.attributes.passing * (0.1 + shareOf(op).mid + shareOf(op).att),
    );
  }

  const a = shooter.player.attributes;
  const finish =
    ((kind === 'header' ? a.heading * 2 + a.composure : a.shooting * 2 + a.composure) / 3) * fitFactor(shooter);
  const gk = goalkeeper(def);
  const g = gk?.player.attributes;
  const gkSkill = gk && g ? ((g.reflexes * 2 + g.oneOnOne) / 3) * fitFactor(gk) : 1;

  att.stats.shots++;
  const pOn =
    kind === 'penalty'
      ? PARAMS.penaltyOnTarget
      : kind === 'freeKick'
        ? PARAMS.freeKickOnTarget + PARAMS.onTargetFinish * (finish - 10)
      : kind === 'header'
        ? PARAMS.headerOnTarget + PARAMS.onTargetFinish * (finish - 10)
        : PARAMS.onTargetBase + PARAMS.onTargetFinish * (finish - 10) + PARAMS.onTargetRatio * (ratio - 1);

  if (rng.next() >= clamp(pOn, 0.12, 0.95)) {
    if (kind === 'penalty') {
      push(s, 'penaltyMiss', 'penaltyMiss', { side, p: shooter.player });
      rate(s, shooter.player.id, -0.6);
    } else {
      push(s, 'shot', kind === 'header' ? 'missHeader' : kind === 'freeKick' ? 'missFreeKick' : 'miss', { side, p: shooter.player });
      rate(s, shooter.player.id, -0.05);
      if (kind === 'open' && rng.next() < PARAMS.blockedToCorner) corner(s, side, ratio);
    }
    return;
  }

  att.stats.shotsOnTarget++;
  const base =
    kind === 'penalty' ? PARAMS.penaltyGoal
      : kind === 'header' ? PARAMS.headerGoal
        : kind === 'freeKick' ? PARAMS.freeKickGoal
          : PARAMS.goalBase;
  const pGoal = clamp(base + PARAMS.goalSkill * (finish - gkSkill), 0.05, 0.95);
  if (rng.next() < pGoal) {
    att.stats.goals++;
    const key: CommentaryKey =
      kind === 'penalty' ? 'goalPenalty'
        : kind === 'freeKick' ? 'goalFreeKick'
          : kind === 'header' ? 'goalHeader'
            : assister ? 'goalAssisted' : 'goal';
    push(s, 'goal', key, { side, p: shooter.player, a: assister?.player });
    rate(s, shooter.player.id, 1.1);
    rate(s, assister?.player.id, 0.6);
    rate(s, gk?.player.id, -0.35);
    for (const op of def.onPitch) if (shareOf(op).def >= 0.7) rate(s, op.player.id, -0.12);
    return;
  }

  rate(s, shooter.player.id, 0.15);
  rate(s, gk?.player.id, 0.3);
  if (kind === 'penalty') {
    push(s, 'penaltyMiss', 'penaltySaved', { side, p: shooter.player, a: gk?.player });
    rate(s, shooter.player.id, -0.6);
    return;
  }
  push(s, 'save', kind === 'header' ? 'saveHeader' : kind === 'freeKick' ? 'saveFreeKick' : 'save', {
    side,
    p: shooter.player,
    a: gk?.player,
  });
  if (rng.next() < PARAMS.saveToCorner) corner(s, side, ratio);
}

function corner(s: MatchState, side: Side, ratio: number): void {
  const team = s.teams[side];
  team.stats.corners++;
  const taker = takerFor(team, 'corners');
  push(s, 'corner', 'corner', { side, p: taker?.player });
  // Um bom marcador de cantos cria mais cabeceamentos perigosos.
  const quality = taker ? clamp(1 + 0.01 * (taker.player.attributes.crossing - 12), 0.85, 1.1) : 1;
  if (s.rng.next() < PARAMS.cornerHeader * quality) shoot(s, side, ratio, 'header', undefined, taker);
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

function foul(s: MatchState, attSide: Side, defSide: Side, ratio: number): void {
  const { rng } = s;
  const def = s.teams[defSide];
  // Quem já tem amarelo arrisca menos.
  const fouler = pickWeighted(rng, outfield(def), (op) => (0.6 + shareOf(op).def + 0.5 * shareOf(op).mid) * (op.yellows ? 0.5 : 1));
  if (!fouler) return;
  def.stats.fouls++;
  rate(s, fouler.player.id, -0.05);

  const isPenalty = rng.next() < PARAMS.penaltyPerFoul;
  if (isPenalty) push(s, 'penalty', 'penalty', { side: attSide, p: fouler.player });
  else push(s, 'foul', 'foul', { side: defSide, p: fouler.player });

  const card = rng.next();
  if (card < PARAMS.redPerFoul) {
    def.stats.reds++;
    push(s, 'red', 'red', { side: defSide, p: fouler.player });
    rate(s, fouler.player.id, -1.5);
    removeFromPitch(s, def, fouler);
  } else if (card < PARAMS.redPerFoul + PARAMS.yellowPerFoul * (isPenalty ? 2 : 1) * (fouler.yellows ? 0.4 : 1)) {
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
  } else if (rng.next() < PARAMS.freeKickShot) {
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
  const incoming = team.autoSubs && team.subsUsed < MAX_SUBS ? bestBenchFor(team, victim.slot) : undefined;
  if (incoming) substitute(s, team, victim, incoming);
  else removeFromPitch(s, team, victim);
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

function playMinute(s: MatchState): void {
  const { rng } = s;
  const str = { home: strength(s, 'home'), away: strength(s, 'away') };
  const pm = PARAMS.possessionExp;
  const pHome = str.home.mid ** pm / (str.home.mid ** pm + str.away.mid ** pm);
  const attSide: Side = rng.next() < pHome ? 'home' : 'away';
  const defSide = other(attSide);
  s.teams[attSide].possessionMinutes++;

  // Ataque e defesa normalizados pela formação de referência (4-4-2), para o rácio ser 1 entre equipas iguais.
  const ratio = str[attSide].att / ATT_NORM / (str[defSide].def / DEF_NORM);

  if (rng.next() < PARAMS.foulRate * str[defSide].fouls) foul(s, attSide, defSide, ratio);

  const pChance = PARAMS.chanceBase * ratio ** PARAMS.chanceExp * str[attSide].chance;
  if (rng.next() < pChance) shoot(s, attSide, ratio, 'open');
  else if (rng.next() < PARAMS.cornerBase * str[attSide].corners) corner(s, attSide, ratio);

  for (const side of ['home', 'away'] as const) {
    if (rng.next() < PARAMS.injuryRate * (1 + 0.3 * s.teams[side].tactic.pressing)) injury(s, side);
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
  if (s.step === 0) push(s, 'kickoff', 'kickoff');
  for (const iv of interventions) applyIntervention(s, iv);

  const { minute, extra, half } = clockAt(s, s.step);
  if (half === 2 && extra === 0 && PARAMS.subWindows.includes(minute)) {
    for (const side of ['home', 'away'] as const) if (s.teams[side].autoSubs) autoSubstitutions(s, s.teams[side]);
  }

  playMinute(s);

  const played = s.step + 1;
  if (played === s.halfLength[0]) {
    push(s, 'halftime', 'halftime');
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

export function finishMatch(s: MatchState): MatchOutput {
  while (!s.finished) stepMatch(s);
  const { home, away } = s.teams;
  const totalPoss = home.possessionMinutes + away.possessionMinutes || 1;
  const homePoss = Math.round((100 * home.possessionMinutes) / totalPoss);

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
      home: { ...home.stats, possession: homePoss },
      away: { ...away.stats, possession: 100 - homePoss },
    },
    ratings,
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
