mod http;
mod network;

use app_api::prepared_remote::{PreparedRemote, PreparedRemoteRuntime, RemotePlayback};
use serde::Serialize;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};

pub(crate) use network::plugin;

struct Runtime(AppHandle);
impl PreparedRemoteRuntime for Runtime {
    fn emit(&self, event: &str, payload: serde_json::Value) -> Result<(), String> {
        self.0
            .emit(event, payload)
            .map_err(|_| "Could not notify the player".to_string())
    }
}

pub(crate) fn start(app: &AppHandle, library: app_core::prepared::PreparedLibrary) {
    let remote = PreparedRemote::new(library, Arc::new(Runtime(app.clone())));
    app.manage(remote.clone());
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let server = http::start(app.clone(), remote).await;
        app.manage(server);
        if app.emit("prepared-remote-ready", ()).is_err() {
            app.state::<PreparedRemote>().set_host(false, String::new());
        }
    });
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RemoteInfo {
    url: Option<String>,
    qr_svg: Option<String>,
    inch_css_px: f64,
    connected: bool,
    available: bool,
}

#[tauri::command]
pub(crate) async fn prepared_remote_info(app: AppHandle) -> Result<RemoteInfo, String> {
    crate::import::worker(move || {
        let network = network::info(&app)?;
        let server = app.try_state::<http::Server>();
        let address = network
            .address
            .filter(|address| address.parse::<std::net::Ipv4Addr>().is_ok());
        let url = server
            .as_ref()
            .and_then(|server| server.url(address.as_deref()));
        let qr_svg = url
            .as_deref()
            .map(app_core::remote_link::qr_svg)
            .transpose()?;
        Ok(RemoteInfo {
            available: server.as_ref().is_some_and(|server| server.available()),
            url,
            qr_svg,
            inch_css_px: network.inch_css_px.clamp(96.0, 240.0),
            connected: app.state::<PreparedRemote>().clients_connected(),
        })
    })
    .await
}

#[tauri::command]
pub(crate) fn set_prepared_remote_host(
    app: AppHandle,
    available: bool,
    language: String,
) -> Result<(), String> {
    if language.len() > 16 {
        return Err("Invalid interface language".to_string());
    }
    app.state::<PreparedRemote>().set_host(available, language);
    Ok(())
}

#[tauri::command]
pub(crate) fn publish_prepared_playback(app: AppHandle, playback: Option<RemotePlayback>) {
    app.state::<PreparedRemote>().publish(playback);
}

#[tauri::command]
pub(crate) fn acknowledge_prepared_remote(
    app: AppHandle,
    id: String,
    error: Option<String>,
) -> Result<(), String> {
    app.state::<PreparedRemote>().acknowledge(&id, error)
}

#[tauri::command]
pub(crate) async fn get_prepared_song(
    app: AppHandle,
    id: String,
) -> Result<app_core::prepared::PreparedSong, String> {
    crate::import::worker(move || app.state::<PreparedRemote>().song(&id)).await
}
