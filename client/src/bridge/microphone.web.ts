import { t } from '@/i18n';
import type { MicCaptureOptions } from '@/types/MicCaptureOptions';
import type { MicrophoneInfo } from '@/types/MicrophoneInfo';
import type { MicSampleFrame } from '@/types/MicSampleFrame';

import type { MicrophoneAdapter } from './microphone';
import { microphoneChannelCount } from './microphone-channel-discovery';
import { microphoneChannel, microphoneChannels } from './microphone-channels';
import { dispatchMicFrame, subscribeMicSamples } from './microphone-samples';
import { openMicrophoneTrackReader, readMicrophoneTrack } from './microphone-track';

const SAMPLE_CHUNK = 2048;
const MAX_FRAME_AGE_SEC = 0.15;
const DEFAULT_MONITOR_GAIN = 0.65;
const MAX_MONITOR_GAIN = 2.0;

const WORKLET_SRC = `
class MicProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.channel = options.processorOptions.channel;
    this.buffer = new Float32Array(2048);
    this.offset = 0;
    this.filled = 0;
    this.lastEmit = 0;
    this.pending = false;
    this.port.onmessage = () => { this.pending = false; };
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const frames = input[0].length;
    for (let i = 0; i < frames; i++) {
      let sample = 0;
      if (this.channel === null) {
        for (let c = 0; c < input.length; c++) sample += input[c][i];
        sample /= input.length;
      } else {
        sample = input[this.channel][i];
      }
      this.buffer[this.offset] = sample;
      this.offset = (this.offset + 1) % this.buffer.length;
    }
    this.filled = Math.min(this.buffer.length, this.filled + frames);
    const endFrame = currentFrame + frames;
    if (!this.pending && this.filled === this.buffer.length && endFrame - this.lastEmit >= sampleRate / 30) {
      const samples = new Float32Array(this.buffer.length);
      for (let i = 0; i < samples.length; i++) samples[i] = this.buffer[(this.offset + i) % this.buffer.length];
      this.pending = true;
      this.lastEmit = endFrame;
      this.port.postMessage({ samples, time: endFrame / sampleRate }, [samples.buffer]);
    }
    return true;
  }
}
registerProcessor("nightingale-mic-processor", MicProcessor);
`;

type ActiveCapture = {
  channel: number | null;
  context: AudioContext | null;
  source: MediaStreamAudioSourceNode | null;
  node: AudioWorkletNode | null;
  onMessage: ((event: MessageEvent<unknown>) => void) | null;
  reader: AbortController | null;
  stream: MediaStream;
  monitorGain: GainNode | null;
  emitAudio: boolean;
};

const activeCaptures = new Map<string, ActiveCapture>();
let microphoneAccess: Promise<void> | null = null;
let workletUrl: string | null = null;
let liveMonitorGain = DEFAULT_MONITOR_GAIN;
let captureOpChain: Promise<unknown> = Promise.resolve();

const enqueueCaptureOperation = <T>(operation: () => Promise<T>): Promise<T> => {
  const next = captureOpChain.catch(() => undefined).then(operation);
  captureOpChain = next;
  return next;
};

const ensureWorkletUrl = (): string => {
  if (workletUrl !== null) {
    return workletUrl;
  }
  const blob = new Blob([WORKLET_SRC], { type: 'application/javascript' });
  workletUrl = URL.createObjectURL(blob);
  return workletUrl;
};

/**
 * Updates the live monitor gain on an in-flight capture. Web mode applies the
 * config value locally because there is no server-side `cpal` monitor stream
 * to receive it through `save_config`.
 */
export const setWebMicMonitorGain = (value: number): void => {
  const clamped = Math.min(Math.max(value, 0), MAX_MONITOR_GAIN);
  liveMonitorGain = clamped;
  for (const active of activeCaptures.values()) {
    if (active.monitorGain) {
      active.monitorGain.gain.value = clamped;
    }
  }
};

function disconnectCaptureNodes(active: ActiveCapture): void {
  active.source?.disconnect();
  active.monitorGain?.disconnect();
  if (active.onMessage !== null) {
    active.node?.port.removeEventListener('message', active.onMessage);
  }
  active.node?.disconnect();
}

