use std::cmp::Ordering;

use serde::Deserialize;

use crate::{NightingaleError, SongSort, SongSortColumn, SortDirection, search::matches_fields};

use super::{PreparedLibrary, PreparedSong};

#[derive(Default, Deserialize)]
pub struct PreparedQuery {
    #[serde(default)]
    pub search: String,
    #[serde(default)]
    pub sort: Vec<SongSort>,
}

fn compare(left: &PreparedSong, right: &PreparedSong, column: SongSortColumn) -> Ordering {
    match column {
        SongSortColumn::Title => left
            .title
            .to_ascii_lowercase()
            .cmp(&right.title.to_ascii_lowercase()),
        SongSortColumn::Artist => left
            .artist
            .to_ascii_lowercase()
            .cmp(&right.artist.to_ascii_lowercase()),
        SongSortColumn::Album => left
            .album
            .to_ascii_lowercase()
            .cmp(&right.album.to_ascii_lowercase()),
        SongSortColumn::Duration => left
            .duration_secs
            .trunc()
            .total_cmp(&right.duration_secs.trunc()),
        SongSortColumn::Source | SongSortColumn::Status => Ordering::Equal,
    }
}

impl PreparedLibrary {
    pub fn query(&self, params: &PreparedQuery) -> Result<Vec<PreparedSong>, NightingaleError> {
        if params.search.len() > 4096 || params.sort.len() > 6 {
            return Err("Invalid library query".into());
        }
        let mut songs: Vec<_> = self
            .list()?
            .into_iter()
            .filter(|song| song.matches_search(&params.search))
            .collect();
        songs.sort_by(|left, right| {
            params
                .sort
                .iter()
                .map(|sort| {
                    let result = compare(left, right, sort.column);
                    match sort.direction {
                        SortDirection::Ascending => result,
                        SortDirection::Descending => result.reverse(),
                    }
                })
                .find(|result| *result != Ordering::Equal)
                .unwrap_or_else(|| {
                    compare(left, right, SongSortColumn::Artist)
                        .then_with(|| compare(left, right, SongSortColumn::Title))
                        .then_with(|| left.id.cmp(&right.id))
                })
        });
        Ok(songs)
    }
}

impl PreparedSong {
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
