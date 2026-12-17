// Gráficos simples em SVG, sem bibliotecas.

import type { Shot, Side } from '../../engine/match/types';

/** Lugar na tabela por jornada (1.º em cima). */
export function PositionChart({ positions, teams }: { positions: readonly number[]; teams: number }) {
  if (positions.length < 2) return null;
  const W = 340;
  const H = 130;
  const x = (i: number) => 28 + (i / (positions.length - 1)) * (W - 44);
  const y = (p: number) => 12 + ((p - 1) / Math.max(1, teams - 1)) * (H - 34);
  const now = positions.at(-1)!;
  const ticks = [1, Math.round((teams + 1) / 2), teams];
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Lugar na tabela por jornada: agora em ${now}.º`}>
      {ticks.map((p) => (
        <g key={p}>
          <line x1="28" x2={W - 8} y1={y(p)} y2={y(p)} className="grid" />
          <text x="22" y={y(p) + 4} textAnchor="end">
            {p}.º
          </text>
        </g>
      ))}
      <polyline className="line" points={positions.map((p, i) => `${x(i)},${y(p)}`).join(' ')} />
      <circle className="point" cx={x(positions.length - 1)} cy={y(now)} r="5" />
      <text x="28" y={H - 4}>
        J1
      </text>
      <text x={W - 16} y={H - 4} textAnchor="middle">
        J{positions.length}
      </text>
    </svg>
  );
}

/** Radar de atributos (valores de 1 a 20). */
export function Radar({ axes }: { axes: readonly { label: string; value: number }[] }) {
  const C = { x: 150, y: 108 };
  const R = 76;
  const at = (i: number, v: number) => {
    const a = (i / axes.length) * Math.PI * 2 - Math.PI / 2;
    return [C.x + Math.cos(a) * R * v, C.y + Math.sin(a) * R * v] as const;
  };
  const ring = (v: number) => axes.map((_, i) => at(i, v).join(',')).join(' ');
  return (
    <svg className="chart radar" viewBox="0 0 300 216" role="img" aria-label={axes.map((a) => `${a.label} ${Math.round(a.value)}`).join(', ')}>
      {[0.25, 0.5, 0.75, 1].map((v) => (
        <polygon key={v} className="grid" points={ring(v)} />
      ))}
      {axes.map((a, i) => {
        const [x, y] = at(i, 1);
        return <line key={a.label} className="grid" x1={C.x} y1={C.y} x2={x} y2={y} />;
      })}
      <polygon className="area" points={axes.map((a, i) => at(i, a.value / 20).join(',')).join(' ')} />
      {axes.map((a, i) => {
        const [x, y] = at(i, 1.16);
        const anchor = Math.abs(x - C.x) < 8 ? 'middle' : x > C.x ? 'start' : 'end';
        return (
          <text key={a.label} x={x} y={y + 4} textAnchor={anchor}>
            {a.label} <tspan className="strong">{Math.round(a.value)}</tspan>
          </text>
        );
      })}
    </svg>
  );
}

type Names = Record<Side, string>;

/** Mapa de remates: a casa ataca para a direita. O tamanho é o xG; cheio = golo. */
export function ShotMapChart({ shots, names }: { shots: readonly Shot[]; names: Names }) {
  const px = (x: number) => 5 + x * 3.3;
  const py = (y: number) => 5 + y * 2.1;
  return (
    <figure className="figure">
      <svg className="chart pitch-chart" viewBox="0 0 340 220" role="img" aria-label={`Mapa de remates de ${names.home} e ${names.away}`}>
        <rect x={px(0)} y={py(0)} width={330} height={210} className="pitch-bg" />
        <line x1={px(50)} x2={px(50)} y1={py(0)} y2={py(100)} className="pitch-line" />
        <circle cx={px(50)} cy={py(50)} r="29" className="pitch-line" />
        {[0, 1].map((s) => (
          <g key={s}>
            <rect x={px(s ? 84.3 : 0)} y={py(20.4)} width={15.7 * 3.3} height={59.2 * 2.1} className="pitch-line" />
            <rect x={px(s ? 94.8 : 0)} y={py(36.5)} width={5.2 * 3.3} height={27 * 2.1} className="pitch-line" />
          </g>
        ))}
        {shots.map((s, i) => (
          <circle key={i} cx={px(s.x)} cy={py(s.y)} r={4 + Math.sqrt(s.xg) * 9} className={`shot-dot ${s.side} ${s.result}`} />
        ))}
      </svg>
      <figcaption className="muted small legend">
        <span className="shot-key away" /> {names.away} ← · <span className="shot-key home" /> {names.home} → · cheio = golo
      </figcaption>
    </figure>
  );
}

/** xG acumulado ao longo do jogo, com os golos marcados. */
export function XgChart({ shots, names, minutes }: { shots: readonly Shot[]; names: Names; minutes: number }) {
  const W = 340;
  const H = 140;
  const total = (side: Side) => shots.filter((s) => s.side === side).reduce((a, s) => a + s.xg, 0);
  const top = Math.max(1, total('home'), total('away')) * 1.1;
  const x = (m: number) => 26 + (m / minutes) * (W - 34);
  const y = (v: number) => H - 20 - (v / top) * (H - 32);
  const line = (side: Side) => {
    let acc = 0;
    let d = `M${x(0)},${y(0)}`;
    const goals: { m: number; v: number }[] = [];
    for (const s of shots) {
      if (s.side !== side) continue;
      d += ` H${x(s.minute)}`;
      acc += s.xg;
      d += ` V${y(acc)}`;
      if (s.result === 'goal') goals.push({ m: s.minute, v: acc });
    }
    return { d: `${d} H${x(minutes)}`, goals };
  };
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Golos esperados: ${names.home} ${total('home').toFixed(1)}, ${names.away} ${total('away').toFixed(1)}`}>
      {Array.from({ length: Math.floor(top) + 1 }, (_, v) => (
        <g key={v}>
          <line className="grid" x1="26" x2={W - 8} y1={y(v)} y2={y(v)} />
          <text x="20" y={y(v) + 4} textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      {(['home', 'away'] as const).map((side) => {
        const { d, goals } = line(side);
        return (
          <g key={side}>
            <path className={`xg-line ${side}`} d={d} />
            {goals.map((p, i) => (
              <circle key={i} className={`xg-goal ${side}`} cx={x(p.m)} cy={y(p.v)} r="5" />
            ))}
          </g>
        );
      })}
      {[0, 45, 90].map((m) => (
        <text key={m} x={x(m)} y={H - 4} textAnchor={m === 0 ? 'start' : 'middle'}>
          {m}'
        </text>
      ))}
    </svg>
  );
}

/** Reputação do treinador (0-100) ao longo do tempo. */
export function ReputationChart({ log }: { log: readonly { date: string; value: number }[] }) {
  const W = 340;
  const H = 140;
  const time = (iso: string) => Date.parse(iso);
  const t0 = time(log[0]!.date);
  const span = Math.max(1, time(log.at(-1)!.date) - t0);
  const x = (iso: string) => 30 + ((time(iso) - t0) / span) * (W - 46);
  const y = (v: number) => H - 22 - (v / 100) * (H - 34);
  const last = log.at(-1)!;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Reputação: começou em ${Math.round(log[0]!.value)} e está em ${Math.round(last.value)}`}>
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line className="grid" x1="30" x2={W - 8} y1={y(v)} y2={y(v)} />
          <text x="24" y={y(v) + 4} textAnchor="end">
            {v}
          </text>
        </g>
      ))}
      <polyline className="line" points={log.map((p) => `${x(p.date)},${y(p.value)}`).join(' ')} />
      <circle className="point" cx={x(last.date)} cy={y(last.value)} r="5" />
      <text x="30" y={H - 4}>
        {log[0]!.date.slice(0, 4)}
      </text>
      <text x={W - 8} y={H - 4} textAnchor="end">
        {last.date.slice(0, 4)}
      </text>
    </svg>
  );
}
