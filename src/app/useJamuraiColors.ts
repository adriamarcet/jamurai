import { palette } from './theme';
import { useColorScheme } from './AppProviders';

/** Colors for the custom canvas components (waveforms, handles, magnifier). */
export function useJamuraiColors() {
  return palette[useColorScheme()];
}
