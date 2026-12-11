use std::fs::File;
use std::io::{Read, Seek, SeekFrom};

use crate::NightingaleError;

use super::PreparedLibrary;

pub struct MediaResponse {
    pub bytes: Vec<u8>,
    pub mime: String,
    pub length: u64,
    pub start: u64,
    pub end: u64,
    pub partial: bool,
}

fn byte_range(range: Option<&str>, length: u64) -> Result<(u64, u64), NightingaleError> {
    if length == 0 {
        return Err("Empty media file".into());
    }
    let Some(range) = range else {
        return Ok((0, length - 1));
    };
    let (start, end) = range
        .strip_prefix("bytes=")
        .and_then(|s| s.split_once('-'))
        .ok_or("Invalid media byte range")?;
    if start.is_empty() {
        let suffix = end.parse::<u64>().map_err(|_| "Invalid media byte range")?;
        if suffix == 0 {
            return Err("Invalid media byte range".into());
        }
        return Ok((length.saturating_sub(suffix), length - 1));
    }
    let start = start
        .parse::<u64>()
        .map_err(|_| "Invalid media byte range")?;
    let end = if end.is_empty() {
        length - 1
    } else {
        end.parse::<u64>()
            .map_err(|_| "Invalid media byte range")?
            .min(length - 1)
    };
    if start > end {
        return Err("Media byte range exceeds the file".into());
    }
    Ok((start, end))
}

impl PreparedLibrary {
    pub fn read_media(
        &self,
        id: &str,
        kind: &str,
        range: Option<&str>,
        head: bool,
    ) -> Result<MediaResponse, NightingaleError> {
        let record = self.record(id)?;
        let media = match kind {
            "audio" => Some(record.audio),
            "vocals" => record.vocals,
            "video" => record.video,
            "cover" => record.cover,
            _ => None,
        }
        .ok_or("Media track is unavailable")?;
        let path = self.media_path(id, &media.file)?;
        let mut file = File::open(path)?;
        let region_end = media
            .offset
            .checked_add(media.length)
            .ok_or("Invalid media bounds")?;
        if region_end > file.metadata()?.len() {
            return Err("Invalid media bounds".into());
        }
        let (start, mut end) = byte_range(range, media.length)?;
        if range.is_some() {
            end = end.min(start.saturating_add(2 * 1024 * 1024 - 1));
        } else if media.length > 128 * 1024 * 1024 {
            return Err("Large media files require byte-range playback".into());
        }
        let mut bytes = Vec::new();
        if !head {
            file.seek(SeekFrom::Start(media.offset + start))?;
            file.take(end - start + 1).read_to_end(&mut bytes)?;
            if bytes.len() as u64 != end - start + 1 {
                return Err("Media file is incomplete".into());
            }
        }
        Ok(MediaResponse {
            bytes,
            mime: media.mime,
            length: media.length,
            start,
            end,
            partial: range.is_some(),
        })
    }
}
