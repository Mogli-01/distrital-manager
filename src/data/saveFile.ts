// Leitura de gravações (IndexedDB ou ficheiro .json importado):
// migra para a versão atual e valida a estrutura com Zod.

import { z } from 'zod';
import { migrateSave, SaveError } from '../engine/season/save';
import { chooseAiFormations } from '../engine/season/matchday';
import { completeCareer, completeEconomy } from '../engine/season/game';
import { fillJuniors } from '../engine/season/juniors';
import type { GameState } from '../engine/season/types';
import { FORMATIONS } from '../engine/match/types';
import { ROLE_IDS } from '../engine/match/roles';
import { CoachProfileSchema, LicenceSchema } from './coachProfile';
import { JUNIORS_YEAR, JuniorsFileSchema, loadJuniors } from './juniors';
import { loadRivalries, RivalriesSchema } from './rivalries';
import { AssociationSchema, ClubSchema, CupSchema, DivisionSchema, FixtureSchema, PlayerSchema } from './schemas';

const level3 = z.union([z.literal(-1), z.literal(0), z.literal(1)]);
const TacticSchema = z.object({
  formation: z.enum(FORMATIONS),
  mentality: z.union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]),
  pressing: level3,
  tempo: level3,
  width: level3,
});

const int = z.number().int();
const RoleSchema = z.enum(ROLE_IDS);
const ObjectiveSchema = z.enum(['promotion', 'title', 'topHalf', 'survive']);
const nonNeg = int.nonnegative();

const TableEntrySchema = z.object({
  clubId: z.string(), name: z.string(),
  played: nonNeg, won: nonNeg, drawn: nonNeg, lost: nonNeg,
  goalsFor: nonNeg, goalsAgainst: nonNeg, points: nonNeg,
});

const MatchRecordSchema = z.object({ gf: nonNeg, ga: nonNeg, rival: z.string(), date: z.string() });
const AwardSchema = z.object({
  playerId: z.string(), name: z.string(), clubId: z.string(), clubName: z.string(), position: z.string(), value: z.string(),
});

const StaffSchema = z.object({
  id: z.string(), name: z.string(), role: z.enum(['assistant', 'goalkeeping', 'fitness', 'scout']), ability: z.number(), wage: z.number(),
});

