import { useBestScoresBySongForActiveProfile } from '@/features/profiles/hooks/use-best-scores-by-song';
import { useConfig } from '@/shared/config/use-config';
import type { Song } from '@/types/Song';
import type { SongSort } from '@/types/SongSort';
import type { SongSortColumn } from '@/types/SongSortColumn';

import { songKey } from '../../song/song-key';
import { SONG_COLUMNS } from '../song-columns';
import { SongTableHeader } from '../song-table-header';
import type { SongItemProps, SongListActions } from '../types';
import { SongTableRow } from './song-table-row';

type SongTableProps = {
  songs: Song[];
  sort: readonly SongSort[];
  sortingDisabled: boolean;
  onSort: (column: SongSortColumn) => void;
  getItemProps: (song: Song, index: number) => SongItemProps;
  actions: SongListActions;
};

export const SongTable = ({
  songs,
  sort,
  sortingDisabled,
  onSort,
  getItemProps,
  actions,
}: SongTableProps) => {
  const bestScores = useBestScoresBySongForActiveProfile();
  const { data: config } = useConfig();
  const columns =
    (config?.library_sources.length ?? 0) > 1
      ? SONG_COLUMNS
      : SONG_COLUMNS.filter((column) => column.id !== 'source');

  return (
    <table className="w-full border-separate border-spacing-0 text-xs">
      <thead className="song-table-header">
        <tr className="text-left text-muted-foreground">
          {columns.map((column) => (
            <SongTableHeader
              key={column.id}
              column={column}
              sort={sort}
              sortingDisabled={sortingDisabled}
              onSort={onSort}
            />
          ))}
        </tr>
      </thead>
      <tbody>
        {songs.map((song, index) => (
          <SongTableRow
            key={songKey(song)}
            {...getItemProps(song, index)}
            actions={actions}
            columns={columns}
            bestScore={bestScores.get(song.file_hash)}
          />
        ))}
      </tbody>
    </table>
  );
};
