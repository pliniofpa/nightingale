import { onBackButtonPress } from '@tauri-apps/api/app';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { z } from 'zod';

import type { PlaybackAdapter } from '@/bridge/playback';
import { t } from '@/i18n';
import type { SongSort } from '@/types/SongSort';

const word = z.object({
  word: z.string(),
  start: z.number().finite(),
  end: z.number().finite(),
  reading: z.string().optional(),
  estimated: z.boolean().optional(),
  score: z.number().optional(),
});
const segment = z.object({
  text: z.string(),
  start: z.number().finite(),
  end: z.number().finite(),
  words: z.array(word),
});
export const preparedSongSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{32}$/),
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  genre: z.string().nullable(),
  duration_secs: z.number().finite().nonnegative(),
  source_name: z.string(),
  folder: z.string(),
  transcript: z.object({
    language: z.string(),
    source: z.string().optional(),
    segments: z.array(segment),
  }),
  guide_available: z.boolean(),
  video_available: z.boolean(),
  cover_available: z.boolean(),
});

export type PreparedSong = z.infer<typeof preparedSongSchema>;

export const preparedMediaUrl = (
  id: string,
  kind: 'audio' | 'vocals' | 'video' | 'cover',
): string => {
  if (!/^[a-f0-9]{32}$/.test(id)) {
    throw new Error('Invalid imported song identifier');
  }
  return `${convertFileSrc('', 'prepared')}${id}/${kind}`;
};

export async function listPreparedSongs(): Promise<PreparedSong[]> {
  const response: unknown = await invoke('list_prepared_songs');
  return z.array(preparedSongSchema).parse(response);
}

export async function removePreparedSong(id: string): Promise<void> {
  await invoke('remove_prepared_song', { id });
}

async function copyFile(
  file: File,
  index: number,
  id: string,
  onBytes: (bytes: number) => void,
): Promise<void> {
  const chunkSize = 256 * 1024;
  const offsets = Array.from(
    { length: Math.ceil(file.size / chunkSize) },
    (_, chunk) => chunk * chunkSize,
  );
  await offsets.reduce(async (previous, offset) => {
    await previous;
    const chunk = await file.slice(offset, offset + chunkSize).arrayBuffer();
    await invoke('append_prepared_file', chunk, {
      headers: { 'x-import-id': id, 'x-file-index': String(index) },
    });
    onBytes(chunk.byteLength);
  }, Promise.resolve());
}

export async function importPreparedSong(
  files: readonly File[],
  onProgress: (percent: number) => void,
): Promise<PreparedSong> {
  const response: unknown = await invoke('begin_prepared_import', {
    files: files.map((file) => ({ name: file.name, size: file.size })),
  });
  const id = z.string().parse(response);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  let copied = 0;
  try {
    await files.reduce(async (previous, file, index) => {
      await previous;
      await copyFile(file, index, id, (bytes) => {
        copied += bytes;
        onProgress(Math.round((copied / total) * 100));
      });
    }, Promise.resolve());
    const song: unknown = await invoke('finish_prepared_import', { id });
    return preparedSongSchema.parse(song);
  } catch (error) {
    try {
      await invoke('cancel_prepared_import', { id });
    } catch {
      throw new Error(
        'Import failed and cleanup could not finish. Restart the app before importing again.',
        { cause: error },
      );
    }
    throw error;
  }
}

export function preparedPlaybackAdapter(song: PreparedSong): PlaybackAdapter {
  return {
    async init() {},
    toMediaUrl(path) {
      if (
        path !== preparedMediaUrl(song.id, 'video') &&
        path !== preparedMediaUrl(song.id, 'cover')
      ) {
        throw new Error('Invalid prepared media URL');
      }
      return path;
    },
    async getAudioPaths(id) {
      return {
        instrumental: preparedMediaUrl(id, 'audio'),
        vocals: song.guide_available ? preparedMediaUrl(id, 'vocals') : null,
      };
    },
  };
}

export type PreparedLibraryQuery = { search: string; sort: readonly SongSort[] };

export async function queryPreparedSongs(query: PreparedLibraryQuery): Promise<PreparedSong[]> {
  const response: unknown = await invoke('query_prepared_songs', { query });
  return z.array(preparedSongSchema).parse(response);
}

const importReportSchema = z.object({
  imported: z.number().int().nonnegative(),
  failed: z.array(z.string()),
});
export type PreparedImportReport = z.infer<typeof importReportSchema>;

export async function importPreparedFolder(
  onProgress: (percent: number) => void,
): Promise<PreparedImportReport> {
  const unlisten = await listen<unknown>('prepared-import-progress', ({ payload }) => {
    const progress = z
      .object({ completed: z.number().int().nonnegative(), total: z.number().int().positive() })
      .parse(payload);
    onProgress(Math.round((progress.completed / progress.total) * 100));
  });
  try {
    const response: unknown = await invoke('import_prepared_folder');
    return importReportSchema.parse(response);
  } finally {
    unlisten();
  }
}

export async function importPreparedFiles(
  files: readonly File[],
  onProgress: (percent: number) => void,
): Promise<PreparedImportReport> {
  const descriptors = files.filter((file) => /\.(nge|txt|usdx)$/i.test(file.name));
  if (descriptors.length === 0) {
    throw new Error(t('android.library.noPreparedFiles'));
  }
  const report: PreparedImportReport = { imported: 0, failed: [] };
  await descriptors.reduce(async (previous, descriptor, index) => {
    await previous;
    const group = /\.nge$/i.test(descriptor.name)
      ? [descriptor]
      : files.filter((file) => file === descriptor || !/\.(nge|txt|usdx)$/i.test(file.name));
    try {
      await importPreparedSong(group, (progress) =>
        onProgress(Math.round(((index + progress / 100) / descriptors.length) * 100)),
      );
      report.imported += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      report.failed.push(`${descriptor.name}: ${message}`);
    }
  }, Promise.resolve());
  return report;
}

export async function onPreparedBack(handler: () => void): Promise<() => Promise<void>> {
  const listener = await onBackButtonPress(handler);
  return () => listener.unregister();
}
