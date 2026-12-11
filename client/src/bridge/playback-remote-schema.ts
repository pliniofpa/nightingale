import { z } from 'zod';

export const remoteMicrophoneSchema = z.object({
  deviceId: z.string().min(1),
  label: z.string(),
});

export const remoteMicrophonesSchema = z.array(remoteMicrophoneSchema);

export type RemoteMicrophone = z.infer<typeof remoteMicrophoneSchema>;

export const playbackCommandSchema = z.enum(['pause', 'resume', 'next', 'exit']);

export const playbackProgressSchema = z.object({
  active: z.boolean(),
  playing: z.boolean(),
  paused: z.boolean(),
  finished: z.boolean(),
  hasNext: z.boolean(),
  sessionPlayback: z.boolean(),
  positionMs: z.number(),
  durationMs: z.number(),
  skipIntro: z.boolean(),
  skipOutro: z.boolean(),
  previousLineMs: z.number().nullable(),
  nextLineMs: z.number().nullable(),
});

export type PlaybackProgress = z.infer<typeof playbackProgressSchema>;

const remoteOptionSchema = z.object({
  key: z.string(),
  label: z.string(),
});

export const playbackOptionsSchema = z.object({
  masterVolume: z.number().default(1),
  guideVolume: z.number(),
  guideAvailable: z.boolean(),
  multiplayer: z.boolean(),
  micEnabled: z.boolean(),
  micMonitorEnabled: z.boolean(),
  micMonitorAvailable: z.boolean().default(true),
  selectedMicId: z.string().nullable(),
  microphones: remoteMicrophonesSchema,
  themes: z.array(remoteOptionSchema),
  themeKey: z.string(),
  flavors: z.array(remoteOptionSchema),
  flavorKey: z.string(),
  flavorAvailable: z.boolean(),
});

export type PlaybackOptions = z.infer<typeof playbackOptionsSchema>;

/** Actions the phone may ask the host playback surface to run. */
export const playbackControlSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('seek'), positionMs: z.number() }),
  z.object({ type: z.literal('skip-intro') }),
  z.object({ type: z.literal('skip-outro') }),
  z.object({ type: z.literal('set-guide-volume'), volume: z.number() }),
  z.object({ type: z.literal('set-master-volume'), volume: z.number() }),
  z.object({ type: z.literal('toggle-mic') }),
  z.object({ type: z.literal('select-mic'), deviceId: z.string() }),
  z.object({ type: z.literal('toggle-monitoring') }),
  z.object({ type: z.literal('select-theme'), key: z.string() }),
  z.object({ type: z.literal('select-flavor'), key: z.string() }),
]);

export type PlaybackControl = z.infer<typeof playbackControlSchema>;
