import { readPreparedMicrophoneStatus } from '@/bridge/microphone.prepared';
import { isPreparedPlayer } from '@/bridge/runtime';

export type PlaybackCapabilities = {
  microphoneMonitoring: boolean;
  backgroundSelection: boolean;
};

export const initialPlaybackCapabilities: PlaybackCapabilities = {
  microphoneMonitoring: !isPreparedPlayer,
  backgroundSelection: !isPreparedPlayer,
};

export async function loadPlaybackCapabilities(): Promise<PlaybackCapabilities> {
  if (!isPreparedPlayer) {
    return initialPlaybackCapabilities;
  }
  const status = await readPreparedMicrophoneStatus();
  return { microphoneMonitoring: !status.shell_s1, backgroundSelection: false };
}
