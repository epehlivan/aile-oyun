import { useCallback, useEffect, useState } from 'react';
import { Backdrop } from './components/ui';
import { Home } from './views/Home';
import { Join, LoadingScreen } from './views/Join';
import { Host } from './views/Host';
import { PlayerView } from './views/Player';
import { createHostState, hostKey } from './lib/host';
import { createPlayerSession, playerKey, type PlayerSession } from './lib/player';
import { isValidCode, load, makeCode, normalizeCode, save } from './lib/utils';
import type { GameDefinition } from './games/registry';

type Route =
  | { view: 'home' }
  | { view: 'join'; code: string; error?: string }
  | { view: 'host'; code: string }
  | { view: 'player'; session: PlayerSession };

const base = import.meta.env.BASE_URL;

function readRoute(): Route {
  const params = new URLSearchParams(window.location.search);
  const host = params.get('host');
  if (host) {
    const code = normalizeCode(host);
    return { view: 'host', code };
  }
  const room = params.get('room');
  if (room !== null) {
    const code = normalizeCode(room);
    const session = load<PlayerSession>(playerKey(code));
    if (session && session.code === code && params.get('play') === '1') {
      return { view: 'player', session };
    }
    return { view: 'join', code };
  }
  if (params.has('join')) return { view: 'join', code: '' };
  return { view: 'home' };
}

function urlFor(route: Route) {
  switch (route.view) {
    case 'home': return base;
    case 'join': return base + (route.code ? '?room=' + route.code : '?join=1');
    case 'host': return base + '?host=' + route.code;
    case 'player': return base + '?room=' + route.session.code + '&play=1';
  }
}

export default function App() {
  const [route, setRoute] = useState<Route>(readRoute);

  useEffect(() => {
    const fn = () => setRoute(readRoute());
    window.addEventListener('popstate', fn);
    return () => window.removeEventListener('popstate', fn);
  }, []);

  const navigate = useCallback((next: Route, replace = false) => {
    window.history[replace ? 'replaceState' : 'pushState'](null, '', urlFor(next));
    setRoute(next);
    window.scrollTo(0, 0);
  }, []);

  const create = useCallback((gameId: string, replace = false) => {
    const code = makeCode();
    createHostState(code, gameId);
    navigate({ view: 'host', code }, replace);
  }, [navigate]);

  const conflict = useCallback((gameId: string) => {
    if (route.view === 'host') save(hostKey(route.code), null, 'session');
    create(gameId, true);
  }, [create, route]);

  let content;
  if (route.view === 'home') {
    content = <Home onCreate={(g: GameDefinition) => create(g.id)} onJoin={() => navigate({ view: 'join', code: '' })} />;
  } else if (route.view === 'join') {
    content = <Join key={route.code + (route.error ?? '')} initialCode={route.code} initialError={route.error}
      onBack={() => navigate({ view: 'home' })}
      onJoin={(code, name, avatar) => {
        const session = createPlayerSession(code, name, avatar);
        navigate({ view: 'player', session }, true);
      }} />;
  } else if (route.view === 'host') {
    const exists = isValidCode(route.code) && load(hostKey(route.code), 'session');
    content = exists
      ? <Host key={route.code} code={route.code} onExit={() => navigate({ view: 'home' }, true)} onConflict={conflict} />
      : <LoadingScreen title="Bu oda burada açık değil" detail="Ana ekrandan yeni bir oda oluşturabilir veya telefonunla mevcut bir odaya katılabilirsin."
          action="Ana ekrana dön" onAction={() => navigate({ view: 'home' }, true)} />;
  } else {
    const session = route.session;
    content = <PlayerView key={session.code + session.player.playerId} session={session}
      onLeave={() => navigate({ view: 'home' }, true)}
      onRetry={error => navigate({ view: 'join', code: session.code, error }, true)} />;
  }

  return <><Backdrop />{content}</>;
}
