import '@/android-remote/style.css';

import { z } from 'zod';

import { browserView } from '@/android-remote/browser';
import { playbackView } from '@/android-remote/playback';
import {
  createTranslator,
  element,
  button,
  request,
  reportFailure,
  PairingRequired,
  isTranslationKey,
} from '@/android-remote/runtime';
import type { QueueEdit } from '@/bridge/prepared-queue';
import {
  remoteSnapshotSchema,
  type RemoteAction,
  type RemoteSnapshot,
} from '@/bridge/prepared-remote-schema';

z.config({ jitless: true });

type Tab = 'playback' | 'library' | 'queue';
function createPhone(root: HTMLElement) {
  const i18n = createTranslator();
  const { t } = i18n;
  const main = element(
    'main',
    'mx-auto max-w-2xl space-y-5 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(6rem,env(safe-area-inset-bottom))]',
  );
  const header = element('header', 'flex items-center justify-between gap-3');
  header.append(element('h1', 'text-xl font-bold', 'Nightingale'));
  const connection = element('p', 'text-xs text-muted', t('android.remote.connecting'));
  connection.setAttribute('role', 'status');
  header.append(connection);
  const notice = element(
    'p',
    'pointer-events-none fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-2xl break-words rounded-lg border border-border bg-card p-3 text-sm',
  );
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  notice.hidden = true;
  const retry = button(t('android.remote.retry'), () => {
    void connect();
  });
  retry.dataset.i18n = 'android.remote.retry';
  retry.hidden = true;
  const actions = {
    play: (action: RemoteAction) => {
      void send('/api/action', action, action.type === 'play');
    },
    queue: (edit: QueueEdit) => {
      void send('/api/queue', edit);
    },
  };
  const playback = playbackView(t, actions.play);
  const library = browserView('library', t, actions, showError);
  const queue = browserView('queue', t, actions, showError);
  const nav = element(
    'nav',
    'fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 gap-2 border-t border-border bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
  );
  nav.setAttribute('aria-label', t('android.remote.title'));
  const tabs = {
    playback: button(t('android.remote.playback'), () => selectTab('playback')),
    library: button(t('android.remote.library'), () => selectTab('library')),
    queue: button(t('android.queue.title'), () => selectTab('queue')),
  };
  tabs.playback.dataset.i18n = 'android.remote.playback';
  tabs.library.dataset.i18n = 'android.remote.library';
  tabs.queue.dataset.i18n = 'android.queue.title';
  nav.append(...Object.values(tabs));
  main.append(header, notice, retry, playback.section, library.section, queue.section);
  root.append(main, nav);
  let tab: Tab = 'playback';
  let snapshot: RemoteSnapshot | null = null;
  let pending = false;
  let events: EventSource | null = null;
  let clock: number | null = null;
  let checking = false;
  let noticeTimer: number | null = null;

  function clearNoticeTimer() {
    if (noticeTimer !== null) {
      window.clearTimeout(noticeTimer);
      noticeTimer = null;
    }
  }
  function showQueued() {
    clearNoticeTimer();
    notice.textContent = t('android.remote.queued');
    notice.hidden = false;
    noticeTimer = window.setTimeout(() => {
      noticeTimer = null;
      notice.hidden = true;
    }, 2000);
  }
  function showError(error: unknown) {
    clearNoticeTimer();
    notice.textContent = reportFailure(t, error);
    notice.hidden = false;
    retry.hidden = error instanceof PairingRequired;
  }
  function setBusy(value: boolean) {
    pending = value;
    const unavailable =
      value || snapshot?.available !== true || events?.readyState !== EventSource.OPEN;
    playback.setBusy(unavailable);
    library.setBusy(unavailable);
    queue.setBusy(unavailable);
  }
  function selectTab(next: Tab) {
    clearNoticeTimer();
    notice.hidden = true;
    library.stop();
    queue.stop();
    tab = next;
    playback.section.hidden = tab !== 'playback';
    library.section.hidden = tab !== 'library';
    queue.section.hidden = tab !== 'queue';
    for (const [key, tabButton] of Object.entries(tabs)) {
      tabButton.setAttribute('aria-current', String(key === tab));
      tabButton.classList.toggle('border-primary', key === tab);
    }
    if (tab === 'library') {
      void library.refresh();
    } else if (tab === 'queue') {
      void queue.refresh();
    }
  }
  function refreshClock() {
    if (clock !== null) {
      window.clearInterval(clock);
      clock = null;
    }
    if (!document.hidden && snapshot?.playback?.progress.playing === true) {
      clock = window.setInterval(() => playback.tick(), 500);
    }
  }
  function updateLanguage(language: string) {
    if (!i18n.change(language)) {
      return;
    }
    for (const node of root.querySelectorAll(
      '[data-i18n],[data-i18n-label],[data-i18n-placeholder]',
    )) {
      updateLabel(node);
    }
    selectTab(tab);
  }
  function updateLabel(node: Element) {
    if (!(node instanceof HTMLElement)) {
      return;
    }
    const key = node.dataset.i18n;
    if (key !== undefined && isTranslationKey(key)) {
      node.textContent = t(key);
    }
    const label = node.dataset.i18nLabel;
    if (label !== undefined && isTranslationKey(label)) {
      node.setAttribute('aria-label', t(label));
    }
    const placeholder = node.dataset.i18nPlaceholder;
    if (placeholder !== undefined && isTranslationKey(placeholder)) {
      node.setAttribute('placeholder', t(placeholder));
    }
  }
  function availabilityNotice(next: RemoteSnapshot, previous: RemoteSnapshot | null) {
    if (!next.available) {
      notice.textContent = t('android.remote.foreground');
      notice.hidden = false;
    } else if (previous?.available === false) {
      notice.hidden = true;
    }
  }
  function apply(next: RemoteSnapshot) {
    const previous = snapshot;
    snapshot = next;
    updateLanguage(next.language);
    playback.update(next.playback);
    setBusy(pending);
    refreshClock();
    availabilityNotice(next, previous);
    if (previous?.queueRevision !== next.queueRevision && tab === 'queue') {
      void queue.refresh();
    }
    if (previous?.libraryRevision !== next.libraryRevision && tab === 'library') {
      void library.refresh();
    }
  }
  async function send(path: string, body: RemoteAction | QueueEdit, showPlayback = false) {
    if (pending) {
      return;
    }
    setBusy(true);
    notice.hidden = true;
    try {
      await request(path, body);
      if (showPlayback) {
        selectTab('playback');
      }
      if ('kind' in body && body.kind === 'add') {
        showQueued();
      }
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }
  async function checkConnection() {
    if (checking) {
      return;
    }
    checking = true;
    try {
      apply(remoteSnapshotSchema.parse(await request('/api/state')));
    } catch (error) {
      showError(error);
      if (error instanceof PairingRequired) {
        events?.close();
      }
    } finally {
      checking = false;
    }
  }
  function openEvents() {
    events?.close();
    events = new EventSource('/api/events');
    events.addEventListener('open', () => {
      connection.textContent = t('android.remote.connected');
      setBusy(pending);
      notice.hidden = true;
      retry.hidden = true;
    });
    events.addEventListener('message', (event) => {
      try {
        const data: unknown = JSON.parse(String(event.data));
        apply(remoteSnapshotSchema.parse(data));
      } catch (error) {
        showError(error);
      }
    });
    events.addEventListener('error', () => {
      connection.textContent = t('android.remote.offline');
      setBusy(pending);
      retry.hidden = false;
      void checkConnection();
    });
  }
  async function connect() {
    events?.close();
    events = null;
    setBusy(pending);
    try {
      const params = new URLSearchParams(location.hash.slice(1));
      const token = params.get('pair');
      if (token !== null) {
        history.replaceState(null, '', location.pathname);
        await request('/pair', { token });
      }
      apply(remoteSnapshotSchema.parse(await request('/api/state')));
      openEvents();
    } catch (error) {
      showError(error);
      connection.textContent = t('android.remote.offline');
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      events?.close();
      library.stop();
      queue.stop();
      refreshClock();
      return;
    }
    void connect();
    if (tab !== 'playback') {
      selectTab(tab);
    }
  });
  window.addEventListener('hashchange', () => {
    void connect();
  });
  window.addEventListener('pagehide', () => {
    clearNoticeTimer();
    events?.close();
    library.stop();
    queue.stop();
    if (clock !== null) {
      clearInterval(clock);
    }
  });
  selectTab('playback');
  void connect();
}

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing remote application root');
}
createPhone(root);
