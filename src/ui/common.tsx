import { useEffect, type ReactNode } from 'react';

/** A pop-up panel. With a `footer`, the body scrolls and the footer (for example an Add button) stays at the bottom. */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <div className="overlay" onClick={onClose}>
      <div className={`sheet ${footer ? 'has-footer' : ''}`} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{title}</h2>
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </header>
        {footer ? (
          <>
            <div className="sheet-body">{children}</div>
            <footer className="sheet-footer">{footer}</footer>
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint ? <div className="tiny muted">{hint}</div> : null}
    </div>
  );
}

export function Chip({ tone, children }: { tone?: 'good' | 'warn' | 'red' | 'blue'; children: ReactNode }) {
  return <span className={`chip ${tone ?? ''}`}>{children}</span>;
}

export function Banner({ tone, children }: { tone?: 'warn' | 'good'; children: ReactNode }) {
  return <div className={`banner ${tone ?? ''}`}>{children}</div>;
}

/** A small calendar tile: month on black, day number below. */
export function DateTile({ iso }: { iso: string }) {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  const month = new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short' });
  return (
    <div className="date-tile" aria-hidden="true">
      <div className="mo">{month}</div>
      <div className="dy">{d}</div>
    </div>
  );
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function todayIso(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
