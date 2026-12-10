// O que falta tratar antes do próximo jogo (avisos do botão "Continuar").

import { displayName } from '../match/engine';
import { teamSheet } from './lineupEdit';
import type { GameState } from './types';

export interface ReadinessIssue {
  /** 'block' = não dá para jogar; 'warn' = dá, mas convém ver. */
  level: 'block' | 'warn';
  text: string;
}

const TIRED = 60;

export function matchReadiness(state: GameState): ReadinessIssue[] {
  const sheet = teamSheet(state, state.userClubId);
  const issues: ReadinessIssue[] = [];
  if (sheet.lineup.length < 11) {
    return [{ level: 'block', text: `Onze inválido: só tens ${sheet.lineup.length} jogadores disponíveis.` }];
  }
  for (const id of sheet.replaced) {
    const s = state.status[id];
    const why = s && s.suspension > 0 ? 'castigado' : s && s.injury > 0 ? 'lesionado' : 'indisponível';
    issues.push({ level: 'warn', text: `${displayName(state.players[id]!)} (${why}) estava no teu onze: joga outro.` });
  }
  const keeper = sheet.lineup.find((l) => l.slot === 'GR')?.player;
  if (keeper && keeper.position !== 'GR') issues.push({ level: 'warn', text: 'Tens um jogador de campo na baliza.' });
  const tired = sheet.lineup.filter((l) => l.player.fitness < TIRED).length;
  if (tired > 0) issues.push({ level: 'warn', text: `${tired} titular${tired > 1 ? 'es' : ''} muito cansado${tired > 1 ? 's' : ''}.` });
  return issues;
}
