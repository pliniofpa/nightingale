import { t } from '@/i18n';
import type { MicrophoneInfo } from '@/types/MicrophoneInfo';

export function microphoneChannel(preferred: string | null) {
  const match = preferred?.match(/^(.*)#channel=([0-9]+)$/u);
  if (match === null || match === undefined) {
    return { deviceId: preferred, channel: null };
  }
  const number = Number(match[2]);
  if (!Number.isInteger(number) || number < 1 || number > 32) {
    throw new Error(t('settings.microphone.captureEnded'));
  }
  return { deviceId: match[1], channel: number - 1 };
}

export function microphoneChannels(input: MicrophoneInfo, combine: boolean): MicrophoneInfo[] {
  if (combine || input.channel_count < 2) {
    return [input];
  }
  return Array.from({ length: input.channel_count }, (_, index) => ({
    ...input,
    id: `${input.id}#channel=${index + 1}`,
    name: t('settings.microphone.channel', { name: input.name, number: index + 1 }),
  }));
}
