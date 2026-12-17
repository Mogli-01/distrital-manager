// Conquistas da carreira. Só dependem do perfil do treinador, para poderem ser
// verificadas em qualquer lado (no telemóvel ou num servidor).

import { coachTotals, record, type CoachProfile } from './coachProfile';

export interface Achievement {
  id: string;
  icon: string;
  title: string;
  text: string;
  /** Desbloqueia quando value chega a goal. */
  goal: number;
  value: (p: CoachProfile) => number;
}

const flag = (key: string) => (p: CoachProfile) => record(p, key);
/** Níveis: 1 é a Liga, por isso conta-se quantos já foram alcançados a partir do 7. */
const climbed = (level: number) => (p: CoachProfile) => (record(p, 'bestLevel') <= level ? 1 : 0);

const list: readonly (readonly [string, string, string, string, number, (p: CoachProfile) => number])[] = [
  // Jogos
  ['first-win', '✅', 'Primeira vitória', 'Ganha um jogo.', 1, (p) => coachTotals(p).wins],
  ['wins-50', '💪', 'Meia centena', 'Ganha 50 jogos.', 50, (p) => coachTotals(p).wins],
  ['wins-200', '🦾', 'Hábito de ganhar', 'Ganha 200 jogos.', 200, (p) => coachTotals(p).wins],
  ['matches-100', '📋', 'Cem jogos no banco', 'Orienta 100 jogos.', 100, (p) => coachTotals(p).matches],
  ['matches-500', '🧓', 'Velha raposa', 'Orienta 500 jogos.', 500, (p) => coachTotals(p).matches],
  ['streak-5', '🔥', 'Embalados', 'Ganha 5 jogos seguidos.', 5, flag('bestWinStreak')],
  ['streak-10', '🚂', 'Ninguém nos para', 'Ganha 10 jogos seguidos.', 10, flag('bestWinStreak')],
  ['unbeaten-15', '🧱', 'Muralha', 'Faz 15 jogos seguidos sem perder.', 15, flag('bestUnbeaten')],
  ['unbeaten-season', '👑', 'Invicto numa época', 'Acaba a liga sem derrotas.', 1, flag('unbeatenSeasons')],
  ['win-by-5', '🌪', 'Vendaval', 'Ganha por 5 golos de diferença.', 5, flag('biggestWin')],
  ['win-by-8', '🌊', 'Sem piedade', 'Ganha por 8 golos de diferença.', 8, flag('biggestWin')],
  ['goals-500', '⚽', 'Meio milhar', 'As tuas equipas marcam 500 golos.', 500, (p) => coachTotals(p).goalsFor],
  ['clean-50', '🧤', 'A zero', 'Acaba 50 jogos sem sofrer golos.', 50, flag('cleanSheets')],
  ['comeback-1', '↩️', 'Nunca desistir', 'Ganha um jogo que estavas a perder.', 1, flag('comebacks')],
  ['comeback-10', '🎢', 'Coração forte', 'Ganha 10 jogos que estavas a perder.', 10, flag('comebacks')],
  ['full-house', '🏟', 'Lotação esgotada', 'Joga em casa com o estádio cheio.', 1, flag('fullHouse')],
  // Dérbis
  ['derby-1', '🏘', 'Rei do bairro', 'Ganha um dérbi.', 1, flag('derbyWins')],
  ['derby-streak-5', '🗡', 'Dono da zona', 'Ganha 5 dérbis seguidos.', 5, flag('bestDerbyStreak')],
  ['derby-25', '🎺', 'Pesadelo dos vizinhos', 'Ganha 25 dérbis.', 25, flag('derbyWins')],
  // Títulos e subidas
  ['league-1', '🥇', 'Campeão', 'Ganha um campeonato.', 1, flag('leagues')],
  ['cup-1', '🏆', 'Dia de festa', 'Ganha uma taça.', 1, flag('cups')],
  ['double', '✌️', 'Dobradinha', 'Ganha o campeonato e uma taça na mesma época.', 1, flag('doubles')],
  ['titles-10', '🗄', 'Vitrina cheia', 'Soma 10 títulos.', 10, (p) => coachTotals(p).titles],
  ['promotion-1', '⬆️', 'Para cima', 'Sobe de divisão.', 1, flag('promotions')],
  ['promotion-3', '🪜', 'Especialista em subidas', 'Sobe de divisão 3 vezes.', 3, flag('promotions')],
  ['home-promotion', '🏡', 'Subir com o clube da terra', 'Sobe de divisão com o teu primeiro clube.', 1, flag('homePromotions')],
  ['survivor', '🛟', 'Salvação', 'Cumpre o objetivo de evitar a descida.', 1, flag('survivals')],
  ['objectives-10', '🎯', 'Palavra dada', 'Cumpre 10 objetivos da direção.', 10, flag('objectives')],
  ['level-4', '🇵🇹', 'Palcos nacionais', 'Treina no Campeonato de Portugal ou acima.', 1, climbed(4)],
  ['level-2', '📺', 'Futebol profissional', 'Treina na Liga 2 ou na Liga.', 1, climbed(2)],
  ['district-to-top', '🚀', 'Do distrital à Liga', 'Começa nos distritais e chega à Liga.', 1, (p) =>
    record(p, 'startLevel') >= 5 && record(p, 'bestLevel') === 1 ? 1 : 0],
  ['top-champion', '🌟', 'Campeão nacional', 'Ganha a Liga.', 1, flag('topLeagues')],
  // Formação e mercado
  ['debut-1', '🌱', 'Prata da casa', 'Lança um jovem da formação.', 1, flag('debuts')],
  ['debut-10', '🌳', 'Viveiro', 'Lança 10 jovens da formação.', 10, flag('debuts')],
  ['signings-20', '🤝', 'Homem do mercado', 'Contrata 20 jogadores.', 20, flag('signings')],
  // Carreira
  ['clubs-3', '🧳', 'De malas feitas', 'Treina 3 clubes diferentes.', 3, (p) => new Set(p.spells.map((s) => s.clubId)).size],
  ['loyal-5', '❤️', 'Da casa', 'Faz 5 épocas seguidas no mesmo clube.', 5, (p) => Math.max(0, ...p.spells.map((s) => s.seasons))],
  ['phoenix', '🐦‍🔥', 'Renascido', 'Depois de um despedimento, sobe de divisão ou ganha um título.', 1, flag('phoenix')],
  ['licence-2', '📘', 'Estudioso', 'Tira a licença Nacional num curso.', 2, (p) => (record(p, 'courses') > 0 ? p.licence : 0)],
  ['licence-4', '🎓', 'Nota máxima', 'Tira a licença Profissional num curso.', 4, (p) => (record(p, 'courses') > 0 ? p.licence : 0)],
  ['reputation-60', '📣', 'Nome feito', 'Chega aos 60 de reputação.', 60, (p) => bestReputation(p)],
  ['reputation-85', '🌍', 'Referência', 'Chega aos 85 de reputação.', 85, (p) => bestReputation(p)],
];

const bestReputation = (p: CoachProfile) => Math.max(p.reputation, ...p.reputationLog.map((r) => r.value));

export const ACHIEVEMENTS: readonly Achievement[] = list.map(([id, icon, title, text, goal, value]) => ({ id, icon, title, text, goal, value }));

/** Progresso de 0 a 1. */
export const achievementProgress = (a: Achievement, p: CoachProfile): number =>
  p.achievements[a.id] ? 1 : Math.min(1, Math.max(0, a.value(p) / a.goal));

/** Desbloqueia o que já foi conseguido. Devolve as conquistas novas. */
export function unlockAchievements(p: CoachProfile, date: string): Achievement[] {
  const fresh = ACHIEVEMENTS.filter((a) => !p.achievements[a.id] && a.value(p) >= a.goal);
  for (const a of fresh) p.achievements[a.id] = date;
  return fresh;
}

export const achievementPercent = (p: CoachProfile): number =>
  Math.round((ACHIEVEMENTS.filter((a) => p.achievements[a.id]).length / ACHIEVEMENTS.length) * 100);
