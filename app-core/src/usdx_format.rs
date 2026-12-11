use serde::Serialize;

#[derive(Serialize)]
pub struct PreparedUsdx {
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub end_ms: Option<f64>,
    pub audio: String,
    pub vocals: Option<String>,
    pub instrumental: Option<String>,
    pub video: Option<String>,
    pub cover: Option<String>,
    pub transcript: serde_json::Value,
}

pub fn parse_prepared_usdx(bytes: &[u8]) -> Result<PreparedUsdx, String> {
    if bytes.len() > 2 * 1024 * 1024 {
        return Err("UltraStar descriptor exceeds 2 MiB".into());
    }
    let file = parse_usdx_str(&decode_text(bytes))?;
    let transcript = synthesize_transcript(&file);
    if file.phrases.is_empty() || !file.gap_ms.is_finite() {
        return Err("UltraStar song requires notes and finite timing".into());
    }
    Ok(PreparedUsdx {
        title: file.title,
        artist: file.artist,
        album: file.edition,
        end_ms: file.end_ms,
        audio: file.audio_filename,
        vocals: file.vocals_filename,
        instrumental: file.instrumental_filename,
        video: file.video_filename,
        cover: file.cover_filename,
        transcript,
    })
}

/// Parsed USDX file, reduced to the fields that drive transcript synthesis and
/// sibling-file resolution. Note kinds (golden / freestyle / rap / …) and unread
/// tags are discarded at parse time.
pub(crate) struct UsdxFile {
    pub(crate) title: String,
    pub(crate) artist: String,
    pub(crate) audio_filename: String,
    pub(crate) vocals_filename: Option<String>,
    pub(crate) instrumental_filename: Option<String>,
    pub(crate) video_filename: Option<String>,
    pub(crate) cover_filename: Option<String>,
    pub(crate) language: Option<String>,
    pub(crate) edition: Option<String>,
    pub(crate) end_ms: Option<f64>,
    bpm: f64,
    gap_ms: f64,
    phrases: Vec<Vec<UsdxNote>>,
}

struct UsdxNote {
    /// Absolute beat (relative-mode files have already had the line offset folded in).
    beat: i64,
    length: i64,
    pitch: i32,
    text: String,
}

impl UsdxFile {
    /// `#BPM` counts UltraStar quarter-note beats per minute, and a *note beat* is 1/4
    /// of one of those — so `secs_per_note_beat = 60 / (BPM * 4)`. This matches the
    /// formula used by UltraStar Deluxe, Vocaluxe, and Performous. `#GAP` is a flat
    /// millisecond offset added to every timestamp.
    fn beat_to_seconds(&self, beat: i64) -> f64 {
        self.gap_ms / 1000.0 + (beat as f64) * 60.0 / (self.bpm * 4.0)
    }
}

