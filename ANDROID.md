# Android player

Nightingale Player imports prepared songs and plays them offline. It has its own
Tauri application in `client/src-android` and reuses the shared UltraStar parser,
NGE reader, Web Audio engine, playback HUD and transport controls, microphone capture and scoring, settings, and timed-lyrics display.
The desktop application and self-hosted server keep their existing startup paths.

## Import and playback

- Tap **Import Songs** to show or hide the import panel, which starts collapsed.
  Use **Import files** to select `.nge` exports from Nightingale's desktop or
  server version, or **Import folder** to scan a folder and its subfolders.
  Android grants access through its system folder picker. Each prepared song is
  validated individually; invalid files are reported while valid songs continue.
- Alternatively, select one UltraStar `.txt` / `.usdx` descriptor and all the
  audio, artwork, and video files referenced by that descriptor in the file picker.
  Media references within each UltraStar song must use sibling filenames.
  Folder import can discover many song directories at different nesting levels.
- Import copies the files into private app storage. The original files can then
  be moved or removed without affecting playback.
- NGE checksums and archive bounds are validated before the song appears in the
  library. Tracks play directly from the uncompressed container; they are not
  unpacked into separate audio files.
- The library table has song, artist, album, and duration columns. Tap headers
  to add sort levels, change direction, or remove levels; numbered priorities
  and sort settings persist. Search matches words across song title, artist,
  album, and imported filenames/folders, ignoring accents and case. The clear-search
  button removes the query while keeping the selected artist, album, or folder.
  Queue searches and the phone remote also provide a clear-search button.
- The **Library** browser groups artists and their albums, genres, and imported
  folders. Browse and search filters combine when picking a song.
- Hold a song’s **Play** button for one second to choose **Play**, **Queue Back**,
  or **Queue Next**. The **Queue** button opens the upcoming songs in playback
  order. Search uses the same metadata matching as the library; hold and drag
  a row to reorder it, including while searching. **Play Queue** starts its first
  song, and queued songs advance automatically. Leaving playback keeps the
  upcoming songs. Like the desktop queue, the queue lasts until the app closes.
- **Back to library** and Android Back leave playback and release audio. Settings
  Back returns to the paused song when opened from playback.
- Open a song to start playback. The original HUD provides pause/resume, seek,
  previous/next lyric jumps, short forward/backward seeks, intro/outro skipping,
  master volume, guide vocals, and microphone input. Software microphone
  monitoring is available on supported hardware; it is hidden and disabled on
  the Shell S1, whose receiver already provides hardware feedback.
- Set up guest singers with the original multiplayer microphone and color picker.
  Multiplayer needs distinct microphone inputs. For inputs that expose multiple
  audio channels, turn off **Combine multi-channel** in the setup dialog to assign
  each channel to a singer. Each singer gets an independent pitch trace and score.
  The same combine option is available in microphone settings. Android and USB
  hardware determine which channels are actually exposed; two connected wireless
  handsets do not by themselves establish two recording channels. Guest scores
  appear at the end of a song.
- Settings are available from the library and playback. They retain microphone
  input selection, latency, lyrics placement and size, pitch graph size, and
  romanization. Monitor gain is available on hardware with software monitoring.
  Playback remains paused at its current position while settings are open.
  Microphone latency compensation supports 0–800 ms in 25 ms steps; microphone
  monitor gain adjusts in 5% steps.
- The bottom-left expand icon toggles fullscreen from the library, settings, and
  playback. The icon changes to restore normal mode. Fullscreen hides Android
  system bars; swiping from an edge can reveal them temporarily. On the Shell S1,
  companion 0.10.16 also temporarily hides its status and navigation overlays.
  They return on exit, when switching apps, or within 3.5 seconds if Nightingale
  stops renewing its fullscreen request. Saved overlay positions stay unchanged.
- The foreground Android window stays awake during karaoke.
- Guide-vocal volume is available only when the song supplies a separate vocals
  track. A single-track UltraStar song plays its original audio once.
- This Android version always uses a plain black playback background. Theme and
  background controls are hidden in the app and phone remote, and saved animated
  selections cannot re-enable them. Previously imported backgrounds and song
  videos remain stored, but they do not render during playback. Desktop themes
  remain available.
- Pitch preparation is shared by singers and skipped when no microphone input
  needs it. Settings and playback on the Shell S1 omit software microphone
  monitoring and monitor gain; saved monitor settings cannot create a second
  feedback path.
- Playback pauses when the application becomes hidden. This version is intended
  for foreground karaoke, without background playback or lock-screen controls.
- Remove deletes the imported copy after confirmation, leaving source files alone.

There is no AI setup, analysis, audio extraction, transcoding, or key/tempo
generation in this application. It does not include desktop profile history, remote
library connections, or server-downloaded Pixabay backgrounds.

Playback depends on the codecs available in the device's Android System WebView.
Use MP3 audio and H.264/AAC MP4 video for broad compatibility. Unsupported media
produces a playback error and is never converted. The importer recognizes MP3,
M4A, AAC, OGG/Opus, FLAC, WAV, MP4/M4V, WebM, JPEG, PNG, and WebP by extension;
recognition does not guarantee device codec support.

Playback settings are validated and stored in the WebView application storage;
custom backgrounds are stored in IndexedDB. Neither is removed when a song is
deleted. Clearing Android application data removes the library and these settings.

Each song import may contain at most 64 files totaling 1 GiB. Folder scans support
up to 10,000 documents and 32 nested levels; media is copied one song at a time. Each audio track may be
at most 128 MiB encoded. Android plays the original encoded tracks through the device media pipeline and keeps one decoded
reference track for pitch feedback and scoring. Long or high-resolution songs can
still exceed a phone's available RAM.

