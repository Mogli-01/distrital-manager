// Lista virtualizada simples: só desenha as linhas visíveis na janela.
// As linhas têm altura fixa. Útil quando houver centenas de clubes ou jogadores.

import { useEffect, useRef, useState, type ReactNode } from 'react';

interface Props<T> {
  items: readonly T[];
  rowHeight: number;
  /** Espaço entre linhas (incluído no passo). */
  gap?: number;
  /** Linhas extra desenhadas acima e abaixo do que se vê. */
  overscan?: number;
  getKey: (item: T) => string;
  render: (item: T) => ReactNode;
}

/** Abaixo deste número de linhas desenha tudo (mais simples e igualmente rápido). */
const MIN_TO_VIRTUALIZE = 60;

export function VirtualList<T>({ items, rowHeight, gap = 6, overscan = 8, getKey, render }: Props<T>) {
  const ref = useRef<HTMLUListElement>(null);
  const step = rowHeight + gap;
  const [range, setRange] = useState<[number, number]>([0, Math.min(items.length, 40)]);
  const virtual = items.length > MIN_TO_VIRTUALIZE;

  useEffect(() => {
    if (!virtual) return;
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      const first = Math.max(0, Math.floor(-top / step) - overscan);
      const last = Math.min(items.length, Math.ceil((window.innerHeight - top) / step) + overscan);
      setRange((r) => (r[0] === first && r[1] === last ? r : [first, last]));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [virtual, items.length, step, overscan]);

  if (!virtual) {
    return (
      <ul className="list">
        {items.map((it) => (
          <li key={getKey(it)}>{render(it)}</li>
        ))}
      </ul>
    );
  }

  const [first, last] = range;
  return (
    <ul ref={ref} className="list virtual" style={{ height: items.length * step - gap }}>
      {items.slice(first, last).map((it, i) => (
        <li key={getKey(it)} style={{ position: 'absolute', top: (first + i) * step, left: 0, right: 0, height: rowHeight }}>
          {render(it)}
        </li>
      ))}
    </ul>
  );
}
