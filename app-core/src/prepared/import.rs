use std::fs;
use std::path::Path;

use lofty::prelude::AudioFile;
use serde::Deserialize;

use crate::nge_format::NgeFile;
use crate::{NightingaleError, parse_prepared_usdx};

use super::{Media, PreparedSong, Record};

pub const MAX_IMPORT_BYTES: u64 = 1024 * 1024 * 1024;
pub const MAX_IMPORT_FILES: usize = 64;

pub fn validate_import_name(name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.len() > 240
        || name.starts_with('.')
        || name
            .chars()
            .any(|c| c.is_control() || matches!(c, '/' | '\\' | ':'))
        || name.eq_ignore_ascii_case("song.json")
    {
        return Err("Import requires ordinary filenames without directory paths".into());
    }
    Ok(())
}

fn mime(name: &str) -> Result<&'static str, NightingaleError> {
    let extension = Path::new(name)
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    match extension.as_str() {
        "mp3" => Ok("audio/mpeg"),
        "m4a" => Ok("audio/mp4"),
        "aac" => Ok("audio/aac"),
        "ogg" | "opus" => Ok("audio/ogg"),
        "flac" => Ok("audio/flac"),
        "wav" => Ok("audio/wav"),
        "mp4" | "m4v" => Ok("video/mp4"),
        "webm" => Ok("video/webm"),
        "jpg" | "jpeg" => Ok("image/jpeg"),
        "png" => Ok("image/png"),
        "webp" => Ok("image/webp"),
        _ => Err("Unsupported media format. Prepare compatible media on your desktop.".into()),
    }
}

fn local_media(directory: &Path, name: &str) -> Result<Media, NightingaleError> {
    validate_import_name(name)?;
    let metadata = fs::symlink_metadata(directory.join(name))
        .map_err(|_| NightingaleError::from("A referenced media file is missing. Select the descriptor and all its media files together."))?;
    if !metadata.is_file() || metadata.len() == 0 || metadata.len() > MAX_IMPORT_BYTES {
        return Err("Invalid media file size or type".into());
    }
    Ok(Media {
        file: name.to_string(),
        offset: 0,
        length: metadata.len(),
        mime: mime(name)?.into(),
    })
}

fn nge_media(nge: &NgeFile, name: &str, filename: &str) -> Result<Media, NightingaleError> {
    let (offset, length) = nge.entry_region(name)?;
    Ok(Media {
        file: filename.to_string(),
        offset,
        length,
        mime: mime(name)?.into(),
    })
}

fn single_entry(nge: &NgeFile, prefix: &str) -> Result<String, NightingaleError> {
    let names: Vec<_> = nge
        .manifest
        .entries
        .iter()
        .filter(|entry| entry.name.starts_with(prefix))
        .map(|entry| entry.name.clone())
        .collect();
    if names.len() != 1 {
        return Err("NGE package has missing or ambiguous audio tracks".into());
    }
    Ok(names[0].clone())
}

fn original_tempo() -> f64 {
    1.0
}

#[derive(Deserialize)]
struct NgePlaybackMetadata {
    title: String,
    artist: String,
    duration_secs: f64,
    #[serde(default)]
    album: String,
    #[serde(default)]
    genre: Option<String>,
    #[serde(default)]
    no_stems: bool,
    #[serde(default = "original_tempo")]
    tempo: f64,
    #[serde(default)]
    key_offset: i32,
    #[serde(default)]
    override_key: Option<String>,
    #[serde(default)]
    is_video: bool,
}

fn prepare_nge(directory: &Path, filename: &str, id: &str) -> Result<Record, NightingaleError> {
    let nge = NgeFile::open(&directory.join(filename))?;
    nge.validate()?;
    let metadata: NgePlaybackMetadata = serde_json::from_value(nge.manifest.metadata.clone())?;
    if metadata.title.trim().is_empty()
        || !metadata.duration_secs.is_finite()
        || metadata.duration_secs < 0.0
        || metadata.tempo != 1.0
        || metadata.key_offset != 0
        || metadata.override_key.is_some()
    {
        return Err("NGE package must contain valid original song metadata".into());
    }
    let no_stems = metadata.no_stems;
    let audio_name = single_entry(&nge, if no_stems { "audio." } else { "instrumental." })?;
    let audio = nge_media(&nge, &audio_name, filename)?;
    let vocals = if no_stems {
        None
    } else {
        Some(nge_media(&nge, &single_entry(&nge, "vocals.")?, filename)?)
    };
    let video = nge
        .manifest
        .entry("video.mp4")
        .map(|_| nge_media(&nge, "video.mp4", filename))
        .transpose()?;
    if metadata.is_video && video.is_none() {
        return Err("NGE video metadata requires a prepared video track".into());
    }
    let cover = nge
        .manifest
        .entry("cover.jpg")
        .map(|_| nge_media(&nge, "cover.jpg", filename))
        .transpose()?;
    let transcript = serde_json::from_slice(&nge.read_entry("transcript.json")?)?;
    Ok(Record {
        song: PreparedSong {
            id: id.into(),
            title: metadata.title,
            artist: metadata.artist,
            album: metadata.album,
            genre: metadata.genre,
            duration_secs: metadata.duration_secs,
            source_name: filename.into(),
            folder: String::new(),
            transcript,
            guide_available: vocals.is_some(),
            video_available: video.is_some(),
            cover_available: cover.is_some(),
        },
        audio,
        vocals,
        video,
        cover,
    })
}

