use serde::Serialize;

use super::PreparedSong;
use crate::search::matches_fields;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreparedSongSummary {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub genre: Option<String>,
    pub duration_secs: f64,
    pub language: String,
    pub video_available: bool,
    pub guide_available: bool,
    #[serde(skip)]
    source_name: String,
    #[serde(skip)]
    folder: String,
}

impl PreparedSongSummary {
    pub fn matches_search(&self, search: &str) -> bool {
        matches_fields(
            search,
            [
                &self.title,
                &self.artist,
                &self.album,
                &self.source_name,
                &self.folder,
            ],
        )
    }
}

impl From<&PreparedSong> for PreparedSongSummary {
    fn from(song: &PreparedSong) -> Self {
        Self {
            id: song.id.clone(),
            title: song.title.clone(),
            artist: song.artist.clone(),
            album: song.album.clone(),
            genre: song.genre.clone(),
            duration_secs: song.duration_secs,
            language: song
                .transcript
                .get("language")
                .and_then(serde_json::Value::as_str)
                .unwrap_or_default()
                .to_string(),
            video_available: song.video_available,
            guide_available: song.guide_available,
            source_name: song.source_name.clone(),
            folder: song.folder.clone(),
        }
    }
}
