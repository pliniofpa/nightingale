import { createPitchDetector, detectPitchFromSamples } from './detect';
import { analyzeReferenceSamples } from './state';
import { pitchRequestSchema } from './worker-protocol';

const detector = createPitchDetector();

self.addEventListener('message', (event: MessageEvent<unknown>) => {
  const request = pitchRequestSchema.safeParse(event.data);
  if (!request.success) {
    self.postMessage({ kind: 'error', id: -1 }, { transfer: [] });
    return;
  }
  const { kind, id, samples, sampleRate } = request.data;
  try {
    if (kind === 'reference') {
      self.postMessage(
        { kind, id, track: analyzeReferenceSamples(samples, sampleRate) },
        { transfer: [] },
      );
    } else {
      self.postMessage(
        { kind, id, pitch: detectPitchFromSamples(detector, samples, sampleRate) },
        { transfer: [] },
      );
    }
  } catch {
    self.postMessage({ kind: 'error', id }, { transfer: [] });
  }
});
