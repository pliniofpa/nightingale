import {
  element,
  button,
  seconds,
  request,
  type Translate,
  reportFailure,
} from '@/android-remote/runtime';
import type { QueueEdit } from '@/bridge/prepared-queue';
import {
  remoteLibrarySchema,
  remoteQueueSchema,
  type RemoteSong,
  type RemoteQueueEntry,
  type RemoteAction,
} from '@/bridge/prepared-remote-schema';

type Row = { song: RemoteSong; queue: RemoteQueueEntry | null };
type Actions = { play: (action: RemoteAction) => void; queue: (edit: QueueEdit) => void };
function songCard(song: RemoteSong) {
  const card = element('article', 'min-w-0 space-y-3 rounded-xl border border-border bg-card p-4');
  card.append(
    element('h2', 'break-words font-semibold', song.title),
    element(
      'p',
      'break-words text-sm text-muted',
      [song.artist, song.album].filter((value) => value !== '').join(' · '),
    ),
    element('p', 'text-xs text-muted tabular-nums', seconds(song.durationSecs)),
  );
  return card;
}
function libraryCard(song: RemoteSong, t: Translate, actions: Actions) {
  const card = songCard(song);
  const controls = element('div', 'grid grid-cols-3 gap-2');
  controls.append(
    button(t('common.actions.play'), () => actions.play({ type: 'play', songId: song.id })),
    button(t('android.queue.back'), () =>
      actions.queue({ kind: 'add', songId: song.id, front: false }),
    ),
    button(t('android.queue.next'), () =>
      actions.queue({ kind: 'add', songId: song.id, front: true }),
    ),
  );
  card.append(controls);
  return card;
}
function queueCard(row: RemoteQueueEntry, total: number, t: Translate, actions: Actions) {
  const card = songCard(row.song);
  const controls = element('div', 'flex items-center gap-2');
  const up = button(
    '↑',
    () => actions.queue({ kind: 'move', id: row.id, targetIndex: row.index - 1 }),
    t('android.remote.moveUp', { title: row.song.title }),
  );
  up.disabled = row.index === 0;
  up.dataset.unavailable = String(up.disabled);
  const down = button(
    '↓',
    () => actions.queue({ kind: 'move', id: row.id, targetIndex: row.index + 1 }),
    t('android.remote.moveDown', { title: row.song.title }),
  );
  down.disabled = row.index >= total - 1;
  down.dataset.unavailable = String(down.disabled);
  const remove = button(
    '×',
    () => actions.queue({ kind: 'remove', id: row.id }),
    t('android.remote.remove', { title: row.song.title }),
  );
  remove.classList.add('ml-auto');
  controls.append(
    element('span', 'mr-auto text-sm text-muted', String(row.index + 1)),
    up,
    down,
    remove,
  );
  card.append(controls);
  return card;
}

async function load(
  kind: 'library' | 'queue',
  search: string,
  offset: number,
  signal: AbortSignal,
) {
  const data = await request(
    `/api/${kind}?${new URLSearchParams({ search, offset: String(offset) })}`,
    undefined,
    signal,
  );
  if (kind === 'library') {
    const page = remoteLibrarySchema.parse(data);
    return {
      rows: page.items.map((song) => ({ song, queue: null })),
      total: page.total,
      queueLength: 0,
    };
  }
  const page = remoteQueueSchema.parse(data);
  return {
    rows: page.items.map((queue) => ({ song: queue.song, queue })),
    total: page.total,
    queueLength: page.queueLength,
  };
}

