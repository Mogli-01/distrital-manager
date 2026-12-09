import { useState } from 'react';
import type { Club } from '../../data/schemas';
import { hashString } from '../../engine/rng';

const ARTICLES = new Set(['O', 'A', 'Os', 'As']);

export function clubInitials(name: string): string {
  const letters = name
    .replace(/[()]/g, ' ')
    .split(/\s+/)
    .filter((w) => /^\p{Lu}/u.test(w) && !ARTICLES.has(w))
    .map((w) => w[0]);
  return letters.slice(0, 3).join('') || name.slice(0, 2).toUpperCase();
}

function GeneratedEmblem({ club, size }: { club: Club; size: number }) {
  const shape = hashString(club.id) % 3;
  const initials = clubInitials(club.name);
  const { primary, secondary } = club.colors;
  const stroke = { fill: primary, stroke: secondary, strokeWidth: 4 };

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={`Emblema do ${club.name}`}>
      {shape === 0 && <path d="M32 4 L58 12 V32 C58 46 46 56 32 60 C18 56 6 46 6 32 V12 Z" {...stroke} />}
      {shape === 1 && <circle cx="32" cy="32" r="28" {...stroke} />}
      {shape === 2 && <path d="M32 3 L61 32 L32 61 L3 32 Z" {...stroke} />}
      <text
        x="32"
        y="33"
        textAnchor="middle"
        dominantBaseline="middle"
        fill={secondary}
        fontSize={initials.length > 2 ? 16 : 20}
        fontWeight="700"
        fontFamily="system-ui, sans-serif"
      >
        {initials}
      </text>
    </svg>
  );
}

/**
 * Qual dos ficheiros candidatos funcionou para cada clube (ou que nenhum existe),
 * para não voltar a pedir imagens que dão erro sempre que o emblema aparece.
 */
const resolved = new Map<string, number>();

/** Emblema real de public/emblems/ (.png, depois .svg); se não existir, emblema gerado. */
export function Emblem({ club, size = 40 }: { club: Club; size?: number }) {
  const base = import.meta.env.BASE_URL;
  const candidates = club.emblem
    ? [`${base}${club.emblem.replace(/^\//, '')}`]
    : [`${base}emblems/${club.id}.png`, `${base}emblems/${club.id}.svg`];
  const [attempt, setAttempt] = useState(() => resolved.get(club.id) ?? 0);

  if (attempt >= candidates.length) return <GeneratedEmblem club={club} size={size} />;

  return (
    <img
      key={candidates[attempt]}
      src={candidates[attempt]}
      width={size}
      height={size}
      alt={`Emblema do ${club.name}`}
      style={{ objectFit: 'contain', flexShrink: 0 }}
      onLoad={() => resolved.set(club.id, attempt)}
      onError={() => {
        resolved.set(club.id, attempt + 1);
        setAttempt(attempt + 1);
      }}
    />
  );
}
