// Deslizar o dedo na horizontal: mudar de separador ou voltar atrás.

import { useRef, type TouchEvent } from 'react';

const IGNORE = 'input, select, textarea, canvas, .segmented, .month-chart, .pitch, .no-swipe';
/** Junto às margens manda o gesto do próprio telemóvel. */
const EDGE = 24;

export function useSwipe(onLeft: () => void, onRight: () => void) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const p = e.touches[0]!;
      const ok =
        e.touches.length === 1 &&
        p.clientX > EDGE &&
        p.clientX < window.innerWidth - EDGE &&
        !(e.target as Element).closest(IGNORE);
      start.current = ok ? { x: p.clientX, y: p.clientY, t: e.timeStamp } : null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const p = e.changedTouches[0]!;
      const dx = p.clientX - from.x;
      const dy = p.clientY - from.y;
      if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.5 || e.timeStamp - from.t > 600) return;
      if (dx < 0) onLeft();
      else onRight();
    },
  };
}
