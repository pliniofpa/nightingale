//! LAN queue control: the token phones present and the QR code the host shows.
//!
//! This is transport state, not a user preference, so it lives in its own file
//! next to `config.json` instead of `AppConfig`. The token is stable across
//! restarts on purpose — a QR the host printed earlier keeps working.

use crate::remote_link::{lan_ip, qr_svg};
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

/// Port the phone surface listens on. Fixed so a previously printed QR keeps
/// resolving after a restart.
pub const REMOTE_PORT: u16 = 64449;

const TOKEN_BYTES: usize = 16;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteControl {
    #[serde(default)]
    pub token: String,
}

impl Default for RemoteControl {
    fn default() -> Self {
        Self { token: new_token() }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteInfo {
    /// `None` when no LAN address could be detected; the UI then reports that
    /// instead of showing a code that would not resolve.
    pub url: Option<String>,
    pub qr_svg: Option<String>,
}

impl RemoteControl {
    pub fn load() -> Self {
        let stored = std::fs::read_to_string(path())
            .ok()
            .and_then(|raw| serde_json::from_str::<Self>(&raw).ok());

        match stored {
            Some(control) if !control.token.is_empty() => control,
            // Missing, unreadable, or blank: mint one and write it down, so the
            // QR a phone scanned keeps working after the next launch.
            _ => {
                let control = Self::default();
                control.save();
                control
            }
        }
    }

    pub fn save(&self) {
        let path = path();
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }

        let Ok(json) = serde_json::to_string_pretty(self) else {
            tracing::warn!("failed serialising remote control state");
            return;
        };

        // Write then rename: a crash mid-write must not truncate the token,
        // which would invalidate every QR code already printed.
        let temporary = path.with_extension("json.part");
        let result =
            std::fs::write(&temporary, json).and_then(|()| std::fs::rename(&temporary, &path));
        if let Err(error) = result {
            tracing::warn!("failed writing remote control state: {error}");
            let _ = std::fs::remove_file(&temporary);
        }
    }

    pub fn url(&self) -> Option<String> {
        lan_base(REMOTE_PORT).map(|base| self.url_with_base(&base))
    }

    pub fn url_with_base(&self, base: &str) -> String {
        format!("{base}/q?t={}", self.token)
    }

    pub fn info(&self) -> RemoteInfo {
        self.info_with_url(self.url())
    }

    /// Builds the payload around a caller-supplied base URL. The self-hosted
    /// server knows the real scheme and host from the request, which the LAN
    /// address guess cannot see (reverse proxies, custom ports).
    pub fn info_with_url(&self, url: Option<String>) -> RemoteInfo {
        RemoteInfo {
            qr_svg: url.as_deref().and_then(|url| qr_svg(url).ok()),
            url,
        }
    }
}

fn path() -> PathBuf {
    crate::cache::default_nightingale_dir().join("remote-control.json")
}

fn new_token() -> String {
    rand::random::<[u8; TOKEN_BYTES]>()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// `http://<lan-ip>:<port>` for the queue page, or `None` when the machine has
/// no LAN address. Plain IP on purpose: mDNS names are unreliable on phones.
pub fn lan_base(port: u16) -> Option<String> {
    lan_ip().map(|ip| format!("http://{ip}:{port}"))
}