const teardown = (captureId: string): void => {
  const active = activeCaptures.get(captureId);
  if (!active) {
    return;
  }
  activeCaptures.delete(captureId);
  active.reader?.abort();
  disconnectCaptureNodes(active);
  active.stream.getTracks().forEach((track) => track.stop());
  void active.context?.close().catch(() => {});
};

const browserMediaDevices = (): MediaDevices | undefined => {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  return navigator.mediaDevices;
};

const ensureMicrophoneAccess = async (mediaDevices: MediaDevices): Promise<void> => {
  microphoneAccess ??= mediaDevices.getUserMedia({ audio: true }).then((stream) => {
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return undefined;
  });
  try {
    await microphoneAccess;
  } catch (error) {
    microphoneAccess = null;
    throw error;
  }
};

const listDevices = async (combineChannels: boolean): Promise<MicrophoneInfo[]> => {
  const mediaDevices = browserMediaDevices();
  if (!mediaDevices) {
    throw new Error(t('settings.microphone.discoveryUnavailable'));
  }

  await ensureMicrophoneAccess(mediaDevices);
  const devices = await mediaDevices.enumerateDevices();
  const audioInputs = devices.filter(
    (device) => device.kind === 'audioinput' && device.deviceId !== '',
  );
  const namedInputs = audioInputs.filter((device) => device.deviceId !== 'default');
  const inputs = namedInputs.length > 0 ? namedInputs : audioInputs;

  const microphones = await Promise.all(
    inputs.map(async (device, index) => {
      const name =
        device.label.trim() ||
        (inputs.length === 1
          ? t('settings.microphone.systemInput')
          : t('settings.microphone.systemInputNumber', { number: index + 1 }));
      const input = {
        id: device.deviceId || name,
        name,
        host: 'Browser',
        channel_count: await microphoneChannelCount(mediaDevices, device.deviceId),
      };
      return microphoneChannels(input, combineChannels);
    }),
  );
  return microphones.flat();
};

const findDeviceId = async (preferred: string | null): Promise<string | undefined> => {
  if (typeof preferred !== 'string' || preferred === '' || typeof navigator === 'undefined') {
    return undefined;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const match = devices.find(
      (d) => d.kind === 'audioinput' && (d.label === preferred || d.deviceId === preferred),
    );
    return match?.deviceId;
  } catch {
    return undefined;
  }
};

async function attachWorklet(active: ActiveCapture, captureId: string): Promise<void> {
  const context = new AudioContext();
  active.context = context;
  await context.resume();
  await context.audioWorklet.addModule(ensureWorkletUrl());
  const source = context.createMediaStreamSource(active.stream);
  const node = new AudioWorkletNode(context, 'nightingale-mic-processor', {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    channelCount: active.stream.getAudioTracks()[0].getSettings().channelCount ?? 1,
    channelCountMode: 'explicit',
    channelInterpretation: 'discrete',
    processorOptions: { channel: active.channel },
  });
  const onMessage = (event: MessageEvent<unknown>): void => {
    const data = event.data;
    if (
      typeof data === 'object' &&
      data !== null &&
      'samples' in data &&
      data.samples instanceof Float32Array &&
      data.samples.length === SAMPLE_CHUNK &&
      'time' in data &&
      typeof data.time === 'number' &&
      Number.isFinite(data.time) &&
      context.currentTime - data.time <= MAX_FRAME_AGE_SEC
    ) {
      const frame: MicSampleFrame = {
        sample_rate: context.sampleRate,
        samples: Array.from(data.samples),
      };
      dispatchMicFrame(captureId, frame);
    }
    // Only one frame can wait on the UI thread; the worklet keeps overwriting its latest window.
    node.port.postMessage('next', []);
  };
  active.source = source;
  active.node = node;
  active.onMessage = onMessage;
  node.port.addEventListener('message', onMessage);
  node.port.start();
  source.connect(node);
}

