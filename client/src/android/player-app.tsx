import { useCallback, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { PlayerLibrary } from '@/android/player-library';
import { PlayerRemoteAccess } from '@/android/player-remote-access';
import { PreparedPlayback } from '@/android/prepared-playback';
import { usePlayerBack } from '@/android/use-player-back';
import { usePlayerQueue } from '@/android/use-player-queue';
import { usePreparedRemote } from '@/android/use-prepared-remote';
import type { PlaybackPlayer } from '@/bridge/playback-session';
import { type PreparedSong } from '@/bridge/prepared';
import type { StartedQueueEntry } from '@/bridge/prepared-queue';
import { getPreparedSong } from '@/bridge/prepared-remote';
import { MultiplayerSetupDialog } from '@/features/playback/components/dialogs/multiplayer-setup';
import { SETTINGS_TABS } from '@/features/settings/components/constants';
import { SettingsPage } from '@/features/settings/settings';
import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { useLatestRef } from '@/shared/hooks/use-latest-ref';

const playerSettingsTabs: typeof SETTINGS_TABS = [
  ...SETTINGS_TABS.filter((tab) => tab.value === 'general' || tab.value === 'playback'),
  { value: 'about', label: 'menu.sidebar.actions.about' },
];

const guestProfiles = { profiles: [], active: null, scores: [] };

function isPlaybackRoute(location: { pathname: string; search: string }): boolean {
  return (
    location.pathname === '/playback' ||
    (location.pathname === '/settings' && location.search === '?playback=1')
  );
}

export function PlayerApp() {
  usePlayerBack();
  const [players, setPlayers] = useState<PlaybackPlayer[]>([]);
  const [setupOpen, setSetupOpen] = useState(false);
  const [playing, setPlaying] = useState<{
    song: PreparedSong;
    key: string;
    queued: boolean;
  } | null>(null);

  const playId = useRef(0);
  const navigate = useNavigate();
  const location = useLocation();
  const navigateRef = useLatestRef(navigate);
  const startQueued = useCallback(
    (entry: StartedQueueEntry) => {
      setPlaying({ song: entry.song, key: `queue-${entry.id}`, queued: true });
      void navigateRef.current('/playback');
    },
    [navigateRef],
  );
  const queue = usePlayerQueue(startQueued);
  const exit = useCallback(() => {
    setPlaying(null);
    void navigateRef.current('/', { replace: true });
  }, [navigateRef]);
  const play = (song: PreparedSong) => {
    queue.starting.reset();
    playId.current += 1;
    setPlaying({ song, key: `song-${song.id}-${playId.current}`, queued: false });
    void navigate('/playback');
  };

  usePreparedRemote(async (action) => {
    if (action.type === 'play') {
      play(await getPreparedSong(action.songId));
    } else if (action.type === 'start-queue') {
      await queue.playNextAsync();
    }
  });

  if (playing !== null && isPlaybackRoute(location)) {
    return (
      <>
        <PreparedPlayback
          key={playing.key}
          song={playing.song}
          players={players}
          onExit={exit}
          queuePlayback={playing.queued}
          queue={{
            hasNext: queue.entries.length > 0,
            pending: queue.starting.isLoading,
            failed: queue.starting.isError,
            onNext: queue.playNext,
          }}
        />
        {location.pathname === '/settings' && <PlayerSettings />}
      </>
    );
  }
  if (location.pathname === '/settings') {
    return <PlayerSettings />;
  }
  return (
    <>
      {setupOpen && (
        <MultiplayerSetupDialog
          open={setupOpen}
          onOpenChange={setSetupOpen}
          profiles={guestProfiles}
          onStart={(next) => {
            setPlayers(next);
            setSetupOpen(false);
          }}
        />
      )}
      <PlayerLibrary
        onPlay={play}
        queue={{
          entries: queue.entries,
          busy: queue.editing.isLoading || queue.starting.isLoading,
          error: queue.query.error,
          onEdit: queue.editing.mutate,
          onPlay: queue.playNext,
        }}
        actions={
          <>
            <Button variant="outline" className="min-h-11" onClick={() => setSetupOpen(true)}>
              {t('playback.dialogs.multiplayerSetup.setUpPlayers')}
            </Button>
            <PlayerRemoteAccess />
            {players.length > 0 && (
              <Button variant="outline" className="min-h-11" onClick={() => setPlayers([])}>
                {t('android.playback.solo')}
              </Button>
            )}
          </>
        }
      />
    </>
  );
}

function PlayerSettings() {
  const navigate = useNavigate();
  const location = useLocation();
  const back = () =>
    void navigate(new URLSearchParams(location.search).has('playback') ? '/playback' : '/', {
      replace: true,
    });
  return (
    <section className="fixed inset-0 z-50 overflow-auto bg-background px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(5rem,env(safe-area-inset-bottom))] text-foreground">
      <Button className="mb-4 min-h-11" onClick={back}>
        {t('common.actions.back')}
      </Button>
      <SettingsPage tabs={playerSettingsTabs} onBack={back} />
    </section>
  );
}
