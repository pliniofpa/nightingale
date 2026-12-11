mod requests;

use app_core::prepared::{PreparedLibrary, PreparedSong, PreparedSongSummary};
use app_core::song_queue::{SongQueue, SongQueueEntry};
use serde::{Deserialize, Serialize};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicUsize, Ordering},
};
use tokio::sync::watch;

use crate::{PlaybackOptions, PlaybackProgress};
pub use requests::{RemoteAction, RemoteRequest};

pub type PreparedQueue = SongQueue<PreparedSongSummary>;
pub type PreparedQueueEntry = SongQueueEntry<PreparedSongSummary>;
pub type StartedQueueEntry = SongQueueEntry<PreparedSong>;

pub trait PreparedRemoteRuntime: Send + Sync + 'static {
    fn emit(&self, event: &str, payload: serde_json::Value) -> Result<(), String>;
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemotePlayback {
    pub song_id: String,
    pub title: String,
    pub artist: String,
    pub progress: PlaybackProgress,
    pub options: PlaybackOptions,
}

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteSnapshot {
    pub available: bool,
    pub language: String,
    pub playback: Option<RemotePlayback>,
    pub queue_revision: u64,
    pub library_revision: u64,
}

#[derive(Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum QueueEdit {
    Add { song_id: String, front: bool },
    Move { id: String, target_index: usize },
    Remove { id: String },
    Clear,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueSummary {
    pub id: String,
    pub index: usize,
    pub song: PreparedSongSummary,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page<T> {
    pub items: Vec<T>,
    pub total: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub queue_length: Option<usize>,
}

#[derive(Clone)]
pub struct PreparedRemote {
    library: PreparedLibrary,
    queue: Arc<PreparedQueue>,
    runtime: Arc<dyn PreparedRemoteRuntime>,
    snapshot: watch::Sender<RemoteSnapshot>,
    catalog: Arc<Mutex<Option<Vec<PreparedSongSummary>>>>,
    clients: Arc<AtomicUsize>,
    requests: Arc<requests::PendingRequests>,
}

impl PreparedRemote {
    pub fn new(library: PreparedLibrary, runtime: Arc<dyn PreparedRemoteRuntime>) -> Self {
        Self {
            library,
            queue: Arc::new(PreparedQueue::default()),
            runtime,
            snapshot: watch::channel(RemoteSnapshot::default()).0,
            catalog: Arc::new(Mutex::new(None)),
            clients: Arc::new(AtomicUsize::new(0)),
            requests: Arc::new(requests::PendingRequests::default()),
        }
    }

    pub fn entries(&self) -> Result<Vec<PreparedQueueEntry>, String> {
        self.queue.entries()
    }

    pub fn edit(&self, edit: QueueEdit) -> Result<Vec<PreparedQueueEntry>, String> {
        let result = match edit {
            QueueEdit::Add { song_id, front } => self.queue.add(
                PreparedSongSummary::from(&self.song(&song_id)?),
                1.0,
                0,
                front,
            ),
            QueueEdit::Move { id, target_index } => self.queue.move_entry(&id, target_index),
            QueueEdit::Remove { id } => self.queue.remove(&id),
            QueueEdit::Clear => self.queue.clear(),
        }?;
        self.queue_changed()?;
        Ok(result)
    }

    pub fn song(&self, id: &str) -> Result<PreparedSong, String> {
        self.library
            .song(id)
            .map_err(|_| "The imported song is no longer available".to_string())
    }

    pub fn take(&self, id: &str) -> Result<StartedQueueEntry, String> {
        let entry = self
            .entries()?
            .into_iter()
            .find(|entry| entry.id == id)
            .ok_or("Queue entry not found")?;
        let song = self.song(&entry.song.id)?;
        let entry = self.queue.take(id)?;
        self.queue_changed()?;
        Ok(SongQueueEntry {
            id: entry.id,
            song,
            tempo: entry.tempo,
            key_offset: entry.key_offset,
        })
    }

    fn queue_changed(&self) -> Result<(), String> {
        self.snapshot
            .send_modify(|state| state.queue_revision = state.queue_revision.wrapping_add(1));
        self.runtime
            .emit("prepared-queue-changed", serde_json::Value::Null)
    }

    pub fn library_changed(&self) -> Result<(), String> {
        *self
            .catalog
            .lock()
            .map_err(|_| "Library index is unavailable")? = None;
        self.snapshot
            .send_modify(|state| state.library_revision = state.library_revision.wrapping_add(1));
        self.runtime
            .emit("prepared-library-changed", serde_json::Value::Null)
    }

    pub fn library_page(
        &self,
        search: &str,
        offset: usize,
    ) -> Result<Page<PreparedSongSummary>, String> {
        validate_search(search, offset)?;
        let mut cache = self
            .catalog
            .lock()
            .map_err(|_| "Library index is unavailable")?;
        if cache.is_none() {
            let songs = self
                .library
                .list()
                .map_err(|_| "Could not read the imported library")?;
            *cache = Some(songs.iter().map(PreparedSongSummary::from).collect());
        }
        let matches: Vec<_> = cache
            .as_ref()
            .into_iter()
            .flatten()
            .filter(|song| song.matches_search(search))
            .collect();
        Ok(Page {
            queue_length: None,
            total: matches.len(),
            items: matches.into_iter().skip(offset).take(50).cloned().collect(),
        })
    }

    pub fn queue_page(&self, search: &str, offset: usize) -> Result<Page<QueueSummary>, String> {
        validate_search(search, offset)?;
        let entries = self.entries()?;
        let queue_length = entries.len();
        let matches: Vec<_> = entries
            .into_iter()
            .enumerate()
            .filter(|(_, entry)| entry.song.matches_search(search))
            .collect();
        Ok(Page {
            queue_length: Some(queue_length),
            total: matches.len(),
            items: matches
                .into_iter()
                .skip(offset)
                .take(50)
                .map(|(index, entry)| QueueSummary {
                    id: entry.id,
                    index,
                    song: entry.song,
                })
                .collect(),
        })
    }

    pub fn state(&self) -> RemoteSnapshot {
        self.snapshot.borrow().clone()
    }

    pub fn set_host(&self, available: bool, language: String) {
        self.snapshot.send_modify(|state| {
            state.available = available;
            state.language = language;
        });
    }

    pub fn publish(&self, playback: Option<RemotePlayback>) {
        self.snapshot.send_modify(|state| state.playback = playback);
    }

    pub fn clients_connected(&self) -> bool {
        self.clients.load(Ordering::Relaxed) > 0
    }

    pub fn subscribe(&self) -> Result<RemoteSubscription, String> {
        self.clients
            .fetch_update(Ordering::Relaxed, Ordering::Relaxed, |count| {
                (count < 8).then_some(count + 1)
            })
            .map_err(|_| "Too many connected phones")?;
        if let Err(error) = self
            .runtime
            .emit("prepared-remote-clients", serde_json::json!(true))
        {
            self.clients.fetch_sub(1, Ordering::Relaxed);
            return Err(error);
        }
        Ok(RemoteSubscription {
            receiver: self.snapshot.subscribe(),
            remote: self.clone(),
        })
    }
}

pub struct RemoteSubscription {
    receiver: watch::Receiver<RemoteSnapshot>,
    remote: PreparedRemote,
}

impl RemoteSubscription {
    pub async fn changed(&mut self) -> Option<RemoteSnapshot> {
        self.receiver.changed().await.ok()?;
        Some(self.receiver.borrow_and_update().clone())
    }
}

impl Drop for RemoteSubscription {
    fn drop(&mut self) {
        if self.remote.clients.fetch_sub(1, Ordering::Relaxed) == 1
            && self
                .remote
                .runtime
                .emit("prepared-remote-clients", serde_json::json!(false))
                .is_err()
        {
            self.remote.set_host(false, self.remote.state().language);
        }
    }
}

fn validate_search(search: &str, offset: usize) -> Result<(), String> {
    if search.len() > 4096 || offset > 10000 {
        return Err("Invalid search".to_string());
    }
    Ok(())
}
