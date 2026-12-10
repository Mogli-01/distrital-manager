// Peças pequenas reutilizadas nos ecrãs.

import type { ReactNode } from 'react';
import { useGameStore } from '../../store/useGameStore';

export function Header({ title, subtitle, onBack, right }: { title: ReactNode; subtitle?: ReactNode; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="screen-header with-back">
      {onBack && (
        <button className="back" onClick={onBack} aria-label="Voltar">
          ←
        </button>
      )}
      <div className="grow">
        <h1>{title}</h1>
        {subtitle && <p className="muted small">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}

/** Botões de escolha única lado a lado (ex.: velocidade, mentalidade). */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'seg active' : 'seg'}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Barra horizontal (atributos 1-20, condição 0-100). */
export function Bar({ value, max, tone }: { value: number; max: number; tone?: 'good' | 'warn' | 'bad' | 'auto' }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const t = tone === 'auto' || !tone ? (pct >= 70 ? 'good' : pct >= 45 ? 'warn' : 'bad') : tone;
  return (
    <span className="bar" aria-hidden>
      <span className={`bar-fill ${t}`} style={{ width: `${pct}%` }} />
    </span>
  );
}

export function ErrorBanner() {
  const error = useGameStore((s) => s.error);
  const clearError = useGameStore((s) => s.clearError);
  const notice = useGameStore((s) => s.notice);
  const notify = useGameStore((s) => s.notify);
  if (!error && notice) {
    return (
      <div className={`warnings error notice ${notice.tone}`} role="status">
        <span>{notice.text}</span>
        <button className="btn ghost" onClick={() => notify(null)} aria-label="Fechar aviso">
          ✕
        </button>
      </div>
    );
  }
  if (!error) return null;
  return (
    <div className="warnings error" role="alert">
      <span>{error}</span>
      <button className="btn ghost" onClick={clearError} aria-label="Fechar aviso">
        ✕
      </button>
    </div>
  );
}

export const dateLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'short' });

export const money = (v: number) => {
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} M€`;
  if (a >= 10_000) return `${sign}${Math.round(a / 1000).toLocaleString('pt-PT')} mil €`;
  return `${sign}${Math.round(a).toLocaleString('pt-PT')} €`;
};

/** Ecrã ou lista sem nada: explica porquê e o que fazer a seguir. */
export function EmptyState({ icon, title, children, action }: { icon: string; title: string; children?: ReactNode; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden>
        {icon}
      </span>
      <strong>{title}</strong>
      {children && <p className="muted small">{children}</p>}
      {action && (
        <button className="btn" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}

export function SearchInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <input
      className="select search"
      type="search"
      value={value}
      placeholder={label}
      aria-label={label}
      autoComplete="off"
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
