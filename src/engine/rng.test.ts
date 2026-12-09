import { describe, expect, it } from 'vitest';
import { createRng, deriveSeed, hashString } from './rng';

const sequence = (seed: number, n = 50) => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng.next());
};

describe('rng', () => {
  it('a mesma seed dá exatamente a mesma sequência', () => {
    expect(sequence(12345)).toEqual(sequence(12345));
  });

  it('seeds diferentes dão sequências diferentes', () => {
    expect(sequence(1)).not.toEqual(sequence(2));
  });

  it('next() fica em [0, 1)', () => {
    for (const v of sequence(7, 10_000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int(min, max) inclui os dois extremos e nada fora deles', () => {
    const rng = createRng(99);
    const seen = new Set<number>();
    for (let i = 0; i < 5000; i++) seen.add(rng.int(3, 6));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });

  it('int rejeita intervalos inválidos', () => {
    expect(() => createRng(1).int(5, 2)).toThrow();
  });

  it('pick escolhe elementos da lista e falha com lista vazia', () => {
    const rng = createRng(5);
    const items = ['a', 'b', 'c'];
    for (let i = 0; i < 100; i++) expect(items).toContain(rng.pick(items));
    expect(() => rng.pick([])).toThrow();
  });

  it('weighted respeita os pesos', () => {
    const rng = createRng(2024);
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 20_000; i++) {
      counts[rng.weighted([
        { value: 'a' as const, weight: 1 },
        { value: 'b' as const, weight: 3 },
        { value: 'c' as const, weight: 0 },
      ])]++;
    }
    expect(counts.c).toBe(0);
    expect(counts.b / counts.a).toBeGreaterThan(2.6);
    expect(counts.b / counts.a).toBeLessThan(3.4);
  });

  it('hashString e deriveSeed são estáveis', () => {
    expect(hashString('grandolense')).toBe(hashString('grandolense'));
    expect(hashString('a')).not.toBe(hashString('b'));
    expect(deriveSeed(10, 'jogo-1')).toBe(deriveSeed(10, 'jogo-1'));
    expect(deriveSeed(10, 'jogo-1')).not.toBe(deriveSeed(11, 'jogo-1'));
  });
});
