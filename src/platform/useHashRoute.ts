import { useEffect, useState } from 'react';

export type Route = { name: 'home'; anchor?: string } | { name: 'game'; id: string } | { name: 'missing'; id: string };

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, '').trim();
  if (!raw) return { name: 'home' };
  const [pathPart] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  if (parts[0] === 'play' && parts[1]) return { name: 'game', id: decodeURIComponent(parts[1]) };
  return { name: 'home', anchor: parts[0] };
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return route;
}

export function navigate(hash: string): void {
  if (window.location.hash === hash) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return;
  }
  window.location.hash = hash;
}
