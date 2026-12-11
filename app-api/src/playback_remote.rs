use serde::{Deserialize, Serialize};

fn full_volume() -> f32 {
    1.0
}

fn available() -> bool {
    true
}

/// What a remote client needs to know to mirror the host's playback actions.
/// The playback surface publishes it; other clients (the phone) read it. It
/// lives in the transport-neutral command state so desktop and web agree.
#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackStatus {
    pub active: bool,
    pub paused: bool,
    /// The end-of-song result screen is up.
    pub finished: bool,
    /// The queue has another entry to start.
    pub has_next: bool,
    /// Playback owns a separate window, which changes the exit wording.
    pub session_playback: bool,
}

/// Microphone the host offers to remote clients. Device IDs only mean
/// something on the host, so the phone picks from this published list.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteMicrophone {
    pub device_id: String,
    pub label: String,
}

/// What the playback surface publishes continuously so a remote can mirror the
/// host's transport without owning a second clock. The host interpolates its
/// own timeline; remotes only read what it last published.
#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackProgress {
    pub active: bool,
    /// The audio engine is advancing, so a remote may interpolate between updates.
    pub playing: bool,
    pub paused: bool,
    pub finished: bool,
    pub has_next: bool,
    pub session_playback: bool,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub skip_intro: bool,
    pub skip_outro: bool,
    /// Absolute targets so remotes never guess a lyric boundary themselves.
    pub previous_line_ms: Option<u64>,
    pub next_line_ms: Option<u64>,
}

/// A labelled choice the host offers to remotes. Keys stay opaque to the
/// transport; the host is the only side that knows what they resolve to.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteOption {
    pub key: String,
    pub label: String,
}

/// Playback settings the host offers to remotes. Published on change only: it
/// carries option lists, so it must not ride the progress tick.
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackOptions {
    #[serde(default = "full_volume")]
    pub master_volume: f32,
    pub guide_volume: f32,
    pub guide_available: bool,
    /// Several singers own their own microphones, so remotes hide per-singer controls.
    pub multiplayer: bool,
    pub mic_enabled: bool,
    pub mic_monitor_enabled: bool,
    #[serde(default = "available")]
    pub mic_monitor_available: bool,
    pub selected_mic_id: Option<String>,
    pub microphones: Vec<RemoteMicrophone>,
    pub themes: Vec<RemoteOption>,
    pub theme_key: String,
    pub flavors: Vec<RemoteOption>,
    pub flavor_key: String,
    pub flavor_available: bool,
}

/// Fine-grained transport and settings actions a remote can request. Values are
/// checked against the published snapshot before the playback surface sees them.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(
    tag = "type",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum PlaybackControl {
    Seek { position_ms: u64 },
    SkipIntro,
    SkipOutro,
    SetGuideVolume { volume: f32 },
    SetMasterVolume { volume: f32 },
    ToggleMic,
    SelectMic { device_id: String },
    ToggleMonitoring,
    SelectTheme { key: String },
    SelectFlavor { key: String },
}

/// Actions a remote can ask the playback surface to perform.
#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum PlaybackCommand {
    Pause,
    Resume,
    /// Start the next queued entry, abandoning the current song if needed.
    Next,
    Exit,
}

pub fn sanitize_control(
    control: PlaybackControl,
    options: &PlaybackOptions,
    progress: &PlaybackProgress,
) -> Option<PlaybackControl> {
    match control {
        PlaybackControl::Seek { position_ms } => Some(PlaybackControl::Seek {
            position_ms: position_ms.min(progress.duration_ms),
        }),
        PlaybackControl::SkipIntro => Some(PlaybackControl::SkipIntro),
        PlaybackControl::SkipOutro => Some(PlaybackControl::SkipOutro),
        PlaybackControl::SetGuideVolume { volume } => (options.guide_available
            && volume.is_finite())
        .then(|| PlaybackControl::SetGuideVolume {
            volume: volume.clamp(0.0, 1.0),
        }),
        PlaybackControl::SetMasterVolume { volume } => {
            volume
                .is_finite()
                .then(|| PlaybackControl::SetMasterVolume {
                    volume: volume.clamp(0.0, 1.0),
                })
        }
        PlaybackControl::ToggleMic if !options.multiplayer => Some(PlaybackControl::ToggleMic),
        PlaybackControl::ToggleMonitoring
            if !options.multiplayer && options.mic_monitor_available =>
        {
            Some(PlaybackControl::ToggleMonitoring)
        }
        PlaybackControl::SelectMic { device_id }
            if !options.multiplayer
                && options
                    .microphones
                    .iter()
                    .any(|microphone| microphone.device_id == device_id) =>
        {
            Some(PlaybackControl::SelectMic { device_id })
        }
        PlaybackControl::SelectTheme { key }
            if options.themes.iter().any(|theme| theme.key == key) =>
        {
            Some(PlaybackControl::SelectTheme { key })
        }
        PlaybackControl::SelectFlavor { key }
            if options.flavor_available
                && options.flavors.iter().any(|flavor| flavor.key == key) =>
        {
            Some(PlaybackControl::SelectFlavor { key })
        }
        _ => None,
    }
}
