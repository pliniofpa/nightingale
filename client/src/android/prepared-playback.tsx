import { ArrowLeft, Settings } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { PlayerRemoteAccess, RemotePlaybackFrame } from '@/android/player-remote-access';
import { PreparedPlaybackRemote } from '@/android/prepared-playback-remote';
import { preparedSongView } from '@/android/prepared-song';
import type { PlaybackPlayer } from '@/bridge/playback-session';
import { preparedMediaUrl, preparedPlaybackAdapter, type PreparedSong } from '@/bridge/prepared';
import { Background } from '@/features/playback/components/background';
import { ResultDialog } from '@/features/playback/components/dialogs/result';
import { LyricsDisplay } from '@/features/playback/components/lyrics-display';
import { PauseOverlay } from '@/features/playback/components/pause-overlay';
import { PitchGraph } from '@/features/playback/components/pitch-graph';
import { PlaybackHud } from '@/features/playback/components/playback-hud';
import { isPitchGuideTheme } from '@/features/playback/components/theme';
import { usePlaybackInput } from '@/features/playback/hooks/use-playback-input';
import {
  buildFinalResults,
  shouldShowPlaybackResult,
} from '@/features/playback/hooks/use-playback-result';
import { playbackActions } from '@/features/playback/lib/playback-actions';
import {
  PlaybackProviders,
  usePlaybackThemeState,
  usePlaybackTranscriptState,
  usePlaybackTransportActions,
  usePlaybackTransportState,
  usePlaybackMicState,
} from '@/features/playback/providers';
import { PlaybackMediaContext } from '@/features/playback/providers/playback-media-context';
import { usePlaybackStartupState } from '@/features/playback/providers/playback-startup-context';
import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { useConfig } from '@/shared/config/use-config';
import type { AppConfig } from '@/types/AppConfig';
import type { Song } from '@/types/Song';

type QueuePlayback = {
  hasNext: boolean;
  pending: boolean;
  failed: boolean;
  onNext: () => void;
};

function displayConfig(config: AppConfig) {
  return {
    verticalPosition: config.lyrics_vertical_position ?? 'bottom',
    horizontalPosition: config.lyrics_horizontal_position ?? 'center',
    scale: config.lyrics_scale ?? undefined,
    romanizationMode: config.lyrics_romanization_mode ?? 'enabled',
  };
}

