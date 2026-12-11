import { z } from 'zod';

import {
  playbackProgressSchema,
  playbackOptionsSchema,
  playbackControlSchema,
  playbackCommandSchema,
} from '@/bridge/playback-remote-schema';

export const remoteSongSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{32}$/),
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  genre: z.string().nullable(),
  durationSecs: z.number().finite().nonnegative(),
  language: z.string(),
  videoAvailable: z.boolean(),
  guideAvailable: z.boolean(),
});
export type RemoteSong = z.infer<typeof remoteSongSchema>;
export const remoteLibrarySchema = z.object({
  items: z.array(remoteSongSchema),
  total: z.number().int().nonnegative(),
});
export const remoteQueueEntrySchema = z.object({
  id: z.string(),
  index: z.number().int().nonnegative(),
  song: remoteSongSchema,
});
export const remoteQueueSchema = z.object({
  items: z.array(remoteQueueEntrySchema),
  queueLength: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export type RemoteQueueEntry = z.infer<typeof remoteQueueEntrySchema>;

export const remotePlaybackSchema = z.object({
  songId: z.string(),
  title: z.string(),
  artist: z.string(),
  progress: playbackProgressSchema,
  options: playbackOptionsSchema,
});
export type RemotePlayback = z.infer<typeof remotePlaybackSchema>;
export const remoteSnapshotSchema = z.object({
  available: z.boolean(),
  language: z.string(),
  playback: remotePlaybackSchema.nullable(),
  queueRevision: z.number().int().nonnegative(),
  libraryRevision: z.number().int().nonnegative(),
});
export type RemoteSnapshot = z.infer<typeof remoteSnapshotSchema>;
export const remoteActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('play'), songId: z.string().regex(/^[a-f0-9]{32}$/) }),
  z.object({ type: z.literal('start-queue') }),
  z.object({ type: z.literal('command'), command: playbackCommandSchema }),
  z.object({ type: z.literal('control'), control: playbackControlSchema }),
]);
export type RemoteAction = z.infer<typeof remoteActionSchema>;
export const remoteRequestSchema = z.object({ id: z.string(), action: remoteActionSchema });
