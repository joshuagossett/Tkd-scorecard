import { useState } from 'react';
import { versionFor, type Edition } from '../../edition';
import { getDb, groupIdOf, mutate } from '../../store/store';
import { ShareError, joinRing } from '../../sync/api';
import { EDITION } from '../../sync/config';
import { recordJoin } from '../../sync/local';
import { Banner, Field, Sheet } from '../common';
import { go } from '../router';

/** A ring already joined on this phone, so joining it again just opens it. */
function alreadyJoined(code: string, asKeeper: boolean): string | null {
  const share = getDb().shares?.find((s) => s.code === code && !s.ended);
  if (!share || (asKeeper && share.role === 'viewer')) return null;
  const ring = getDb()
    .tournaments.find((t) => t.id === share.tid)
    ?.rings.find((r) => r.id in share.events);
  return ring ? `/t/${share.tid}/g/${groupIdOf(ring)}` : null;
}

export function JoinSheet({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState('');
  const [keeper, setKeeper] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set when the code belongs to a ring shared by the other online version. */
  const [elsewhere, setElsewhere] = useState<Edition | null>(null);
  const ready = code.length >= 4 && (!keeper || pin.length === 6);

  const join = async () => {
    if (!ready || busy) return;
    const known = alreadyJoined(code, keeper);
    if (known) {
      onClose();
      return go(known);
    }
    setBusy(true);
    setError(null);
    setElsewhere(null);
    try {
      const joined = await joinRing(code, keeper ? pin : undefined);
      if (joined.mode !== EDITION.shareMode) {
        setElsewhere(versionFor(joined.mode));
        return setBusy(false);
      }
      let at: { tid: string; gid: string } | null = null;
      mutate((d) => {
        at = recordJoin(d, joined);
      });
      onClose();
      if (at) go(`/t/${(at as { tid: string }).tid}/g/${(at as { gid: string }).gid}`);
    } catch (e) {
      setError(e instanceof ShareError ? e.message : 'Could not join the ring.');
      setBusy(false);
    }
  };

  return (
    <Sheet title="Join a live ring" onClose={onClose}>
      <Field label="Ring code" hint="Four letters and numbers, from the person who shared the ring.">
        <input
          className="input"
          autoFocus
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={5}
          placeholder="K7Q2"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && join()}
        />
      </Field>
      {EDITION.shareMode === 'official' ? (
        <label className="check">
          <input type="checkbox" checked={keeper} onChange={(e) => setKeeper(e.target.checked)} />
          I am a backup scorekeeper and have the PIN
        </label>
      ) : null}
      {keeper ? (
        <Field label="Scorekeeper PIN">
          <input className="input" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => e.key === 'Enter' && join()} />
        </Field>
      ) : null}
      {error ? <Banner tone="warn">{error}</Banner> : null}
      {elsewhere ? (
        <Banner tone="warn">
          That ring is in the other version of the app. Open <a href={`/${elsewhere.path}/`}>{elsewhere.shortName}</a> and join with the same code.
        </Banner>
      ) : null}
      <button className="btn primary" disabled={!ready || busy} onClick={join}>
        {busy ? 'Joining…' : 'Join ring'}
      </button>
    </Sheet>
  );
}
