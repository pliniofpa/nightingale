import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';

import type { PlaybackPlayer } from '@/bridge/playback-session';
import { useMicCapture, useMicPitch } from '@/features/microphone/hooks/use-mic-pitch';
import { useMicReactive, type MicReactiveRef } from '@/features/microphone/hooks/use-mic-reactive';
import { useMicDevices, type MicDevice } from '@/features/microphone/queries/use-mic-devices';
import { isPitchGuideTheme, type PlaybackTheme } from '@/features/playback/components/theme';
import {
  usePitchScoring,
  type PitchScoringSource,
} from '@/features/playback/hooks/use-pitch-scoring';
import { usePlaybackConfigPersist } from '@/features/playback/hooks/use-playback-config-persist';
import { useReferencePitchTrack } from '@/features/playback/hooks/use-reference-pitch-track';
import { DEFAULT_MIC_LATENCY_COMPENSATION_SEC } from '@/features/playback/lib/pitch/constants';
import type { PitchSeries } from '@/features/playback/lib/pitch/state';
import { t } from '@/i18n';
import { usePlaybackCapabilities } from '@/shared/hooks/use-playback-capabilities';
import { defaultPlayerColor, type PlayerColor } from '@/shared/player-colors';
import type { AppConfig } from '@/types/AppConfig';

import { usePlaybackThemeState } from './playback-theme-context';
import {
  usePlaybackTransportActions,
  usePlaybackTransportState,
} from './playback-transport-context';

export type PlaybackPlayerMicState = {
  id: string;
  profile: string | null;
  microphoneId: string | null;
  color: PlayerColor;
  micName: string;
  pitchScore: number | null;
  rawScore: number;
  series: PitchSeries;
  micCaptureActive: boolean;
  micPitchActive: boolean;
  micReady: boolean;
  error: string | null;
};

export type PlaybackMicState = {
  multiplayer: boolean;
  players: PlaybackPlayerMicState[];
  devices: readonly MicDevice[];
  micUserEnabled: boolean;
  micMonitorUserEnabled: boolean;
  micMonitorAvailable: boolean;
  selectedMicId: string | null;
  micName: string;
  pitchScore: number | null;
  rawScore: number;
  series: PitchSeries;
  micCaptureActive: boolean;
  micPitchActive: boolean;
  micReady: boolean;
};

export type PlaybackMicActions = {
  reactiveRef: MicReactiveRef;
  handleToggleMic: () => void;
  handleCycleMic: () => void;
  handleToggleMicMonitor: () => void;
  selectMic: (deviceId: string) => void;
};

const EMPTY_PLAYERS: readonly PlaybackPlayer[] = [];
const MicStateContext = createContext<PlaybackMicState | null>(null);
const MicActionsContext = createContext<PlaybackMicActions | null>(null);

type PlaybackMicProviderProps = {
  config: AppConfig | null;
  players?: readonly PlaybackPlayer[];
  children: ReactNode;
};

type MicPlayerConfig = {
  present: boolean;
  id: string;
  profile: string | null;
  microphoneId: string | null;
  color: PlayerColor;
};

type InternalPlayerMicState = PlaybackPlayerMicState & { present: boolean };

type PlayerMicInput = {
  player: MicPlayerConfig;
  captureEnabled: boolean;
  pitchEnabled: boolean;
  emitAudio: boolean;
  source: PitchScoringSource;
  latencySec: number;
  devices: readonly MicDevice[];
};

type CaptureSettings = {
  captureEnabled: boolean;
  pitchEnabled: boolean;
  emitAudio: boolean;
};

const latencyCompensation = (config: AppConfig | null): number =>
  config?.mic_latency_compensation_sec ?? DEFAULT_MIC_LATENCY_COMPENSATION_SEC;

const combineMultiChannel = (config: AppConfig | null, multiplayer: boolean): boolean =>
  multiplayer
    ? (config?.multiplayer_combine_multi_channel ?? true)
    : (config?.combine_multi_channel ?? true);

