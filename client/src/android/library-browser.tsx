import { useState } from 'react';

import type { PreparedSong } from '@/bridge/prepared';
import { artistParents, visibleArtistAlbums } from '@/features/library/lib/artist-album-tree';
import { folderParents, visibleFolders } from '@/features/library/lib/folder-tree';
import {
  EMPTY_LIBRARY_FILTER,
  libraryFilterFromMenuSelection,
  isLibraryMenuItemActive,
  type LibraryMenuSection,
} from '@/features/library/lib/library-menu-filter';
import { useLibraryFilter } from '@/features/menu/hooks/use-library-filter';
import { t, type TranslationKey } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import type { LibraryMenuItem } from '@/types/LibraryMenuItem';

const emptySet: ReadonlySet<string> = new Set();

function menuItem(value: string, label: string, count: number, depth = 0): LibraryMenuItem {
  return {
    value,
    label,
    count: BigInt(count),
    analysedCount: BigInt(count),
    analysingCount: 0n,
    queuedCount: 0n,
    depth,
  };
}

function grouped(
  songs: readonly PreparedSong[],
  value: (song: PreparedSong) => string,
): LibraryMenuItem[] {
  const counts = new Map<string, number>();
  songs.forEach((song) => {
    const key = value(song);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return [...counts]
    .toSorted(([left], [right]) => left.localeCompare(right))
    .map(([key, count]) => menuItem(key, key, count));
}

function folderItems(songs: readonly PreparedSong[]): LibraryMenuItem[] {
  const counts = new Map<string, number>();
  songs.forEach((song) => {
    const parts = song.folder.split('/').filter(Boolean);
    parts.forEach((_, index) => {
      const value = `${parts.slice(0, index + 1).join('/')}/`;
      counts.set(value, (counts.get(value) ?? 0) + 1);
    });
  });
  return [...counts]
    .toSorted(([left], [right]) => left.localeCompare(right))
    .map(([value, count]) => {
      const parts = value.split('/').filter(Boolean);
      return menuItem(value, parts.at(-1) ?? value, count, parts.length - 1);
    });
}

function BrowserSection({
  label,
  section,
  items,
  parents = emptySet,
  expanded = emptySet,
  toggle,
}: {
  label: TranslationKey;
  section: LibraryMenuSection;
  items: readonly LibraryMenuItem[];
  parents?: ReadonlySet<string>;
  expanded?: ReadonlySet<string>;
  toggle?: (value: string) => void;
}) {
  const { setLibraryFilter, ...filter } = useLibraryFilter();
  return (
    <details open className="border-b pb-3">
      <summary className="cursor-pointer py-3 font-medium">{t(label)}</summary>
      <ul className="space-y-1">
        {items.map((item) => {
          const itemSection = section === 'artists' && item.depth === 1 ? 'albums' : section;
          const displayLabel =
            item.label ||
            t(
              section === 'artists'
                ? 'profiles.leaderboards.unknownArtist'
                : 'library.songDetails.unknownAlbum',
            );
          return (
            <li
              key={item.value}
              className="flex items-center gap-1"
              style={{ paddingInlineStart: `${(item.depth ?? 0) * 0.75}rem` }}
            >
              {parents.has(item.value) && (
                <Button
                  variant="ghost"
                  className="min-h-11 w-9 shrink-0 px-1"
                  aria-expanded={expanded.has(item.value)}
                  aria-label={t(
                    expanded.has(item.value)
                      ? 'menu.mainNavigation.collapseLabel'
                      : 'menu.mainNavigation.expandLabel',
                    { label: displayLabel },
                  )}
                  onClick={() => toggle?.(item.value)}
                >
                  {expanded.has(item.value) ? '−' : '+'}
                </Button>
              )}
              <Button
                variant={isLibraryMenuItemActive(itemSection, item, filter) ? 'secondary' : 'ghost'}
                className="h-auto min-h-11 min-w-0 flex-1 justify-between px-2 text-left"
                onClick={() => {
                  if (parents.has(item.value) && !expanded.has(item.value)) {
                    toggle?.(item.value);
                  }
                  setLibraryFilter(libraryFilterFromMenuSelection(itemSection, item));
                }}
              >
                <span className="truncate">{displayLabel}</span>
                <span className="text-xs text-muted-foreground">{item.count.toString()}</span>
              </Button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

const toggle = (values: ReadonlySet<string>, value: string): ReadonlySet<string> => {
  const next = new Set(values);
  if (!next.delete(value)) {
    next.add(value);
  }
  return next;
};

export function LibraryBrowser({ songs }: { songs: readonly PreparedSong[] }) {
  const { setLibraryFilter } = useLibraryFilter();
  const [artistsExpanded, setArtistsExpanded] = useState<ReadonlySet<string>>(new Set());
  const [foldersExpanded, setFoldersExpanded] = useState<ReadonlySet<string>>(new Set());

  const artists = grouped(songs, (song) => song.artist);
  const albums = grouped(songs, (song) => `${song.artist}\u001f${song.album}`);
  const genres = grouped(
    songs.filter((song) => song.genre !== null),
    (song) => song.genre ?? '',
  );
  const folders = folderItems(songs);
  return (
    <nav
      aria-label={t('menu.sidebar.folderActions.library')}
      className="space-y-2 rounded-xl border bg-card p-3"
    >
      <Button
        variant="outline"
        className="min-h-11 w-full"
        onClick={() => setLibraryFilter(EMPTY_LIBRARY_FILTER)}
      >
        {t('library.bulkActionsMenu.allSongs')}
      </Button>
      <BrowserSection
        label="menu.sidebar.mainNavigation.artists"
        section="artists"
        items={visibleArtistAlbums(artists, albums, artistsExpanded)}
        parents={artistParents(albums)}
        expanded={artistsExpanded}
        toggle={(value) => setArtistsExpanded(toggle(artistsExpanded, value))}
      />
      {genres.length > 0 && (
        <BrowserSection
          label="menu.sidebar.mainNavigation.genres"
          section="genres"
          items={genres}
        />
      )}
      {folders.length > 0 && (
        <BrowserSection
          label="menu.sidebar.mainNavigation.folders"
          section="folders"
          items={visibleFolders(folders, foldersExpanded)}
          parents={folderParents(folders)}
          expanded={foldersExpanded}
          toggle={(value) => setFoldersExpanded(toggle(foldersExpanded, value))}
        />
      )}
    </nav>
  );
}