function attachTrack(
  active: ActiveCapture,
  readable: ReadableStream<unknown>,
  captureId: string,
  onError: (error: Error) => void,
): void {
  const controller = new AbortController();
  active.reader = controller;
  const failed = (cause: unknown) => {
    if (activeCaptures.get(captureId) === active) {
      teardown(captureId);
      onError(new Error(t('settings.microphone.captureEnded'), { cause }));
    }
  };
  void readMicrophoneTrack(
    readable,
    (frame) => dispatchMicFrame(captureId, frame),
    controller.signal,
    active.channel,
  )
    .then(() => failed(new Error(t('settings.microphone.captureEnded'))))
    .catch(failed);
}

function captureTrack(stream: MediaStream, channel: number | null): MediaStreamTrack {
  const track = stream.getAudioTracks().at(0);
  if (
    track === undefined ||
    (channel !== null && channel >= (track.getSettings().channelCount ?? 1))
  ) {
    throw new Error(t('settings.microphone.captureEnded'));
  }
  return track;
}

const startCaptureInternal = async (
  captureId: string,
  preferred: string | null,
  options: MicCaptureOptions,
  onError: (error: Error) => void,
): Promise<string> => {
  teardown(captureId);
  const { deviceId: preference, channel } = microphoneChannel(preferred);
  const deviceId = await findDeviceId(preference);
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: typeof deviceId === 'string' && deviceId !== '' ? { exact: deviceId } : undefined,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { min: channel === null ? 1 : channel + 1, ideal: 32 },
    },
  });
  const active: ActiveCapture = {
    channel,
    stream,
    context: null,
    source: null,
    node: null,
    onMessage: null,
    reader: null,
    monitorGain: null,
    emitAudio: false,
  };
  activeCaptures.set(captureId, active);
  try {
    const track = captureTrack(stream, channel);
    const readable = openMicrophoneTrackReader(track);
    if (readable === null) {
      await attachWorklet(active, captureId);
    } else {
      attachTrack(active, readable, captureId, onError);
    }
    await setMonitoringInternal(captureId, options.emit_audio);
    return (
      [track.label, preferred].find((label) => typeof label === 'string' && label !== '') ??
      'default'
    );
  } catch (error) {
    teardown(captureId);
    throw error;
  }
};

const stopCaptureInternal = async (captureId: string): Promise<void> => {
  teardown(captureId);
};

async function disableMonitoring(active: ActiveCapture): Promise<void> {
  if (active.monitorGain !== null) {
    active.source?.disconnect(active.monitorGain);
    active.monitorGain.disconnect();
  }
  active.monitorGain = null;
  if (active.reader !== null) {
    active.source?.disconnect();
    await active.context?.close();
    active.source = null;
    active.context = null;
  }
}

const setMonitoringInternal = async (captureId: string, enabled: boolean): Promise<void> => {
  const active = activeCaptures.get(captureId);
  if (!active || active.emitAudio === enabled) {
    return;
  }
  if (enabled) {
    active.context ??= new AudioContext({ latencyHint: 'playback' });
    await active.context.resume();
    active.source ??= active.context.createMediaStreamSource(active.stream);
    active.monitorGain = active.context.createGain();
    active.monitorGain.gain.value = liveMonitorGain;
    active.source.connect(active.monitorGain).connect(active.context.destination);
  } else {
    await disableMonitoring(active);
  }
  active.emitAudio = enabled;
};

const startCapture = (
  captureId: string,
  preferred: string | null,
  options: MicCaptureOptions,
  onError: (error: Error) => void,
): Promise<string> =>
  enqueueCaptureOperation(() => startCaptureInternal(captureId, preferred, options, onError));

const stopCapture = (captureId: string): Promise<void> =>
  enqueueCaptureOperation(() => stopCaptureInternal(captureId));

const setMonitoring = (captureId: string, enabled: boolean): Promise<void> =>
  enqueueCaptureOperation(() => setMonitoringInternal(captureId, enabled));

export const webMicrophoneAdapter: MicrophoneAdapter = {
  listDevices,
  startCapture,
  stopCapture,
  setMonitoring,
  subscribe: async (captureId, callback) => subscribeMicSamples(captureId, callback),
};
