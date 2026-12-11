import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { toast } from 'sonner';

import {
  editPreparedQueue,
  loadPreparedQueue,
  takePreparedQueueEntry,
  type PreparedQueueEntry,
  type StartedQueueEntry,
} from '@/bridge/prepared-queue';
import { t } from '@/i18n';

const key = ['prepared-queue'];

function report(error: Error) {
  toast.error(t('android.queue.failed', { error: error.message }));
}

export function usePlayerQueue(onStart: (entry: StartedQueueEntry) => void) {
  const client = useQueryClient();
  const query = useQuery<PreparedQueueEntry[], Error>({
    queryKey: key,
    queryFn: () => loadPreparedQueue(),
  });
  const update = (entries: PreparedQueueEntry[]) => {
    client.setQueryData(key, entries);
    void client.invalidateQueries({ queryKey: key });
  };
  const editing = useMutation({
    mutationFn: editPreparedQueue,
    onSuccess: update,
    onError: report,
  });
  const locked = useRef(false);
  const starting = useMutation({
    mutationFn: takePreparedQueueEntry,
    onSuccess: ({ entry, entries }) => {
      update(entries);
      onStart(entry);
    },
    onError: report,
    onSettled: () => {
      locked.current = false;
    },
  });
  const entries = query.data ?? [];
  const playNext = () => {
    const first = entries.at(0);
    if (first === undefined || locked.current || editing.isLoading) {
      return;
    }
    locked.current = true;
    starting.mutate(first.id);
  };
  const playNextAsync = async () => {
    if (locked.current || editing.isLoading) {
      throw new Error(t('android.remote.sending'));
    }
    locked.current = true;
    try {
      const current = await loadPreparedQueue();
      const first = current.at(0);
      if (first === undefined) {
        throw new Error(t('playbackQueue.queueList.queueIsEmpty'));
      }
      await starting.mutateAsync(first.id);
    } finally {
      locked.current = false;
    }
  };
  return { query, entries, editing, starting, playNext, playNextAsync };
}
