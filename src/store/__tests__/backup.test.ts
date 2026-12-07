import { beforeEach, describe, expect, it } from 'vitest';
import type { Db, Share } from '../model';
import { exportJson, getDb, importJson, replaceDb } from '../store';

const share: Share = { tid: 't1', gid: 'g1', code: 'K7Q2', token: 'secret-token', role: 'host', mode: 'official', pin: '123456', aliases: {}, events: {} };
const db = (): Db => ({ version: 1, deviceId: 'd', competitors: [], tournaments: [], shares: [share] });

beforeEach(() => replaceDb(db()));

describe('backups and live rings', () => {
  it('leaves this phone’s live-ring secrets out of a backup file', () => {
    const text = exportJson();
    expect(text).not.toContain('secret-token');
    expect(text).not.toContain('123456');
  });

  it('does not take on another phone’s live rings when a backup is restored', () => {
    importJson(JSON.stringify(db()));
    expect(getDb().shares).toBeUndefined();
  });
});
