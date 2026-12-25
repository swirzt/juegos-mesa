import { useEffect, useState } from 'react';

const NAVIGATE_EVENT = 'juegos-mesa:navigate';

export interface RouteLocation {
  pathname: string;
  search: string;
}

export function getCurrentLocation(): RouteLocation {
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  };
}

export function navigate(to: string, replace = false): void {
  const url = new URL(to, window.location.origin);
  const target = `${url.pathname}${url.search}${url.hash}`;
  if (replace) {
    window.history.replaceState(null, '', target);
  } else {
    window.history.pushState(null, '', target);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

export function useRouter(): RouteLocation {
  const [loc, setLoc] = useState<RouteLocation>(() => getCurrentLocation());

  useEffect(() => {
    const sync = () => setLoc(getCurrentLocation());
    window.addEventListener('popstate', sync);
    window.addEventListener(NAVIGATE_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAVIGATE_EVENT, sync);
    };
  }, []);

  return loc;
}

export type ParsedRoute =
  | { kind: 'home' }
  | { kind: 'directory' }
  | { kind: 'register'; token: string }
  | { kind: 'catalog'; userSlug: string };

export function parseRoute(loc: RouteLocation): ParsedRoute {
  const cleanPath = loc.pathname.replace(/\/+$/, '') || '/';

  if (cleanPath === '/') {
    return { kind: 'home' };
  }

  if (cleanPath === '/usuarios' || cleanPath === '/ludotecas') {
    return { kind: 'directory' };
  }

  if (cleanPath === '/register' || cleanPath === '/registro') {
    const params = new URLSearchParams(loc.search);
    return { kind: 'register', token: params.get('token') ?? '' };
  }

  const firstSegment = cleanPath.slice(1).split('/')[0];
  return { kind: 'catalog', userSlug: decodeURIComponent(firstSegment) };
}
