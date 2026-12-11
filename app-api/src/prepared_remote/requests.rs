use super::PreparedRemote;
use crate::{PlaybackCommand, PlaybackControl, sanitize_control};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    sync::{
        Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};
use tokio::sync::oneshot;

#[derive(Clone, Deserialize, Serialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum RemoteAction {
    Play { song_id: String },
    StartQueue,
    Command { command: PlaybackCommand },
    Control { control: PlaybackControl },
}

#[derive(Serialize)]
pub struct RemoteRequest {
    pub id: String,
    pub action: RemoteAction,
}

#[derive(Default)]
pub(super) struct PendingRequests {
    next_id: AtomicU64,
    pending: Mutex<HashMap<String, oneshot::Sender<Result<(), String>>>>,
}

struct PendingGuard<'a> {
    id: String,
    requests: &'a PendingRequests,
}

impl Drop for PendingGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut pending) = self.requests.pending.lock() {
            pending.remove(&self.id);
        }
    }
}

impl PreparedRemote {
    pub async fn request(&self, action: RemoteAction) -> Result<(), String> {
        let snapshot = self.state();
        if !snapshot.available {
            return Err("Open Nightingale on the S1 to use the remote".to_string());
        }
        let action = match action {
            RemoteAction::Play { song_id } => {
                if song_id.len() != 32
                    || !song_id
                        .bytes()
                        .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
                {
                    return Err("Invalid song identifier".to_string());
                }
                RemoteAction::Play { song_id }
            }
            RemoteAction::Control { control } => {
                let playback = snapshot
                    .playback
                    .as_ref()
                    .filter(|playback| playback.progress.active)
                    .ok_or("No song is playing")?;
                RemoteAction::Control {
                    control: sanitize_control(control, &playback.options, &playback.progress)
                        .ok_or("That playback control is unavailable")?,
                }
            }
            RemoteAction::Command { command } => {
                let progress = &snapshot
                    .playback
                    .as_ref()
                    .ok_or("No song is playing")?
                    .progress;
                if !progress.active
                    || (progress.finished
                        && matches!(command, PlaybackCommand::Resume | PlaybackCommand::Pause))
                {
                    return Err("That playback control is unavailable".to_string());
                }
                if matches!(command, PlaybackCommand::Next) && !progress.has_next {
                    return Err("The queue is empty".to_string());
                }
                RemoteAction::Command { command }
            }
            RemoteAction::StartQueue => RemoteAction::StartQueue,
        };
        let id = self
            .requests
            .next_id
            .fetch_add(1, Ordering::Relaxed)
            .to_string();
        let (sender, receiver) = oneshot::channel();
        {
            let mut pending = self
                .requests
                .pending
                .lock()
                .map_err(|_| "Remote controls are unavailable")?;
            if pending.len() >= 16 {
                return Err("Remote controls are busy".to_string());
            }
            pending.insert(id.clone(), sender);
        }
        let guard = PendingGuard {
            id: id.clone(),
            requests: &self.requests,
        };
        let event = if matches!(action, RemoteAction::Play { .. } | RemoteAction::StartQueue) {
            "prepared-remote-library"
        } else {
            "prepared-remote-playback"
        };
        self.runtime.emit(
            event,
            serde_json::to_value(RemoteRequest { id, action })
                .map_err(|_| "Could not send the remote command")?,
        )?;
        let result = tokio::time::timeout(Duration::from_secs(5), receiver)
            .await
            .map_err(|_| "Nightingale did not respond. Check the S1 screen.")?
            .map_err(|_| "Nightingale disconnected")?;
        drop(guard);
        result
    }

    pub fn acknowledge(&self, id: &str, error: Option<String>) -> Result<(), String> {
        let sender = self
            .requests
            .pending
            .lock()
            .map_err(|_| "Remote controls are unavailable")?
            .remove(id);
        if let Some(sender) = sender {
            let result = error.map_or(Ok(()), |_| {
                Err("The S1 could not complete that action".to_string())
            });
            sender
                .send(result)
                .map_err(|_| "The remote request expired")?;
        }
        Ok(())
    }
}
