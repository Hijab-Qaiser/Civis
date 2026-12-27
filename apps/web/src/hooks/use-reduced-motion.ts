import { useEffect, useSyncExternalStore } from 'react';
import { useSettings } from '../stores/settings.ts';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(QUERY);
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}

const systemPrefersReduced = () => (typeof window.matchMedia === 'function' ? window.matchMedia(QUERY).matches : false);

/** True when motion should be reduced: the in-app setting wins, otherwise the OS preference. */
export function useReducedMotion(): boolean {
  const pref = useSettings((s) => s.reducedMotion);
  const system = useSyncExternalStore(subscribe, systemPrefersReduced, () => false);
  return pref === 'on' ? true : pref === 'off' ? false : system;
}

/** Mirrors the setting onto <html data-reduced-motion> so CSS can honour it too. */
export function useReducedMotionAttribute(): void {
  const pref = useSettings((s) => s.reducedMotion);
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = pref;
  }, [pref]);
}
