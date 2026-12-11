import type { ReactNode } from 'react';
import {
  DIFFICULTY_LABELS,
  VISIBILITY_LABELS,
  WORLD_MODE_LABELS,
  WORLD_STATUS_LABELS,
  type Difficulty,
  type WorldMode,
  type WorldStatus,
  type WorldVisibility,
} from '@startup-sim/shared';

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card__head">
          {title && <h3>{title}</h3>}
          {actions && <div className="card__actions">{actions}</div>}
        </header>
      )}
      <div className="card__body">{children}</div>
    </section>
  );
}

export function Alert({ kind = 'error', children }: { kind?: 'error' | 'info' | 'success' | 'warning'; children: ReactNode }) {
  if (!children) return null;
  return <div className={`alert alert--${kind}`}>{children}</div>;
}

export function Spinner({ label = 'Lädt …' }: { label?: string }) {
  return (
    <div className="spinner-wrap">
      <span className="spinner" /> {label}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat__label">{label}</div>
      <div className="stat__value">{value}</div>
      {hint && <div className="stat__hint">{hint}</div>}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      {children}
      {hint && <span className="field__hint">{hint}</span>}
    </label>
  );
}

const statusTone: Record<WorldStatus, string> = { ACTIVE: 'ok', PAUSED: 'warn', ARCHIVED: 'off' };

export function WorldBadges({ visibility, mode, difficulty, status }: { visibility: WorldVisibility; mode: WorldMode; difficulty: Difficulty; status: WorldStatus }) {
  return (
    <div className="badges">
      <span className="badge">
        <span className={`dot dot--${statusTone[status]}`} /> {WORLD_STATUS_LABELS[status]}
      </span>
      <span className="badge">{VISIBILITY_LABELS[visibility]}</span>
      <span className="badge">{WORLD_MODE_LABELS[mode]}</span>
      <span className="badge">{DIFFICULTY_LABELS[difficulty]}</span>
    </div>
  );
}

/** Bildmarke: drei aufsteigende Balken – schlicht, ohne Effekte. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="logo">
      <rect width="32" height="32" rx="7" fill="var(--brand)" />
      <rect x="8" y="17" width="4" height="7" rx="1" fill="#fff" />
      <rect x="14" y="12" width="4" height="12" rx="1" fill="#fff" />
      <rect x="20" y="7" width="4" height="17" rx="1" fill="#fff" />
    </svg>
  );
}

export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <div className="wordmark">
      <Logo size={size} />
      <span className="wordmark__text">
        Startup<strong>Simulator</strong>
      </span>
    </div>
  );
}

export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
