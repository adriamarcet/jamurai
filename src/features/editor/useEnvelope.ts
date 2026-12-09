import { useMemo } from 'react';
import { useSession } from '../../state/session';
import { peakScale } from './wave';

export function useEnvelope() {
  const analysis = useSession((s) => s.analysis);
  const env = analysis.status === 'done' ? analysis.result.envelope : null;
  const scale = useMemo(() => (env ? peakScale(env) : 1), [env]);
  return env ? { env, scale } : null;
}
