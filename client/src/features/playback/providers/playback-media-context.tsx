import { createContext, useContext } from 'react';

import type { PlaybackAdapter } from '@/bridge/playback';
import type { AudioOutput } from '@/features/playback/hooks/use-audio-player';
import type { Transcript } from '@/types/Transcript';

export type PlaybackMedia = {
  adapter: PlaybackAdapter;
  audioOutput: AudioOutput;
  shaderFrameRate: number;
  shaderPixelRatio: number;
  smoothLyricsAnimation: boolean;
  backgroundSelection: boolean;
  onExit: () => void;
  transcript: Transcript;
  videoUrl: string | undefined;
};

export const PlaybackMediaContext = createContext<PlaybackMedia | null>(null);
export const usePlaybackMedia = () => useContext(PlaybackMediaContext);
