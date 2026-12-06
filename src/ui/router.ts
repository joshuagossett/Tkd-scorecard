import { useSyncExternalStore } from 'react';

function subscribe(cb: () => void): () => void {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

function snapshot(): string {
  return window.location.hash.replace(/^#/, '') || '/';
}

/** Hash-based routing keeps the app working on any static host, with no server rewrite rules. */
export function usePath(): string {
  return useSyncExternalStore(subscribe, snapshot, () => '/');
}

export function go(path: string): void {
  window.location.hash = path;
}

export type Route =
  | { name: 'home' }
  | { name: 'competitors' }
  | { name: 'settings' }
  | { name: 'tournament'; tid: string }
  | { name: 'group'; tid: string; gid: string }
  | { name: 'ring'; tid: string; rid: string };

export function parseRoute(path: string): Route {
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'competitors') return { name: 'competitors' };
  if (parts[0] === 'settings') return { name: 'settings' };
  if (parts[0] === 't' && parts[1] && parts[2] === 'g' && parts[3]) return { name: 'group', tid: parts[1], gid: parts[3] };
  if (parts[0] === 't' && parts[1] && parts[2] === 'r' && parts[3]) return { name: 'ring', tid: parts[1], rid: parts[3] };
  if (parts[0] === 't' && parts[1]) return { name: 'tournament', tid: parts[1] };
  return { name: 'home' };
}
