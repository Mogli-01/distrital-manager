// Mede as estatísticas do motor em muitos jogos. Usado pelos testes de
// calibração e pelo script npm run calibrate.

import type { Player } from '../../data/schemas';
import { generateSquad } from '../playerGenerator';
import { simulateMatch } from './engine';
import { autoPickBench, autoPickLineup } from './lineup';
import { DEFAULT_TACTIC } from './tactics';
import type { MatchOutput, TeamInput } from './types';

export function teamFromSquad(name: string, squad: Player[]): TeamInput {
  const lineup = autoPickLineup(squad, DEFAULT_TACTIC.formation);
  return { clubId: name, name, lineup, bench: autoPickBench(squad, lineup), tactic: { ...DEFAULT_TACTIC } };
}

function makeTeams(prefix: string, count: number, level: number, reputation: number): TeamInput[] {
  return Array.from({ length: count }, (_, i) => {
    const clubId = `${prefix}-${i}`;
    return teamFromSquad(clubId, generateSquad({ clubId, divisionLevel: level, reputation, seasonEndYear: 2027 }));
  });
}

export interface CalibrationReport {
  matches: number;
  goalsPerMatch: number;
  homeWin: number;
  draw: number;
  awayWin: number;
  topScores: string[];
  shotsPerTeam: number;
  onTargetPerTeam: number;
  cornersPerMatch: number;
  foulsPerMatch: number;
  yellowsPerMatch: number;
  redsPerMatch: number;
  penaltiesPerMatch: number;
  strongWin: number;
  strongDraw: number;
  xgPerMatch: number;
  ownGoalsPerMatch: number;
  countersPerMatch: number;
  headersPerMatch: number;
}

/** Jogos entre equipas equilibradas (mesmo nível e reputação, plantéis gerados diferentes). */
export function runCalibration(matches = 10_000, strongMatches = 2_000): CalibrationReport {
  const pool = makeTeams('cal', 24, 5, 35);
  const scoreCount = new Map<string, number>();
  let goals = 0, home = 0, draw = 0, shots = 0, onTarget = 0, corners = 0, fouls = 0, yellows = 0, reds = 0, pens = 0, xg = 0;
  const types: Record<string, number> = {};

  for (let i = 0; i < matches; i++) {
    const h = i % pool.length;
    const a = (h + 1 + (Math.floor(i / pool.length) % (pool.length - 1))) % pool.length;
    const out: MatchOutput = simulateMatch({ home: pool[h]!, away: pool[a]! }, 1000 + i);
    goals += out.homeGoals + out.awayGoals;
    if (out.homeGoals > out.awayGoals) home++;
    else if (out.homeGoals === out.awayGoals) draw++;
    const key = `${out.homeGoals}-${out.awayGoals}`;
    scoreCount.set(key, (scoreCount.get(key) ?? 0) + 1);
    for (const side of ['home', 'away'] as const) {
      const st = out.stats[side];
      shots += st.shots;
      onTarget += st.shotsOnTarget;
      corners += st.corners;
      fouls += st.fouls;
      yellows += st.yellows;
      reds += st.reds;
      xg += st.xg;
    }
    for (const e of out.events) if (e.goalType) types[e.goalType] = (types[e.goalType] ?? 0) + 1;
    pens += out.events.filter((e) => e.type === 'penalty').length;
  }

  // Equipa muito mais forte (duas divisões acima) contra uma fraca, metade em casa, metade fora.
  const strong = makeTeams('forte', 6, 3, 50);
  const weak = makeTeams('fraca', 6, 5, 35);
  let strongWin = 0, strongDraw = 0;
  for (let i = 0; i < strongMatches; i++) {
    const s = strong[i % strong.length]!;
    const w = weak[(i * 5) % weak.length]!;
    const strongHome = i % 2 === 0;
    const out = simulateMatch(strongHome ? { home: s, away: w } : { home: w, away: s }, 50_000 + i);
    const sg = strongHome ? out.homeGoals : out.awayGoals;
    const wg = strongHome ? out.awayGoals : out.homeGoals;
    if (sg > wg) strongWin++;
    else if (sg === wg) strongDraw++;
  }

  return {
    matches,
    goalsPerMatch: goals / matches,
    homeWin: home / matches,
    draw: draw / matches,
    awayWin: (matches - home - draw) / matches,
    topScores: [...scoreCount.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => `${k} (${((100 * v) / matches).toFixed(1)}%)`),
    shotsPerTeam: shots / matches / 2,
    onTargetPerTeam: onTarget / matches / 2,
    cornersPerMatch: corners / matches,
    foulsPerMatch: fouls / matches,
    yellowsPerMatch: yellows / matches,
    redsPerMatch: reds / matches,
    penaltiesPerMatch: pens / matches,
    strongWin: strongWin / strongMatches,
    strongDraw: strongDraw / strongMatches,
    xgPerMatch: xg / matches,
    ownGoalsPerMatch: (types.ownGoal ?? 0) / matches,
    countersPerMatch: (types.counter ?? 0) / matches,
    headersPerMatch: (types.header ?? 0) / matches,
  };
}

/** Perfil de uma divisão: golos, acerto do passe e domínio da posse entre equipas com reputações diferentes. */
export function levelProfile(level: number, matches = 1500) {
  const top = makeTeams(`topo-${level}`, 6, level, 70);
  const low = makeTeams(`baixo-${level}`, 6, level, 40);
  let goals = 0, passes = 0, completed = 0, gap = 0;
  for (let i = 0; i < matches; i++) {
    const out = simulateMatch({ home: top[i % 6]!, away: low[(i * 5 + Math.floor(i / 6)) % 6]!, neutralVenue: true }, 90_000 + i);
    goals += out.homeGoals + out.awayGoals;
    for (const st of [out.stats.home, out.stats.away]) {
      passes += st.passes;
      completed += st.passesCompleted;
    }
    gap += out.stats.home.possession - 50;
  }
  return { goals: goals / matches, passAccuracy: completed / passes, possessionGap: gap / matches };
}