fn prepare_usdx(directory: &Path, filename: &str, id: &str) -> Result<Record, NightingaleError> {
    let path = directory.join(filename);
    if path.metadata()?.len() > 2 * 1024 * 1024 {
        return Err("UltraStar descriptor exceeds 2 MiB".into());
    }
    let parsed = parse_prepared_usdx(&fs::read(path)?)?;
    let audio = local_media(
        directory,
        parsed.instrumental.as_deref().unwrap_or(&parsed.audio),
    )?;
    let vocals = parsed
        .vocals
        .as_deref()
        .map(|name| local_media(directory, name))
        .transpose()?;
    let video = parsed
        .video
        .as_deref()
        .map(|name| local_media(directory, name))
        .transpose()?;
    let cover = parsed
        .cover
        .as_deref()
        .map(|name| local_media(directory, name))
        .transpose()?;
    Ok(Record {
        song: PreparedSong {
            id: id.into(),
            title: parsed.title,
            artist: parsed.artist,
            album: parsed.album.unwrap_or_else(|| "USDX".into()),
            genre: None,
            duration_secs: lofty::read_from_path(directory.join(&audio.file))
                .map(|file| file.properties().duration().as_secs_f64())
                .ok()
                .filter(|duration| *duration > 0.0)
                .or_else(|| parsed.end_ms.map(|ms| ms / 1000.0))
                .unwrap_or(0.0),
            source_name: filename.into(),
            folder: String::new(),
            transcript: parsed.transcript,
            guide_available: vocals.is_some(),
            video_available: video.is_some(),
            cover_available: cover.is_some(),
        },
        audio,
        vocals,
        video,
        cover,
    })
}

pub(super) fn prepare(
    directory: &Path,
    names: &[String],
    id: &str,
) -> Result<Record, NightingaleError> {
    let descriptors: Vec<_> = names
        .iter()
        .filter(|name| {
            Path::new(name)
                .extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| {
                    matches!(ext.to_ascii_lowercase().as_str(), "nge" | "txt" | "usdx")
                })
        })
        .collect();
    if descriptors.len() != 1 {
        return Err(
            "Select one .nge package, or one UltraStar descriptor together with its media files"
                .into(),
        );
    }
    let filename = descriptors[0];
    if filename.to_ascii_lowercase().ends_with(".nge") {
        if names.len() != 1 {
            return Err("Import one NGE package at a time".into());
        }
        prepare_nge(directory, filename, id)
    } else {
        prepare_usdx(directory, filename, id)
    }
}

pub fn required_import_files(
    directory: &Path,
    descriptor: &str,
) -> Result<Vec<String>, NightingaleError> {
    validate_import_name(descriptor)?;
    let mut names = vec![descriptor.to_string()];
    if descriptor.to_ascii_lowercase().ends_with(".nge") {
        return Ok(names);
    }
    let path = directory.join(descriptor);
    if path.metadata()?.len() > 2 * 1024 * 1024 {
        return Err("UltraStar descriptor exceeds 2 MiB".into());
    }
    let parsed = parse_prepared_usdx(&fs::read(path)?)?;
    names.push(parsed.audio);
    names.extend(parsed.instrumental);
    names.extend(parsed.vocals);
    names.extend(parsed.video);
    names.extend(parsed.cover);
    for name in &names {
        validate_import_name(name)?;
    }
    names.sort();
    names.dedup();
    Ok(names)
}

pub(super) fn restore_metadata(
    directory: &Path,
    record: &mut Record,
) -> Result<(), NightingaleError> {
    if !record.song.source_name.is_empty() {
        return Ok(());
    }
    validate_import_name(&record.audio.file)?;
    if record.audio.file.to_ascii_lowercase().ends_with(".nge") {
        let nge = NgeFile::open(&directory.join(&record.audio.file))?;
        let metadata: NgePlaybackMetadata = serde_json::from_value(nge.manifest.metadata)?;
        record.song.album = metadata.album;
        record.song.genre = metadata.genre;
        record.song.duration_secs = metadata.duration_secs;
        record.song.source_name = record.audio.file.clone();
    } else {
        let descriptors = fs::read_dir(directory)?
            .map(|entry| entry.map(|entry| entry.file_name().to_string_lossy().into_owned()))
            .collect::<Result<Vec<_>, _>>()?;
        let restored = prepare(directory, &descriptors, &record.song.id)?;
        record.song.album = restored.song.album;
        record.song.genre = restored.song.genre;
        record.song.duration_secs = restored.song.duration_secs;
        record.song.source_name = restored.song.source_name;
    }
    Ok(())
}