export const GameStateSchema = z.object({
  version: int,
  seed: nonNeg,
  managerName: z.string(),
  userClubId: z.string(),
  divisions: z.record(z.string(), DivisionSchema),
  associations: z.array(AssociationSchema),
  cups: z.array(CupSchema),
  clubs: z.record(z.string(), ClubSchema),
  players: z.record(z.string(), PlayerSchema),
  status: z.record(z.string(), z.object({ injury: nonNeg, suspension: nonNeg, yellows: nonNeg })),
  tactics: z.record(z.string(), TacticSchema),
  userLineup: z
    .object({
      slots: z.array(z.string().nullable()).length(11),
      bench: z.array(z.string()).max(7),
      roles: z.array(RoleSchema.nullable()).length(11),
    })
    .nullable(),
  setPieces: z.object({
    captain: z.string().nullable().optional(),
    penalties: z.string().nullable().optional(),
    corners: z.string().nullable().optional(),
    freeKicks: z.string().nullable().optional(),
  }),
  savedTactics: z
    .array(z.object({ name: z.string(), tactic: TacticSchema, roles: z.array(RoleSchema.nullable()).length(11) }))
    .max(3),
  training: z.object({
    focus: z.enum(['physical', 'technical', 'tactical', 'rest']),
    intensity: z.enum(['low', 'normal', 'high']),
  }),
  trainingLog: z.object({ weeks: nonNeg, growth: z.number(), physical: nonNeg, technical: nonNeg, tactical: nonNeg }),
  juniors: z.record(z.string(), PlayerSchema),
  academies: z.object({ year: int, teams: JuniorsFileSchema }),
  dressing: z.object({
    benchStreak: z.record(z.string(), nonNeg),
    lastTalk: z.record(z.string(), int),
    promises: z.record(z.string(), int),
  }),
  progress: z.record(z.string(), int),
  season: z.object({
    year: int,
    seed: nonNeg,
    competitions: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        kind: z.enum(['league', 'stage', 'cup']),
        divisionId: z.string().nullable(),
        series: nonNeg,
        clubIds: z.array(z.string()),
        fixtures: z.array(FixtureSchema),
        results: z.record(
          z.string(),
          z.object({
            homeGoals: nonNeg,
            awayGoals: nonNeg,
            extraTime: z.boolean().optional(),
            penalties: z.object({ home: nonNeg, away: nonNeg }).optional(),
          }),
        ),
        teamOfRound: z.record(z.string(), z.array(z.string())),
        detailed: z.boolean(),
        knockout: z
          .object({
            dates: z.array(z.string()),
            entries: z.record(z.string(), z.array(z.string())),
            alive: z.array(z.string()),
            byes: z.array(z.string()),
            round: nonNeg,
            stopAt: int.min(1),
            winners: z.array(z.string()),
          })
          .optional(),
      }),
    ),
    nextRound: int.min(1),
    date: z.string(),
    finished: z.boolean(),
    objective: ObjectiveSchema,
    reviewDone: z.boolean(),
  }),
  seasonStats: z.record(
    z.string(),
    z.object({ clubId: z.string(), apps: nonNeg, goals: nonNeg, assists: nonNeg, yellows: nonNeg, reds: nonNeg, ratingSum: z.number() }),
  ),
  form: z.record(z.string(), z.array(z.number()).max(5)),
  history: z.array(
    z.object({
      year: int,
      divisions: z.array(
        z.object({
          divisionId: z.string(), name: z.string(), table: z.array(TableEntrySchema),
          promoted: z.array(z.string()), relegated: z.array(z.string()),
        }),
      ),
      topScorers: z.array(z.object({ playerId: z.string(), name: z.string(), clubName: z.string(), goals: nonNeg })),
      user: z.object({
        clubId: z.string(),
        divisionName: z.string(),
        position: int,
        objective: ObjectiveSchema.optional(),
        objectiveMet: z.boolean().optional(),
        promoted: z.boolean().optional(),
        relegated: z.boolean().optional(),
      }),
      champions: z.array(z.object({ competition: z.string(), clubName: z.string() })).optional(),
      titles: z.array(z.string()).optional(),
      awards: z
        .object({ best: AwardSchema, young: AwardSchema.optional(), scorer: AwardSchema.optional(), team: z.array(AwardSchema) })
        .optional(),
    }),
  ),
  inbox: z.array(
    z.object({
      id: int,
      date: z.string(),
      from: z.enum(['board', 'player', 'assistant', 'league', 'press', 'career']),
      title: z.string(),
      body: z.string().optional(),
      read: z.boolean(),
      talk: z
        .object({ playerId: z.string(), answer: z.number().int().min(0).max(2).nullable(), reply: z.string().optional() })
        .optional(),
    }),
  ),
  nextMessageId: int,
  finance: z.object({
    balances: z.record(z.string(), z.number()),
    ledger: z.array(
      z.object({
        month: z.string(),
        income: z.record(z.string(), z.number()),
        expense: z.record(z.string(), z.number()),
      }),
    ),
    budget: z.object({ wageMonthly: z.number(), transfer: z.number() }),
    lastMonth: z.string(),
    negativeMonths: nonNeg,
  }),
  market: z.object({
    freeAgents: z.record(z.string(), PlayerSchema),
    deal: z
      .object({
        playerId: z.string(),
        kind: z.enum(['transfer', 'loan', 'swap', 'free', 'renewal']),
        fee: z.number(),
        wageShare: z.number(),
        swapPlayerId: z.string().nullable(),
        rounds: nonNeg,
        ask: z.object({ wage: z.number(), years: int, signingBonus: z.number(), releaseClause: z.number() }).nullable(),
      })
      .nullable(),
    incoming: z.array(
      z.object({
        id: int,
        playerId: z.string(),
        fromClubId: z.string(),
        fee: z.number(),
        date: z.string(),
        status: z.enum(['open', 'accepted', 'rejected']),
      }),
    ),
    nextOfferId: int,
    history: z.array(
      z.object({
        date: z.string(),
        playerName: z.string(),
        fromClubId: z.string().nullable(),
        toClubId: z.string().nullable(),
        fee: z.number(),
        kind: z.enum(['transfer', 'loan', 'swap', 'free', 'renewal', 'release']),
      }),
    ),
  }),
  scouting: z.object({
    known: z.record(z.string(), z.number()),
    scouts: nonNeg,
    assignments: z.array(z.object({ playerId: z.string(), ready: z.string() })),
  }),
  board: z.object({
    confidence: z.number(),
    fired: z.boolean(),
    offers: z.array(
      z.object({
        clubId: z.string(), wage: z.number(), years: int, objective: ObjectiveSchema, expires: z.string(), negotiated: z.boolean(),
      }),
    ),
  }),
  career: z.object({
    profile: CoachProfileSchema,
    contract: z.object({ wage: z.number(), until: int }),
    course: z.object({ level: LicenceSchema, ready: z.string() }).nullable(),
    staff: z.object({
      assistant: StaffSchema.nullable(),
      goalkeeping: StaffSchema.nullable(),
      fitness: StaffSchema.nullable(),
      scout: StaffSchema.nullable(),
    }),
    coaches: z.record(z.string(), z.object({ name: z.string(), since: z.string() })),
    vacancies: z.record(z.string(), z.string()),
  }),
  fans: z.object({ mood: z.number(), ticket: z.enum(['low', 'normal', 'high']) }),
  press: z.object({
    run: z.array(z.enum(['V', 'E', 'D'])),
    lastKind: z.string(),
    lastTitle: z.string(),
    relations: z.record(z.string(), z.number()),
    conference: z.object({ fixtureId: z.string(), year: int, provocative: nonNeg }).nullable(),
  }),
  rivalries: RivalriesSchema,
  clubHistory: z.record(
    z.string(),
    z.object({
      players: z.record(z.string(), z.object({ name: z.string(), apps: nonNeg, goals: nonNeg })),
      bestWin: MatchRecordSchema.nullable(),
      worstLoss: MatchRecordSchema.nullable(),
      topCrowd: z.object({ people: nonNeg, rival: z.string(), date: z.string() }).nullable(),
      bestStreak: nonNeg,
      titles: z.array(z.object({ year: int, name: z.string() })),
      hall: z.array(z.object({ playerId: z.string(), name: z.string(), text: z.string(), year: int })),
      timeline: z.array(z.object({ year: int, icon: z.string(), text: z.string() })),
      academy: z.array(z.string()),
    }),
  ),
});

/** Converte texto JSON numa gravação válida e atual. Erros em PT-PT. */
export function parseSave(text: string): GameState {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SaveError('O ficheiro não é JSON válido.');
  }
  return validateSave(raw);
}

export function validateSave(raw: unknown): GameState {
  const migrated = migrateSave(raw);
  const result = GameStateSchema.safeParse(migrated);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new SaveError(`Gravação danificada (${first?.path.map(String).join('.') || 'raiz'}: ${first?.message}).`);
  }
  const state = result.data as GameState;
  if (!state.clubs[state.userClubId]) throw new SaveError('Gravação danificada: o clube do treinador não existe.');
  completeEconomy(state);
  const version = (raw as { version?: number }).version ?? 0;
  if (version < 7) state.rivalries = loadRivalries(new Set(Object.keys(state.clubs)));
  // Gravações anteriores à Parte 7A: os adversários ainda jogavam todos em 4-4-2.
  if (version < 8) completeCareer(state);
  if (version < 9) {
    state.academies = { year: JUNIORS_YEAR, teams: loadJuniors(new Set(Object.keys(state.clubs))) };
    fillJuniors(state);
  }
  if (version < 6) chooseAiFormations(state);
  return state;
}
