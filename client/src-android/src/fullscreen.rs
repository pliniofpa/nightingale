#[cfg(target_os = "android")]
use serde::{Deserialize, Serialize};
use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Wry};

#[cfg(target_os = "android")]
struct FullscreenHandle(tauri::plugin::PluginHandle<Wry>);

#[cfg(target_os = "android")]
#[derive(Serialize)]
struct FullscreenArgs {
    enabled: Option<bool>,
}

#[cfg(target_os = "android")]
#[derive(Deserialize)]
struct FullscreenState {
    enabled: bool,
}

pub(crate) fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("prepared-fullscreen")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = _api
                    .register_android_plugin("com.rzru.nightingale.player", "FullscreenPlugin")?;
                _app.manage(FullscreenHandle(handle));
            }
            Ok(())
        })
        .build()
}

#[tauri::command]
pub(crate) async fn prepared_fullscreen(
    app: AppHandle,
    enabled: Option<bool>,
) -> Result<bool, String> {
    #[cfg(target_os = "android")]
    {
        use tauri::Manager;
        tauri::async_runtime::spawn_blocking(move || {
            app.state::<FullscreenHandle>()
                .0
                .run_mobile_plugin::<FullscreenState>("fullscreen", FullscreenArgs { enabled })
                .map(|state| state.enabled)
                .map_err(|_| "Could not change fullscreen mode".to_string())
        })
        .await
        .map_err(|_| "Could not change fullscreen mode".to_string())?
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, enabled);
        Err("Fullscreen is only available on Android".to_string())
    }
}
