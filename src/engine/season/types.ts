// Estado completo de um jogo do modo Carreira. Tem de ser JSON simples
// (sem Map, Set, classes nem funções) para se gravar e carregar.

import type { Association, Club, Cup, Division, Fixture, Player } from '../../data/schemas';
import type { JuniorTeams } from '../../data/juniors';
import type { RoleId } from '../match/roles';
import type { SetPieces, Tactic } from '../match/types';
import type { CoachProfile, LicenceLevel } from './coachProfile';

export interface StoredResult {
  homeGoals: number;
  awayGoals: number;
  /** Houve prolongamento (eliminatórias). */
  extraTime?: boolean;
  /** Desempate por penáltis (eliminatórias). */
  penalties?: { home: number; away: number };
}

/** Eliminatórias (taças e playoffs de subida). */
export interface KnockoutState {
  /** Data de cada eliminatória (a 1.ª é dates[0]). */
  dates: string[];
  /** Clubes que entram em cada eliminatória (chave = número da eliminatória). */
  entries: Record<string, string[]>;
  /** Clubes em prova à espera do próximo sorteio. */
  alive: string[];
  /** Isentos na última eliminatória sorteada. */
  byes: string[];
  /** Última eliminatória sorteada (0 = ainda nenhuma). */
  round: number;
  /** A prova acaba quando restam estes clubes (1 numa taça; nos playoffs, os que sobem). */
  stopAt: number;
  /** Vencedores (preenchido no fim). */
  winners: string[];
}

export type CompetitionKind = 'league' | 'stage' | 'cup';

export interface CompetitionState {
  id: string;
  name: string;
  kind: CompetitionKind;
  /** Divisão (ligas e fases de subida); null nas taças. */
  divisionId: string | null;
  /** Série (1, 2, …); 0 quando a divisão não tem séries. */
  series: number;
  clubIds: string[];
  fixtures: Fixture[];
  /** Resultados por id do jogo. */
  results: Record<string, StoredResult>;
  /** Equipa da jornada: ids dos 11 jogadores, por número da jornada. */
  teamOfRound: Record<string, string[]>;
  /** Jogos simulados lance a lance (zona do jogador); os outros são simulação rápida. */
  detailed: boolean;
  knockout?: KnockoutState;
}

// ---------------------------------------------------------------- finanças e mercado

export type IncomeKey = 'gate' | 'members' | 'sponsors' | 'prizes' | 'sales';
export type ExpenseKey = 'wages' | 'travel' | 'maintenance' | 'scouting' | 'transfers' | 'bonuses' | 'staff';

/** Contas de um mês do clube do jogador. */
export interface MonthLedger {
  /** "AAAA-MM". */
  month: string;
  income: Partial<Record<IncomeKey, number>>;
  expense: Partial<Record<ExpenseKey, number>>;
}

export interface FinanceState {
  /** Saldo de cada clube (euros). */
  balances: Record<string, number>;
  /** Contas mensais do clube do jogador (as mais recentes no fim). */
  ledger: MonthLedger[];
  /** Orçamento definido pela direção no início da época. */
  budget: { wageMonthly: number; transfer: number };
  /** Último mês já fechado ("AAAA-MM"). */
  lastMonth: string;
  /** Meses seguidos a fechar com saldo negativo. */
  negativeMonths: number;
}

export type DealKind = 'transfer' | 'loan' | 'swap' | 'free' | 'renewal';

/** Negociação em curso do jogador (o clube já aceitou; falta o contrato). */
export interface Deal {
  playerId: string;
  kind: DealKind;
  fee: number;
  /** Empréstimo: parte do salário paga pelo clube do jogador. */
  wageShare: number;
  swapPlayerId: string | null;
  /** Rondas de negociação com o jogador já gastas. */
  rounds: number;
  /** Última contraproposta do jogador. */
  ask: ContractTerms | null;
}

export interface ContractTerms {
  /** Salário mensal. */
  wage: number;
  /** Anos de contrato (1-5). */
  years: number;
  signingBonus: number;
  releaseClause: number;
}

/** Proposta de outro clube por um jogador do clube do jogador. */
export interface IncomingOffer {
  id: number;
  playerId: string;
  fromClubId: string;
  fee: number;
  date: string;
  status: 'open' | 'accepted' | 'rejected';
}

export interface TransferRecord {
  date: string;
  playerName: string;
  fromClubId: string | null;
  toClubId: string | null;
  fee: number;
  kind: DealKind | 'release';
}

export interface MarketState {
  /** Jogadores sem contrato, disponíveis o ano todo. */
  freeAgents: Record<string, Player>;
  deal: Deal | null;
  incoming: IncomingOffer[];
  nextOfferId: number;
  /** Transferências recentes (as mais recentes no fim). */
  history: TransferRecord[];
}

