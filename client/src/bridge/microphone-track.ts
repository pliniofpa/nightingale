import { z } from 'zod';

import { t } from '@/i18n';
import type { MicSampleFrame } from '@/types/MicSampleFrame';

export function openMicrophoneTrackReader(track: MediaStreamTrack): ReadableStream<unknown> | null {
  const constructor: unknown = Reflect.get(globalThis, 'MediaStreamTrackProcessor');
  if (typeof constructor !== 'function' || typeof AudioData === 'undefined') {
    return null;
  }
  try {
    const processor: unknown = Reflect.construct(constructor, [{ track, maxBufferSize: 1 }]);
    return z.object({ readable: z.instanceof(ReadableStream) }).parse(processor).readable;
  } catch (error) {
    if (
      error instanceof TypeError ||
      (error instanceof DOMException && error.name === 'NotSupportedError')
    ) {
      return null;
    }
    throw error;
  }
}

function monoSamples(data: AudioData, channelIndex: number | null): Float32Array {
  const mono = new Float32Array(data.numberOfFrames);
  if (channelIndex !== null) {
    if (channelIndex >= data.numberOfChannels) {
      throw new Error(t('settings.microphone.captureEnded'));
    }
    data.copyTo(mono, { planeIndex: channelIndex, format: 'f32-planar' });
    return mono;
  }
  const channel = new Float32Array(data.numberOfFrames);
  for (let index = 0; index < data.numberOfChannels; index++) {
    data.copyTo(channel, { planeIndex: index, format: 'f32-planar' });
    for (let sample = 0; sample < mono.length; sample++) {
      mono[sample] += channel[sample] / data.numberOfChannels;
    }
  }
  return mono;
}

export async function readMicrophoneTrack(
  readable: ReadableStream<unknown>,
  onFrame: (frame: MicSampleFrame) => void,
  signal: AbortSignal,
  channelIndex: number | null = null,
): Promise<void> {
  await readable.pipeTo(
    new WritableStream<unknown>({
      write(value) {
        if (!(value instanceof AudioData)) {
          throw new Error(t('settings.microphone.captureEnded'));
        }
        try {
          onFrame({
            sample_rate: value.sampleRate,
            samples: Array.from(monoSamples(value, channelIndex)),
          });
        } finally {
          value.close();
        }
      },
    }),
    { signal },
  );
}
