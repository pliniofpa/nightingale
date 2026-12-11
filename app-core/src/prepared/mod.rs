mod import;
mod library;
mod media;
mod query;
mod summary;
mod validation;

use serde::{Deserialize, Serialize};

pub use import::required_import_files;
pub use import::{MAX_IMPORT_BYTES, MAX_IMPORT_FILES, validate_import_name};
pub use library::PreparedLibrary;
pub use media::MediaResponse;
pub use query::PreparedQuery;
pub use summary::PreparedSongSummary;

#[derive(Clone, Serialize, Deserialize)]
pub struct PreparedSong {
    pub id: String,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default)]
    pub genre: Option<String>,
    #[serde(default)]
    pub duration_secs: f64,
    #[serde(default)]
    pub source_name: String,
    #[serde(default)]
    pub folder: String,
    pub transcript: serde_json::Value,
    pub guide_available: bool,
    pub video_available: bool,
    pub cover_available: bool,
}

#[derive(Serialize, Deserialize)]
struct Media {
    file: String,
    offset: u64,
    length: u64,
    mime: String,
}

#[derive(Serialize, Deserialize)]
struct Record {
    song: PreparedSong,
    audio: Media,
    vocals: Option<Media>,
    video: Option<Media>,
    cover: Option<Media>,
}
