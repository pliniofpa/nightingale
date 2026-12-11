import { appConfigSchema } from '@/bridge/schemas';
import type { AppConfig } from '@/types/AppConfig';

const defaults: AppConfig = {
  data_path: null,
  cache_paths: null,
  last_folder: null,
  library_source: null,
  library_sources: [],
  last_theme: null,
  custom_backgrounds: [],
  last_background: { kind: 'disabled' },
  guide_volume: 0.3,
  master_volume: 1,
  fullscreen: null,
  playback_mode: null,
  dark_mode: null,
  mic_active: false,
  mic_monitoring: false,
  mic_monitor_gain: null,
  mic_latency_compensation_sec: null,
  combine_multi_channel: null,
  multiplayer_combine_multi_channel: null,
  preferred_mic: null,
  multiplayer_players: null,
  whisper_model: null,
  beam_size: null,
  batch_size: null,
  last_video_flavor: null,
  lyrics_vertical_position: null,
  lyrics_horizontal_position: null,
  lyrics_scale: null,
  pitch_graph_scale: null,
  lyrics_romanization_mode: null,
  separator: null,
  asr_engine: null,
  align_backend: null,
  vocal_detection_threshold_pct: null,
  auto_analyze: null,
  auto_continue_queue: null,
  song_list_view: null,
  playback_hud_view: 'expanded',
  song_list_sort: null,
  language: null,
  language_overrides: null,
  analyzer_setup_version: null,
};

const key = 'nightingale-player-config';

export function loadPreparedConfig(): AppConfig {
  const stored = localStorage.getItem(key);
  return stored === null ? defaults : preparedConfig(JSON.parse(stored));
}

function preparedConfig(config: unknown): AppConfig {
  return { ...appConfigSchema.parse(config), last_background: { kind: 'disabled' } };
}

export function savePreparedConfig(config: AppConfig): AppConfig {
  const saved = preparedConfig(config);
  localStorage.setItem(key, JSON.stringify(saved));
  return saved;
}