function playerConfigs(
  players: readonly PlaybackPlayer[],
  selectedMicId: string | null,
): MicPlayerConfig[] {
  if (players.length === 0) {
    return [
      {
        present: true,
        id: 'solo',
        profile: null,
        microphoneId: selectedMicId,
        color: defaultPlayerColor(0),
      },
    ];
  }
  return players.map((player) => ({
    present: true,
    id: player.id,
    profile: player.profile,
    microphoneId: player.microphoneId,
    color: player.color,
  }));
}

function playerAt(players: readonly MicPlayerConfig[], index: number): MicPlayerConfig {
  const player = players.at(index);
  if (player !== undefined) {
    return player;
  }
  return {
    present: false,
    id: `inactive-${index + 1}`,
    profile: null,
    microphoneId: null,
    color: defaultPlayerColor(index),
  };
}

function captureSettings(
  multiplayer: boolean,
  playbackActive: boolean,
  micUserEnabled: boolean,
  micMonitorUserEnabled: boolean,
): CaptureSettings {
  if (multiplayer) {
    return {
      captureEnabled: playbackActive || micMonitorUserEnabled,
      pitchEnabled: playbackActive,
      emitAudio: playbackActive && micMonitorUserEnabled,
    };
  }
  const pitchEnabled = playbackActive && micUserEnabled;
  return {
    captureEnabled: pitchEnabled || micMonitorUserEnabled,
    pitchEnabled,
    emitAudio: playbackActive && micMonitorUserEnabled,
  };
}

function usePlayerMic({
  player,
  captureEnabled,
  pitchEnabled,
  emitAudio,
  source,
  latencySec,
  devices,
}: PlayerMicInput): InternalPlayerMicState {
  const available = devices.some(
    (device) =>
      player.microphoneId === null ||
      device.deviceId === player.microphoneId ||
      device.name === player.microphoneId,
  );
  const shouldCapture = [captureEnabled, player.present, available].every(Boolean);
  const shouldTrackPitch = [pitchEnabled, player.present, available].every(Boolean);
  const captureOptions = useMemo(() => ({ emit_audio: emitAudio }), [emitAudio]);
  const { active: micCaptureActive, error: micCaptureError } = useMicCapture({
    captureId: player.id,
    deviceId: player.microphoneId,
    enabled: shouldCapture,
    options: captureOptions,
  });
  const {
    latestPitch,
    active: micPitchActive,
    error: micPitchError,
  } = useMicPitch(player.id, shouldTrackPitch);
  const { series, score } = usePitchScoring(
    {
      ...source,
      isReady: source.isReady && player.present,
      tracking: source.tracking && player.present,
    },
    latestPitch,
    latencySec,
  );
  const micReady = micCaptureActive && micPitchActive;

  return {
    ...player,
    micName: '',
    pitchScore: micReady ? score : null,
    rawScore: score,
    series,
    micCaptureActive,
    micPitchActive,
    micReady,
    error: micCaptureError ?? micPitchError,
  };
}

function namePlayer(player: InternalPlayerMicState, devices: readonly MicDevice[]) {
  const device = devices.find((candidate) => candidate.deviceId === player.microphoneId);
  return {
    id: player.id,
    profile: player.profile,
    microphoneId: player.microphoneId,
    color: player.color,
    micName: device?.label ?? player.microphoneId ?? t('settings.microphone.default'),
    pitchScore: player.pitchScore,
    rawScore: player.rawScore,
    series: player.series,
    micCaptureActive: player.micCaptureActive,
    micPitchActive: player.micPitchActive,
    micReady: player.micReady,
    error: player.error,
  } satisfies PlaybackPlayerMicState;
}

function errorPrefix(multiplayer: boolean, index: number): string {
  return multiplayer
    ? t('playback.players.playerNumber', { number: index + 1 })
    : t('settings.microphone.label');
}

