import { describe, expect, it } from 'vitest';
import { EDITIONS, editionFor, versionFor } from '../edition';

const all = Object.values(EDITIONS);

describe('the three versions', () => {
  it('is the original scorecard unless a build says otherwise', () => {
    expect(editionFor(undefined)).toBe(EDITIONS.scorecard);
    expect(editionFor('nonsense')).toBe(EDITIONS.scorecard);
    expect(editionFor('parents')).toBe(EDITIONS.parents);
    expect(editionFor('live')).toBe(EDITIONS.live);
  });

  it('keeps the original offline and where testers’ tournaments are already saved', () => {
    expect(EDITIONS.scorecard).toMatchObject({ shareMode: null, storageKey: 'ata-scorekeeper/v1', hintKey: 'ata-hide-install-hint', path: '' });
  });

  it('gives each of the others one way of sharing', () => {
    expect(EDITIONS.parents.shareMode).toBe('parents');
    expect(EDITIONS.live.shareMode).toBe('official');
  });

  it('never shares a name, a folder or saved data between versions', () => {
    for (const key of ['name', 'shortName', 'path', 'storageKey', 'hintKey'] as const) {
      expect(new Set(all.map((e) => e[key])).size, key).toBe(all.length);
    }
  });

  it('knows which version a joined ring belongs to', () => {
    expect(versionFor('official')).toBe(EDITIONS.live);
    expect(versionFor('parents')).toBe(EDITIONS.parents);
  });
});
