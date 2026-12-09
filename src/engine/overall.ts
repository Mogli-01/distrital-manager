import { POSITION_WEIGHTS, type AttributeKey, type Attributes, type Position } from './constants';

/** Geral (1-100) de um conjunto de atributos jogando numa posição. */
export function overallFor(attributes: Attributes, position: Position): number {
  const weights = POSITION_WEIGHTS[position];
  let sum = 0;
  let total = 0;
  for (const key of Object.keys(weights) as AttributeKey[]) {
    const w = weights[key] ?? 0;
    sum += attributes[key] * w;
    total += w;
  }
  return Math.round((sum / total) * 5);
}

/** Geral de um jogador na sua posição principal. */
export function calculateOverall(player: { attributes: Attributes; position: Position }): number {
  return overallFor(player.attributes, player.position);
}
