use crate::song_queue::{SongQueue, SongQueueEntry};
use crate::{Song, SongsStore};

pub type PlaybackQueueEntry = SongQueueEntry<Song>;

#[derive(Debug, Default)]
pub struct PlaybackQueue {
    queue: SongQueue<Song>,
}

impl PlaybackQueue {
    pub fn entries(&self) -> Result<Vec<PlaybackQueueEntry>, String> {
        self.queue.entries()
    }

    pub fn add(
        &self,
        file_hash: &str,
        source_id: Option<&str>,
        tempo: f64,
        key_offset: i32,
        add_to_front: bool,
    ) -> Result<Vec<PlaybackQueueEntry>, String> {
        let song = SongsStore::load_by_hash(file_hash, source_id)
            .ok_or_else(|| "song not found".to_string())?;
        if !song.is_analyzed {
            return Err("song must be analyzed before it can be queued".to_string());
        }
        self.queue.add(song, tempo, key_offset, add_to_front)
    }

    pub fn move_entry(
        &self,
        id: &str,
        target_index: usize,
    ) -> Result<Vec<PlaybackQueueEntry>, String> {
        self.queue.move_entry(id, target_index)
    }

    pub fn remove(&self, id: &str) -> Result<Vec<PlaybackQueueEntry>, String> {
        self.queue.remove(id)
    }

    pub fn clear(&self) -> Result<Vec<PlaybackQueueEntry>, String> {
        self.queue.clear()
    }
}