type MicStateInput = {
  multiplayer: boolean;
  players: PlaybackPlayerMicState[];
  devices: readonly MicDevice[];
  primary: PlaybackPlayerMicState;
  micUserEnabled: boolean;
  micMonitorUserEnabled: boolean;
  micMonitorAvailable: boolean;
};

function micState(input: MicStateInput): PlaybackMicState {
  const { multiplayer, players, primary } = input;
  if (multiplayer) {
    return {
      multiplayer,
      players,
      devices: input.devices,
      micUserEnabled: true,
      micMonitorUserEnabled: input.micMonitorUserEnabled,
      micMonitorAvailable: input.micMonitorAvailable,
      selectedMicId: primary.microphoneId,
      micName: primary.micName,
      pitchScore: primary.pitchScore,
      rawScore: primary.rawScore,
      series: primary.series,
      micCaptureActive: primary.micCaptureActive,
      micPitchActive: primary.micPitchActive,
      micReady: primary.micReady,
    };
  }
  return {
    multiplayer,
    players,
    devices: input.devices,
    micUserEnabled: input.micUserEnabled,
    micMonitorUserEnabled: input.micMonitorUserEnabled,
    micMonitorAvailable: input.micMonitorAvailable,
    selectedMicId: primary.microphoneId,
    micName: primary.micName,
    pitchScore: primary.pitchScore,
    rawScore: primary.rawScore,
    series: primary.series,
    micCaptureActive: primary.micCaptureActive,
    micPitchActive: primary.micPitchActive,
    micReady: primary.micReady,
  };
}

function micEnabled(enabled: boolean, devices: readonly MicDevice[]) {
  return enabled && devices.length > 0;
}

function monitoringEnabled(config: AppConfig | null, available: boolean) {
  return available && config?.mic_monitoring === true;
}

function reactiveInput(player: PlaybackPlayerMicState, theme: PlaybackTheme) {
  const reactive =
    theme.kind === 'shader' ||
    (theme.kind === 'custom' && theme.background.background_type === 'shader');
  return { captureId: player.id, enabled: reactive && player.micReady };
}