### Phone remote

While playing, a QR code about one inch square appears at the bottom right. Its
size follows Android’s reported screen density, and lyrics leave room beside it.
**Phone remote** in the library also opens the pairing code before a song starts.
Scan it with a phone on the same Wi-Fi network. The phone needs only a browser;
Nightingale must remain open on the S1 for playback commands to work.

The phone has playback, library, and queue views. Control pause/resume, seek,
previous/next lyric lines, one-second jumps, intro/outro skips, next song, master
and guide volumes, and microphone input. Software monitoring is omitted on the
Shell S1, and theme controls are omitted in this Android version. Search the
library, play immediately, queue next or at the back, and reorder or remove queue
entries. The phone uses the S1’s current clock, lyric boundaries, and controls.
It never decodes audio, requests its own microphone, or runs karaoke rendering.

A small Rust HTTP listener uses port 64449 on the device’s network interfaces.
The phone assets are precompressed at build time. Updates use one event stream
per visible phone; playback snapshots are limited to once a second, and there
are no periodic library or queue queries. With no phone connected, the playback
publisher is unmounted. Metadata is cached without lyrics and returned in pages
of 50; imports/removals invalidate that cache. Up to eight phones may connect.

Scanning the QR grants library, queue, and playback access immediately. The
pairing code travels in the link’s fragment, is exchanged for an HttpOnly,
SameSite cookie, and is removed from the phone’s address bar. It stays in memory
and expires when the Android app process stops; scan again after restarting.
The server exposes no import, song deletion, audio download, analysis, file
access, or arbitrary Tauri commands. It checks request origins and JSON payload
sizes. The phone page uses only bundled scripts, styles, and translations.

Use this on a trusted local network. Traffic uses HTTP, so other devices able to
inspect that network traffic may capture remote access. Anyone with the QR link
can control the player; do not publish the link or forward the port to the
internet. Guest Wi-Fi client isolation may prevent phones reaching the S1.

### Shell S1 wireless microphones

On the Shell S1, a restricted read-only interface in the companion app reports
its confirmed wireless connection state. Nightingale remembers the receiver independently of WebView’s changing device
identifier. It hides the receiver input when both microphones are confirmed disconnected and stops capture if that
input disappears. A connected handset labels the available system input using
the companion’s connection state; that status alone does not establish that
Android’s recording route carries the handset’s audio. A live signal check is
still required. It does not create separate recording channels. USB and headset inputs remain
available independently. Without the interface or a fresh confirmed state,
Nightingale shows the system input without claiming a wireless connection.

The tested S1 WebView reports a single capture channel even when both wireless
handsets are connected. The app does not invent separate inputs from handset
connection status. The combine control is disabled for a mono input; independent
wireless-handset scoring requires a recording path that actually provides their
separate signals.

The companion provider checks the caller package and signing certificate. Its
current approved certificate is the local development Nightingale signer;
a distribution build needs an explicitly approved signer update in the companion.
No receiver settings, UART access, or hardware control commands are exposed.
A separate companion fullscreen interface uses the same caller restrictions and
changes only temporary overlay visibility while Nightingale is foreground.

Pitch preparation and live pitch detection run in workers. Supported browsers
read microphone samples directly from the input track with a one-frame queue;
ordinary capture does not open a Web Audio output stream. Other browsers use
the AudioWorklet path with one outstanding message. Pitch detection discards
stale work and clears pitch when fresh input stops. Disabled backgrounds also
skip unused microphone animation analysis. The application keeps authored lyric
timestamps and uses the instrumental media clock for highlighting.

## Build

Install the pinned Rust toolchain from `rust-toolchain.toml`, Node 22.12 or later,
and pnpm 11.2.2. Install Java 17, Android SDK command-line tools, platform-tools,
Android platform 36, build-tools 36.0.0, and an Android NDK. Set `JAVA_HOME`,
`ANDROID_HOME`, and `NDK_HOME` for that installation.

From the repository root:

```bash
cd client
pnpm install --frozen-lockfile
pnpm android:init
pnpm android:build
```

`android:init` generates the Android Studio project and installs the Rust Android
targets. Generated Android files are ignored by Git and can be regenerated.
`android:build` produces an ARM64 release APK under
`client/src-android/gen/android/app/build/outputs/apk/`. Release APKs require
signing with your own Android signing key before installation or distribution.

For an automatically debug-signed development APK:

```bash
pnpm android:build --debug
```

For a connected development device or emulator:

```bash
pnpm android:dev
```

For a 32-bit ARM device such as the tested Ikarao Shell S1:

```bash
pnpm android:build:armv7
```

The Shell S1 exposes ARMv7 only even though its processor can support ARM64. The
Android production frontend targets WebView 109, including the standard array
sorting support missing from that version. Its styles are compiled for that
browser target too; updating the device's system WebView is not required.

The application ID is `com.rzru.nightingale.player`; Android 7.0 / API 24 is the
minimum supported OS. The default build targets ARM64; other architectures can
be selected with Tauri's `--target` option from `client/src-android`.

## Validation

Run `pnpm quality`, `pnpm build`, and `pnpm build:android` from `client`.
Validate the reduced core independently with:

```bash
cargo clippy -p app-core --no-default-features --locked -- -D warnings
```

Android-only Clippy requires configuring the NDK compiler/linker for the target,
as Tauri does when building. Confirm import, restart persistence, pause/seek/resume,
guide volume, video synchronization, unsupported codecs, and interrupted imports
on a physical Android device before distributing a release.
