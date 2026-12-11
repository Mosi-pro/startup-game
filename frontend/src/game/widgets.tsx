import { useEffect, type ReactNode } from 'react';
import { formatEuro } from '@startup-sim/shared';

export const euro = (c: number) => formatEuro(c);

export function Money({ cents, signed = false, strong = false }: { cents: number; signed?: boolean; strong?: boolean }) {
  const cls = signed ? (cents < 0 ? 'neg' : cents > 0 ? 'pos' : '') : cents < 0 ? 'neg' : '';
  const text = signed && cents > 0 ? `+${formatEuro(cents)}` : formatEuro(cents);
  return <span className={`money ${cls} ${strong ? 'money--strong' : ''}`}>{text}</span>;
}

export function Kpi({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'ok' | 'warn' | 'danger' }) {
  return (
    <div className={`kpi ${tone ? `kpi--${tone}` : ''}`}>
      <div className="kpi__label">{label}</div>
      <div className="kpi__value">{value}</div>
      {sub && <div className="kpi__sub">{sub}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="gpage__head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="text-2">{subtitle}</p>}
      </div>
      {actions && <div className="row gap">{actions}</div>}
    </header>
  );
}

export function Modal({ title, onClose, children, footer, wide = false }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal__head">
          <h3>{title}</h3>
          <button className="btn btn--ghost btn--sm" onClick={onClose} aria-label="Schließen">
            Schließen
          </button>
        </header>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function StatusPill({ tone, children }: { tone: 'ok' | 'warn' | 'danger' | 'info' | 'off'; children: ReactNode }) {
  return <span className={`pill pill--${tone}`}>{children}</span>;
}

/** Schlichtes Säulendiagramm (SVG), berechnet vollständig in der App. */
export function BarChart({ data, height = 180, format = formatEuro }: { data: { label: string; value: number; value2?: number }[]; height?: number; format?: (v: number) => string }) {
  if (data.length === 0) return <p className="muted small">Noch keine Daten.</p>;
  const max = Math.max(1, ...data.map((d) => Math.max(d.value, d.value2 ?? 0)));
  const min = Math.min(0, ...data.map((d) => Math.min(d.value, d.value2 ?? 0)));
  const range = max - min;
  const w = 100 / data.length;
  const y = (v: number) => ((max - v) / range) * (height - 8) + 4;
  return (
    <div className="chart-wrap">
    <svg className="chart" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" role="img">
      <line x1="0" x2="100" y1={y(0)} y2={y(0)} className="chart__axis" vectorEffect="non-scaling-stroke" />
      {data.map((d, i) => {
        const x = i * w + w * 0.18;
        const bw = d.value2 !== undefined ? w * 0.3 : w * 0.64;
        return (
          <g key={i}>
            <title>{`${d.label}: ${format(d.value)}${d.value2 !== undefined ? ` / ${format(d.value2)}` : ''}`}</title>
            <rect x={x} width={bw} y={Math.min(y(d.value), y(0))} height={Math.max(0.5, Math.abs(y(d.value) - y(0)))} className={d.value < 0 ? 'chart__bar chart__bar--neg' : 'chart__bar'} />
            {d.value2 !== undefined && <rect x={x + bw + w * 0.04} width={bw} y={Math.min(y(d.value2), y(0))} height={Math.max(0.5, Math.abs(y(d.value2) - y(0)))} className={d.value2 < 0 ? 'chart__bar2 chart__bar--neg' : 'chart__bar2'} />}
          </g>
        );
      })}
    </svg>
    <div className="chart__labels">
      {data.map((d, i) => (
        <span key={i}>{d.label}</span>
      ))}
    </div>
    </div>
  );
}

/** Eingabe für Euro-Beträge (Anzeige in €, Wert in Cent). */
export function EuroInput({ cents, onChange, min = 0, step = 1 }: { cents: number; onChange: (c: number) => void; min?: number; step?: number }) {
  return (
    <div className="euro-input">
      <input type="number" min={min} step={step} value={Math.round(cents) / 100} onChange={(e) => onChange(Math.round(Number(e.target.value || 0) * 100))} />
      <span>€</span>
    </div>
  );
}
