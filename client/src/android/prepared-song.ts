import type { PreparedSong } from '@/bridge/prepared';
import type { RemoteSong } from '@/bridge/prepared-remote-schema';
import type { Song } from '@/types/Song';

function playbackMetadata(song: PreparedSong | RemoteSong) {
  if ('transcript' in song) {
    return {
      path: song.source_name,
      duration_secs: song.duration_secs,
      language: song.transcript.language,
      is_video: song.video_available,
      no_stems: !song.guide_available,
    };
  }
  return {
    path: song.id,
    duration_secs: song.durationSecs,
    language: song.language,
    is_video: song.videoAvailable,
    no_stems: !song.guideAvailable,
  };
}

export function preparedSongView(song: PreparedSong | RemoteSong): Song {
  return {
    ...playbackMetadata(song),
    file_hash: song.id,
    source_id: null,
    title: song.title,
    artist: song.artist,
    album: song.album,
    genre: song.genre,
    album_art_path: null,
    is_analyzed: true,
    transcript_source: null,
    key: null,
    override_key: null,
    tempo: 1,
    key_offset: 0,
    usdx: null,
    origin: { kind: 'local_file' },
  };
}
