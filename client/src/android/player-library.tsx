import { Library, ListMusic, Music2, Settings, X, Import } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { LibraryBrowser } from '@/android/library-browser';
import { PlayerQueue, type PlayerQueueControls } from '@/android/player-queue';
import { SongImport } from '@/android/song-import';
import { PreparedSongTable } from '@/android/song-table';
import { useLibraryModel } from '@/android/use-library-model';
import type { PreparedSong } from '@/bridge/prepared';
import { EMPTY_LIBRARY_FILTER } from '@/features/library/lib/library-menu-filter';
import { nextSongSort } from '@/features/library/lib/song-sort';
import { t } from '@/i18n';
import { SearchInput } from '@/shared/components/search-input';
import { Button } from '@/shared/components/ui/button';

export function PlayerLibrary({
  onPlay,
  actions,
  queue,
}: {
  onPlay: (song: PreparedSong) => void;
  actions: ReactNode;
  queue: PlayerQueueControls;
}) {
  const [importOpen, setImportOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const navigate = useNavigate();
  const model = useLibraryModel();
  const showingQueue = queueOpen && queue.entries.length > 0;
  const editQueue: PlayerQueueControls['onEdit'] = (edit) => {
    if (edit.kind === 'clear' || (edit.kind === 'remove' && queue.entries.length === 1)) {
      setQueueOpen(false);
    }
    if (edit.kind === 'add' && queue.entries.length === 0) {
      setQueueOpen(false);
    }
    queue.onEdit(edit);
  };
  return (
    <main className="mx-auto min-h-svh max-w-screen-2xl space-y-5 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(5rem,env(safe-area-inset-bottom))]">
      <header className="flex flex-wrap items-center gap-3">
        <Music2 className="size-9 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold">{t('android.library.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('android.library.subtitle')}</p>
        </div>
        <Button
          variant="outline"
          className="min-h-11 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          disabled={queue.entries.length === 0}
          aria-pressed={showingQueue}
          aria-controls="player-queue"
          onClick={() => {
            setQueueOpen(!showingQueue);
            setImportOpen(false);
          }}
        >
          <ListMusic />
          {t('android.queue.title')}
        </Button>
        <Button
          variant="outline"
          className="min-h-11 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          aria-pressed={importOpen}
          aria-expanded={importOpen}
          aria-controls="song-import-panel"
          onClick={() => {
            setImportOpen(!importOpen);
            setQueueOpen(false);
          }}
        >
          <Import />
          {t('android.library.importSongs')}
        </Button>
        {actions}
        <Button variant="outline" className="min-h-11" onClick={() => void navigate('/settings')}>
          <Settings />
          {t('playback.hud.settings')}
        </Button>
      </header>
      {importOpen && !showingQueue && (
        <div id="song-import-panel">
          <SongImport
            busy={model.busy}
            importing={model.importing.isLoading || model.folderImporting.isLoading}
            progress={model.progress}
            report={model.importing.data ?? model.folderImporting.data}
            onFiles={(files) => {
              model.folderImporting.reset();
              model.importing.mutate(files);
            }}
            onFolder={() => {
              model.importing.reset();
              model.folderImporting.mutate();
            }}
          />
        </div>
      )}
      <LibraryError error={model.error ?? queue.error} />
      {showingQueue ? (
        <PlayerQueue {...queue} onEdit={editQueue} />
      ) : (
        <LibrarySongs model={model} queue={queue} onPlay={onPlay} onEditQueue={editQueue} />
      )}
    </main>
  );
}

function LibrarySongs({
  model,
  queue,
  onPlay,
  onEditQueue,
}: {
  model: ReturnType<typeof useLibraryModel>;
  queue: PlayerQueueControls;
  onPlay: (song: PreparedSong) => void;
  onEditQueue: PlayerQueueControls['onEdit'];
}) {
  const [browseOpen, setBrowseOpen] = useState(true);
  const {
    library,
    removing,
    search,
    setSearch,
    setLibraryFilter,
    saving,
    sort,
    matches,
    busy,
    songs,
    filtered,
    filterLabel,
  } = model;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          className="min-h-11"
          aria-expanded={browseOpen}
          aria-controls="library-browser"
          onClick={() => setBrowseOpen(!browseOpen)}
        >
          <Library />
          {t('menu.sidebar.folderActions.library')}
        </Button>
        <SearchInput
          value={search}
          className="min-w-40 flex-1"
          onValueChange={setSearch}
          label={t('library.libraryToolbar.searchSongs')}
        />
        {filtered && (
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => {
              setSearch('');
              setLibraryFilter(EMPTY_LIBRARY_FILTER);
            }}
          >
            <X />
            {t('android.library.clearFilters')}
          </Button>
        )}
      </div>
      {filtered && <p className="text-sm text-muted-foreground">{filterLabel}</p>}
      <div className="flex flex-col gap-4 md:flex-row">
        {browseOpen && (
          <aside
            id="library-browser"
            className="max-h-80 overflow-auto md:max-h-none md:w-60 md:shrink-0"
          >
            <LibraryBrowser songs={library.data ?? []} />
          </aside>
        )}
        <section aria-label={t('android.library.songs')} className="min-w-0 flex-1 space-y-3">
          <p className="text-xs text-muted-foreground">{t('android.library.sortHelp')}</p>
          <LibraryLoading loading={library.isLoading || matches.isLoading} />
          <PreparedSongTable
            songs={songs}
            sort={sort}
            sortingDisabled={saving.isPending}
            busy={busy || queue.busy}
            onSort={(column) => saving.mutate({ song_list_sort: nextSongSort(sort, column) })}
            onPlay={onPlay}
            onQueue={(song, front) => onEditQueue({ kind: 'add', songId: song.id, front })}
            onRemove={(id) => removing.mutate(id)}
          />
          <LibraryEmpty loading={matches.isLoading} count={songs.length} filtered={filtered} />
        </section>
      </div>
    </>
  );
}

function LibraryError({ error }: { error: unknown }) {
  if (error === undefined || error === null) {
    return null;
  }
  return (
    <p role="alert" className="rounded-lg border border-destructive p-4">
      {error instanceof Error ? error.message : JSON.stringify(error)}
    </p>
  );
}

function LibraryLoading({ loading }: { loading: boolean }) {
  return loading ? <output>{t('android.library.loading')}</output> : null;
}

function LibraryEmpty({
  loading,
  count,
  filtered,
}: {
  loading: boolean;
  count: number;
  filtered: boolean;
}) {
  if (loading || count > 0) {
    return null;
  }
  return (
    <p className="text-muted-foreground">
      {t(filtered ? 'android.library.noMatches' : 'android.library.empty')}
    </p>
  );
}
