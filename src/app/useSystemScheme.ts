import { useSyncExternalStore } from 'react';
import type { ColorScheme } from './theme';

// Dark is the default: only an explicit light preference from the system turns it light.
const LIGHT_QUERY = '(prefers-color-scheme: light)';

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(LIGHT_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

export function useSystemScheme(): ColorScheme {
  return useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(LIGHT_QUERY).matches ? 'light' : 'dark'),
    () => 'dark',
  );
}
