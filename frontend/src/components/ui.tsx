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

const statusTone: Record<WorldStatus, string> = { ACTIVE: 'ok', PAUSED: 'warn', ARCHIVED: 'muted' };

export function WorldBadges({ visibility, mode, difficulty, status }: { visibility: WorldVisibility; mode: WorldMode; difficulty: Difficulty; status: WorldStatus }) {
  return (
    <div className="badges">
      <span className={`badge badge--${statusTone[status]}`}>{WORLD_STATUS_LABELS[status]}</span>
      <span className="badge">{VISIBILITY_LABELS[visibility]}</span>
      <span className="badge">{WORLD_MODE_LABELS[mode]}</span>
      <span className="badge">{DIFFICULTY_LABELS[difficulty]}</span>
    </div>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2dd4bf" />
          <stop offset="1" stopColor="#3b82f6" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="#0b1220" />
      <path d="M14 46 L26 32 L34 38 L50 18" fill="none" stroke="url(#lg)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="50" cy="18" r="5" fill="#2dd4bf" />
    </svg>
  );
}

export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
