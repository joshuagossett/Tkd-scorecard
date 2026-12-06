import type { Db } from './model';

/** No 0, O, 1, I or L, so a code read out loud or typed in on a phone is hard to get wrong. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LENGTH = 4;

function randomIndex(n: number): number {
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % n;
  }
  return Math.floor(Math.random() * n);
}

/** Every ring code already used on this phone, across all tournaments. */
export function takenCodes(db: Db): Set<string> {
  const taken = new Set<string>();
  for (const t of db.tournaments) for (const r of t.rings) if (r.code) taken.add(r.code);
  return taken;
}

/** A new ring code that is not in `taken`. The code is added to `taken`, so calling this again gives a different one. */
export function makeRingCode(taken: Set<string>): string {
  for (let tries = 0; tries < 1000; tries++) {
    let code = '';
    for (let i = 0; i < LENGTH; i++) code += ALPHABET[randomIndex(ALPHABET.length)];
    if (!taken.has(code)) {
      taken.add(code);
      return code;
    }
  }
  // Practically unreachable (about 920,000 codes): fall back to a longer one.
  const code = `${makeRingCode(new Set())}${ALPHABET[randomIndex(ALPHABET.length)]}`;
  taken.add(code);
  return code;
}