export function browserView(
  kind: 'library' | 'queue',
  t: Translate,
  actions: Actions,
  report: (error: unknown) => void,
) {
  const section = element('section', 'space-y-4');
  const toolbar = element('div', 'flex flex-wrap gap-2');
  const playQueue = button(t('android.queue.play'), () => actions.play({ type: 'start-queue' }));
  playQueue.dataset.i18n = 'android.queue.play';
  const clear = button(t('android.remote.clear'), () => {
    if (window.confirm(t('playbackQueue.queueSidebar.clearPlaybackQueue2'))) {
      actions.queue({ kind: 'clear' });
    }
  });
  clear.dataset.i18n = 'android.remote.clear';
  const searchField = element('div', 'relative');
  const search = element(
    'input',
    'min-h-12 w-full rounded-xl border border-border bg-card p-3 pe-14 [&::-webkit-search-cancel-button]:appearance-none',
  );
  search.type = 'search';
  search.placeholder = t('library.libraryToolbar.searchSongs');
  search.setAttribute('aria-label', search.placeholder);
  search.dataset.i18nLabel = 'library.libraryToolbar.searchSongs';
  search.dataset.i18nPlaceholder = 'library.libraryToolbar.searchSongs';
  search.autocomplete = 'off';
  search.maxLength = 1024;
  const clearSearch = button(
    '×',
    () => {
      cancelSearchTimer();
      search.value = '';
      clearSearch.hidden = true;
      search.focus();
      void fetchPage();
    },
    t('remote.queue.clearSearch'),
  );
  clearSearch.className =
    'absolute end-1 top-1/2 min-h-11 min-w-11 -translate-y-1/2 rounded-lg text-muted focus-visible:outline-primary';
  clearSearch.dataset.i18nLabel = 'remote.queue.clearSearch';
  clearSearch.hidden = true;
  searchField.append(search, clearSearch);
  const status = element('p', 'text-sm text-muted');
  status.setAttribute('role', 'status');
  const list = element('div', 'grid gap-3');
  const more = button(t('android.remote.loadMore'), () => {
    void fetchPage(true);
  });
  more.dataset.i18n = 'android.remote.loadMore';
  if (kind === 'queue') {
    toolbar.append(playQueue, clear);
  }
  section.append(toolbar, searchField, status, list, more);
  let rows: Row[] = [];
  let total = 0;
  let queueLength = 0;
  let busy = false;
  let loading = false;
  let controller: AbortController | null = null;
  let timer: number | null = null;
  const lock = () => {
    for (const control of section.querySelectorAll('button')) {
      control.disabled = busy || loading || control.dataset.unavailable === 'true';
    }
    more.disabled = busy || loading;
    clearSearch.disabled = false;
    playQueue.disabled = busy || loading || queueLength === 0;
    clear.disabled = playQueue.disabled;
  };
  const render = () => {
    list.replaceChildren(
      ...rows.map((row) =>
        row.queue === null
          ? libraryCard(row.song, t, actions)
          : queueCard(row.queue, queueLength, t, actions),
      ),
    );
    status.textContent =
      rows.length === 0 ? t('android.remote.empty') : `${rows.length} / ${total}`;
    more.hidden = rows.length >= total;
    lock();
  };
  async function fetchPage(append = false) {
    controller?.abort();
    const active = new AbortController();
    controller = active;
    loading = true;
    lock();
    status.textContent = t('android.remote.loading');
    try {
      const page = await load(kind, search.value, append ? rows.length : 0, active.signal);
      if (active.signal.aborted) {
        return;
      }
      rows = append ? [...rows, ...page.rows] : page.rows;
      total = page.total;
      queueLength = page.queueLength;
      render();
    } catch (error) {
      if (!active.signal.aborted) {
        status.textContent = reportFailure(t, error);
        report(error);
      }
    } finally {
      if (controller === active) {
        loading = false;
        lock();
      }
    }
  }
  function cancelSearchTimer() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  }
  search.addEventListener('input', (event) => {
    clearSearch.hidden = search.value === '';
    if (event instanceof InputEvent && event.isComposing) {
      return;
    }
    cancelSearchTimer();
    timer = window.setTimeout(() => {
      timer = null;
      void fetchPage();
    }, 250);
  });
  return {
    section,
    refresh: () => fetchPage(),
    setBusy(value: boolean) {
      busy = value;
      lock();
    },
    stop() {
      controller?.abort();
      cancelSearchTimer();
    },
  };
}
