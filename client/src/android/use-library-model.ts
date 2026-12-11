import { matchesLibraryFilter } from '@/android/library-filter';
import { usePreparedLibrary, usePreparedSongs } from '@/android/use-library';
import { useLibraryFilter } from '@/features/menu/hooks/use-library-filter';
import { useSearch } from '@/features/menu/hooks/use-search';
import { useConfig } from '@/shared/config/use-config';
import { useConfigMutation } from '@/shared/config/use-config-mutation';

export function useLibraryModel() {
  const { library, importing, folderImporting, removing, progress } = usePreparedLibrary();
  const { search, setSearch } = useSearch();
  const { setLibraryFilter, ...filter } = useLibraryFilter();
  const { data: config } = useConfig();
  const saving = useConfigMutation();
  const sort = config?.song_list_sort ?? [];
  const matches = usePreparedSongs({ search, sort });
  const busy = [importing.isLoading, folderImporting.isLoading, removing.isLoading].some(Boolean);
  const error = [
    library.error,
    matches.error,
    importing.error,
    folderImporting.error,
    removing.error,
  ].find((value) => value !== null);
  const songs = matches.data?.filter((song) => matchesLibraryFilter(song, filter)) ?? [];
  const filtered = [search, filter.artist, filter.album, filter.genre, filter.folder].some(
    (value) => value !== null && value !== '',
  );
  const filterLabel = [
    filter.artist,
    filter.album?.split('\u001f').at(-1),
    filter.genre,
    filter.folder,
  ]
    .filter(Boolean)
    .join(' / ');
  return {
    library,
    importing,
    folderImporting,
    removing,
    progress,
    search,
    setSearch,
    setLibraryFilter,
    saving,
    sort,
    matches,
    busy,
    error,
    songs,
    filtered,
    filterLabel,
  };
}
