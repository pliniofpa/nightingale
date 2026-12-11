import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';

export function ShaderFrameLoop({ playing, frameRate }: { playing: boolean; frameRate: number }) {
  const advance = useThree((state) => state.advance);
  const clock = useThree((state) => state.clock);
  const size = useThree((state) => state.size);
  const elapsed = useRef(clock.elapsedTime);

  useEffect(() => {
    if (size.width === 0 || size.height === 0) {
      return undefined;
    }
    let timer: number | undefined;
    let previous = performance.now();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const draw = () => {
      const now = performance.now();
      if (playing && !reducedMotion.matches) {
        elapsed.current += (now - previous) / 1000;
      }
      previous = now;
      advance(elapsed.current, true);
    };

    const sync = () => {
      window.clearInterval(timer);
      previous = performance.now();
      if (document.hidden) {
        return;
      }
      draw();
      if (playing && !reducedMotion.matches) {
        timer = window.setInterval(draw, 1000 / frameRate);
      }
    };

    document.addEventListener('visibilitychange', sync);
    reducedMotion.addEventListener('change', sync);
    sync();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
      reducedMotion.removeEventListener('change', sync);
    };
  }, [advance, frameRate, playing, size]);

  return null;
}
