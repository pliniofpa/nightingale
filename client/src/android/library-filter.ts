import type { PreparedSong } from '@/bridge/prepared';
import type { LibraryMenuFilters } from '@/types/LibraryMenuFilters';

function matchesAlbum(song: PreparedSong, album: string | null): boolean {
  if (album === null) {
    return true;
  }
  const separator = album.indexOf('\u001f');
  if (separator < 0) {
    return song.album === album;
  }
  return song.artist === album.slice(0, separator) && song.album === album.slice(separator + 1);
}

export function matchesLibraryFilter(song: PreparedSong, filter: LibraryMenuFilters): boolean {
  return [
    filter.artist === null || song.artist === filter.artist,
    matchesAlbum(song, filter.album),
    filter.genre === null || song.genre === filter.genre,
    filter.folder === null || `${song.folder}/`.startsWith(filter.folder),
  ].every(Boolean);
}