export function PlaybackMicProvider({ config, players, children }: PlaybackMicProviderProps) {
  const sessionPlayers = players ?? EMPTY_PLAYERS;
  const { isReady, isPlaying, paused, duration } = usePlaybackTransportState();
  const { subscribe, getScoringBuffer } = usePlaybackTransportActions();
  const persistConfig = usePlaybackConfigPersist(config);
  const multiplayer = sessionPlayers.length > 0;
  const { microphoneMonitoring: micMonitorAvailable } = usePlaybackCapabilities();
  const micUserEnabled = config?.mic_active ?? true;
  const micMonitorUserEnabled = monitoringEnabled(config, micMonitorAvailable);
  const selectedMicId = config?.preferred_mic ?? null;
  const micDevices = useMicDevices(undefined, combineMultiChannel(config, multiplayer));
  const settings = captureSettings(
    multiplayer,
    isReady && isPlaying && !paused,
    micEnabled(micUserEnabled, micDevices),
    micMonitorUserEnabled,
  );
  const { theme } = usePlaybackThemeState();
  const tracking = [
    multiplayer,
    micEnabled(micUserEnabled, micDevices),
    isPitchGuideTheme(theme),
  ].some(Boolean);
  const referenceTrack = useReferencePitchTrack(isReady, tracking, getScoringBuffer);
  const source = useMemo<PitchScoringSource>(
    () => ({
      isReady,
      tracking,
      referenceTrack,
      duration,
      subscribe,
    }),
    [duration, isReady, referenceTrack, subscribe, tracking],
  );
  const configs = playerConfigs(sessionPlayers, selectedMicId);
  const latencySec = latencyCompensation(config);
  const playerInput = (index: number): PlayerMicInput => ({
    player: playerAt(configs, index),
    ...settings,
    source,
    latencySec,
    devices: micDevices,
  });
  const slotOne = usePlayerMic(playerInput(0));
  const slotTwo = usePlayerMic(playerInput(1));
  const slotThree = usePlayerMic(playerInput(2));
  const slotFour = usePlayerMic(playerInput(3));
  const namedPlayers = [slotOne, slotTwo, slotThree, slotFour]
    .filter((player) => player.present)
    .map((player) => namePlayer(player, micDevices));
  const primary = namedPlayers[0];
  const reactiveRef = useMicReactive([
    reactiveInput(slotOne, theme),
    reactiveInput(slotTwo, theme),
    reactiveInput(slotThree, theme),
    reactiveInput(slotFour, theme),
  ]);

  const shownErrors = useRef(new Set<string>());
  useEffect(() => {
    for (const [index, player] of namedPlayers.entries()) {
      if (player.error === null) {
        shownErrors.current.delete(player.id);
        continue;
      }
      if (!shownErrors.current.has(player.id)) {
        shownErrors.current.add(player.id);
        toast.error(
          t('playback.playbackMicContext.message', {
            value1: errorPrefix(multiplayer, index),
            value2: player.error,
          }),
        );
      }
    }
  }, [multiplayer, namedPlayers]);

  const handleToggleMic = useCallback(() => {
    if (multiplayer) {
      return;
    }
    const next = !micUserEnabled;
    persistConfig({ mic_active: next, ...(!next ? { mic_monitoring: false } : {}) });
  }, [micUserEnabled, multiplayer, persistConfig]);

  const selectMic = useCallback(
    (deviceId: string) => {
      if (multiplayer || !micDevices.some((device) => device.deviceId === deviceId)) {
        return;
      }
      persistConfig({ preferred_mic: deviceId, mic_active: true });
    },
    [micDevices, multiplayer, persistConfig],
  );

  const handleCycleMic = useCallback(() => {
    if (multiplayer || micDevices.length <= 1) {
      return;
    }
    const currentIndex = micDevices.findIndex((device) => device.deviceId === selectedMicId);
    const next = micDevices[(currentIndex + 1) % micDevices.length];
    selectMic(next.deviceId);
  }, [micDevices, multiplayer, selectMic, selectedMicId]);

  const handleToggleMicMonitor = useCallback(() => {
    if (!micMonitorAvailable) {
      return;
    }
    const next = !micMonitorUserEnabled;
    persistConfig({
      mic_monitoring: next,
      ...(!multiplayer && next ? { mic_active: true } : {}),
    });
  }, [micMonitorAvailable, micMonitorUserEnabled, multiplayer, persistConfig]);

  const stateValue = useMemo(
    () =>
      micState({
        multiplayer,
        players: namedPlayers,
        devices: micDevices,
        primary,
        micUserEnabled,
        micMonitorUserEnabled,
        micMonitorAvailable,
      }),
    [
      micDevices,
      micMonitorAvailable,
      micMonitorUserEnabled,
      micUserEnabled,
      multiplayer,
      namedPlayers,
      primary,
    ],
  );
  const actionsValue = useMemo<PlaybackMicActions>(
    () => ({ reactiveRef, handleToggleMic, handleCycleMic, handleToggleMicMonitor, selectMic }),
    [handleCycleMic, handleToggleMic, handleToggleMicMonitor, reactiveRef, selectMic],
  );

  return (
    <MicStateContext.Provider value={stateValue}>
      <MicActionsContext.Provider value={actionsValue}>{children}</MicActionsContext.Provider>
    </MicStateContext.Provider>
  );
}

export function usePlaybackMicState(): PlaybackMicState {
  const context = useContext(MicStateContext);
  if (!context) {
    throw new Error('usePlaybackMicState must be used within a PlaybackMicProvider');
  }
  return context;
}

export function usePlaybackMicActions(): PlaybackMicActions {
  const context = useContext(MicActionsContext);
  if (!context) {
    throw new Error('usePlaybackMicActions must be used within a PlaybackMicProvider');
  }
  return context;
}