pub(crate) fn parse_usdx_str(content: &str) -> Result<UsdxFile, String> {
    let mut title: Option<String> = None;
    let mut artist: Option<String> = None;
    let mut audio_filename: Option<String> = None;
    let mut vocals_filename: Option<String> = None;
    let mut instrumental_filename: Option<String> = None;
    let mut video_filename: Option<String> = None;
    let mut cover_filename: Option<String> = None;
    let mut language: Option<String> = None;
    let mut edition: Option<String> = None;
    let mut end_ms: Option<f64> = None;
    let mut bpm: Option<f64> = None;
    let mut gap_ms: f64 = 0.0;
    let mut relative = false;

    let mut phrases: Vec<Vec<UsdxNote>> = Vec::new();
    let mut current: Vec<UsdxNote> = Vec::new();
    let mut line_offset: i64 = 0;
    let mut in_notes = false;

    for raw in content.lines() {
        let line = raw.trim_end_matches('\r');
        let trimmed = line.trim_start();

        if trimmed.is_empty() {
            continue;
        }

        if !in_notes && trimmed.starts_with('#') {
            if let Some((key, value)) = parse_tag(trimmed) {
                match key.to_ascii_uppercase().as_str() {
                    "TITLE" => title = non_empty(value),
                    "ARTIST" => artist = non_empty(value),
                    // `#AUDIO` is the v1.1.0 successor to `#MP3`; prefer it when both are set.
                    "AUDIO" => audio_filename = non_empty(value),
                    "MP3" if audio_filename.is_none() => audio_filename = non_empty(value),
                    "VOCALS" => vocals_filename = non_empty(value),
                    "INSTRUMENTAL" => instrumental_filename = non_empty(value),
                    "VIDEO" => video_filename = non_empty(value),
                    "COVER" => cover_filename = non_empty(value),
                    "LANGUAGE" => {
                        language = value
                            .split(',')
                            .next()
                            .map(|s| s.trim().to_string())
                            .filter(|s| !s.is_empty());
                    }
                    "EDITION" => {
                        edition = value
                            .split(',')
                            .next()
                            .map(|s| s.trim().to_string())
                            .filter(|s| !s.is_empty());
                    }
                    "BPM" => {
                        bpm = value.trim().replace(',', ".").parse::<f64>().ok();
                    }
                    "GAP" => {
                        gap_ms = value.trim().replace(',', ".").parse::<f64>().unwrap_or(0.0);
                    }
                    "END" => {
                        end_ms = value.trim().replace(',', ".").parse::<f64>().ok();
                    }
                    "RELATIVE" => {
                        relative = value.trim().eq_ignore_ascii_case("yes");
                    }
                    _ => {}
                }
            }
            continue;
        }

        in_notes = true;

        let Some(first) = trimmed.chars().next() else {
            continue;
        };

        match first {
            ':' | '*' | 'F' | 'R' | 'G' => {
                if let Some(note) = parse_note(&trimmed[first.len_utf8()..], line_offset, relative)
                {
                    current.push(note);
                }
            }
            '-' => {
                if !current.is_empty() {
                    phrases.push(std::mem::take(&mut current));
                }
                if relative && let Some(delta) = leading_int(&trimmed[1..]) {
                    line_offset = line_offset
                        .checked_add(delta)
                        .ok_or("UltraStar timing overflow")?;
                }
            }
            'E' => break,
            _ => continue,
        }
    }

    if !current.is_empty() {
        phrases.push(current);
    }

    let title = title.ok_or_else(|| "Missing #TITLE tag".to_string())?;
    let artist = artist.ok_or_else(|| "Missing #ARTIST tag".to_string())?;
    let audio_filename = audio_filename.ok_or_else(|| "Missing #AUDIO/#MP3 tag".to_string())?;
    let bpm = bpm
        .filter(|v| v.is_finite() && *v > 0.0)
        .ok_or_else(|| "Missing or invalid #BPM tag".to_string())?;

    Ok(UsdxFile {
        title,
        artist,
        audio_filename,
        vocals_filename,
        instrumental_filename,
        video_filename,
        cover_filename,
        language,
        edition,
        end_ms,
        bpm,
        gap_ms,
        phrases,
    })
}

fn non_empty(value: String) -> Option<String> {
    Some(value).filter(|s| !s.is_empty())
}

fn parse_tag(line: &str) -> Option<(String, String)> {
    let after_hash = line.strip_prefix('#')?;
    let (key, value) = after_hash.split_once(':')?;
    Some((key.trim().to_string(), value.trim().to_string()))
}

fn parse_note(rest: &str, line_offset: i64, relative: bool) -> Option<UsdxNote> {
    let mut s = rest;
    let beat = consume_int(&mut s)?;
    let length = consume_int(&mut s)?;
    let pitch = i32::try_from(consume_int(&mut s)?).ok()?;
    let text = consume_text_remainder(s);
    let beat = if relative {
        line_offset.checked_add(beat)?
    } else {
        beat
    };
    beat.checked_add(length.max(0))?;

    Some(UsdxNote {
        beat,
        length: length.max(0),
        pitch,
        text,
    })
}

fn leading_int(rest: &str) -> Option<i64> {
    let mut s = rest;
    consume_int(&mut s)
}

