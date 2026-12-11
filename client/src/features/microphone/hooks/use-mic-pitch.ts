import { useEffect, useRef, useState } from 'react';

import {
  microphoneAdapter,
  type MicCaptureOptions,
  type MicrophoneAdapter,
} from '@/bridge/microphone';
import { useMicSamples } from '@/features/microphone/hooks/use-mic-samples';
import { SampleRing } from '@/features/microphone/lib/sample-ring';
import { PITCH_WINDOW_SAMPLES } from '@/features/playback/lib/pitch/constants';
import { pitchResponseSchema } from '@/features/playback/lib/pitch/worker-protocol';
import { t } from '@/i18n';

/** ~30 Hz pitch updates: more than enough for vocal pitch tracking. */
const PITCH_TICK_MS = 33;
const RING_CAPACITY = PITCH_WINDOW_SAMPLES * 2;
const MAX_SAMPLE_AGE_MS = 150;

const defaultAdapter = microphoneAdapter;

export function useMicPitch(captureId: string, enabled: boolean) {
  const [latestPitch, setLatestPitch] = useState<number | null>(null);
  const ringRef = useRef<SampleRing | null>(null);
  const sampleRateRef = useRef(0);
  const receivedAt = useRef(0);
  const [error, setError] = useState<string | null>(null);

  if (ringRef.current === null) {
    ringRef.current = new SampleRing(RING_CAPACITY);
  }

  useMicSamples(
    captureId,
    (frame) => {
      receivedAt.current = performance.now();
      sampleRateRef.current = frame.sample_rate;
      ringRef.current?.push(frame.samples);
    },
    enabled,
  );

  useEffect(() => {
    if (!enabled) {
      ringRef.current?.reset();
      sampleRateRef.current = 0;
      return undefined;
    }

    const worker = new Worker(
      new URL('../../playback/lib/pitch/pitch.worker.ts', import.meta.url),
      { type: 'module' },
    );
    let pending = false;
    let stopped = false;
    let requestId = 0;
    let requestedAt = 0;
    const failed = () => {
      stopped = true;
      setError(t('playback.pitch.microphoneFailed'));
      setLatestPitch(null);
      worker.terminate();
    };
    worker.addEventListener('error', failed);
    worker.addEventListener('message', (event: MessageEvent<unknown>) => {
      pending = false;
      const result = pitchResponseSchema.safeParse(event.data);
      if (!result.success || result.data.kind !== 'microphone') {
        failed();
        return;
      }
      if (result.data.id === requestId) {
        setError(null);
        setLatestPitch(
          performance.now() - requestedAt <= MAX_SAMPLE_AGE_MS ? result.data.pitch : null,
        );
      }
    });
    const tick = () => {
      const ring = ringRef.current;
      const sr = sampleRateRef.current;
      if (performance.now() - receivedAt.current > MAX_SAMPLE_AGE_MS) {
        setLatestPitch(null);
        return;
      }
      if (stopped || pending || ring === null || sr === 0) {
        return;
      }
      const samples = new Float32Array(PITCH_WINDOW_SAMPLES);
      if (!ring.readMostRecent(samples)) {
        return;
      }
      pending = true;
      requestedAt = receivedAt.current;
      worker.postMessage({ kind: 'microphone', id: ++requestId, samples, sampleRate: sr }, [
        samples.buffer,
      ]);
    };
    const id = setInterval(tick, PITCH_TICK_MS);
    return () => {
      clearInterval(id);
      worker.terminate();
    };
  }, [enabled]);

  return {
    latestPitch: enabled ? latestPitch : null,
    active: enabled && error === null,
    error: enabled ? error : null,
  };
}

type MicCaptureInput = {
  captureId: string;
  deviceId: string | null;
  enabled: boolean;
  options: MicCaptureOptions;
};

export function useMicCapture(
  { captureId, deviceId, enabled, options }: MicCaptureInput,
  adapter: MicrophoneAdapter = defaultAdapter,
) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    let cancelled = false;

    const run = async () => {
      const capture = { failed: false };
      try {
        await adapter.startCapture(captureId, deviceId, { emit_audio: false }, (cause) => {
          capture.failed = true;
          if (!cancelled) {
            setError(cause.message);
            setActive(false);
          }
        });

        if (cancelled || capture.failed) {
          return;
        }

        setActive(true);
        setError(null);
      } catch (e) {
        if (!cancelled) {
          void adapter.stopCapture(captureId).catch(() => {});
          const msg = e instanceof Error ? e.message : String(e);
          setError(msg);
          setActive(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
      setActive(false);
      void adapter.stopCapture(captureId).catch(() => {});
    };
  }, [adapter, captureId, deviceId, enabled]);

  useEffect(() => {
    if (!enabled || !active) {
      return;
    }

    void adapter.setMonitoring(captureId, options.emit_audio).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : String(cause));
    });
  }, [active, adapter, captureId, enabled, options.emit_audio]);

  return { active: enabled && active, error: enabled ? error : null };
}
