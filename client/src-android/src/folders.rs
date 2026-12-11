use serde::Serialize;
use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Wry};

#[derive(Default, Serialize)]
pub(crate) struct ImportReport {
    imported: usize,
    failed: Vec<String>,
}

pub(crate) fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("prepared-folders")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = _api.register_android_plugin(
                    "com.rzru.nightingale.player",
                    "PreparedFoldersPlugin",
                )?;
                _app.manage(handle);
            }
            Ok(())
        })
        .build()
}

#[cfg(target_os = "android")]
mod android {
    use std::path::PathBuf;

    use app_core::prepared::{PreparedLibrary, required_import_files};
    use serde::{Deserialize, Serialize};
    use tauri::plugin::PluginHandle;
    use tauri::{AppHandle, Emitter, Manager, Wry};

    use super::ImportReport;
    use crate::import::ImportState;

    #[derive(Deserialize)]
    struct FolderSong {
        index: usize,
        name: String,
        folder: String,
    }

    #[derive(Deserialize)]
    struct Selection {
        songs: Vec<FolderSong>,
    }

    #[derive(Deserialize)]
    struct Staged {
        directory: PathBuf,
    }

    #[derive(Serialize)]
    struct StageArgs<'a> {
        index: usize,
        names: &'a [String],
    }

    #[derive(Clone, Serialize)]
    struct Progress {
        completed: usize,
        total: usize,
    }

    fn import_song(
        app: &AppHandle,
        plugin: &PluginHandle<Wry>,
        song: &FolderSong,
    ) -> Result<(), String> {
        let staged: Staged = plugin
            .run_mobile_plugin(
                "stageDescriptor",
                StageArgs {
                    index: song.index,
                    names: &[],
                },
            )
            .map_err(|_| "Could not copy the selected song")?;
        let expected = app
            .path()
            .app_cache_dir()
            .map_err(|_| "Import storage unavailable")?
            .join("prepared-folder");
        if staged.directory != expected {
            return Err("Invalid import storage".into());
        }
        let names = required_import_files(&staged.directory, &song.name)
            .map_err(|_| "Invalid song descriptor")?;
        plugin
            .run_mobile_plugin::<()>(
                "stageMedia",
                StageArgs {
                    index: song.index,
                    names: &names,
                },
            )
            .map_err(|_| "Could not copy the song media")?;
        app.state::<PreparedLibrary>()
            .import_from(&staged.directory, &song.name, &song.folder)
            .map_err(|_| "Invalid song package or insufficient storage")?;
        Ok(())
    }

    pub(super) fn run(app: &AppHandle) -> Result<ImportReport, String> {
        let state = app.state::<ImportState>();
        let session = state
            .session
            .try_lock()
            .map_err(|_| "Another import is already in progress")?;
        if session.is_some() {
            return Err("Another import is already in progress".into());
        }
        let plugin = app.state::<PluginHandle<Wry>>();
        let selection: Selection = plugin
            .run_mobile_plugin("pickFolder", ())
            .map_err(|_| "Could not read the selected folder. Check access and the folder size.")?;
        let mut report = ImportReport::default();
        let mut progress_error = false;
        for (index, song) in selection.songs.iter().enumerate() {
            if import_song(app, &plugin, song).is_ok() {
                report.imported += 1;
            } else {
                report.failed.push(format!("{}/{}", song.folder, song.name));
            }
            if app
                .emit(
                    "prepared-import-progress",
                    Progress {
                        completed: index + 1,
                        total: selection.songs.len(),
                    },
                )
                .is_err()
            {
                progress_error = true;
                break;
            }
        }
        plugin
            .run_mobile_plugin::<()>("clear", ())
            .map_err(|_| "Could not clean up the folder import. Restart before importing again.")?;
        if progress_error {
            return Err("Import interrupted. Reopen the library to see the imported songs.".into());
        }
        Ok(report)
    }
}

#[tauri::command]
pub(crate) async fn import_prepared_folder(app: AppHandle) -> Result<ImportReport, String> {
    #[cfg(target_os = "android")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            use tauri::Manager;
            let result = android::run(&app);
            app.state::<app_api::prepared_remote::PreparedRemote>()
                .library_changed()?;
            result
        })
        .await
        .map_err(|_| "The folder import could not finish".to_string())?
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err("Folder import is available on Android".into())
    }
}
