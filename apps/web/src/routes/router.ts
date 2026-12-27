/**
 * Minimal hash router. Hash URLs (`#/play`) work on any static host without a server-side
 * fallback rule, which keeps the build deployable wherever Embarko hosts it.
 */
import { useSyncExternalStore } from 'react';

export const ROUTES = ['/', '/scenarios', '/play', '/workshop', '/impact', '/report', '/settings'] as const;
export type RoutePath = (typeof ROUTES)[number];

export interface Route {
  readonly path: RoutePath;
  readonly params: URLSearchParams;
}

/** Parses `#/path?query`; unknown paths fall back to the home page. */
export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const [pathPart = '/', query = ''] = raw.split('?');
  const path = (ROUTES as readonly string[]).includes(pathPart) ? (pathPart as RoutePath) : '/';
  return { path, params: new URLSearchParams(query) };
}

export function href(path: RoutePath, params?: Record<string, string>): string {
  const q = params ? new URLSearchParams(params).toString() : '';
  return `#${path}${q ? `?${q}` : ''}`;
}

export function navigate(path: RoutePath, options: { replace?: boolean; params?: Record<string, string> } = {}): void {
  const target = href(path, options.params);
  if (options.replace) window.location.replace(target);
  else window.location.hash = target;
}

let cachedHash = '';
let cachedRoute: Route = parseHash('');

function snapshot(): Route {
  const h = window.location.hash;
  if (h !== cachedHash) {
    cachedHash = h;
    cachedRoute = parseHash(h);
  }
  return cachedRoute;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
