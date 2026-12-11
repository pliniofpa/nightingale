import { element, button, seconds, type Translate } from '@/android-remote/runtime';
import type { PlaybackControl } from '@/bridge/playback-remote-schema';
import type { RemoteAction, RemotePlayback } from '@/bridge/prepared-remote-schema';

function slider(
  t: Translate,
  key: 'android.remote.master' | 'android.remote.guide',
  commit: (value: number) => void,
) {
  const label = element('label', 'grid gap-1');
  const caption = element('span', 'text-sm text-muted');
  caption.dataset.i18n = key;
  caption.textContent = t(key);
  const row = element('div', 'flex items-center gap-3');
  const input = element('input', 'min-w-0 flex-1');
  input.type = 'range';
  input.min = '0';
  input.max = '100';
  input.step = '1';
  input.setAttribute('aria-label', t(key));
  input.dataset.i18nLabel = key;
  const output = element('output', 'min-w-12 text-right tabular-nums');
  input.addEventListener('pointerdown', () => {
    input.dataset.editing = 'true';
  });
  input.addEventListener('pointerup', () => {
    input.dataset.editing = 'false';
  });
  input.addEventListener('pointercancel', () => {
    input.dataset.editing = 'false';
  });
  input.addEventListener('input', () => {
    output.textContent = `${input.value}%`;
  });
  input.addEventListener('change', () => {
    input.dataset.editing = 'false';
    commit(Number(input.value) / 100);
  });
  row.append(input, output);
  label.append(caption, row);
  return { label, input, output };
}
function select(
  t: Translate,
  key: 'android.remote.mic' | 'android.remote.theme',
  commit: (value: string) => void,
) {
  const label = element('label', 'grid min-w-0 gap-2');
  const caption = element('span', 'text-sm text-muted', t(key));
  caption.dataset.i18n = key;
  const input = element(
    'select',
    'min-h-11 w-full min-w-0 rounded-lg border border-border bg-card p-2',
  );
  input.addEventListener('change', () => commit(input.value));
  label.append(caption, input);
  return { label, input };
}
function options(
  selectInput: HTMLSelectElement,
  choices: readonly { key: string; label: string }[],
  selected: string,
) {
  const key = JSON.stringify(choices);
  if (selectInput.dataset.options !== key) {
    selectInput.replaceChildren(
      ...choices.map((choice) => {
        const option = element('option', '', choice.label);
        option.value = choice.key;
        return option;
      }),
    );
    selectInput.dataset.options = key;
  }
  selectInput.value = selected;
}
function updateVolume(control: ReturnType<typeof slider>, volume: number) {
  if (control.input.dataset.editing !== 'true') {
    control.input.value = String(Math.round(volume * 100));
    control.output.textContent = `${control.input.value}%`;
  }
}

