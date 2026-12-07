import { SYNC_URL } from './config';
import type { CreateInput, Role, ShareMode, Snapshot } from './room';

export class ShareError extends Error {}

const MESSAGES: Record<number, string> = {
  403: 'That PIN is not right.',
  404: 'No live ring has that code. Check it with the person who shared the ring.',
  429: 'Too many tries. Wait a few minutes and try again.',
};

async function call(path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(SYNC_URL + path, { ...init, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new ShareError('Could not reach the live-ring service. Check your signal and try again.');
  }
  if (!res.ok) throw new ShareError(MESSAGES[res.status] ?? 'The live-ring service had a problem. Try again.');
  return res;
}

const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export async function createRing(input: CreateInput): Promise<{ code: string; token: string; pin: string | null }> {
  return (await call('/rooms', post(input))).json();
}

export async function joinRing(code: string, pin?: string): Promise<{ code: string; token: string; role: Role; mode: ShareMode; snapshot: Snapshot }> {
  return (await call(`/rooms/${encodeURIComponent(code)}/join`, post({ pin }))).json();
}

export async function endRing(code: string, token: string): Promise<void> {
  await call(`/rooms/${encodeURIComponent(code)}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });
}
