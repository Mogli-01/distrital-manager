// Adjunto: sugestão de onze ideal e relatório do próximo adversário.

import type { Player } from '../../data/schemas';
import type { Formation } from '../match/types';
import { overallFor } from '../overall';
import { competitionOf, standings, userNextFixture } from './game';
import { teamSheet } from './lineupEdit';
import { coachName } from './coachMarket';
import { staffAbility } from './staff';
import { plannedTactic } from './matchday';
import type { GameState, UserLineup } from './types';

/** Onze e banco que o adjunto escolhe (os melhores disponíveis na formação atual). */
export function assistantLineup(state: GameState): UserLineup {
  const sheet = teamSheet({ ...state, userLineup: null }, state.userClubId);
  return {
    slots: sheet.lineup.map((l) => l.player.id),
    bench: sheet.bench.map((p) => p.id),
    roles: state.userLineup?.roles ? [...state.userLineup.roles] : sheet.lineup.map(() => null),
  };
}

export type FormLetter = 'V' | 'E' | 'D';

/** Últimos resultados de um clube (o mais recente no fim). */
export function recentForm(state: GameState, clubId: string, count = 5): FormLetter[] {
  const comp = competitionOf(state, clubId);
  if (!comp) return [];
  const letters: FormLetter[] = [];
  const fixtures = comp.fixtures
    .filter((f) => (f.homeClubId === clubId || f.awayClubId === clubId) && comp.results[f.id])
    .sort((a, b) => a.round - b.round);
  for (const f of fixtures) {
    const r = comp.results[f.id]!;
    const [gf, ga] = f.homeClubId === clubId ? [r.homeGoals, r.awayGoals] : [r.awayGoals, r.homeGoals];
    letters.push(gf > ga ? 'V' : gf < ga ? 'D' : 'E');
  }
  return letters.slice(-count);
}

export interface OpponentReport {
  clubId: string;
  home: boolean;
  position: number | null;
  formation: Formation;
  form: FormLetter[];
  goalsFor: number;
  goalsAgainst: number;
  danger: { player: Player; reason: string } | null;
  /** Conselho curto do adjunto. */
  advice: string;
  /** Treinador adversário (só com um bom adjunto). */
  coach?: string;
}

const ATTACKING = new Set(['PL', 'EE', 'ED', 'MO']);

function dangerousPlayer(state: GameState, clubId: string): OpponentReport['danger'] {
  const squad = Object.values(state.players).filter((p) => p.clubId === clubId);
  let best: Player | null = null;
  let bestScore = 0;
  for (const p of squad) {
    const st = state.seasonStats[p.id];
    const score = st && st.clubId === clubId ? st.goals * 2 + st.assists : 0;
    if (score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  if (best) {
    const st = state.seasonStats[best.id]!;
    const parts = [`${st.goals} golo${st.goals === 1 ? '' : 's'}`];
    if (st.assists > 0) parts.push(`${st.assists} assistência${st.assists === 1 ? '' : 's'}`);
    return { player: best, reason: `${parts.join(' e ')} esta época` };
  }
  const attacker = squad
    .filter((p) => ATTACKING.has(p.position))
    .sort((a, b) => overallFor(b.attributes, b.position) - overallFor(a.attributes, a.position) || a.id.localeCompare(b.id))[0];
  return attacker ? { player: attacker, reason: 'o avançado mais forte do plantel' } : null;
}

const points = (form: readonly FormLetter[]) => form.reduce((s, l) => s + (l === 'V' ? 3 : l === 'E' ? 1 : 0), 0);

/** Relatório do próximo adversário do clube do jogador (null se não houver jogo). */
export function opponentReport(state: GameState): OpponentReport | null {
  const setup = userNextFixture(state);
  if (!setup) return null;
  const { fixture } = setup;
  const home = fixture.homeClubId === state.userClubId;
  const clubId = home ? fixture.awayClubId : fixture.homeClubId;
  const table = setup.knockout ? [] : standings(state, setup.compId);
  const idx = table.findIndex((r) => r.clubId === clubId);
  const row = idx >= 0 ? table[idx]! : null;
  const form = recentForm(state, clubId);
  const tactic = plannedTactic(state, clubId, state.userClubId, !home);

  const helper = staffAbility(state, 'assistant');
  let advice: string;
  if (form.length >= 3 && points(form) >= form.length * 2.2) advice = 'Estão em grande forma. Cuidado com o arranque do jogo.';
  else if (form.length >= 3 && points(form) <= form.length * 0.8) advice = 'Chegam em má fase. É uma boa altura para pressionar.';
  else if (tactic.mentality >= 1) advice = 'Costumam atacar muito: há espaço nas costas da defesa.';
  else if (tactic.mentality <= -1) advice = 'Jogam fechados. Vai ser preciso paciência e largura.';
  else advice = 'Equipa equilibrada. Os detalhes vão decidir.';

  return {
    clubId,
    home,
    position: row ? idx + 1 : null,
    formation: tactic.formation,
    form,
    goalsFor: row?.goalsFor ?? 0,
    goalsAgainst: row?.goalsAgainst ?? 0,
    danger: helper > 0 ? dangerousPlayer(state, clubId) : null,
    advice: helper > 0 ? advice : 'Sem adjunto não há análise do adversário. Contrata um em Carreira (Equipa técnica).',
    ...(helper >= 10 ? { coach: coachName(state, clubId) ?? 'Sem treinador' } : {}),
  };
}
