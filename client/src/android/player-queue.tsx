import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { preparedSongView } from '@/android/prepared-song';
import {
  loadPreparedQueue,
  type PreparedQueueEntry,
  type QueueEdit,
} from '@/bridge/prepared-queue';
import { QueueList } from '@/features/playback-queue/components/queue-list';
import { ClearQueueButton } from '@/features/playback-queue/components/queue-playback-buttons';
import { t } from '@/i18n';
import { SearchInput } from '@/shared/components/search-input';
import { Button } from '@/shared/components/ui/button';

export type PlayerQueueControls = {
  entries: readonly PreparedQueueEntry[];
  busy: boolean;
  error: Error | null;
  onEdit: (edit: QueueEdit) => void;
  onPlay: () => void;
};

export function PlayerQueue({ entries, busy, error, onEdit, onPlay }: PlayerQueueControls) {
  const [search, setSearch] = useState('');
  const matches = useQuery<PreparedQueueEntry[], Error>({
    queryKey: ['prepared-queue', { search }],
    queryFn: () => loadPreparedQueue(search),
    enabled: search.trim() !== '',
  });
  const matched = new Set(matches.data?.map((entry) => entry.id));
  const visible = entries.filter((entry) => search.trim() === '' || matched.has(entry.id));
  const failure = error ?? matches.error;
  return (
    <section id="player-queue" className="space-y-4" aria-label={t('android.queue.title')}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex-1 text-xl font-semibold">{t('android.queue.title')}</h2>
        <Button className="min-h-11" disabled={busy || entries.length === 0} onClick={onPlay}>
          {t('android.queue.play')}
        </Button>
        <ClearQueueButton
          entries={entries.length}
          disabled={busy || entries.length === 0}
          clearing={busy}
          blockClass="min-h-11 min-w-11"
          onClear={() => onEdit({ kind: 'clear' })}
        />
      </div>
      <SearchInput
        value={search}
        onValueChange={setSearch}
        label={t('library.libraryToolbar.searchSongs')}
      />
      {failure !== null && <p role="alert">{failure.message}</p>}
      {visible.length === 0 && search.trim() !== '' ? (
        <p>{t('android.library.noMatches')}</p>
      ) : (
        <QueueList
          entries={visible.map((entry) => ({ ...entry, song: preparedSongView(entry.song) }))}
          disabled={busy || matches.isFetching}
          dragFromRow
          nextEntryId={entries.at(0)?.id}
          onRemove={(id) => onEdit({ kind: 'remove', id })}
          onMove={({ id, targetIndex }) => {
            const target = visible.at(targetIndex);
            if (target !== undefined) {
              const fullIndex = entries.findIndex((entry) => entry.id === target.id);
              if (fullIndex >= 0) {
                onEdit({ kind: 'move', id, targetIndex: fullIndex });
              }
            }
          }}
        />
      )}
    </section>
  );
}
