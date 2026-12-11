use serde::Deserialize;

use crate::NightingaleError;

use super::Record;

#[derive(Deserialize)]
struct Timing {
    start: f64,
    end: f64,
}

#[derive(Deserialize)]
struct Word {
    word: String,
    #[serde(flatten)]
    timing: Timing,
}

#[derive(Deserialize)]
struct Segment {
    text: String,
    #[serde(flatten)]
    timing: Timing,
    words: Vec<Word>,
}

#[derive(Deserialize)]
struct Transcript {
    language: String,
    segments: Vec<Segment>,
}

impl Timing {
    fn valid(&self) -> bool {
        self.start.is_finite() && self.end.is_finite() && self.end >= self.start
    }
}

pub(super) fn validate(record: &Record) -> Result<(), NightingaleError> {
    if !record.song.duration_secs.is_finite() || record.song.duration_secs < 0.0 {
        return Err("Invalid song duration".into());
    }
    let transcript: Transcript = serde_json::from_value(record.song.transcript.clone())
        .map_err(|_| "The prepared lyrics have an invalid format")?;
    if transcript.language.len() > 128 {
        return Err("Invalid transcript language".into());
    }
    let mut previous = f64::NEG_INFINITY;
    for segment in transcript.segments {
        if !segment.timing.valid() || segment.timing.start < previous || segment.text.len() > 65536
        {
            return Err("The prepared lyrics have invalid segment timing or text".into());
        }
        previous = segment.timing.start;
        if segment
            .words
            .iter()
            .any(|word| !word.timing.valid() || word.word.len() > 65536)
        {
            return Err("The prepared lyrics have invalid word timing or text".into());
        }
    }
    for media in [
        &record.audio,
        record.vocals.as_ref().unwrap_or(&record.audio),
    ] {
        if !media.mime.starts_with("audio/")
            || media.length == 0
            || media.length > 128 * 1024 * 1024
        {
            return Err(
                "Audio tracks must use a supported audio format and be at most 128 MiB".into(),
            );
        }
    }
    if record
        .video
        .as_ref()
        .is_some_and(|media| !media.mime.starts_with("video/"))
        || record
            .cover
            .as_ref()
            .is_some_and(|media| !media.mime.starts_with("image/"))
    {
        return Err("Video or artwork uses an unsupported format".into());
    }
    Ok(())
}
