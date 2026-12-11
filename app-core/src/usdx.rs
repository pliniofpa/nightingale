//! UltraStar Deluxe (USDX) song-file support.
//!
//! Implements just enough of the [usdx.eu/format](https://usdx.eu/format/) spec to:
//!   - Parse the header tags + note body (absolute and `#RELATIVE:yes` timing).
//!   - Resolve sibling media (`#AUDIO`/`#MP3`, `#VOCALS`, `#INSTRUMENTAL`, `#VIDEO`, `#COVER`).
//!   - Synthesize a transcript JSON identical in shape to what the analyzer pipeline writes,
//!     so the rest of the playback pipeline reuses the cache transparently.

use std::path::{Path, PathBuf};

use lofty::file::{AudioFile, TaggedFileExt};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::cache::CacheDir;
use crate::error::NightingaleError;
use crate::song::{Song, TranscriptSource, compute_file_hash};
use crate::usdx_format::{UsdxFile, decode_text, parse_usdx_str, synthesize_transcript};

/// Sibling-file paths referenced by a USDX song, resolved relative to the .txt file's
/// parent directory. Stored on the Song row and consulted by playback to bypass the
/// stem-cache lookup entirely.
#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[ts(export)]
pub struct UsdxBundle {
    pub txt_path: PathBuf,
    pub audio: PathBuf,
    #[serde(default)]
    pub vocals: Option<PathBuf>,
    #[serde(default)]
    pub instrumental: Option<PathBuf>,
    #[serde(default)]
    pub video: Option<PathBuf>,
}

// ─── Parsing ─────────────────────────────────────────────────────────

fn parse_usdx_path(path: &Path) -> Result<UsdxFile, NightingaleError> {
    let bytes = std::fs::read(path)?;
    let content = decode_text(&bytes);
    parse_usdx_str(&content).map_err(NightingaleError::Other)
}

// ─── Sibling resolution ──────────────────────────────────────────────

fn resolve_sibling(parent: &Path, name: Option<&str>) -> Option<PathBuf> {
    let trimmed = name.map(str::trim).filter(|s| !s.is_empty())?;
    let candidate = parent.join(trimmed);
    candidate.is_file().then_some(candidate)
}

fn resolve_bundle(file: &UsdxFile, txt_path: &Path) -> Result<UsdxBundle, NightingaleError> {
    let parent = txt_path
        .parent()
        .ok_or_else(|| NightingaleError::Other("USDX file has no parent directory".into()))?;

    let audio = parent.join(file.audio_filename.trim());
    if !audio.is_file() {
        return Err(NightingaleError::Other(format!(
            "USDX audio file not found: {}",
            audio.display()
        )));
    }

    Ok(UsdxBundle {
        txt_path: txt_path.to_path_buf(),
        audio,
        vocals: resolve_sibling(parent, file.vocals_filename.as_deref()),
        instrumental: resolve_sibling(parent, file.instrumental_filename.as_deref()),
        video: resolve_sibling(parent, file.video_filename.as_deref()),
    })
}

/// Sibling media filenames a USDX descriptor "claims" — used by the scanner so we
/// don't end up with a duplicate raw audio/video song row alongside the USDX one.
pub(crate) struct UsdxSiblings {
    pub audio: PathBuf,
    pub vocals: Option<PathBuf>,
    pub instrumental: Option<PathBuf>,
    pub video: Option<PathBuf>,
}

pub(crate) fn read_siblings(path: &Path) -> Option<UsdxSiblings> {
    let file = parse_usdx_path(path).ok()?;
    let parent = path.parent()?.to_path_buf();
    Some(UsdxSiblings {
        audio: parent.join(file.audio_filename.trim()),
        vocals: file
            .vocals_filename
            .as_deref()
            .map(|n| parent.join(n.trim())),
        instrumental: file
            .instrumental_filename
            .as_deref()
            .map(|n| parent.join(n.trim())),
        video: file
            .video_filename
            .as_deref()
            .map(|n| parent.join(n.trim())),
    })
}

