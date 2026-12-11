import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { PlaybackAdapter } from '@/bridge/playback';
import type {
  AudioPlayer,
  InitialVolumes,
  TimeSubscriber,
} from '@/features/playback/hooks/use-audio-player';
import { MediaAudioSession } from '@/features/playback/lib/media-audio-session';
import { t } from '@/i18n';

const clampVolume = (volume: number) => Math.max(0, Math.min(1, volume));
const noAudioContext = () => null;

async function fetchMedia(url: string, kind: 'instrumental' | 'vocals', signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(
      t(
        kind === 'vocals'
          ? 'playback.audio.vocalsFetchError'
          : 'playback.audio.instrumentalFetchError',
        { status: response.status },
      ),
    );
  }
  return {
    bytes: await response.arrayBuffer(),
    type: response.headers.get('Content-Type') ?? '',
  };
}

function decodeReference(bytes: ArrayBuffer) {
  const decoder = new OfflineAudioContext(2, 1, 44100);
  return decoder.decodeAudioData(bytes);
}

export function useMediaAudioPlayer(
  fileHash: string,
  initialVolumes: InitialVolumes,
  enabled: boolean,
  adapter: PlaybackAdapter,
): AudioPlayer {
  const sessionRef = useRef<MediaAudioSession | null>(null);
  const referenceRef = useRef<AudioBuffer | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mediaUrls = useRef<string[]>([]);
  const subscribers = useRef(new Set<TimeSubscriber>());
  const { guide: initialGuide, master: initialMaster } = initialVolumes;
  const volumeRef = useRef(initialVolumes);
  const [guideVolume, setGuide] = useState(initialGuide);
  const [masterVolume, setMaster] = useState(initialMaster);
  const [isReady, setReady] = useState(false);
  const [isPlaying, setPlaying] = useState(false);
  const [isFinished, setFinished] = useState(false);
  const [duration, setDuration] = useState(0);
  const [guideAvailable, setGuideAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getCurrentTime = useCallback(() => sessionRef.current?.currentTime() ?? 0, []);
  const getScoringBuffer = useCallback(() => referenceRef.current, []);
  const getVocalsBuffer = useCallback(
    () => (sessionRef.current?.vocals === null ? null : referenceRef.current),
    [],
  );
  const notify = useCallback((time: number) => {
    for (const callback of subscribers.current) {
      callback(time);
    }
  }, []);
  const subscribe = useCallback((callback: TimeSubscriber) => {
    subscribers.current.add(callback);
    return () => subscribers.current.delete(callback);
  }, []);
  const cleanup = useCallback(() => {
    abortRef.current?.abort();
    sessionRef.current?.dispose();
    sessionRef.current = null;
    referenceRef.current = null;
    for (const url of mediaUrls.current) {
      URL.revokeObjectURL(url);
    }
    mediaUrls.current = [];
    setPlaying(false);
  }, []);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const signal = controller.signal;
    const isCancelled = () => signal.aborted;
    void adapter
      .getAudioPaths(fileHash)
      .then(async (paths) => {
        const [instrumental, vocals] = await Promise.all([
          fetchMedia(paths.instrumental, 'instrumental', signal),
          paths.vocals === null
            ? Promise.resolve(null)
            : fetchMedia(paths.vocals, 'vocals', signal),
        ]);
        if (isCancelled()) {
          return undefined;
        }
        const instrumentalUrl = URL.createObjectURL(
          new Blob([instrumental.bytes], { type: instrumental.type }),
        );
        const vocalsUrl =
          vocals === null
            ? null
            : URL.createObjectURL(new Blob([vocals.bytes], { type: vocals.type }));
        mediaUrls.current = vocalsUrl === null ? [instrumentalUrl] : [instrumentalUrl, vocalsUrl];
        const session = new MediaAudioSession(
          { instrumental: instrumentalUrl, vocals: vocalsUrl },
          {
            playing: setPlaying,
            finished: () => setFinished(true),
            failed: setError,
          },
          signal,
        );
        sessionRef.current = session;
        session.setVolumes(volumeRef.current.master, volumeRef.current.guide);
        const [, reference] = await Promise.all([
          session.ready,
          decodeReference((vocals ?? instrumental).bytes),
        ]);
        if (!isCancelled()) {
          referenceRef.current = reference;
          setGuideAvailable(paths.vocals !== null);
          setDuration(session.instrumental.duration);
          setReady(true);
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (!signal.aborted) {
          setError(
            t('playback.audio.loadError', {
              error: reason instanceof Error ? reason.message : String(reason),
            }),
          );
        }
      });
    return cleanup;
  }, [adapter, cleanup, enabled, fileHash]);

  useEffect(() => {
    if (!isPlaying) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      sessionRef.current?.syncGuide();
      notify(getCurrentTime());
    }, 33);
    return () => window.clearInterval(timer);
  }, [getCurrentTime, isPlaying, notify]);

  const play = useCallback(() => {
    setFinished(false);
    sessionRef.current?.play();
  }, []);
  const pause = useCallback(() => sessionRef.current?.pause(), []);
  const seek = useCallback(
    (time: number) => {
      sessionRef.current?.seek(time);
      setFinished(false);
      notify(getCurrentTime());
    },
    [getCurrentTime, notify],
  );
  const setGuideVolume = useCallback((volume: number) => {
    const guide = clampVolume(volume);
    volumeRef.current = { ...volumeRef.current, guide };
    setGuide(guide);
    sessionRef.current?.setVolumes(volumeRef.current.master, guide);
  }, []);
  const setMasterVolume = useCallback((volume: number) => {
    const master = clampVolume(volume);
    volumeRef.current = { ...volumeRef.current, master };
    setMaster(master);
    sessionRef.current?.setVolumes(master, volumeRef.current.guide);
  }, []);

  return useMemo(
    () => ({
      getCurrentTime,
      subscribe,
      duration,
      isReady,
      isPlaying,
      isFinished,
      error,
      guideVolume,
      masterVolume,
      guideAvailable,
      play,
      pause,
      resume: play,
      seek,
      setGuideVolume,
      setMasterVolume,
      cleanup,
      getVocalsBuffer,
      getScoringBuffer,
      getAudioContext: noAudioContext,
    }),
    [
      getCurrentTime,
      subscribe,
      duration,
      isReady,
      isPlaying,
      isFinished,
      error,
      guideVolume,
      masterVolume,
      guideAvailable,
      play,
      pause,
      seek,
      setGuideVolume,
      setMasterVolume,
      cleanup,
      getVocalsBuffer,
      getScoringBuffer,
    ],
  );
}
