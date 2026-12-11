use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};

use app_api::prepared_remote::PreparedRemote;
use app_core::prepared::{
    MAX_IMPORT_BYTES, MAX_IMPORT_FILES, PreparedLibrary, PreparedSong, validate_import_name,
};
use serde::Deserialize;
use tauri::{AppHandle, Manager};

#[derive(Deserialize)]
pub(crate) struct ImportFile {
    name: String,
    size: u64,
}

pub(crate) struct Session {
    id: String,
    files: Vec<ImportFile>,
    written: Vec<u64>,
}

#[derive(Default)]
pub(crate) struct ImportState {
    pub(crate) session: Mutex<Option<Session>>,
    sequence: AtomicU64,
}

fn library(app: &AppHandle) -> PreparedLibrary {
    app.state::<PreparedLibrary>().inner().clone()
}

pub(crate) async fn worker<T: Send + 'static>(
    task: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|_| "The library operation could not finish".to_string())?
}

fn decode_chunk(body: &tauri::ipc::InvokeBody) -> Result<Vec<u8>, String> {
    match body {
        tauri::ipc::InvokeBody::Raw(bytes) if !bytes.is_empty() && bytes.len() <= 256 * 1024 => {
            Ok(bytes.clone())
        }
        tauri::ipc::InvokeBody::Json(value) => {
            let values = value
                .as_array()
                .filter(|values| !values.is_empty() && values.len() <= 256 * 1024)
                .ok_or("Invalid import chunk size")?;
            values
                .iter()
                .map(|value| value.as_u64().and_then(|byte| u8::try_from(byte).ok()))
                .collect::<Option<Vec<_>>>()
                .ok_or_else(|| "Invalid import chunk bytes".into())
        }
        _ => Err("Invalid import chunk size".into()),
    }
}

#[tauri::command]
pub(crate) async fn list_prepared_songs(app: AppHandle) -> Result<Vec<PreparedSong>, String> {
    worker(move || {
        library(&app)
            .list()
            .map_err(|_| "Could not read the imported library".into())
    })
    .await
}

#[tauri::command]
pub(crate) async fn begin_prepared_import(
    app: AppHandle,
    files: Vec<ImportFile>,
) -> Result<String, String> {
    worker(move || {
        if files.is_empty() || files.len() > MAX_IMPORT_FILES {
            return Err("Select one prepared song and up to 64 associated files".into());
        }
        let mut names = HashSet::new();
        let mut total = 0_u64;
        for file in &files {
            validate_import_name(&file.name)?;
            total = total.checked_add(file.size).ok_or("Import is too large")?;
            if file.size == 0 || total > MAX_IMPORT_BYTES || !names.insert(file.name.to_lowercase())
            {
                return Err("Import requires unique, nonempty files totaling at most 1 GiB".into());
            }
        }
        let state = app.state::<ImportState>();
        let mut session = state.session.lock().map_err(|_| "Import is unavailable")?;
        if session.is_some() {
            return Err("Another import is already in progress".into());
        }
        let staging = library(&app).staging_path();
        fs::create_dir(&staging).map_err(|_| "Could not create import storage")?;
        let id = state.sequence.fetch_add(1, Ordering::Relaxed).to_string();
        *session = Some(Session {
            id: id.clone(),
            written: vec![0; files.len()],
            files,
        });
        Ok(id)
    })
    .await
}

#[tauri::command]
pub(crate) async fn append_prepared_file(
    app: AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let id = request
        .headers()
        .get("x-import-id")
        .and_then(|h| h.to_str().ok())
        .ok_or("Missing import identifier")?
        .to_string();
    let index = request
        .headers()
        .get("x-file-index")
        .and_then(|h| h.to_str().ok())
        .and_then(|s| s.parse::<usize>().ok())
        .ok_or("Missing import file index")?;
    let bytes = decode_chunk(request.body())?;
    worker(move || {
        let state = app.state::<ImportState>();
        let mut locked = state.session.lock().map_err(|_| "Import is unavailable")?;
        let session = locked
            .as_mut()
            .filter(|session| session.id == id)
            .ok_or("Import has ended")?;
        let file = session
            .files
            .get(index)
            .ok_or("Invalid import file index")?;
        let next = session.written[index] + bytes.len() as u64;
        if next > file.size {
            return Err("Import exceeds the declared file size".into());
        }
        OpenOptions::new()
            .create(true)
            .append(true)
            .open(library(&app).staging_path().join(&file.name))
            .and_then(|mut output| output.write_all(&bytes))
            .map_err(|_| "Could not save the imported file. Check available storage.")?;
        session.written[index] = next;
        Ok(())
    })
    .await
}

#[tauri::command]
pub(crate) async fn finish_prepared_import(
    app: AppHandle,
    id: String,
) -> Result<PreparedSong, String> {
    worker(move || {
        let state = app.state::<ImportState>();
        let mut locked = state.session.lock().map_err(|_| "Import is unavailable")?;
        let session = locked
            .as_ref()
            .filter(|session| session.id == id)
            .ok_or("Import has ended")?;
        if session
            .files
            .iter()
            .zip(&session.written)
            .any(|(file, written)| file.size != *written)
        {
            return Err("The import is incomplete. Select the files again.".into());
        }
        let names: Vec<_> = session.files.iter().map(|file| file.name.clone()).collect();
        let result = library(&app)
            .finish_import(&names)
            .map_err(|error| match error {
                app_core::NightingaleError::Other(message) => message,
                _ => "Could not import this song. Check its files and available storage.".into(),
            });
        if result.is_ok() {
            *locked = None;
            app.state::<PreparedRemote>().library_changed()?;
        }
        result
    })
    .await
}

#[tauri::command]
pub(crate) async fn cancel_prepared_import(app: AppHandle, id: String) -> Result<(), String> {
    worker(move || {
        let state = app.state::<ImportState>();
        let mut locked = state.session.lock().map_err(|_| "Import is unavailable")?;
        if locked.as_ref().is_some_and(|session| session.id == id) {
            fs::remove_dir_all(library(&app).staging_path())
                .map_err(|_| "Could not clean up the interrupted import")?;
            *locked = None;
        }
        Ok(())
    })
    .await
}

#[tauri::command]
pub(crate) async fn remove_prepared_song(app: AppHandle, id: String) -> Result<(), String> {
    worker(move || {
        library(&app)
            .remove(&id)
            .map_err(|_| "Could not remove the imported song".to_string())?;
        app.state::<PreparedRemote>().library_changed()
    })
    .await
}

#[tauri::command]
pub(crate) async fn query_prepared_songs(
    app: AppHandle,
    query: app_core::prepared::PreparedQuery,
) -> Result<Vec<PreparedSong>, String> {
    worker(move || {
        library(&app)
            .query(&query)
            .map_err(|_| "Could not search the imported library".into())
    })
    .await
}
