import { useEffect, useMemo, useRef, useState } from 'react';

import type { MicReactiveRef } from '@/features/microphone/hooks/use-mic-reactive';
import { useBackgroundLifecycle } from '@/features/playback/components/background-lifecycle-context';
import {
  buildPitchGuideTrack,
  renderPitchGuide,
  renderPitchGuideLanes,
  type PitchGuidePlayer,
  type PitchGuideTrack,
} from '@/features/playback/components/pitch-guide-canvas';
import type { PitchSeries } from '@/features/playback/lib/pitch/state';
import { usePlaybackMedia } from '@/features/playback/providers/playback-media-context';
import { usePlaybackMicState } from '@/features/playback/providers/playback-mic-context';
import { playerColorOption } from '@/shared/player-colors';

import { ShaderVisualizer } from './shader-visualizer';

type PitchGuideBackgroundProps = {
  shaderIndex: number;
  isPlaying: boolean;
  reactiveRef: MicReactiveRef;
};

type PitchGuideFrame = {
  width: number;
  height: number;
  track: PitchGuideTrack;
  series: PitchSeries;
  players: PitchGuidePlayer[];
  isPlaying: boolean;
  capturedAt: number;
};

function advanceSeries(series: PitchSeries, elapsed: number): PitchSeries {
  return {
    ...series,
    referenceTime: series.referenceTime + elapsed,
    currentTime: series.currentTime + elapsed,
  };
}

function useWindowSize(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));

  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return size;
}

function drawFrame(canvas: HTMLCanvasElement | null, frame: PitchGuideFrame | null, now: number) {
  if (canvas === null || frame === null) {
    return;
  }
  const elapsed = frame.isPlaying ? Math.max(0, (now - frame.capturedAt) / 1000) : 0;
  renderPitchGuide({
    canvas,
    width: frame.width,
    height: frame.height,
    track: frame.track,
    series: advanceSeries(frame.series, elapsed),
    players: frame.players.map((player) => ({
      series: advanceSeries(player.series, elapsed),
      color: player.color,
    })),
  });
}

export function PitchGuideBackground({
  shaderIndex,
  isPlaying,
  reactiveRef,
}: PitchGuideBackgroundProps) {
  const { ready } = useBackgroundLifecycle();
  const { multiplayer, players, series } = usePlaybackMicState();
  const lanesCanvasRef = useRef<HTMLCanvasElement>(null);
  const guideCanvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<PitchGuideFrame | null>(null);
  const frameRate = usePlaybackMedia()?.shaderFrameRate ?? 60;
  const { width, height } = useWindowSize();
  const guideTrack = useMemo(
    () => buildPitchGuideTrack(series.referenceTrack),
    [series.referenceTrack],
  );
  const guidePlayers = useMemo<PitchGuidePlayer[]>(
    () =>
      multiplayer
        ? players
            .filter((player) => player.micReady)
            .map((player) => ({
              series: player.series,
              color: playerColorOption(player.color).rgb,
            }))
        : [],
    [multiplayer, players],
  );

  useEffect(() => {
    const canvas = lanesCanvasRef.current;
    if (canvas) {
      renderPitchGuideLanes({ canvas, width, height, track: guideTrack });
    }
  }, [guideTrack, height, width]);

  useEffect(() => {
    frameRef.current = {
      width,
      height,
      track: guideTrack,
      series,
      players: guidePlayers,
      isPlaying,
      capturedAt: performance.now(),
    };
    if (!isPlaying) {
      drawFrame(guideCanvasRef.current, frameRef.current, performance.now());
    }
  }, [guidePlayers, guideTrack, height, isPlaying, series, width]);

  useEffect(() => {
    if (!isPlaying) {
      return undefined;
    }
    let timer: number | undefined;
    const draw = () => drawFrame(guideCanvasRef.current, frameRef.current, performance.now());
    const sync = () => {
      window.clearInterval(timer);
      if (!document.hidden) {
        draw();
        timer = window.setInterval(draw, 1000 / frameRate);
      }
    };
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [frameRate, isPlaying]);

  return (
    <div className="fixed inset-0">
      <ShaderVisualizer
        shaderIndex={shaderIndex}
        isPlaying={isPlaying}
        reactiveRef={reactiveRef}
        className="absolute inset-0"
        onReady={ready}
      />
      <canvas
        ref={lanesCanvasRef}
        className="pointer-events-none absolute inset-0 block"
        aria-hidden
      />
      <canvas
        ref={guideCanvasRef}
        className="pointer-events-none absolute inset-0 block"
        aria-hidden
      />
    </div>
  );
}
