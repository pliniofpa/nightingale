<p align="center">
  <img src="client/src/assets/images/logo.png" alt="Nightingale" width="400">
</p>

<p align="center">
  Offline karaoke on Android, adapted for the Ikarao Shell S1.
</p>

<p align="center">
  <a href="https://github.com/rzru/nightingale/actions/workflows/release.yml"><img alt="Build" src="https://img.shields.io/github/actions/workflow/status/rzru/nightingale/release.yml?style=flat-square&label=build"></a>
  <a href="https://hub.docker.com/r/razzaru/nightingale"><img alt="Docker Pulls" src="https://img.shields.io/docker/pulls/razzaru/nightingale?style=flat-square&logo=docker&logoColor=white&label=docker%20pulls"></a>
  <a href="https://github.com/rzru/nightingale/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/rzru/nightingale?style=flat-square"></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue?style=flat-square"></a>
  <a href="https://www.patreon.com/cw/nightingalekaraoke"><img alt="Patreon" src="https://img.shields.io/badge/Patreon-Support-FF424D?style=flat-square&logo=patreon&logoColor=white"></a>
  <a href="https://ko-fi.com/nightingalekaraoke"><img alt="Ko-fi" src="https://img.shields.io/badge/Ko--fi-Buy_a_coffee-FF5E5B?style=flat-square&logo=ko-fi&logoColor=white"></a>
</p>

<p align="center">
  <a href="ANDROID.md">Android guide</a> ·
  <a href="https://www.ikarao.com/products/karaoke-machine-shell-s1">Ikarao Shell S1</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://nightingale.cafe/">Upstream website</a> ·
  <a href="https://discord.gg/68Vgng9vYp">Discord</a>
</p>

---

## Nightingale Player for the Ikarao Shell S1

