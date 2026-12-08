/** The live-ring parts of the ring menu and the event screen: connection state, who is scoring, and conflicts. */
import { mutate } from '../../store/store';
import type { Share } from '../../store/model';
import { endRing } from '../../sync/api';
import type { TakeOver } from '../../sync/client';
import { syncFor, useLive, useLiveStatus } from '../../sync/manager';
import { Banner, Chip } from '../common';
import { confirmDialog } from '../confirm';
import { MODE_NAME } from './ShareSheet';
import { useTick } from './Watch';

export function StatusChip({ code }: { code: string }) {
  const status = useLiveStatus(code);
  if (status === 'live') return <Chip tone="good">● Live</Chip>;
  return <Chip tone="warn">{status === 'offline' ? 'No connection' : 'Connecting…'}</Chip>;
}

const forget = (code: string) =>
  mutate((d) => {
    d.shares = d.shares?.filter((s) => s.code !== code);
  });

/** Where this phone's request to take over stands. */
function TakeOverStatus({ code, mode, takeover }: { code: string; mode: Share['mode']; takeover: TakeOver }) {
  const { forceAt, away, status } = takeover;
  const seconds = forceAt === null ? null : Math.max(0, Math.ceil((forceAt - Date.now()) / 1000));
  useTick(!!seconds);
  const who = mode === 'official' ? 'The scorekeeper' : 'The other phone';
  const cancel = () => syncFor(code)?.cancelTakeOver();

  if (status === 'refused') {
    return (
      <div className="stack" style={{ marginTop: 8 }}>
        <Banner tone="warn">{who} is keeping control.</Banner>
        <button className="btn" onClick={cancel}>
          OK
        </button>
      </div>
    );
  }
  const mayForce = away || seconds === 0;
  return (
    <div className="stack" style={{ marginTop: 8 }}>
      <Banner tone="warn">
        {away
          ? `${who} is not connected.`
          : seconds === null
            ? `Waiting for an OK from ${who.toLowerCase()}…`
            : seconds > 0
              ? `Asking ${who.toLowerCase()}… ${seconds}`
              : 'No answer.'}
      </Banner>
      <div className="row wrap">
        {mayForce ? (
          <button className="btn primary grow" onClick={() => syncFor(code)?.forceTakeOver()}>
            Take over anyway
          </button>
        ) : null}
        <button className="btn grow" onClick={cancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Can this phone change this event right now? */
export function canScore(share: Share | undefined, eventId: string): boolean {
  if (!share || share.ended) return true;
  const ev = share.events[eventId];
  return share.role !== 'viewer' && !!ev && ev.claim !== 'other' && !ev.conflict;
}

export function LiveCard({ share }: { share: Share }) {
  const status = useLiveStatus(share.code);
  const live = status === 'live';
  const { takeover } = useLive(share.code);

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
        {someoneElseKeeps && !takeover ? (
          <button className="btn primary" disabled={!live} onClick={() => syncFor(share.code)?.takeOver(null)}>
            Ask to take over as scorekeeper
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
      {takeover ? <TakeOverStatus code={share.code} mode={share.mode} takeover={takeover} /> : null}
    </div>
  );
}

/** The strip above an event in a live ring. */
export function LiveEventBar({ share, eventId }: { share: Share; eventId: string }) {
  const status = useLiveStatus(share.code);
  const live = status === 'live';
  const ev = share.events[eventId];
  const { takeover } = useLive(share.code);
  if (share.ended || !ev) return null;
  const sync = () => syncFor(share.code);
  const takeOver = () => sync()?.takeOver(share.mode === 'official' ? null : eventId);
  const asking = takeover && (takeover.eventId === null || takeover.eventId === eventId) ? takeover : null;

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
      ) : ev.claim === 'other' && share.role !== 'viewer' && !asking ? (
        <button className="btn" style={{ marginTop: 8 }} disabled={!live} onClick={takeOver}>
          Ask to take over scoring
        </button>
      ) : null}
      {asking ? <TakeOverStatus code={share.code} mode={share.mode} takeover={asking} /> : null}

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
