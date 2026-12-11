use serde::Deserialize;
use tauri::{AppHandle, Wry, plugin::TauriPlugin};

#[cfg(target_os = "android")]
struct Handle(tauri::plugin::PluginHandle<Wry>);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct NetworkInfo {
    pub address: Option<String>,
    pub inch_css_px: f64,
}

pub(crate) fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("prepared-network")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = _api.register_android_plugin(
                    "com.rzru.nightingale.player",
                    "RemoteNetworkPlugin",
                )?;
                _app.manage(Handle(handle));
            }
            Ok(())
        })
        .build()
}

pub(super) fn info(app: &AppHandle) -> Result<NetworkInfo, String> {
    #[cfg(target_os = "android")]
    {
        use tauri::Manager;
        app.state::<Handle>()
            .0
            .run_mobile_plugin("network", ())
            .map_err(|_| "Could not read the Wi-Fi connection".to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(NetworkInfo {
            address: app_core::remote_link::lan_ip().map(|ip| ip.to_string()),
            inch_css_px: 96.0,
        })
    }
}