export interface ScoutingState {
  /** Conhecimento de cada jogador (0 = só um palpite, 1 = observado). */
  known: Record<string, number>;
  /** Observadores contratados. */
  scouts: number;
  /** Observações em curso: fica pronta na data `ready`. */
  assignments: { playerId: string; ready: string }[];
}

export interface BoardState {
  /** Confiança da direção no treinador (0-100). */
  confidence: number;
  /** Sem clube (despedido, demitido ou em fim de contrato): tem de escolher uma proposta. */
  fired: boolean;
  /** Propostas de clubes para o treinador. */
  offers: JobOffer[];
}

// ---------------------------------------------------------------- carreira do treinador

export interface JobOffer {
  clubId: string;
  /** Salário mensal. */
  wage: number;
  /** Épocas de contrato. */
  years: number;
  objective: Objective;
  /** Último dia para responder. */
  expires: string;
  /** Já se pediu uma melhoria (só se pode uma vez). */
  negotiated: boolean;
}

export type StaffRole = 'assistant' | 'goalkeeping' | 'fitness' | 'scout';

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  /** Qualidade (1-20). */
  ability: number;
  /** Salário mensal. */
  wage: number;
}

export interface CareerState {
  profile: CoachProfile;
  /** Contrato com o clube atual: acaba em junho do ano `until`. */
  contract: { wage: number; until: number };
  /** Curso em andamento. */
  course: { level: LicenceLevel; ready: string } | null;
  staff: Record<StaffRole, StaffMember | null>;
  /** Treinadores dos clubes da IA. */
  coaches: Record<string, { name: string; since: string }>;
  /** Clubes sem treinador e desde quando. */
  vacancies: Record<string, string>;
}

/** Objetivo da direção para a época. */
export type Objective = 'promotion' | 'title' | 'topHalf' | 'survive';

/**
 * Onze escolhido pelo jogador: `slots[i]` é o jogador no lugar i da formação
 * (FORMATION_SLOTS[formação][i]); null = o jogo escolhe. `bench` até 7.
 */
export interface UserLineup {
  slots: (string | null)[];
  bench: string[];
  /** Função de cada lugar (null = a habitual da posição). */
  roles: (RoleId | null)[];
}

/** Tática guardada pelo jogador (até 3). */
export interface SavedTactic {
  name: string;
  tactic: Tactic;
  roles: (RoleId | null)[];
}

export type TrainingFocus = 'physical' | 'technical' | 'tactical' | 'rest';
export type TrainingIntensity = 'low' | 'normal' | 'high';

export interface Training {
  focus: TrainingFocus;
  intensity: TrainingIntensity;
}

/** Soma das semanas de treino da época (para a evolução no fim da época). */
export interface TrainingLog {
  weeks: number;
  growth: number;
  physical: number;
  technical: number;
  tactical: number;
}

export type Sender = 'board' | 'player' | 'assistant' | 'league' | 'press' | 'career';

/** Pedido de conversa de um jogador; `answer` é a resposta escolhida (0-2). */
export interface Talk {
  playerId: string;
  answer: number | null;
  reply?: string;
}

export interface InboxMessage {
  id: number;
  /** Data do jogo (AAAA-MM-DD) em que a mensagem chegou. */
  date: string;
  from: Sender;
  title: string;
  body?: string;
  read: boolean;
  talk?: Talk;
}

/** Dinâmica do balneário do clube do jogador. */
export interface Dressing {
  /** Jogos seguidos sem jogar (estando disponível). */
  benchStreak: Record<string, number>;
  /** Última jornada em que o jogador pediu conversa (época atual). */
  lastTalk: Record<string, number>;
  /** Promessas de minutos: jornada limite. */
  promises: Record<string, number>;
}

export interface SeasonState {
  /** Ano de início (2026 = época 2026/27). */
  year: number;
  seed: number;
  competitions: CompetitionState[];
  /** Número do próximo dia de jogos (1 = primeiro); serve de contador. */
  nextRound: number;
  /** Data do último dia de jogos (vazio antes do primeiro). */
  date: string;
  finished: boolean;
  objective: Objective;
  /** A direção já fez o balanço a meio da época. */
  reviewDone: boolean;
}

export interface PlayerStatus {
  /** Jornadas que faltam de lesão. */
  injury: number;
  /** Jogos de castigo que faltam. */
  suspension: number;
  /** Amarelos acumulados na época (5 = 1 jogo de castigo). */
  yellows: number;
}

export interface PlayerSeasonStats {
  clubId: string;
  apps: number;
  goals: number;
  assists: number;
  yellows: number;
  reds: number;
  ratingSum: number;
}