The `ikarao_shell_s1` branch adapts Nightingale for the [Ikarao Shell S1](https://www.ikarao.com/products/karaoke-machine-shell-s1), a portable karaoke system with a 10.1-inch touchscreen and two wireless microphones. Prepare songs on a desktop, transfer them to the S1, and sing offline using its screen and speakers. This community adaptation is by Plinio Andrade (<plinio@andradeengineering.com>).

<p align="center">
  <a href="https://www.ikarao.com/products/karaoke-machine-shell-s1"><img src="https://www.ikarao.com/cdn/shop/files/Ikarao_Shell_S1_Karaoke_Machine_-_10.1_Tablet_with_Wireless_Microphones.jpg?v=1743067272&amp;width=720" alt="Ikarao Shell S1 with its touchscreen raised and both microphones docked" width="360"></a>
  <br>
  <a href="https://www.ikarao.com/products/karaoke-machine-shell-s1">Official Ikarao Shell S1 product page and photo</a>
</p>

### What the Android player adds

- **Local song library.** Import Nightingale `.nge` exports or UltraStar song files. **Import Songs** opens a panel for file or recursive folder imports. Browse by artist, album, genre, or folder, search song metadata, and sort by multiple columns. Clearing the search preserves the selected browse filter.
- **Touch playback controls.** Follow synchronized lyrics and the microphone pitch graph, seek by time or lyric line, and adjust master volume. Songs with a separate guide track also have a guide-vocal slider. Playback preferences persist between songs and app restarts. The bottom-left fullscreen toggle hides Android's system bars and also hides S1 companion overlays when the compatible companion interface is available.
- **Queue and phone remote.** Hold **Play** for a second to play now, queue next, or queue at the back. Search and drag to reorder the queue. Playback advances automatically through queued songs. Scan the QR code in the lower-right corner during playback, or open **Phone remote** in the library, to browse, queue, and control playback from a browser on the same Wi-Fi network. The phone sends commands while the S1 handles audio and lyrics.
- **Microphone and scoring.** Keep the receiver selection when available and adjust latency compensation up to 800 ms in 25 ms steps. A compatible S1 companion app supplies wireless connection status so the receiver choice can follow handset availability. Guest singers can receive separate scores when Android exposes distinct inputs or channels.

### Shell S1 hardware and trade-offs

The tested S1 runs Android 13 with a quad-core Rockchip RK3326, about 2 GB of RAM, and Android System WebView 109. Its firmware exposes a 32-bit ARM ABI, so the S1 needs the `armeabi-v7a` APK. The Android frontend is built to work with that older WebView.

| Constraint | What this branch does | Trade-off |
| --- | --- | --- |
| Limited CPU and graphics headroom | Uses a plain black playback background and stops unnecessary drawing while paused. | Shaders, animated themes, and song video are disabled in Android playback, including theme controls on the phone. |
| Audio quality and memory pressure | Plays the original encoded tracks through Android's media pipeline, uses the instrumental playback clock for lyric highlighting, and keeps one decoded reference track for pitch feedback. | Media must already use a codec supported on the S1. Long or high-resolution tracks can still exhaust available memory. |
| Desktop song preparation is resource intensive | Imports prepared `.nge` and UltraStar songs and plays local copies offline. | Vocal separation, transcription, lyric alignment, audio conversion, and key/tempo generation happen outside the Android player. |
| Live pitch capture can slow the interface | Moves pitch detection off the UI thread, shares pitch preparation between singers, skips it when no microphone needs it, and drops stale input instead of building a backlog. | Latency compensation adjusts scoring alignment. The capture route can still introduce a delay. |
| The S1 receiver already feeds microphones to the speakers | Hides software monitoring and monitor gain in the app and phone remote. | The tested S1 exposes one wireless capture channel even with both handsets connected. Independent duet scores require separate inputs or channels that Android actually exposes. |
| Remote controls share the device's resources | Serves a small phone page and sends playback snapshots at most once per second while connected. | The S1 app must remain open. The remote needs the same local network, while imported songs can play offline. |

In a short comparison on the physical S1 with the microphone off and the same song, CPU use across Nightingale and its WebView went from about 27% to 6% of one core at idle and from 180% to 117% during playback. The earlier build used Plasma and the optimized build used a plain black background. These 15-second samples describe those two builds and test conditions.

### Build for the S1

Clone this fork's `ikarao_shell_s1` branch. With the Android build prerequisites installed, run from the repository root:

```bash
cd client
pnpm install --frozen-lockfile
pnpm android:init
pnpm android:build:armv7
```

See the [Android guide](ANDROID.md) for the SDK setup, APK signing, compatible media, and S1 companion requirements. The upstream downloads below are for desktop and self-hosted Nightingale.

## Upstream Nightingale

Nightingale turns music you already have into karaoke. It can separate lead vocals, find or produce word-timed lyrics, and play tracks with synchronized highlighting, pitch scoring, key and tempo controls, multiplayer, and dynamic backgrounds. Use the native desktop app on Linux, macOS, or Windows, or run the same experience as a self-hosted web app.

## Highlights

- **Bring your library** — scan local audio, video, and UltraStar files, or connect Plex, Jellyfin, or Navidrome. Existing provider and folder playlists appear as read-only navigation.
- **Prepare tracks locally** — separate vocals with UVR Karaoke or Demucs, then use LRCLIB, local or pasted LRC, or automatic transcription and alignment for lyrics.
- **Sing your way** — follow synchronized lyrics, score microphone pitch, adjust key and tempo, mix guide vocals, monitor the microphone, and compensate for room latency.
- **Run a karaoke night** — build a playback queue, keep managing it during Session mode, switch profiles, compare scoreboards, or assign separate microphones to two to four local players.
- **Set the stage** — use source video, GPU shaders, Pixabay loops, or custom image, video, and shader backgrounds; reposition and scale lyrics and the pitch graph.
- **Use the screen you have** — desktop and self-hosted modes share the same karaoke core, with keyboard, gamepad, touch, and layouts ranging from phones to 4K displays.

Detailed behavior, supported media formats, controls, analyzer options, and current limitations live in the [user guide](https://nightingale.cafe/docs/).

## Get Nightingale

| Mode | Start here |
| --- | --- |
| Desktop | [Download the latest release](https://github.com/rzru/nightingale/releases/latest) |
| Self-hosted Linux | [Installation guide](https://nightingale.cafe/docs/self-hosted.html) |
| Docker | [CPU and CUDA images](https://nightingale.cafe/docs/docker.html) |

Desktop releases support Linux x86_64/aarch64, macOS Apple Silicon/Intel, and Windows x86_64. Self-hosted release binaries support Linux x86_64/aarch64.

First launch prepares an isolated copy of ffmpeg, Python, the analyzer packages, and required ML models. No system Python setup is needed, but the initial download is several gigabytes. GPU acceleration is optional; analysis falls back to CPU when CUDA or Apple Silicon acceleration is unavailable.

See [Getting Started](https://nightingale.cafe/docs/getting-started.html) for setup, platform-specific notes, updates, and adding music. For failures, check [Troubleshooting](https://nightingale.cafe/docs/troubleshooting.html).

## Documentation

- [Library sources](https://nightingale.cafe/docs/library-sources.html)
- [Lyrics and transcription](https://nightingale.cafe/docs/lyrics.html)
- [Controls](https://nightingale.cafe/docs/controls.html)
- [Scoring](https://nightingale.cafe/docs/scoring.html) and [multiplayer](https://nightingale.cafe/docs/multiplayer.html)
- [Backgrounds](https://nightingale.cafe/docs/backgrounds.html)
- [Self-hosted web mode](https://nightingale.cafe/docs/self-hosted.html) and [Docker](https://nightingale.cafe/docs/docker.html)
- [Building from source](https://nightingale.cafe/docs/building.html)

## Architecture

Desktop and self-hosted delivery share one Rust application core and one React frontend. Transport adapters stay thin so karaoke behavior does not diverge between Tauri and the web server.

```mermaid
flowchart LR
    UI["React UI"] --> Bridge["Typed bridge / client"]
    Bridge --> Tauri["Tauri IPC adapter"]
    Bridge --> Web["HTTP + WebSocket adapter"]
    Tauri --> API["app-api command contract"]
    Web --> API
    API --> Core["app-core"]
    Core --> Sources["Folder / Plex / Jellyfin / Navidrome"]
    Core --> Storage["SQLite library + cache"]
    Core --> Analyzer["Local Python analyzer"]
```

The analyzer runs as a persistent local process over token-authenticated loopback IPC, avoiding model startup cost for every song. Analysis artifacts are cached by BLAKE3 source hash, so unchanged tracks reuse stems, transcripts, lyrics, and shifted playback variants.

### Repository layout

| Path | Responsibility |
| --- | --- |
| `app-core/` | Shared application behavior, source adapters, persistence, media serving, analyzer orchestration, and analyzer scripts |
| `app-api/` | Shared command contract, dispatch, state, events, and error classification |
| `client/src/` | React interface, feature modules, typed runtime bridge, playback, and microphone processing |
| `client/src/android/` | Android library, import, queue, and playback screens |
| `client/src-android/` | Android Tauri adapter and native S1 integration |
| `client/src/android-remote/` | Lightweight phone remote for Android |
| `client/src-tauri/` | Tauri desktop adapter and native capabilities |
| `client/src-server/` | Axum HTTP/WebSocket adapter and embedded web bundle |
| `site/` | Astro website and mdBook user guide |
| `docker/`, `scripts/` | Container and bare-metal self-hosted distribution |

## Development

### Prerequisites

| Tool | Version |
| --- | --- |
| Rust | 1.94.1, pinned by `rust-toolchain.toml` |
| Node.js | 22.12 or newer |
| pnpm | 11.2.2 |

Platform build packages, including Windows ASIO and Linux WebKit requirements, are listed in the [building guide](https://nightingale.cafe/docs/building.html).

### Run the desktop app

```bash
git clone https://github.com/rzru/nightingale.git
cd nightingale
pnpm --dir client install --frozen-lockfile
cargo desktop dev
```

Create a production bundle for the current platform with:

```bash
cargo desktop build
```

Before submitting application changes, run the repository checks:

```bash
pnpm --dir client format
pnpm --dir client quality
```

Website and guide tooling runs separately from `site/`; use `pnpm --dir site build` to validate those changes.

## Contributing

Nightingale follows a discussion-first workflow. Before implementing a feature or behavior change, open a [GitHub Discussion](https://github.com/rzru/nightingale/discussions) and wait for it to be approved. Small documentation corrections and obvious bug fixes can go directly to a pull request. Read [CONTRIBUTING.md](CONTRIBUTING.md) before starting.

## Releasing

Tags matching `v*` trigger [the release workflow](.github/workflows/release.yml). It verifies the tag against the desktop manifests, extracts release notes from [CHANGELOG.md](CHANGELOG.md), and creates a draft containing desktop installers, updater artifacts, and self-hosted server archives. Smoke-test the draft artifacts, then publish the release through GitHub.

```bash
git tag v<version>
git push origin v<version>
```

The workflow and its helper scripts are the canonical source for artifact and signing details.

## Support the project

Nightingale is free, open source, and maintained in spare time. Support ongoing development through [Patreon](https://www.patreon.com/cw/nightingalekaraoke) or [Ko-fi](https://ko-fi.com/nightingalekaraoke).

## License

GPL-3.0-or-later — see [LICENSE](LICENSE).
