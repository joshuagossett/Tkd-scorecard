import { useSyncExternalStore } from 'react';
import { Sheet } from './common';

// A confirmation dialog drawn inside the page. The browser's own confirm() box is blocked in some
// places (embedded views, some installed-app modes), so the app never relies on it.

interface Pending {
  message: string;
  confirmLabel: string;
  resolve: (ok: boolean) => void;
}

let pending: Pending | null = null;
const listeners = new Set<() => void>();

function set(next: Pending | null): void {
  pending = next;
  listeners.forEach((l) => l());
}

export function confirmDialog(message: string, confirmLabel = 'Yes'): Promise<boolean> {
  return new Promise((resolve) => set({ message, confirmLabel, resolve }));
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function ConfirmHost() {
  const p = useSyncExternalStore(subscribe, () => pending, () => null);
  if (!p) return null;
  const close = (ok: boolean) => {
    p.resolve(ok);
    set(null);
  };
  return (
    <Sheet title="Are you sure?" onClose={() => close(false)}>
      <div>{p.message}</div>
      <div className="row">
        <button className="btn grow" onClick={() => close(false)}>
          Cancel
        </button>
        <button className="btn red grow" onClick={() => close(true)}>
          {p.confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}
