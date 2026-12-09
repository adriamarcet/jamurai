import { useEffect, useRef, useState } from 'react';

/** A canvas that matches its CSS size at device-pixel resolution. */
export function useCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0, dpr: 1 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const dpr = window.devicePixelRatio || 1;
      const { width, height } = entry.contentRect;
      setSize({ width: Math.round(width * dpr), height: Math.round(height * dpr), dpr });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { ref, ...size };
}
