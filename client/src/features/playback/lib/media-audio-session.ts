import { t } from '@/i18n';

const MAX_STEM_DRIFT_SECONDS = 0.05;

type SessionCallbacks = {
  playing: (playing: boolean) => void;
  finished: () => void;
  failed: (error: string) => void;
};

const mediaError = (element: HTMLAudioElement): Error =>
  new Error(t('playback.audio.mediaError', { code: element.error?.code ?? 0 }));

function prepareMedia(element: HTMLAudioElement, url: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      element.removeEventListener('canplay', ready);
      element.removeEventListener('error', failed);
      signal.removeEventListener('abort', aborted);
    };
    const ready = () => {
      cleanup();
      resolve();
    };
    const failed = () => {
      cleanup();
      reject(mediaError(element));
    };
    const aborted = () => {
      cleanup();
      reject(new DOMException('Audio loading cancelled', 'AbortError'));
    };
    element.addEventListener('canplay', ready);
    element.addEventListener('error', failed);
    signal.addEventListener('abort', aborted, { once: true });
    element.preload = 'auto';
    element.src = url;
    element.load();
  });
}

export class MediaAudioSession {
  readonly instrumental = new Audio();
  readonly vocals: HTMLAudioElement | null;
  readonly ready: Promise<void>;
  private desiredPlaying = false;
  private starting = false;
  private disposed = false;
  private attempt = 0;
  private readonly listeners: (() => void)[] = [];

  constructor(
    paths: { instrumental: string; vocals: string | null },
    private readonly callbacks: SessionCallbacks,
    signal: AbortSignal,
  ) {
    this.vocals = paths.vocals === null ? null : new Audio();
    for (const element of this.elements()) {
      this.listen(element, 'waiting', () => this.buffering());
      this.listen(element, 'seeking', () => this.buffering());
      this.listen(element, 'canplay', () => this.startWhenReady());
      this.listen(element, 'seeked', () => this.startWhenReady());
      this.listen(element, 'error', () => {
        this.pause();
        this.callbacks.failed(mediaError(element).message);
      });
    }
    this.listen(this.instrumental, 'ended', () => {
      this.pause();
      this.callbacks.finished();
    });
    this.ready = Promise.all([
      prepareMedia(this.instrumental, paths.instrumental, signal),
      this.vocals !== null && paths.vocals !== null
        ? prepareMedia(this.vocals, paths.vocals, signal)
        : Promise.resolve(),
    ]).then(() => {
      if (!Number.isFinite(this.instrumental.duration) || this.instrumental.duration <= 0) {
        throw mediaError(this.instrumental);
      }
      return undefined;
    });
  }

  private elements() {
    return this.vocals === null ? [this.instrumental] : [this.instrumental, this.vocals];
  }

  private listen(element: HTMLAudioElement, event: string, listener: () => void) {
    element.addEventListener(event, listener);
    this.listeners.push(() => element.removeEventListener(event, listener));
  }

  private pauseElements() {
    this.attempt++;
    this.starting = false;
    for (const element of this.elements()) {
      element.pause();
    }
    this.callbacks.playing(false);
  }

  private buffering() {
    if (this.desiredPlaying) {
      this.pauseElements();
    }
  }

  private startWhenReady() {
    if (!this.desiredPlaying || this.starting || this.disposed) {
      return;
    }
    const elements = this.elements();
    if (elements.some((element) => element.seeking || element.readyState < 3)) {
      return;
    }
    const attempt = ++this.attempt;
    this.starting = true;
    void Promise.all(elements.map((element) => element.play()))
      .then(() => {
        if (attempt === this.attempt && !this.disposed) {
          this.starting = false;
          this.callbacks.playing(true);
        }
        return undefined;
      })
      .catch((error: unknown) => {
        if (attempt === this.attempt && !this.disposed) {
          this.pause();
          this.callbacks.failed(error instanceof Error ? error.message : String(error));
        }
      });
  }

  play() {
    this.desiredPlaying = true;
    this.startWhenReady();
  }

  pause() {
    this.desiredPlaying = false;
    this.pauseElements();
  }

  seek(time: number) {
    const elements = this.elements();
    if (!Number.isFinite(time) || elements.some((element) => !Number.isFinite(element.duration))) {
      return;
    }
    this.pauseElements();
    const position = Math.max(0, Math.min(this.instrumental.duration, time));
    for (const element of elements) {
      element.currentTime = Math.min(position, element.duration);
    }
    this.startWhenReady();
  }

  currentTime() {
    return this.instrumental.currentTime;
  }

  syncGuide() {
    const vocals = this.vocals;
    if (vocals === null || vocals.seeking || this.instrumental.seeking || vocals.ended) {
      return;
    }
    // The instrumental owns media time; independent decoders may drift after buffering.
    if (Math.abs(vocals.currentTime - this.currentTime()) > MAX_STEM_DRIFT_SECONDS) {
      vocals.currentTime = Math.min(this.currentTime(), vocals.duration);
    }
  }

  setVolumes(master: number, guide: number) {
    this.instrumental.volume = master;
    if (this.vocals !== null) {
      this.vocals.volume = master * guide;
    }
  }

  dispose() {
    this.disposed = true;
    this.pause();
    for (const remove of this.listeners) {
      remove();
    }
    for (const element of this.elements()) {
      element.removeAttribute('src');
      element.load();
    }
  }
}
