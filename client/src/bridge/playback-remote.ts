import {
  playbackProgressSchema,
  playbackOptionsSchema,
  playbackControlSchema,
  type PlaybackProgress,
  type PlaybackOptions,
  type PlaybackControl,
} from '@/bridge/playback-remote-schema';

import { invoke, listen, type UnlistenFn } from './runtime';

export type {
  PlaybackProgress,
  PlaybackOptions,
  PlaybackControl,
} from '@/bridge/playback-remote-schema';

export const loadPlaybackProgress = async (): Promise<PlaybackProgress> =>
  playbackProgressSchema.parse(await invoke('load_playback_progress'));

export const loadPlaybackOptions = async (): Promise<PlaybackOptions> =>
  playbackOptionsSchema.parse(await invoke('load_playback_options'));

export const onPlaybackProgressChanged = async (
  callback: (progress: PlaybackProgress) => void,
): Promise<UnlistenFn> =>
  await listen<unknown>('playback-progress-changed', ({ payload }) =>
    callback(playbackProgressSchema.parse(payload)),
  );

export const onPlaybackOptionsChanged = async (
  callback: (options: PlaybackOptions) => void,
): Promise<UnlistenFn> =>
  await listen<unknown>('playback-options-changed', ({ payload }) =>
    callback(playbackOptionsSchema.parse(payload)),
  );

/** Published by whichever surface owns the audio engine. */
export const savePlaybackProgress = async (progress: PlaybackProgress): Promise<void> => {
  await invoke('set_playback_progress', progress);
};

export const savePlaybackOptions = async (options: PlaybackOptions): Promise<void> => {
  await invoke('set_playback_options', options);
};

export const requestPlaybackControl = async (control: PlaybackControl): Promise<void> => {
  await invoke('request_playback_control', control);
};

export const onPlaybackControlRequested = async (
  callback: (control: PlaybackControl) => void,
): Promise<UnlistenFn> =>
  await listen<unknown>('playback-control-requested', ({ payload }) =>
    callback(playbackControlSchema.parse(payload)),
  );