function PreparedLayout({
  song,
  config,
  queue,
  queuePlayback,
}: {
  song: Song;
  config: AppConfig;
  queue: QueuePlayback;
  queuePlayback: boolean;
}) {
  const navigate = useNavigate();
  const settingsOpen = useLocation().pathname === '/settings';
  const { started } = usePlaybackStartupState();
  const { isReady, paused, isFinished, error } = usePlaybackTransportState();
  const { handlePause, handleContinue, handleExit, setMasterVolume, setGuideVolume } =
    usePlaybackTransportActions();
  const { segments, skipOutroPending } = usePlaybackTranscriptState();
  const { theme } = usePlaybackThemeState();
  const { series } = usePlaybackMicState();
  usePlaybackInput(config, !settingsOpen);
  useEffect(() => {
    if (!isReady) {
      return;
    }
    setMasterVolume(config.master_volume ?? 1);
    setGuideVolume(config.guide_volume ?? 0.3);
  }, [isReady, config.master_volume, config.guide_volume, setMasterVolume, setGuideVolume]);
  useEffect(() => {
    const onHidden = () => {
      if (document.hidden) {
        handlePause();
      }
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }, [handlePause]);
  const position = config.lyrics_vertical_position === 'top' ? 'bottom' : 'top';
  const finished = isFinished || skipOutroPending;
  return (
    <RemotePlaybackFrame>
      <div className="absolute inset-x-0 top-[env(safe-area-inset-top)] bottom-[env(safe-area-inset-bottom)]">
        <Background />
        <PlaybackHud
          title={song.title}
          artist={song.artist}
          config={config}
          position={position}
          navigation={
            <Button variant="secondary" className="mb-2 min-h-11 self-start" onClick={handleExit}>
              <ArrowLeft />
              {t('android.playback.backToLibrary')}
            </Button>
          }
        />
        {!isPitchGuideTheme(theme) && (
          <PitchGraph
            series={series}
            position={position}
            scale={config.pitch_graph_scale ?? undefined}
          />
        )}
        <LyricsDisplay
          segments={segments}
          {...displayConfig(config)}
          className="group-data-[remote=true]/remote:pe-[calc(var(--remote-qr-size)+1.5rem)]"
        />
        <PreparedPlaybackRemote
          song={song}
          config={config}
          finished={finished}
          hasNext={queue.hasNext}
          onNext={queue.onNext}
        />
        <PlayerRemoteAccess badge />
        <div className="absolute bottom-4 left-32 z-30 flex gap-2">
          <Button
            variant="secondary"
            className="min-h-11 min-w-11"
            onClick={() => {
              handlePause();
              void navigate('/settings?playback=1');
            }}
          >
            <Settings />
            {t('playback.hud.settings')}
          </Button>
        </div>
        {!started && !isReady && (
          <output className="absolute inset-0 z-40 grid place-items-center bg-black/80">
            {t('android.playback.loading')}
          </output>
        )}
        {error !== null && (
          <p role="alert" className="absolute inset-x-4 bottom-20 z-40 rounded bg-destructive p-4">
            {error}
          </p>
        )}
        <PauseOverlay
          open={paused && !finished && !settingsOpen}
          actions={playbackActions({
            active: true,
            paused: true,
            finished,
            hasNext: queue.hasNext,
            sessionPlayback: false,
          })}
          onCommand={(command) => {
            if (command === 'exit') {
              handleExit();
            } else if (command === 'next') {
              queue.onNext();
            } else if (command === 'resume') {
              handleContinue();
            }
          }}
        />
        <PreparedResult
          song={song}
          finished={finished}
          queue={queue}
          queuePlayback={queuePlayback}
        />
      </div>
    </RemotePlaybackFrame>
  );
}

function PreparedResult({
  song,
  finished,
  queue,
  queuePlayback,
}: {
  song: Song;
  finished: boolean;
  queue: QueuePlayback;
  queuePlayback: boolean;
}) {
  const handled = useRef(false);
  const { rawScore, multiplayer, players } = usePlaybackMicState();
  const { handleExit } = usePlaybackTransportActions();
  const results = buildFinalResults({
    multiplayer,
    players,
    activeProfile: null,
    soloScore: rawScore,
  });
  const showResult = shouldShowPlaybackResult(multiplayer, queuePlayback || queue.hasNext, results);
  useEffect(() => {
    if (!finished || handled.current) {
      return;
    }
    handled.current = true;
    if (queue.hasNext) {
      queue.onNext();
    } else if (!showResult) {
      handleExit();
    }
  }, [finished, showResult, handleExit, queue]);
  return (
    <ResultDialog
      open={finished && showResult && (!queue.hasNext || queue.failed)}
      results={results.toSorted((left, right) => right.score - left.score)}
      song={song}
      scores={[]}
      nextPending={queue.pending}
      exitLabel={t('playback.actions.backToMenu')}
      autoContinue={false}
      onAutoContinueChange={() => {}}
      onNext={queue.hasNext && queue.failed ? queue.onNext : undefined}
      onBack={handleExit}
    />
  );
}

export function PreparedPlayback({
  song,
  players,
  onExit,
  queue,
  queuePlayback,
}: {
  song: PreparedSong;
  players: readonly PlaybackPlayer[];
  onExit: () => void;
  queue: QueuePlayback;
  queuePlayback: boolean;
}) {
  const { data: config, error } = useConfig();
  const media = useMemo(
    () => ({
      adapter: preparedPlaybackAdapter(song),
      audioOutput: 'media-element' as const,
      shaderFrameRate: 30,
      shaderPixelRatio: 0.75,
      smoothLyricsAnimation: false,
      backgroundSelection: false,
      onExit,
      transcript: song.transcript,
      videoUrl: song.video_available ? preparedMediaUrl(song.id, 'video') : undefined,
    }),
    [song, onExit],
  );
  const playbackSong = preparedSongView(song);
  if (config === undefined) {
    return (
      <output>{error instanceof Error ? error.message : t('android.playback.loading')}</output>
    );
  }
  return (
    <PlaybackMediaContext.Provider value={media}>
      <PlaybackProviders song={playbackSong} config={config} players={players}>
        <PreparedLayout
          song={playbackSong}
          config={config}
          queue={queue}
          queuePlayback={queuePlayback}
        />
      </PlaybackProviders>
    </PlaybackMediaContext.Provider>
  );
}
