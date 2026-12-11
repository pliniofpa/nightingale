import {
  TimedLyricsDisplay,
  type TimedLyricsDisplayProps,
} from '@/features/playback/components/timed-lyrics-display';
import {
  usePlaybackTransportActions,
  usePlaybackTransportState,
} from '@/features/playback/providers';
import { usePlaybackMedia } from '@/features/playback/providers/playback-media-context';

type LyricsDisplayProps = Omit<
  TimedLyricsDisplayProps,
  'isPlaying' | 'subscribe' | 'getCurrentTime'
>;

export function LyricsDisplay(props: LyricsDisplayProps) {
  const media = usePlaybackMedia();
  const { isPlaying, paused } = usePlaybackTransportState();
  const { subscribe, getCurrentTime } = usePlaybackTransportActions();
  return (
    <TimedLyricsDisplay
      {...props}
      isPlaying={isPlaying && !paused}
      smoothAnimation={media?.smoothLyricsAnimation}
      subscribe={subscribe}
      getCurrentTime={getCurrentTime}
    />
  );
}
