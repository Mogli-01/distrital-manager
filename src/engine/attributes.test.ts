import { describe, expect, it } from 'vitest';
import { ATTRIBUTE_KEYS } from './constants';
import { estimateAttributes, type EstimateInput } from './attributes';
import { overallFor } from './overall';

const base: EstimateInput = {
  playerId: 'grandolense-joao-silva',
  position: 'MC',
  age: 25,
  divisionLevel: 5,
  clubReputation: 32,
};

const averageOverall = (input: Omit<EstimateInput, 'playerId'>, n = 300) => {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const { attributes } = estimateAttributes({ ...input, playerId: `p-${i}` });
    sum += overallFor(attributes, input.position);
  }
  return sum / n;
};

describe('estimateAttributes', () => {
  it('o mesmo jogador tem sempre os mesmos atributos', () => {
    expect(estimateAttributes(base)).toEqual(estimateAttributes(base));
    expect(estimateAttributes({ ...base })).toEqual(estimateAttributes(base));
  });

  it('jogadores diferentes têm atributos diferentes', () => {
    expect(estimateAttributes(base)).not.toEqual(estimateAttributes({ ...base, playerId: 'outro' }));
  });

  it('todos os atributos ficam entre 1 e 20 e o potencial nunca é menor que o geral', () => {
    for (let i = 0; i < 500; i++) {
      const input = { ...base, playerId: `x-${i}`, age: 16 + (i % 22), divisionLevel: 1 + (i % 7) };
      const { attributes, potential } = estimateAttributes(input);
      for (const key of ATTRIBUTE_KEYS) {
        expect(attributes[key]).toBeGreaterThanOrEqual(1);
        expect(attributes[key]).toBeLessThanOrEqual(20);
      }
      expect(potential).toBeGreaterThanOrEqual(overallFor(attributes, input.position));
      expect(potential).toBeLessThanOrEqual(100);
    }
  });

  it('divisões mais altas têm jogadores melhores', () => {
    const liga = averageOverall({ position: 'MC', age: 26, divisionLevel: 1, clubReputation: 50 });
    const distrital = averageOverall({ position: 'MC', age: 26, divisionLevel: 5, clubReputation: 50 });
    expect(liga).toBeGreaterThan(distrital + 15);
  });

  it('um guarda-redes é melhor na baliza do que um avançado', () => {
    const gk = estimateAttributes({ ...base, position: 'GR' }).attributes;
    const st = estimateAttributes({ ...base, position: 'PL' }).attributes;
    expect(overallFor(gk, 'GR')).toBeGreaterThan(overallFor(st, 'GR'));
  });

  it('jovens têm mais margem de crescimento do que veteranos', () => {
    const growth = (age: number) => {
      let sum = 0;
      for (let i = 0; i < 200; i++) {
        const input = { ...base, playerId: `g-${i}`, age };
        const { attributes, potential } = estimateAttributes(input);
        sum += potential - overallFor(attributes, input.position);
      }
      return sum / 200;
    };
    expect(growth(18)).toBeGreaterThan(growth(31) + 5);
  });
});
