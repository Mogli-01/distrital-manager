// Campo 2D visto de cima, em Canvas. Recebe os passos de um minuto (minuteReplay)
// e interpola bola e jogadores a cada imagem.

import { useEffect, useRef } from 'react';
import type { Club } from '../../data/schemas';
import type { MatchState } from '../../engine/match/engine';
import { kickoffFrame, type ReplayKey } from '../../engine/match/replay';
import type { PlayerPosition, Side } from '../../engine/match/types';
import { reducedMotion } from '../feedback';
import { inkOn, matchKits, type Kit } from '../theme';

interface Props {
  match: MatchState;
  home: Club;
  away: Club;
  /** Passos a mostrar; null = parado. */
  keys: ReplayKey[] | null;
  playing: boolean;
  speed: number;
  onEvent: (index: number) => void;
  onDone: () => void;
}

interface Dot {
  x: number;
  y: number;
  tx: number;
  ty: number;
  side: Side;
}

/** Margem à volta das linhas, para se ver a bola entrar na baliza (em % do campo). */
const PAD = 4;
/** Tempo de reação dos jogadores (ms a 1x). */
const TAU = 170;
const TRAIL = 14;

export function MatchPitch(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  live.current = props;
  const start = useRef<(keys: ReplayKey[]) => void>(undefined);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const g = canvas.getContext('2d')!;
    const still = reducedMotion();
    const kits = matchKits(live.current.home.colors, live.current.away.colors);
    const dots = new Map<string, Dot>();
    const sprites = new Map<string, HTMLCanvasElement>();
    const ball = { x: 50, y: 50 };
    const trail: { x: number; y: number }[] = [];
    let from = { x: 50, y: 50 };
    let keys: ReplayKey[] = [];
    let k = 0;
    let t = 0;
    let fx: { kind: NonNullable<ReplayKey['fx']>; age: number; playerId?: string; side: Side } | null = null;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let grass: HTMLCanvasElement | null = null;
    let dirty = true;
    let last = performance.now();
    let raf = 0;

    const px = (x: number) => ((x + PAD) / (100 + 2 * PAD)) * w;
    const py = (y: number) => ((y + PAD) / (100 + 2 * PAD)) * h;
    const radius = () => Math.max(6.5, w * 0.0215);

    const layer = (cw: number, ch: number) => {
      const c = document.createElement('canvas');
      c.width = Math.ceil(cw * dpr);
      c.height = Math.ceil(ch * dpr);
      const cg = c.getContext('2d')!;
      cg.scale(dpr, dpr);
      return { c, cg };
    };

    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const { c, cg } = layer(w, h);
      drawGrass(cg, px, py, w, h);
      grass = c;
      sprites.clear();
      dirty = true;
    };

    const sprite = (id: string, side: Side): HTMLCanvasElement => {
      const found = sprites.get(id);
      if (found) return found;
      const m = live.current.match;
      const op = m.teams[side].onPitch.find((o) => o.player.id === id);
      const r = radius();
      const { c, cg } = layer(r * 2 + 4, r * 2 + 4);
      drawShirt(cg, r, kits[side], op?.slot === 'GR', m.players.get(id)?.number ?? 0);
      // Só se guarda quem já está em campo (o GR pode mudar com uma expulsão).
      sprites.set(id, c);
      return c;
    };

    const aim = (players: readonly PlayerPosition[]) => {
      const seen = new Set<string>();
      for (const p of players) {
        seen.add(p.id);
        const d = dots.get(p.id);
        if (!d) dots.set(p.id, { x: p.x, y: p.y, tx: p.x, ty: p.y, side: p.side });
        else {
          d.tx = p.x;
          d.ty = p.y;
          if (still) {
            d.x = p.x;
            d.y = p.y;
          }
        }
      }
      for (const id of dots.keys()) if (!seen.has(id)) dots.delete(id);
      dirty = true;
    };

    const enterKey = () => {
      const key = keys[k];
      if (!key) return;
      aim(key.players);
      if (key.fx) fx = { kind: key.fx, age: 0, playerId: key.playerId, side: key.side };
    };

    start.current = (next) => {
      keys = next;
      k = 0;
      t = 0;
      from = { ...ball };
      enterKey();
    };

    const advance = (dt: number) => {
      t += dt;
      while (k < keys.length && t >= keys[k]!.ms) {
        const key = keys[k]!;
        t -= key.ms;
        ball.x = key.ball.x;
        ball.y = key.ball.y;
        from = { ...ball };
        k++;
        if (key.event !== undefined) live.current.onEvent(key.event);
        if (k >= keys.length) {
          keys = [];
          live.current.onDone();
          return;
        }
        enterKey();
      }
      const key = keys[k];
      if (!key) return;
      const p = still ? 1 : Math.min(1, t / key.ms);
      const e = p * (2 - p);
      ball.x = from.x + (key.ball.x - from.x) * e;
      ball.y = from.y + (key.ball.y - from.y) * e;
    };

    const draw = () => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (grass) g.drawImage(grass, 0, 0, w, h);
      const r = radius();

      for (let i = 1; i < trail.length && !still; i++) {
        g.strokeStyle = `rgba(255,255,255,${(0.35 * i) / trail.length})`;
        g.lineWidth = (2.5 * i) / trail.length;
        g.beginPath();
        g.moveTo(px(trail[i - 1]!.x), py(trail[i - 1]!.y));
        g.lineTo(px(trail[i]!.x), py(trail[i]!.y));
        g.stroke();
      }
      for (const [id, d] of dots) g.drawImage(sprite(id, d.side), px(d.x) - r - 2, py(d.y) - r - 2, r * 2 + 4, r * 2 + 4);

      g.beginPath();
      g.arc(px(ball.x), py(ball.y) + (dots.size ? r * 0.55 : 0), Math.max(3.2, r * 0.48), 0, Math.PI * 2);
      g.fillStyle = '#fff';
      g.fill();
      g.lineWidth = 1.2;
      g.strokeStyle = '#111';
      g.stroke();

      if (fx) drawFx(r);
    };

    const drawFx = (r: number) => {
      if (!fx) return;
      const d = fx.playerId ? dots.get(fx.playerId) : undefined;
      if (fx.kind === 'goal') {
        const fade = Math.max(0, 1 - fx.age / 1700);
        if (!still) {
          for (let i = 0; i < 3; i++) {
            const a = fx.age / 900 - i * 0.22;
            if (a <= 0 || a > 1) continue;
            g.strokeStyle = `rgba(255,255,255,${0.6 * (1 - a)})`;
            g.lineWidth = 3;
            g.beginPath();
            g.arc(px(ball.x), py(ball.y), a * w * 0.28, 0, Math.PI * 2);
            g.stroke();
          }
        }
        const pop = still ? 1 : Math.min(1, fx.age / 180);
        g.globalAlpha = Math.min(1, fade * 2);
        const kit = kits[fx.side];
        g.fillStyle = kit.shirt;
        g.fillRect(0, h / 2 - 26 * pop, w, 52 * pop);
        g.fillStyle = kit.ink;
        g.font = `800 ${Math.round(30 * pop)}px system-ui, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('GOLO!', w / 2, h / 2 + 1);
        g.globalAlpha = 1;
      } else {
        const cx = px(d?.x ?? ball.x);
        const cy = py(d?.y ?? ball.y) - r * 2.4;
        const s = still ? 1 : Math.min(1, fx.age / 150);
        g.fillStyle = fx.kind === 'red' ? '#e5383b' : '#ffd166';
        g.strokeStyle = '#0008';
        g.lineWidth = 1;
        g.fillRect(cx - 6 * s, cy - 9 * s, 12 * s, 18 * s);
        g.strokeRect(cx - 6 * s, cy - 9 * s, 12 * s, 18 * s);
        if (!still && fx.kind === 'red' && fx.age < 400) {
          g.fillStyle = `rgba(229,56,59,${0.25 * (1 - fx.age / 400)})`;
          g.fillRect(0, 0, w, h);
        }
      }
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(64, now - last);
      last = now;
      const { playing, speed } = live.current;
      const running = playing && keys.length > 0;
      if (running) {
        const step = dt * speed;
        if (fx) {
          fx.age += step;
          if (fx.age > (fx.kind === 'goal' ? 1700 : fx.kind === 'red' ? 1200 : 800)) fx = null;
        }
        advance(step);
        trail.push({ x: ball.x, y: ball.y });
        if (trail.length > TRAIL) trail.shift();
        dirty = true;
      }
      const f = 1 - Math.exp((-dt * Math.max(1, speed)) / TAU);
      for (const d of dots.values()) {
        const dx = d.tx - d.x;
        const dy = d.ty - d.y;
        if (Math.abs(dx) + Math.abs(dy) < 0.05) continue;
        d.x += dx * f;
        d.y += dy * f;
        dirty = true;
      }
      if (dirty) {
        draw();
        dirty = false;
      }
    };

    resize();
    aim(kickoffFrame(live.current.match).players);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    if (live.current.keys) start.current(live.current.keys);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  const { keys } = props;
  const first = useRef(true);
  useEffect(() => {
    // O primeiro valor já foi lido ao montar.
    if (first.current) {
      first.current = false;
      return;
    }
    if (keys) start.current?.(keys);
  }, [keys]);

  return <canvas ref={canvasRef} className="match-pitch" role="img" aria-label="Campo de jogo visto de cima" />;
}

function drawGrass(g: CanvasRenderingContext2D, px: (x: number) => number, py: (y: number) => number, w: number, h: number) {
  g.fillStyle = '#1b4a2b';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#1f5331';
  for (let i = 0; i < 10; i += 2) g.fillRect(px(i * 10), py(0), px(10) - px(0), py(100) - py(0));
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 1.4;
  // Medidas de um campo de 105 x 68 m, em percentagem.
  const rect = (x: number, y: number, x2: number, y2: number) => g.strokeRect(px(x), py(y), px(x2) - px(x), py(y2) - py(y));
  const mx = (m: number) => (m / 105) * 100;
  const my = (m: number) => (m / 68) * 100;
  const rx = px(mx(9.15)) - px(0);
  const ry = py(my(9.15)) - py(0);
  rect(0, 0, 100, 100);
  g.beginPath();
  g.moveTo(px(50), py(0));
  g.lineTo(px(50), py(100));
  g.stroke();
  g.beginPath();
  g.ellipse(px(50), py(50), rx, ry, 0, 0, Math.PI * 2);
  g.stroke();
  for (const side of [0, 1]) {
    const x = (m: number) => (side ? 100 - mx(m) : mx(m));
    const box = (depth: number, width: number) => rect(Math.min(x(0), x(depth)), 50 - my(width) / 2, Math.max(x(0), x(depth)), 50 + my(width) / 2);
    box(16.5, 40.32);
    box(5.5, 18.32);
    // Baliza.
    g.fillStyle = 'rgba(255,255,255,0.25)';
    const gx = side ? 100 : -PAD * 0.6;
    g.fillRect(px(gx), py(50 - my(7.32) / 2), px(PAD * 0.6) - px(0), py(my(7.32)) - py(0));
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(px(x(11)), py(50), 1.6, 0, Math.PI * 2);
    g.fill();
    // Meia-lua: a parte do círculo fora da área.
    const a = Math.acos(5.5 / 9.15);
    g.beginPath();
    g.ellipse(px(x(11)), py(50), rx, ry, 0, side ? Math.PI - a : -a, side ? Math.PI + a : a);
    g.stroke();
  }
}

function drawShirt(g: CanvasRenderingContext2D, r: number, kit: Kit, keeper: boolean, number: number) {
  const c = r + 2;
  const shirt = keeper ? kit.keeper : kit.shirt;
  g.beginPath();
  g.arc(c, c, r, 0, Math.PI * 2);
  g.fillStyle = shirt;
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = keeper ? '#111' : kit.trim;
  g.stroke();
  g.fillStyle = keeper ? inkOn(shirt) : kit.ink;
  g.font = `700 ${Math.round(r * 1.1)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(number), c, c + 0.5);
}
