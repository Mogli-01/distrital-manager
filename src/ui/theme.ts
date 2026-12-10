// Cores: destaque da app a partir do clube do jogador e equipamentos no campo 2D.

type Rgb = [number, number, number];
interface Colors {
  primary: string;
  secondary: string;
}

const BG = '#0f1115';

function rgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6);
  const n = parseInt(full, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const hex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

export function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Texto legível por cima de uma cor. */
export const inkOn = (color: string): string => (contrast(color, '#ffffff') >= contrast(color, '#0b0d11') ? '#ffffff' : '#0b0d11');

const saturation = (color: string) => {
  const c = rgb(color);
  return Math.max(...c) - Math.min(...c);
};

/** Mistura com branco até se ler bem no fundo escuro. */
function readable(color: string): string {
  let c = rgb(color);
  for (let i = 0; i < 24 && contrast(hex(c), BG) < 5; i++) c = c.map((v) => v + (255 - v) * 0.08) as Rgb;
  return hex(c);
}

/** Cor de destaque do clube (a mais viva das duas), sempre legível. */
export function clubAccent({ primary, secondary }: Colors): string {
  const best = saturation(primary) >= 60 || saturation(primary) >= saturation(secondary) ? primary : secondary;
  return readable(saturation(best) < 40 ? '#e8eaf0' : best);
}

const distance = (a: string, b: string) => {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

export interface Kit {
  shirt: string;
  trim: string;
  ink: string;
  keeper: string;
}

/** Equipamentos dos dois clubes: o de fora troca de cor se se confundir com o da casa. */
export function matchKits(home: Colors, away: Colors): { home: Kit; away: Kit } {
  const options = [away.primary, away.secondary, '#f4f4f4', '#20242e'];
  const awayShirt = options.find((c) => distance(c, home.primary) >= 130) ?? '#f4f4f4';
  const kit = (shirt: string, colors: Colors, keeper: string): Kit => ({
    shirt,
    trim: distance(colors.secondary, shirt) > 60 ? colors.secondary : inkOn(shirt),
    ink: inkOn(shirt),
    keeper,
  });
  return { home: kit(home.primary, home, '#f2c14e'), away: kit(awayShirt, away, '#c58bf2') };
}