export interface TableEntry {
  clubId: string;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

export interface DivisionSummary {
  divisionId: string;
  name: string;
  table: TableEntry[];
  promoted: string[];
  relegated: string[];
}

export interface SeasonSummary {
  year: number;
  /** Divisão do clube do jogador (a tabela é a da sua série). */
  divisions: DivisionSummary[];
  topScorers: { playerId: string; name: string; clubName: string; goals: number }[];
  user: {
    clubId: string;
    divisionName: string;
    position: number;
    objective?: Objective;
    objectiveMet?: boolean;
    promoted?: boolean;
    relegated?: boolean;
  };
  /** Campeões de cada divisão e vencedores das taças. */
  champions?: { competition: string; clubName: string }[];
  /** Provas ganhas pelo clube do jogador. */
  titles?: string[];
  awards?: SeasonAwards;
}

export interface GameState {
  /** Versão do formato da gravação (ver save.ts). */
  version: number;
  seed: number;
  managerName: string;
  userClubId: string;
  divisions: Record<string, Division>;
  /** Associações (ordem geográfica) e taças da pirâmide. */
  associations: Association[];
  cups: Cup[];
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  status: Record<string, PlayerStatus>;
  tactics: Record<string, Tactic>;
  /** Onze e suplentes escolhidos pelo jogador (null = automático). */
  userLineup: UserLineup | null;
  /** Capitão e marcadores de bolas paradas do clube do jogador. */
  setPieces: SetPieces;
  savedTactics: SavedTactic[];
  training: Training;
  trainingLog: TrainingLog;
  /** Escalão de juniores do clube do jogador (fora do plantel). */
  juniors: Record<string, Player>;
  /** Juniores reais por clube, na época `year` (para quem muda de clube). */
  academies: { year: number; teams: JuniorTeams };
  dressing: Dressing;
  /** Variação do geral na última época, por jogador. */
  progress: Record<string, number>;
  season: SeasonState;
  seasonStats: Record<string, PlayerSeasonStats>;
  /** Notas dos últimos 5 jogos de cada jogador, da mais antiga para a mais recente. */
  form: Record<string, number[]>;
  history: SeasonSummary[];
  /** Caixa de mensagens, da mais recente para a mais antiga. */
  inbox: InboxMessage[];
  nextMessageId: number;
  finance: FinanceState;
  market: MarketState;
  scouting: ScoutingState;
  board: BoardState;
  career: CareerState;
  fans: FansState;
  press: PressState;
  rivalries: Rivalry[];
  /** História de cada clube que o jogador treinou. */
  clubHistory: Record<string, ClubHistory>;
}

// ---------------------------------------------------------------- imersão

/** 0 = nenhuma; 1 = vizinhos; 2 = dérbi; 3 = o jogo do ano. */
export type RivalryLevel = 0 | 1 | 2 | 3;

export interface Rivalry {
  clubs: [string, string];
  intensity: 1 | 2 | 3;
}

export type TicketPolicy = 'low' | 'normal' | 'high';

export interface FansState {
  /** Humor dos adeptos (0-100). */
  mood: number;
  ticket: TicketPolicy;
}

export interface PressState {
  /** Últimos resultados do clube do jogador, do mais antigo para o mais recente. */
  run: ('V' | 'E' | 'D')[];
  /** Tipo e título da última notícia, para não se repetirem. */
  lastKind: string;
  lastTitle: string;
  /** Relação com outros clubes (-100 a 100). */
  relations: Record<string, number>;
  /** Última conferência de imprensa dada. */
  conference: { fixtureId: string; year: number; provocative: number } | null;
}

export interface MatchRecord {
  gf: number;
  ga: number;
  rival: string;
  date: string;
}

export interface ClubHistory {
  /** Jogos e golos de cada jogador desde que o treinador chegou. */
  players: Record<string, { name: string; apps: number; goals: number }>;
  bestWin: MatchRecord | null;
  worstLoss: MatchRecord | null;
  topCrowd: { people: number; rival: string; date: string } | null;
  /** Maior série de vitórias. */
  bestStreak: number;
  titles: { year: number; name: string }[];
  hall: { playerId: string; name: string; text: string; year: number }[];
  timeline: { year: number; icon: string; text: string }[];
  /** Jogadores que subiram da formação. */
  academy: string[];
}

export interface AwardEntry {
  playerId: string;
  name: string;
  clubId: string;
  clubName: string;
  position: string;
  value: string;
}

/** Prémios da liga no fim da época. */
export interface SeasonAwards {
  best: AwardEntry;
  young?: AwardEntry;
  scorer?: AwardEntry;
  team: AwardEntry[];
}

/** Um jogo pronto a jogar: quem joga e a seed. */
export interface FixtureSetup {
  fixture: Fixture;
  compId: string;
  /** Divisão (ligas); null nas taças. */
  divisionId: string | null;
  seed: number;
  /** Eliminatória: empate dá prolongamento e penáltis. */
  knockout: boolean;
}
