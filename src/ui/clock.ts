/** Milliseconds as m:ss. Rounds up, so 2:00 stays on screen until the first full second has passed. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Turn minutes and seconds typed by hand into whole seconds. Minutes up to 99, seconds up to 59. */
export function clockSeconds(minutes: string, seconds: string): number {
  const m = Math.min(99, Math.max(0, parseInt(minutes, 10) || 0));
  const s = Math.min(59, Math.max(0, parseInt(seconds, 10) || 0));
  return m * 60 + s;
}
