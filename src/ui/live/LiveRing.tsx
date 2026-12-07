/** The live-ring parts of the ring menu and the event screen: connection state, who is scoring, and conflicts. */
import { mutate } from '../../store/store';
import type { Share } from '../../store/model';
import { endRing } from '../../sync/api';
import { syncFor, useLiveStatus } from '../../sync/manager';
import { Banner, Chip } from '../common';
import { confirmDialog } from '../confirm';
import { MODE_NAME } from './ShareSheet';

export function StatusChip({ code }: { code: string }) {
  const status = useLiveStatus(code);
  if (status === 'live') return <Chip tone="good">● Live</Chip>;
  return <Chip tone="warn">{status === 'offline' ? 'No connection' : 'Connecting…'}</Chip>;
}

const forget = (code: string) =>
  mutate((d) => {
    d.shares = d.shares?.filter((s) => s.code !== code);
  });

/** Can this phone change this event right now? */
export function canScore(share: Share | undefined, eventId: string): boolean {
  if (!share || share.ended) return true;
  const ev = share.events[eventId];
  return share.role !== 'viewer' && !!ev && ev.claim !== 'other' && !ev.conflict;
}

export function LiveCard({ share }: { share: Share }) {
  const status = useLiveStatus(share.code);
  const live = status === 'live';

  if (share.ended) {
    return (
      <div className="card">
        <Banner tone="warn">This live ring has ended. What you see is the last copy saved on this phone.</Banner>
        <button className="btn" style={{ marginTop: 10 }} onClick={() => forget(share.code)}>
          OK
        </button>
      </div>
    );
  }

  const claims = Object.values(share.events).map((e) => e.claim);
  const someoneElseKeeps = share.mode === 'official' && share.role !== 'viewer' && claims.includes('other');

  const stop = async () => {
    if (!(await confirmDialog('Stop sharing this ring? Everyone watching is disconnected. The scores stay on this phone.', 'Stop sharing'))) return;
    try {
      await endRing(share.code, share.token);
      forget(share.code);
    } catch {
      await confirmDialog('Could not reach the service, so the ring is still shared. Try again when you have a signal.', 'OK');
    }
  };

  const leave = async () => {
    if (await confirmDialog('Leave this live ring? You keep the copy on your phone, but it stops updating.', 'Leave ring')) forget(share.code);
  };

  return (
    <div className="card">
      <div className="row spread">
        <h2 style={{ margin: 0 }}>{MODE_NAME[share.mode]}</h2>
        <StatusChip code={share.code} />
      </div>
      <div className="ring-code">
        <span className="small muted">Ring code</span>
        <span className="code">{share.code}</span>
      </div>
      <div className="small muted">
        {share.role === 'viewer'
          ? 'You are watching. Only the scorekeeper can change scores.'
          : share.mode === 'parents'
            ? 'Give this code to other parents. They tap “Join a live ring” on the first screen.'
            : someoneElseKeeps
              ? 'Another device is the scorekeeper now.'
              : 'You are the scorekeeper. Give this code to parents so they can watch.'}
      </div>
      {share.role === 'host' && share.pin ? (
        <div className="small" style={{ marginTop: 6 }}>
          Backup scorekeeper PIN: <strong>{share.pin}</strong>
          <div className="tiny muted">Only for someone who may need to take over scoring. Do not give it to everyone.</div>
        </div>
      ) : null}
      <div className="row wrap" style={{ marginTop: 10 }}>
        {someoneElseKeeps ? (
          <button
            className="btn primary"
            disabled={!live}
            onClick={async () => {
              if (await confirmDialog('Take over as scorekeeper for this ring? The other device stops being able to score.', 'Take over')) syncFor(share.code)?.takeOver(null);
            }}
          >
            Take over as scorekeeper
          </button>
        ) : null}
        {share.role === 'host' ? (
          <button className="btn danger" onClick={stop}>
            Stop sharing
          </button>
        ) : (
          <button className="btn" onClick={leave}>
            Leave ring
          </button>
        )}
      </div>
    </div>
  );
}

/** The strip above an event in a live ring. */
export function LiveEventBar({ share, eventId }: { share: Share; eventId: string }) {
  const status = useLiveStatus(share.code);
  const live = status === 'live';
  const ev = share.events[eventId];
  if (share.ended || !ev) return null;
  const sync = () => syncFor(share.code);

  const takeOver = async () => {
    const everything = share.mode === 'official';
    const question = everything
      ? 'Take over as scorekeeper for this ring? The other device stops being able to score.'
      : 'Take over scoring this event? The other phone stops being able to score it.';
    if (await confirmDialog(question, 'Take over')) sync()?.takeOver(everything ? null : eventId);
  };

  return (
    <div className="card">
      <div className="row spread">
        <div className="small grow">
          {share.role === 'viewer'
            ? 'Live from the scorekeeper. Unofficial until tournament staff post results.'
            : ev.claim === 'me'
              ? 'You are scoring this event. Others see it live.'
              : ev.claim === 'other'
                ? 'Another phone is scoring this event.'
                : 'Nobody is scoring this event yet. It becomes yours when you enter something.'}
        </div>
        <StatusChip code={share.code} />
      </div>

      {ev.conflict ? (
        <div className="stack" style={{ marginTop: 8 }}>
          <Banner tone="warn">
            Another phone changed this event, and yours has changes that were not sent. Below is your version. Which one is right?
          </Banner>
          <div className="row wrap">
            <button className="btn primary grow" disabled={!live} onClick={() => sync()?.keepMine(eventId)}>
              Keep mine
            </button>
            <button className="btn grow" onClick={() => sync()?.useTheirs(eventId)}>
              Use theirs
            </button>
          </div>
        </div>
      ) : ev.claim === 'other' && share.role !== 'viewer' ? (
        <button className="btn" style={{ marginTop: 8 }} disabled={!live} onClick={takeOver}>
          Take over scoring
        </button>
      ) : null}

      {!live && share.role !== 'viewer' && canScore(share, eventId) ? (
        <div className="tiny muted" style={{ marginTop: 6 }}>
          Keep scoring. Your changes are sent when the signal returns.
        </div>
      ) : null}
      {!live && share.role === 'viewer' ? (
        <div className="tiny muted" style={{ marginTop: 6 }}>
          What you see may be out of date until the signal returns.
        </div>
      ) : null}
    </div>
  );
}
