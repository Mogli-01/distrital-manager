// Simulação rápida: só o resultado, a partir da força das equipas.
// Usada nas divisões longe do clube do jogador (poupa bateria e memória).

import { createRng, deriveSeed, type Rng } from '../rng';

export interface QuickResult {
  homeGoals: number;
  awayGoals: number;
  extraTime?: boolean;
  penalties?: { home: number; away: number };
}

/** Golos esperados entre duas equipas iguais (casa / fora) e peso da diferença de força. */
export const QUICK_PARAMS = {
  homeGoals: 1.47,
  awayGoals: 1.17,
  /** Expoente do rácio de forças: quanto maior, mais ganha a equipa forte. */
  strengthExp: 2.2,
};

function poisson(rng: Rng, lambda: number): number {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = rng.next();
  while (p > limit && k < 15) {
    k++;
    p *= rng.next();
  }
  return k;
}

/**
 * Resultado rápido. `home` e `away` são forças (o geral médio dos titulares,
 * ~20-80). `knockout`: empate leva a prolongamento e penáltis.
 */
export function quickMatch(home: number, away: number, seed: number, knockout = false, neutral = false): QuickResult {
  const rng = createRng(deriveSeed(seed, 'quick'));
  const ratio = Math.max(0.2, home) / Math.max(0.2, away);
  const k = QUICK_PARAMS.strengthExp;
  const hBase = neutral ? (QUICK_PARAMS.homeGoals + QUICK_PARAMS.awayGoals) / 2 : QUICK_PARAMS.homeGoals;
  const aBase = neutral ? hBase : QUICK_PARAMS.awayGoals;
  const lh = hBase * ratio ** k;
  const la = aBase / ratio ** k;
  let homeGoals = poisson(rng, Math.min(lh, 8));
  let awayGoals = poisson(rng, Math.min(la, 8));
  if (!knockout || homeGoals !== awayGoals) return { homeGoals, awayGoals };
  homeGoals += poisson(rng, Math.min(lh, 8) / 3);
  awayGoals += poisson(rng, Math.min(la, 8) / 3);
  if (homeGoals !== awayGoals) return { homeGoals, awayGoals, extraTime: true };
  // Penáltis: quase uma moeda ao ar, com ligeira vantagem para a equipa mais forte.
  const pHome = Math.min(0.65, Math.max(0.35, 0.5 + 0.15 * (ratio - 1)));
  const homeWins = rng.next() < pHome;
  const loser = rng.int(1, 4);
  return {
    homeGoals,
    awayGoals,
    extraTime: true,
    penalties: homeWins ? { home: loser + 1, away: loser } : { home: loser, away: loser + 1 },
  };
}