export function playbackView(t: Translate, send: (action: RemoteAction) => void) {
  const section = element('section', 'space-y-4');
  const title = element('h2', 'text-xl font-bold');
  const artist = element('p', 'text-sm text-muted');
  const phase = element('output', 'text-sm text-muted');
  const idle = element('p', 'rounded-xl bg-card p-4 text-muted', t('android.remote.idle'));
  idle.dataset.i18n = 'android.remote.idle';
  const controls = element('div', 'space-y-4 rounded-xl border border-border bg-card p-4');
  const clock = element('p', 'tabular-nums text-muted');
  const seek = element('input', 'w-full');
  seek.type = 'range';
  seek.min = '0';
  seek.max = '0';
  seek.step = '0.1';
  seek.setAttribute('aria-label', t('android.remote.position'));
  let playback: RemotePlayback | null = null;
  let anchor = 0;
  let busy = false;
  let seekDraft = false;
  const position = () => {
    if (playback === null) {
      return 0;
    }
    const progress = playback.progress;
    return (
      Math.min(
        progress.durationMs,
        progress.positionMs + (progress.playing ? performance.now() - anchor : 0),
      ) / 1000
    );
  };
  const control = (value: PlaybackControl) => send({ type: 'control', control: value });
  const command = (value: 'pause' | 'resume' | 'next' | 'exit') =>
    send({ type: 'command', command: value });
  seek.addEventListener('input', () => {
    seekDraft = true;
    clock.textContent = `${seconds(Number(seek.value))} / ${seconds(Number(seek.max))}`;
  });
  seek.addEventListener('change', () => {
    control({ type: 'seek', positionMs: Math.round(Number(seek.value) * 1000) });
    seekDraft = false;
  });
  const transport = element('div', 'grid grid-cols-5 gap-2');
  const pause = button(
    '▶',
    () => command(playback?.progress.paused === true ? 'resume' : 'pause'),
    t('common.actions.pause'),
  );
  const previous = button(
    '⏮',
    () => {
      const target = playback?.progress.previousLineMs;
      if (target !== null && target !== undefined) {
        control({ type: 'seek', positionMs: target });
      }
    },
    t('playback.playbackTransportControls.previousLyricLine'),
  );
  const next = button(
    '⏭',
    () => {
      const target = playback?.progress.nextLineMs;
      if (target !== null && target !== undefined) {
        control({ type: 'seek', positionMs: target });
      }
    },
    t('playback.playbackTransportControls.nextLyricLine'),
  );
  const back = button(
    '−1',
    () => control({ type: 'seek', positionMs: Math.round(Math.max(0, position() - 1) * 1000) }),
    t('playback.playbackTransportControls.jump1SecondBack'),
  );
  const forward = button(
    '+1',
    () => control({ type: 'seek', positionMs: Math.round((position() + 1) * 1000) }),
    t('playback.playbackTransportControls.jump1SecondForward'),
  );
  previous.dataset.i18nLabel = 'playback.playbackTransportControls.previousLyricLine';
  next.dataset.i18nLabel = 'playback.playbackTransportControls.nextLyricLine';
  back.dataset.i18nLabel = 'playback.playbackTransportControls.jump1SecondBack';
  forward.dataset.i18nLabel = 'playback.playbackTransportControls.jump1SecondForward';
  seek.dataset.i18nLabel = 'android.remote.position';
  transport.append(previous, back, pause, forward, next);
  const skips = element('div', 'flex flex-wrap gap-2');
  const intro = button(t('android.remote.skipIntro'), () => control({ type: 'skip-intro' }));
  intro.dataset.i18n = 'android.remote.skipIntro';
  const outro = button(t('android.remote.skipOutro'), () => control({ type: 'skip-outro' }));
  outro.dataset.i18n = 'android.remote.skipOutro';
  const nextSong = button(t('android.remote.nextSong'), () => command('next'));
  nextSong.dataset.i18n = 'android.remote.nextSong';
  const exit = button(t('android.remote.end'), () => command('exit'));
  exit.dataset.i18n = 'android.remote.end';
  skips.append(intro, outro, nextSong, exit);
  const detail = element('details', 'rounded-xl border border-border p-4');
  const summary = element('summary', 'cursor-pointer font-semibold', t('android.remote.settings'));
  summary.dataset.i18n = 'android.remote.settings';
  const settings = element('div', 'mt-4 grid gap-4');
  const master = slider(t, 'android.remote.master', (volume) =>
    control({ type: 'set-master-volume', volume }),
  );
  const guide = slider(t, 'android.remote.guide', (volume) =>
    control({ type: 'set-guide-volume', volume }),
  );
  const mic = select(t, 'android.remote.mic', (deviceId) => {
    if (deviceId === 'off') {
      if (playback?.options.micEnabled === true) {
        control({ type: 'toggle-mic' });
      }
    } else {
      control({ type: 'select-mic', deviceId });
    }
  });
  const theme = select(t, 'android.remote.theme', (key) => control({ type: 'select-theme', key }));
  const monitor = button(t('android.remote.monitor'), () => control({ type: 'toggle-monitoring' }));
  settings.append(master.label, guide.label, mic.label, monitor, theme.label);
  detail.append(summary, settings);
  controls.append(clock, seek, transport, skips, detail);
  section.append(title, artist, phase, idle, controls);
  function tick() {
    if (playback === null || seekDraft) {
      return;
    }
    const time = position();
    seek.value = String(time);
    clock.textContent = `${seconds(time)} / ${seconds(playback.progress.durationMs / 1000)}`;
  }
  function lockControls(ready: boolean) {
    for (const input of controls.querySelectorAll('button,input,select')) {
      if (
        input instanceof HTMLButtonElement ||
        input instanceof HTMLInputElement ||
        input instanceof HTMLSelectElement
      ) {
        input.disabled = !ready;
      }
    }
  }
  function enabled() {
    const ready = playback?.progress.active === true && !busy;
    lockControls(ready);
    if (playback === null) {
      return;
    }
    previous.disabled = !ready || playback.progress.previousLineMs === null;
    next.disabled = !ready || playback.progress.nextLineMs === null;
    pause.disabled = !ready || playback.progress.finished;
    mic.input.disabled = !ready || playback.options.multiplayer;
    monitor.disabled =
      !ready || playback.options.multiplayer || !playback.options.micMonitorAvailable;
  }
  function updateOptions(playbackOptions: RemotePlayback['options']) {
    options(
      mic.input,
      [
        { key: 'off', label: t('android.remote.off') },
        ...playbackOptions.microphones.map((device) => ({
          key: device.deviceId,
          label: device.label,
        })),
      ],
      playbackOptions.micEnabled ? (playbackOptions.selectedMicId ?? 'off') : 'off',
    );
    options(theme.input, playbackOptions.themes, playbackOptions.themeKey);
    theme.label.hidden = playbackOptions.themes.length === 0;
    monitor.hidden = !playbackOptions.micMonitorAvailable;
    monitor.textContent = `${t('android.remote.monitor')}: ${t(playbackOptions.micMonitorEnabled ? 'android.remote.on' : 'android.remote.off')}`;
    monitor.setAttribute('aria-pressed', String(playbackOptions.micMonitorEnabled));
  }
  function updatePhase(progress: RemotePlayback['progress']) {
    phase.hidden = progress.active && !progress.finished;
    phase.textContent = t(progress.finished ? 'android.remote.finished' : 'android.remote.loading');
  }
  function update(nextPlayback: RemotePlayback | null) {
    playback = nextPlayback;
    anchor = performance.now();
    controls.hidden = playback === null;
    idle.hidden = playback !== null;
    phase.hidden = playback === null;
    title.textContent = playback?.title ?? t('android.remote.playback');
    artist.textContent = playback?.artist ?? '';
    if (playback === null) {
      return;
    }
    const { progress, options: playbackOptions } = playback;
    updatePhase(progress);

    pause.textContent = progress.paused ? '▶' : 'Ⅱ';
    pause.setAttribute(
      'aria-label',
      t(progress.paused ? 'common.actions.play' : 'common.actions.pause'),
    );
    seek.max = String(progress.durationMs / 1000);
    intro.hidden = !progress.skipIntro;
    outro.hidden = !progress.skipOutro;
    nextSong.hidden = !progress.hasNext;
    guide.label.hidden = !playbackOptions.guideAvailable;
    updateVolume(master, playbackOptions.masterVolume);
    updateVolume(guide, playbackOptions.guideVolume);
    updateOptions(playbackOptions);
    tick();
    enabled();
  }
  return {
    section,
    update,
    tick,
    setBusy(value: boolean) {
      busy = value;
      enabled();
    },
  };
}
