import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';

import { t } from '@/i18n';
import type { MicrophoneInfo } from '@/types/MicrophoneInfo';

import type { MicrophoneAdapter } from './microphone';
import { microphoneChannel, microphoneChannels } from './microphone-channels';
import { webMicrophoneAdapter } from './microphone.web';

const S1_RECEIVER_ID = 's1-receiver';

const statusSchema = z.object({
  shell_s1: z.boolean(),
  external_inputs: z.boolean(),
  provider_available: z.boolean(),
  mic1: z.number().int().min(-1).max(1),
  mic2: z.number().int().min(-1).max(1),
});

export const readPreparedMicrophoneStatus = async () =>
  statusSchema.parse(await invoke<unknown>('prepared_microphone_status'));
const receiverOnly = (status: z.infer<typeof statusSchema>) =>
  status.shell_s1 && status.provider_available && !status.external_inputs;

async function listDevices(combineChannels: boolean): Promise<MicrophoneInfo[]> {
  const status = await readPreparedMicrophoneStatus();
  if (receiverOnly(status) && status.mic1 === 0 && status.mic2 === 0) {
    return [];
  }
  const channels = [status.mic1, status.mic2].flatMap((state, index) =>
    state === 1 ? [index + 1] : [],
  );
  if (receiverOnly(status) && channels.length > 0) {
    const input = (await webMicrophoneAdapter.listDevices(true)).at(0);
    if (input === undefined) {
      return [];
    }
    return microphoneChannels(
      {
        id: S1_RECEIVER_ID,
        name: t('settings.microphone.shellReceiver', { channels: channels.join(' + ') }),
        host: 'Browser',
        channel_count: input.channel_count,
      },
      combineChannels,
    );
  }
  return webMicrophoneAdapter.listDevices(combineChannels);
}

const startCapture: MicrophoneAdapter['startCapture'] = async (
  captureId,
  preferred,
  options,
  onError,
) => {
  const status = await readPreparedMicrophoneStatus();
  const captureOptions = status.shell_s1 ? { ...options, emit_audio: false } : options;
  const { deviceId, channel } = microphoneChannel(preferred);
  if (deviceId !== S1_RECEIVER_ID) {
    return webMicrophoneAdapter.startCapture(captureId, preferred, captureOptions, onError);
  }
  if (!receiverOnly(status) || ![status.mic1, status.mic2].includes(1)) {
    throw new Error(t('settings.microphone.captureEnded'));
  }
  const input = channel === null ? 'default' : `default#channel=${channel + 1}`;
  return webMicrophoneAdapter.startCapture(captureId, input, captureOptions, onError);
};

const setMonitoring: MicrophoneAdapter['setMonitoring'] = async (captureId, enabled) => {
  const status = await readPreparedMicrophoneStatus();
  await webMicrophoneAdapter.setMonitoring(captureId, enabled && !status.shell_s1);
};

function watchDevices(changed: () => void) {
  let previous = '';
  let pending = false;
  let cancelled = false;
  const refresh = () => {
    if (pending) {
      return;
    }
    pending = true;
    void readPreparedMicrophoneStatus()
      .then((status) => {
        const next = JSON.stringify(status);
        if (!cancelled && next !== previous) {
          previous = next;
          changed();
        }
        return undefined;
      })
      .catch(() => {
        if (!cancelled && previous !== 'unavailable') {
          previous = 'unavailable';
          changed();
        }
      })
      .finally(() => {
        pending = false;
      });
  };
  const timer = window.setInterval(refresh, 1000);
  refresh();
  return () => {
    cancelled = true;
    window.clearInterval(timer);
  };
}

export const preparedMicrophoneAdapter: MicrophoneAdapter = {
  ...webMicrophoneAdapter,
  listDevices,
  startCapture,
  setMonitoring,
  watchDevices,
};
