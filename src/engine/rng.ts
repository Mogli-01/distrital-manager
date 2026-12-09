// RNG determinístico (mulberry32). Mesma seed = mesma sequência, sempre.
// Nunca usar Math.random no motor.

export interface WeightedOption<T> {
  value: T;
  weight: number;
}

export interface Rng {
  /** Número em [0, 1). */
  next(): number;
  /** Inteiro em [min, max], ambos incluídos. */
  int(min: number, max: number): number;
  /** Elemento ao acaso de uma lista não vazia. */
  pick<T>(items: readonly T[]): T;
  /** Escolha ao acaso com pesos (pesos >= 0, pelo menos um > 0). */
  weighted<T>(options: readonly WeightedOption<T>[]): T;
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
      throw new Error(`int(${min}, ${max}): intervalo inválido`);
    }
    return min + Math.floor(next() * (max - min + 1));
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error('pick: lista vazia');
    return items[Math.floor(next() * items.length)] as T;
  };

  const weighted = <T>(options: readonly WeightedOption<T>[]): T => {
    const total = options.reduce((s, o) => s + Math.max(0, o.weight), 0);
    if (total <= 0) throw new Error('weighted: sem pesos positivos');
    let roll = next() * total;
    for (const o of options) {
      roll -= Math.max(0, o.weight);
      if (roll < 0) return o.value;
    }
    return options[options.length - 1]!.value;
  };

  return { next, int, pick, weighted };
}

/** Hash FNV-1a de 32 bits: transforma um texto (ex.: id) numa seed. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Seed derivada de uma seed base e de uma chave (ex.: seed da época + id do jogo). */
export function deriveSeed(base: number, key: string): number {
  return hashString(`${base >>> 0}:${key}`);
}
