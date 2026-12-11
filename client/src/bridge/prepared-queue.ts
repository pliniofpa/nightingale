import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';

import { preparedSongSchema } from '@/bridge/prepared';
import { remoteSongSchema } from '@/bridge/prepared-remote-schema';

const entrySchema = z.object({
  id: z.string(),
  song: remoteSongSchema,
  tempo: z.number().finite(),
  keyOffset: z.number().int(),
});
const entriesSchema = z.array(entrySchema);
const startedEntrySchema = entrySchema.extend({ song: preparedSongSchema });
const startedSchema = z.object({ entry: startedEntrySchema, entries: entriesSchema });
export type StartedQueueEntry = z.infer<typeof startedEntrySchema>;

export type PreparedQueueEntry = z.infer<typeof entrySchema>;
export type QueueEdit =
  | { kind: 'add'; songId: string; front: boolean }
  | { kind: 'move'; id: string; targetIndex: number }
  | { kind: 'remove'; id: string }
  | { kind: 'clear' };

async function invokeQueue(command: string, args?: Record<string, unknown>): Promise<unknown> {
  try {
    return await invoke<unknown>(command, args);
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new Error(typeof error === 'string' ? error : JSON.stringify(error), { cause: error });
  }
}

export async function loadPreparedQueue(search = ''): Promise<PreparedQueueEntry[]> {
  return entriesSchema.parse(await invokeQueue('load_prepared_queue', { search }));
}

export async function editPreparedQueue(edit: QueueEdit): Promise<PreparedQueueEntry[]> {
  let result: unknown;
  switch (edit.kind) {
    case 'add':
      result = await invokeQueue('add_prepared_queue_entry', {
        songId: edit.songId,
        addToFront: edit.front,
      });
      break;
    case 'move':
      result = await invokeQueue('move_prepared_queue_entry', {
        id: edit.id,
        targetIndex: edit.targetIndex,
      });
      break;
    case 'remove':
      result = await invokeQueue('remove_prepared_queue_entry', { id: edit.id });
      break;
    case 'clear':
      result = await invokeQueue('clear_prepared_queue');
      break;
  }
  return entriesSchema.parse(result);
}

export async function takePreparedQueueEntry(id: string) {
  return startedSchema.parse(await invokeQueue('take_prepared_queue_entry', { id }));
}
