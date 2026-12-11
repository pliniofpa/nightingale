import { useEffect, useRef } from 'react';

import { usePreparedRemoteInfo, reportRemoteError } from '@/android/use-prepared-remote';
import { onPreparedRemoteRequest, publishPreparedPlayback } from '@/bridge/prepared-remote';
import { usePlaybackRemoteSurface } from '@/features/playback/hooks/use-playback-remote-surface';
import {
  usePlaybackTransportActions,
  usePlaybackTransportState,
} from '@/features/playback/providers';
import { useLatestRef } from '@/shared/hooks/use-latest-ref';
import type { AppConfig } from '@/types/AppConfig';
import type { Song } from '@/types/Song';

type RemotePlaybackProps = {
  song: Song;
  config: AppConfig;
  finished: boolean;
  hasNext: boolean;
  onNext: () => void;
};

export function PreparedPlaybackRemote(props: RemotePlaybackProps) {
  const { data: info } = usePreparedRemoteInfo();
  return info?.connected === true ? <ConnectedPlaybackRemote {...props} /> : null;
}

function ConnectedPlaybackRemote({ song, config, finished, hasNext, onNext }: RemotePlaybackProps) {
  const { isReady } = usePlaybackTransportState();
  const { handlePause, handleContinue, handleExit } = usePlaybackTransportActions();
  const remote = usePlaybackRemoteSurface(config, {
    active: isReady,
    paused: false,
    finished,
    hasNext,
    sessionPlayback: false,
  });
  const current = useLatestRef({ remote, onNext, handlePause, handleContinue, handleExit, song });
  const optionsKey = JSON.stringify(remote.options);
  const progress = remote.readProgress();
  const progressKey = [
    progress.active,
    progress.playing,
    progress.paused,
    progress.finished,
    progress.hasNext,
    progress.durationMs,
  ].join('|');
  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void onPreparedRemoteRequest(
      'playback',
      (action) => {
        const host = current.current;
        if (action.type === 'control') {
          host.remote.control(action.control);
          return;
        }
        if (action.type === 'command') {
          switch (action.command) {
            case 'pause':
              host.handlePause();
              return;
            case 'resume':
              host.handleContinue();
              return;
            case 'exit':
              host.handleExit();
              return;
            case 'next':
              host.onNext();
              return;
          }
        }
      },
      reportRemoteError,
    )
      .then((stop) => {
        if (cancelled) {
          stop();
        } else {
          unlisten = stop;
        }
        return undefined;
      })
      .catch(reportRemoteError);
    return () => {
      cancelled = true;
      unlisten?.();
      void publishPreparedPlayback(null).catch(reportRemoteError);
    };
  }, [current]);
  const publish = useLatestRef(() => {
    const host = current.current;
    void publishPreparedPlayback({
      songId: host.song.file_hash,
      title: host.song.title,
      artist: host.song.artist,
      progress: host.remote.readProgress(),
      options: host.remote.options,
    }).catch(reportRemoteError);
  });
  const lastKey = useRef('');
  useEffect(() => {
    const key = optionsKey + progressKey;
    if (lastKey.current !== key) {
      lastKey.current = key;
      publish.current();
    }
  }, [optionsKey, progressKey, publish]);
  const { subscribe } = remote;
  const playing = useLatestRef(progress.playing);
  const lastPublish = useRef(0);
  useEffect(
    () =>
      subscribe(() => {
        const now = performance.now();
        if (playing.current && now - lastPublish.current < 1000) {
          return;
        }
        lastPublish.current = now;
        publish.current();
      }),
    [subscribe, playing, publish],
  );
  return null;
}
