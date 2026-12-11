import type { AppConfig } from '@/types/AppConfig';

import { updateMicMonitorGain } from './microphone';
import { loadPreparedConfig, savePreparedConfig } from './prepared-config';
import { invoke, isPreparedPlayer } from './runtime';

export function getPreloadedConfig(): AppConfig | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }

  return window.__NIGHTINGALE_APP_CONFIG__;
}

let configUpdates: Promise<unknown> = Promise.resolve();

const readConfig = async (): Promise<AppConfig> => {
  const loaded = isPreparedPlayer ? loadPreparedConfig() : await invoke<AppConfig>('load_config');
  if (loaded.mic_monitor_gain !== null) {
    updateMicMonitorGain(loaded.mic_monitor_gain);
  }
  return loaded;
};

export const loadConfig = async (): Promise<AppConfig> => {
  await configUpdates.catch(() => undefined);
  return readConfig();
};

export const saveConfig = async (config: AppConfig): Promise<AppConfig> => {
  const saved = isPreparedPlayer
    ? savePreparedConfig(config)
    : await invoke<AppConfig>('save_config', { config });

  if (saved.mic_monitor_gain !== null) {
    updateMicMonitorGain(saved.mic_monitor_gain);
  }

  return saved;
};

export const updateConfig = (patch: Partial<AppConfig>): Promise<AppConfig> => {
  const next = configUpdates
    .catch(() => undefined)
    .then(async () => {
      const current = await readConfig();
      return saveConfig({ ...current, ...patch });
    });
  configUpdates = next;
  return next;
};

export const analyzerSetupRefreshNeeded = async (): Promise<boolean> => {
  return await invoke<boolean>('analyzer_setup_refresh_needed');
};