fn consume_int(s: &mut &str) -> Option<i64> {
    *s = s.trim_start_matches([' ', '\t']);
    let bytes = s.as_bytes();
    if bytes.is_empty() {
        return None;
    }
    let mut i = 0usize;
    if bytes[0] == b'-' || bytes[0] == b'+' {
        i = 1;
    }
    let digits_start = i;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == digits_start {
        return None;
    }
    let n = s[..i].parse::<i64>().ok()?;
    *s = &s[i..];
    Some(n)
}

/// Consume exactly one separator (space or tab) and return the rest verbatim.
/// USDX preserves leading spaces in note text as a "new word starts here" marker.
fn consume_text_remainder(s: &str) -> String {
    if let Some(rest) = s.strip_prefix([' ', '\t']) {
        rest.to_string()
    } else {
        s.to_string()
    }
}

// ─── Encoding ────────────────────────────────────────────────────────

pub(crate) fn decode_text(bytes: &[u8]) -> String {
    let stripped = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        &bytes[3..]
    } else {
        bytes
    };

    if let Ok(s) = std::str::from_utf8(stripped) {
        return s.to_string();
    }

    stripped.iter().map(|&b| cp1252_to_char(b)).collect()
}

fn cp1252_to_char(b: u8) -> char {
    match b {
        0x80 => '\u{20AC}',
        0x82 => '\u{201A}',
        0x83 => '\u{0192}',
        0x84 => '\u{201E}',
        0x85 => '\u{2026}',
        0x86 => '\u{2020}',
        0x87 => '\u{2021}',
        0x88 => '\u{02C6}',
        0x89 => '\u{2030}',
        0x8A => '\u{0160}',
        0x8B => '\u{2039}',
        0x8C => '\u{0152}',
        0x8E => '\u{017D}',
        0x91 => '\u{2018}',
        0x92 => '\u{2019}',
        0x93 => '\u{201C}',
        0x94 => '\u{201D}',
        0x95 => '\u{2022}',
        0x96 => '\u{2013}',
        0x97 => '\u{2014}',
        0x98 => '\u{02DC}',
        0x99 => '\u{2122}',
        0x9A => '\u{0161}',
        0x9B => '\u{203A}',
        0x9C => '\u{0153}',
        0x9E => '\u{017E}',
        0x9F => '\u{0178}',
        _ => b as char,
    }
}

fn round3(v: f64) -> f64 {
    (v * 1000.0).round() / 1000.0
}

/// Produce a transcript JSON shaped exactly like what `transcribe.py` emits, so the
/// existing client + playback pipeline reuses cached files transparently.
pub(crate) fn synthesize_transcript(file: &UsdxFile) -> serde_json::Value {
    use serde_json::json;

    let mut segments: Vec<serde_json::Value> = Vec::new();

    for phrase in &file.phrases {
        if phrase.is_empty() {
            continue;
        }

        let mut words: Vec<serde_json::Value> = Vec::new();
        let mut text_buf = String::new();
        let mut first_start: Option<f64> = None;
        let mut last_end: f64 = 0.0;

        for note in phrase {
            let start = file.beat_to_seconds(note.beat);
            let end = file.beat_to_seconds(note.beat + note.length);
            if first_start.is_none() {
                first_start = Some(start);
            }
            last_end = end;

            let trimmed = note.text.trim();
            if !text_buf.is_empty() && note.text.starts_with(|c: char| c.is_whitespace()) {
                text_buf.push(' ');
            }
            text_buf.push_str(trimmed);

            words.push(json!({
                "word": trimmed,
                "start": round3(start),
                "end": round3(end),
                "pitch": note.pitch,
            }));
        }

        if words.is_empty() {
            continue;
        }

        segments.push(json!({
            "text": text_buf,
            "start": round3(first_start.unwrap_or(0.0)),
            "end": round3(last_end),
            "words": words,
        }));
    }

    let language = file.language.clone().unwrap_or_else(|| "Unknown".into());

    json!({
        "language": language,
        "segments": segments,
        "source": "usdx",
    })
}
