import { useState } from 'react';
import { getDb, mutate } from '../../store/store';
import { ShareError, createRing } from '../../sync/api';
import { prepareShare, recordShare } from '../../sync/local';
import type { ShareMode } from '../../sync/room';
import { Banner, Sheet } from '../common';

export const MODE_NAME: Record<ShareMode, string> = {
  parents: 'Parents score together',
  official: 'Scorekeeper only',
};

const MODE_HELP: Record<ShareMode, string> = {
  parents: 'Anyone with the code can score. One phone scores each event at a time.',
  official: 'This device scores. Everyone else with the code just watches the leaderboard.',
};

export function ShareSheet({ tid, gid, onClose }: { tid: string; gid: string; onClose: () => void }) {
  const [mode, setMode] = useState<ShareMode>('parents');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    const prepared = prepareShare(getDb(), tid, gid, mode);
    if (!prepared) return;
    setBusy(true);
    setError(null);
    try {
      const made = await createRing(prepared.input);
      mutate((d) => recordShare(d, prepared, made));
      onClose();
    } catch (e) {
      setError(e instanceof ShareError ? e.message : 'Could not share the ring.');
      setBusy(false);
    }
  };

  return (
    <Sheet title="Share this ring live" onClose={onClose}>
      <div className="choices" style={{ flexDirection: 'column' }}>
        {(['parents', 'official'] as const).map((m) => (
          <button key={m} className={`choice ${mode === m ? 'on' : ''}`} aria-pressed={mode === m} onClick={() => setMode(m)}>
            <div className="strong">{MODE_NAME[m]}</div>
            <div className="small" style={{ fontWeight: 400 }}>
              {MODE_HELP[m]}
            </div>
          </button>
        ))}
      </div>
      <Banner>
        Competitors go online as first name and last initial, with their school. Anyone with the code can see them. The live ring is deleted 3 days after the last change.
      </Banner>
      {error ? <Banner tone="warn">{error}</Banner> : null}
      <button className="btn primary" disabled={busy} onClick={start}>
        {busy ? 'Sharing…' : 'Start sharing'}
      </button>
    </Sheet>
  );
}
