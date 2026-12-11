import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import type { ReferencePitchTrack } from '@/features/playback/lib/pitch/state';
import { pitchResponseSchema } from '@/features/playback/lib/pitch/worker-protocol';
import { t } from '@/i18n';

export function useReferencePitchTrack(
  ready: boolean,
  needed: boolean,
  getBuffer: () => AudioBuffer | null,
): ReferencePitchTrack | null {
  const bufferRef = useRef<AudioBuffer | null>(null);
  const [track, setTrack] = useState<ReferencePitchTrack | null>(null);

  useEffect(() => {
    if (!ready) {
      bufferRef.current = null;
      return undefined;
    }
    const buffer = needed ? getBuffer() : null;
    if (buffer === null || bufferRef.current === buffer || buffer.numberOfChannels === 0) {
      return undefined;
    }
    const worker = new Worker(new URL('../lib/pitch/pitch.worker.ts', import.meta.url), {
      type: 'module',
    });
    let completed = false;
    bufferRef.current = buffer;
    const failed = () => {
      toast.error(t('playback.pitch.referenceFailed'));
      worker.terminate();
    };
    worker.addEventListener('error', failed);
    worker.addEventListener('message', (event: MessageEvent<unknown>) => {
      const result = pitchResponseSchema.safeParse(event.data);
      if (result.success && result.data.kind === 'reference') {
        completed = true;
        setTrack(result.data.track);
        worker.terminate();
      } else {
        failed();
      }
    });
    const samples = buffer.getChannelData(0).slice();
    worker.postMessage({ kind: 'reference', id: 0, samples, sampleRate: buffer.sampleRate }, [
      samples.buffer,
    ]);
    return () => {
      worker.terminate();
      if (!completed && bufferRef.current === buffer) {
        bufferRef.current = null;
      }
    };
  }, [getBuffer, needed, ready]);

  return ready ? track : null;
}