// ─── Detection sniff (for scanner) ───────────────────────────────────

/// Cheap content sniff: is this `.txt` actually a USDX song descriptor?
/// Reads the first ~2 KB of the file and looks for the minimum required tags.
pub(crate) fn looks_like_usdx(path: &Path) -> bool {
    let Ok(mut f) = std::fs::File::open(path) else {
        return false;
    };
    let mut buf = [0u8; 2048];
    use std::io::Read;
    let n = match f.read(&mut buf) {
        Ok(n) => n,
        Err(_) => return false,
    };
    let head = decode_text(&buf[..n]);
    let upper = head.to_ascii_uppercase();
    upper.contains("#TITLE") && (upper.contains("#MP3") || upper.contains("#AUDIO"))
}

// ─── Transcript synthesis ────────────────────────────────────────────

// ─── Song construction ───────────────────────────────────────────────

/// Read the audio file's container metadata for duration + embedded album art.
/// Used as a fallback when USDX doesn't ship a `#COVER` sibling file.
fn read_audio_metadata(path: &Path) -> (f64, Option<Vec<u8>>) {
    let Ok(tagged) = lofty::read_from_path(path) else {
        return (0.0, None);
    };
    let duration_secs = tagged.properties().duration().as_secs_f64();
    let cover_bytes = tagged
        .primary_tag()
        .or_else(|| tagged.first_tag())
        .and_then(|tag| tag.pictures().first().map(|pic| pic.data().to_vec()));
    (duration_secs, cover_bytes)
}

fn cache_album_art(cache: &CacheDir, bytes: &[u8]) -> Option<PathBuf> {
    if bytes.is_empty() {
        return None;
    }
    let cover_hash = blake3::hash(bytes).to_hex()[..32].to_string();
    let cover_path = cache.cover_path(&cover_hash);
    if !cover_path.exists() {
        std::fs::write(&cover_path, bytes).ok()?;
    }
    Some(cover_path)
}

/// Scan-time entry point. Parses the .txt, resolves sibling media, writes the
/// synthesized transcript JSON to the cache, and returns a fully-formed Song row
/// with `is_analyzed = true` so the analyzer queue never sees it.
pub(crate) fn build_usdx_song(path: &Path, cache: &CacheDir) -> Result<Song, NightingaleError> {
    let file = parse_usdx_path(path)?;
    let bundle = resolve_bundle(&file, path)?;

    let file_hash = compute_file_hash(path)?;

    let transcript_json = synthesize_transcript(&file);
    let transcript_path = cache.transcript_path(&file_hash);
    std::fs::write(
        &transcript_path,
        serde_json::to_string_pretty(&transcript_json)?,
    )?;

    let (audio_duration, embedded_cover) = read_audio_metadata(&bundle.audio);
    let duration_secs = if audio_duration > 0.0 {
        audio_duration
    } else {
        file.end_ms.map(|ms| ms / 1000.0).unwrap_or(0.0)
    };

    let cover_bytes = file
        .cover_filename
        .as_deref()
        .and_then(|name| {
            let p = path.parent()?.join(name.trim());
            std::fs::read(p).ok()
        })
        .or(embedded_cover);
    let album_art_path = cover_bytes
        .as_deref()
        .and_then(|b| cache_album_art(cache, b));

    let album = file.edition.clone().unwrap_or_else(|| "USDX".to_string());

    let song = Song {
        path: path.to_path_buf(),
        file_hash,
        source_id: None,
        title: file.title.clone(),
        artist: file.artist.clone(),
        album,
        genre: None,
        duration_secs,
        album_art_path,
        is_analyzed: true,
        language: file.language.clone(),
        transcript_source: Some(TranscriptSource::Usdx),
        key: None,
        override_key: None,
        tempo: 1.0,
        key_offset: 0,
        is_video: false,
        usdx: Some(bundle),
        origin: crate::song::SongOrigin::LocalFile,
        no_stems: false,
    };

    Ok(song)
}
