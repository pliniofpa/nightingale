import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { z } from 'zod';

import { preparedSongSchema } from '@/bridge/prepared';
import {
  remoteRequestSchema,
  type RemoteAction,
  type RemotePlayback,
} from '@/bridge/prepared-remote-schema';
import { t } from '@/i18n';

const infoSchema = z.object({
  url: z.url().nullable(),
  qrSvg: z.string().nullable(),
  inchCssPx: z.number().finite().min(96).max(240),
  connected: z.boolean(),
  available: z.boolean(),
});
export type PreparedRemoteInfo = z.infer<typeof infoSchema>;
export async function loadPreparedRemoteInfo(): Promise<PreparedRemoteInfo> {
  return infoSchema.parse(await invoke<unknown>('prepared_remote_info'));
}
export async function getPreparedSong(id: string) {
  return preparedSongSchema.parse(await invoke<unknown>('get_prepared_song', { id }));
}
export async function setPreparedRemoteHost(available: boolean, language: string) {
  await invoke('set_prepared_remote_host', { available, language });
}
export async function publishPreparedPlayback(playback: RemotePlayback | null) {
  await invoke('publish_prepared_playback', { playback });
}
export async function onPreparedRemoteClients(
  callback: (connected: boolean) => void,
): Promise<UnlistenFn> {
  return listen<unknown>('prepared-remote-clients', (event) =>
    callback(z.boolean().parse(event.payload)),
  );
}

export async function onPreparedRemoteRequest(
  scope: 'library' | 'playback',
  handle: (action: RemoteAction) => Promise<void> | void,
  onError: (error: unknown) => void,
): Promise<UnlistenFn> {
  return listen<unknown>(`prepared-remote-${scope}`, (event) => {
    const run = async () => {
      const { id, action } = remoteRequestSchema.parse(event.payload);
      let error: string | null = null;
      try {
        if (document.hidden) {
          throw new Error(t('android.remote.foreground'));
        }
        await handle(action);
      } catch (reason) {
        error = reason instanceof Error ? reason.message : JSON.stringify(reason);
      }
      await invoke('acknowledge_prepared_remote', { id, error });
    };
    void run().catch(onError);
  });
}
export async function onPreparedRemoteChanged(
  event: 'queue' | 'library' | 'ready',
  callback: () => void,
): Promise<UnlistenFn> {
  return listen(`prepared-${event === 'ready' ? 'remote-ready' : `${event}-changed`}`, callback);
}
