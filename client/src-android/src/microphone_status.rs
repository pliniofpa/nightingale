use serde::{Deserialize, Serialize};
use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Wry};

#[cfg(target_os = "android")]
struct MicrophoneStatusHandle(tauri::plugin::PluginHandle<Wry>);

#[derive(Deserialize, Serialize)]
pub(crate) struct MicrophoneStatus {
    shell_s1: bool,
    external_inputs: bool,
    provider_available: bool,
    mic1: i8,
    mic2: i8,
}

pub(crate) fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("microphone-status")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = _api.register_android_plugin(
                    "com.rzru.nightingale.player",
                    "MicrophoneStatusPlugin",
                )?;
                _app.manage(MicrophoneStatusHandle(handle));
            }
            Ok(())
        })
        .build()
}

#[tauri::command]
pub(crate) async fn prepared_microphone_status(app: AppHandle) -> Result<MicrophoneStatus, String> {
    #[cfg(target_os = "android")]
    {
        use tauri::Manager;
        tauri::async_runtime::spawn_blocking(move || {
            app.state::<MicrophoneStatusHandle>()
                .0
                .run_mobile_plugin("status", ())
                .map_err(|_| "Could not read microphone connection status".to_string())
        })
        .await
        .map_err(|_| "Could not read microphone connection status".to_string())?
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(MicrophoneStatus {
            shell_s1: false,
            external_inputs: false,
            provider_available: false,
            mic1: -1,
            mic2: -1,
        })
    }
}
