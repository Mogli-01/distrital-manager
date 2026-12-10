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

const RADAR_FIELD: readonly [string, readonly AttributeKey[]][] = [
  ['Remate', ['shooting', 'composure']],
  ['Passe', ['passing', 'crossing']],
  ['Drible', ['dribbling', 'pace']],
  ['Físico', ['stamina', 'strength']],
  ['Defesa', ['tackling', 'positioning']],
  ['Mental', ['decisions', 'teamwork']],
];
const RADAR_KEEPER: readonly [string, readonly AttributeKey[]][] = [
  ['Reflexos', ['reflexes']],
  ['Pelo ar', ['aerial']],
  ['1 para 1', ['oneOnOne']],
  ['Posição', ['positioning']],
  ['Mental', ['decisions', 'composure']],
  ['Passe', ['passing']],
];

/** Seis eixos (1-20) para o radar da ficha. `value` permite usar o valor estimado de quem não foi observado. */
export function radarAxes(position: Position, value: (key: AttributeKey) => number): { label: string; value: number }[] {
  return (position === 'GR' ? RADAR_KEEPER : RADAR_FIELD).map(([label, keys]) => ({
    label,
    value: keys.reduce((a, k) => a + value(k), 0) / keys.length,
  }));
}
