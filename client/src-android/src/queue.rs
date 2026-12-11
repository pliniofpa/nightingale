use app_api::prepared_remote::{PreparedQueueEntry, PreparedRemote, QueueEdit, StartedQueueEntry};
use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::import::worker;

type Entry = PreparedQueueEntry;

#[derive(Serialize)]
pub(crate) struct StartedEntry {
    entry: StartedQueueEntry,
    entries: Vec<Entry>,
}

#[tauri::command]
pub(crate) async fn load_prepared_queue(
    app: AppHandle,
    search: Option<String>,
) -> Result<Vec<Entry>, String> {
    worker(move || {
        let search = search.unwrap_or_default();
        if search.len() > 4096 {
            return Err("Invalid queue search".to_string());
        }
        Ok(app
            .state::<PreparedRemote>()
            .entries()?
            .into_iter()
            .filter(|entry| entry.song.matches_search(&search))
            .collect())
    })
    .await
}

#[tauri::command]
pub(crate) async fn add_prepared_queue_entry(
    app: AppHandle,
    song_id: String,
    add_to_front: bool,
) -> Result<Vec<Entry>, String> {
    worker(move || {
        app.state::<PreparedRemote>().edit(QueueEdit::Add {
            song_id,
            front: add_to_front,
        })
    })
    .await
}

#[tauri::command]
pub(crate) async fn move_prepared_queue_entry(
    app: AppHandle,
    id: String,
    target_index: usize,
) -> Result<Vec<Entry>, String> {
    worker(move || {
        app.state::<PreparedRemote>()
            .edit(QueueEdit::Move { id, target_index })
    })
    .await
}

#[tauri::command]
pub(crate) async fn remove_prepared_queue_entry(
    app: AppHandle,
    id: String,
) -> Result<Vec<Entry>, String> {
    worker(move || app.state::<PreparedRemote>().edit(QueueEdit::Remove { id })).await
}

#[tauri::command]
pub(crate) async fn clear_prepared_queue(app: AppHandle) -> Result<Vec<Entry>, String> {
    worker(move || app.state::<PreparedRemote>().edit(QueueEdit::Clear)).await
}

#[tauri::command]
pub(crate) async fn take_prepared_queue_entry(
    app: AppHandle,
    id: String,
) -> Result<StartedEntry, String> {
    worker(move || {
        let remote = app.state::<PreparedRemote>();
        let entry = remote.take(&id)?;
        Ok(StartedEntry {
            entry,
            entries: remote.entries()?,
        })
    })
    .await
}
