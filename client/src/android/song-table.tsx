import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { preparedSongView } from '@/android/prepared-song';
import { SongPlayButton } from '@/android/song-play-button';
import { preparedMediaUrl, type PreparedSong } from '@/bridge/prepared';
import { SONG_COLUMNS } from '@/features/library/components/song-list/song-columns';
import { SongTableHeader } from '@/features/library/components/song-list/song-table-header';
import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import type { SongSort } from '@/types/SongSort';
import type { SongSortColumn } from '@/types/SongSortColumn';

const columns = SONG_COLUMNS.filter((column) =>
  ['song', 'band', 'album', 'duration'].includes(column.id),
);

function SongActions({
  song,
  busy,
  onPlay,
  onRemove,
  onQueue,
}: {
  song: PreparedSong;
  busy: boolean;
  onPlay: (song: PreparedSong) => void;
  onRemove: (id: string) => void;
  onQueue: (song: PreparedSong, front: boolean) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-wrap justify-end gap-1">
      <SongPlayButton
        title={song.title}
        disabled={busy}
        onPlay={() => onPlay(song)}
        onQueue={(front) => onQueue(song, front)}
      />
      {confirming ? (
        <>
          <Button
            variant="destructive"
            disabled={busy}
            className="min-h-11 bg-destructive text-white hover:bg-destructive dark:bg-destructive dark:hover:bg-destructive"
            onClick={() => onRemove(song.id)}
          >
            {t('android.library.remove')}
          </Button>
          <Button variant="outline" className="min-h-11" onClick={() => setConfirming(false)}>
            {t('android.library.keep')}
          </Button>
          <span className="text-xs">{t('android.library.confirmRemove')}</span>
        </>
      ) : (
        <Button
          variant="ghost"
          disabled={busy}
          className="min-h-11 min-w-11"
          onClick={() => setConfirming(true)}
          aria-label={t('android.library.removeSong', { title: song.title })}
        >
          <Trash2 />
        </Button>
      )}
    </div>
  );
}

export function PreparedSongTable({
  songs,
  sort,
  sortingDisabled,
  busy,
  onSort,
  onPlay,
  onRemove,
  onQueue,
}: {
  songs: readonly PreparedSong[];
  sort: readonly SongSort[];
  sortingDisabled: boolean;
  busy: boolean;
  onSort: (column: SongSortColumn) => void;
  onPlay: (song: PreparedSong) => void;
  onRemove: (id: string) => void;
  onQueue: (song: PreparedSong, front: boolean) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full min-w-2xl border-separate border-spacing-0 text-sm">
        <caption className="sr-only">{t('android.library.songs')}</caption>
        <thead>
          <tr className="bg-muted/50 text-left text-muted-foreground">
            <th className="p-2">
              <span className="sr-only">{t('library.songList.songColumns.cover')}</span>
            </th>
            {columns.map((column) => (
              <SongTableHeader
                key={column.id}
                column={column}
                sort={sort}
                sortingDisabled={sortingDisabled}
                onSort={onSort}
              />
            ))}
            <th className="p-2">
              <span className="sr-only">{t('common.actions.label')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {songs.map((song) => (
            <tr key={song.id} className="hover:bg-accent/50">
              <td className="w-14 border-t p-2">
                {song.cover_available && (
                  <img
                    src={preparedMediaUrl(song.id, 'cover')}
                    alt=""
                    loading="lazy"
                    className="size-10 rounded object-cover"
                  />
                )}
              </td>
              {columns.map((column) => (
                <td key={column.id} className="max-w-60 border-t px-2 py-2">
                  {column.id === 'duration' && song.duration_secs === 0
                    ? '—'
                    : column.cell(preparedSongView(song))}
                </td>
              ))}
              <td className="border-t p-2">
                <SongActions
                  song={song}
                  busy={busy}
                  onPlay={onPlay}
                  onRemove={onRemove}
                  onQueue={onQueue}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
