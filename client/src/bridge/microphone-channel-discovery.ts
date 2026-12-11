const channelCounts = new Map<string, { count: number; expires: number }>();
const CACHE_MS = 60_000;

export async function microphoneChannelCount(mediaDevices: MediaDevices, deviceId: string) {
  const cached = channelCounts.get(deviceId);
  if (cached !== undefined && cached.expires > performance.now()) {
    return cached.count;
  }
  const stream = await mediaDevices.getUserMedia({
    audio: {
      deviceId: { exact: deviceId },
      channelCount: { ideal: 32 },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  try {
    const reported = stream.getAudioTracks().at(0)?.getSettings().channelCount ?? 1;
    const count = Number.isInteger(reported) && reported >= 1 && reported <= 32 ? reported : 1;
    channelCounts.set(deviceId, { count, expires: performance.now() + CACHE_MS });
    return count;
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}
