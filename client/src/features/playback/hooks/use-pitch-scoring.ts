import { useEffect, useRef, useState } from 'react';

import type { TimeSubscriber } from '@/features/playback/hooks/use-audio-player';
import {
  DEFAULT_MIC_LATENCY_COMPENSATION_SEC,
  MAX_MIC_LATENCY_COMPENSATION_SEC,
  MIN_MIC_LATENCY_COMPENSATION_SEC,
} from '@/features/playback/lib/pitch/constants';
import type { PitchSeries, ReferencePitchTrack } from '@/features/playback/lib/pitch/state';
import {
  PitchScoring,
  PitchStateBuffer,
  pitchSimilarity,
} from '@/features/playback/lib/pitch/state';
import { useLatestRef } from '@/shared/hooks/use-latest-ref';

export type PitchScoringSource = {
  isReady: boolean;
  tracking: boolean;
  referenceTrack: ReferencePitchTrack | null;
  duration: number;
  subscribe: (fn: TimeSubscriber) => () => void;
};

export function usePitchScoring(
  { isReady, tracking, referenceTrack, duration, subscribe }: PitchScoringSource,
  micPitch: number | null,
  latencyCompensationSec = DEFAULT_MIC_LATENCY_COMPENSATION_SEC,
) {
  const engineRef = useRef<{
    buffer: PitchStateBuffer;
    scoring: PitchScoring;
  } | null>(null);
  if (engineRef.current === null) {
    engineRef.current = {
      buffer: new PitchStateBuffer(),
      scoring: new PitchScoring(1),
    };
  }
  const micPitchRef = useLatestRef(micPitch);
  const latencyRef = useLatestRef(
    Math.min(
      MAX_MIC_LATENCY_COMPENSATION_SEC,
      Math.max(MIN_MIC_LATENCY_COMPENSATION_SEC, latencyCompensationSec),
    ),
  );
  const [series, setSeries] = useState<PitchSeries>({
    refPitches: [],
    userPitches: [],
    displaySemitones: [],
    similarities: [],
    times: [],
    referenceTrack: null,
    referenceTime: 0,
    currentTime: 0,
  });
  const [score, setScore] = useState(0);

  useEffect(() => {
    const engine = engineRef.current;
    if (engine === null || !isReady || duration <= 0) {
      return;
    }
    engine.buffer.reset();
    engine.scoring = new PitchScoring(duration);
    setSeries(engine.buffer.snapshot());
    setScore(0);
  }, [duration, isReady]);

  useEffect(() => {
    const engine = engineRef.current;
    if (engine === null) {
      return;
    }
    engine.buffer.setOctaveAnchor(referenceTrack?.octaveAnchorSemitone ?? null);
    engine.scoring.totalSingable = Math.max(0.5, referenceTrack?.singableTime ?? duration);
  }, [duration, referenceTrack]);

  useEffect(() => {
    const engine = engineRef.current;
    if (engine === null || !isReady || !tracking) {
      return undefined;
    }

    const run = (t: number) => {
      const track = referenceTrack;
      const mp = micPitchRef.current;
      const referenceTime = Math.max(0, t - latencyRef.current);
      const refHz = track?.pitches[Math.round(referenceTime / track.intervalSec)] ?? null;
      const sim = refHz !== null && mp !== null ? pitchSimilarity(refHz, mp) : 0;

      engine.buffer.tryPush(refHz, mp, sim, t);
      engine.scoring.accumulate(t, refHz, mp, sim);

      const snapshot = engine.buffer.snapshot();
      snapshot.referenceTrack = track;
      snapshot.referenceTime = referenceTime;
      snapshot.currentTime = t;
      setSeries(snapshot);
      setScore(engine.scoring.score());
    };

    return subscribe(run);
  }, [isReady, latencyRef, micPitchRef, referenceTrack, subscribe, tracking]);

  return { series, score };
}
