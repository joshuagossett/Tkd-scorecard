import { eventInfo } from './engine';
import { findRing, findTournament, groupIdOf, ringsInGroup, useDb } from './store/store';
import { Competitors } from './ui/Competitors';
import { Home } from './ui/Home';
import { RingMenu } from './ui/RingMenu';
import { RingScreen } from './ui/RingScreen';
import { go, parseRoute, usePath } from './ui/router';
import { Settings } from './ui/Settings';
import { TournamentView } from './ui/TournamentView';
import { ConfirmHost } from './ui/confirm';
import { AskHost } from './ui/live/AskHost';
import { EDITION } from './sync/config';

export function App() {
  const db = useDb();
  const route = parseRoute(usePath());

  let title = EDITION.shortName;
  let backTo: string | null = null;
  let body;

  if (route.name === 'competitors') {
    title = 'Competitors';
    backTo = '/';
    body = <Competitors db={db} />;
  } else if (route.name === 'settings') {
    title = 'Backup & about';
    backTo = '/';
    body = <Settings />;
  } else if (route.name === 'tournament') {
    const t = findTournament(db, route.tid);
    title = t?.name ?? 'Tournament';
    backTo = '/';
    body = t ? <TournamentView db={db} tournament={t} /> : <NotFound />;
  } else if (route.name === 'group') {
    const t = findTournament(db, route.tid);
    const first = t ? ringsInGroup(t, route.gid)[0] : undefined;
    title = first?.label || 'Ring';
    backTo = `/t/${route.tid}`;
    body = t && first ? <RingMenu key={route.gid} db={db} tournament={t} gid={route.gid} /> : <NotFound />;
  } else if (route.name === 'ring') {
    const t = findTournament(db, route.tid);
    const ring = findRing(db, route.tid, route.rid);
    title = ring ? eventInfo(ring.event).name : 'Event';
    backTo = ring ? `/t/${route.tid}/g/${groupIdOf(ring)}` : `/t/${route.tid}`;
    body = t && ring ? <RingScreen db={db} tournament={t} ring={ring} /> : <NotFound />;
  } else {
    body = <Home db={db} />;
  }

  return (
    <div className="app">
      <header className="topbar">
        {backTo ? (
          <button className="back" aria-label="Back" onClick={() => go(backTo as string)}>
            ‹
          </button>
        ) : (
          <img className="logo" src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="" />
        )}
        <h1>{title}</h1>
      </header>
      {body}
      <ConfirmHost />
      <AskHost db={db} />
    </div>
  );
}

function NotFound() {
  return (
    <div className="page">
      <div className="card center muted">That page is not here anymore. Go back and pick it again.</div>
    </div>
  );
}
