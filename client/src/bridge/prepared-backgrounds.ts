import { t } from '@/i18n';
import type { CustomBackground } from '@/types/CustomBackground';
import type { CustomBackgroundKind } from '@/types/CustomBackgroundKind';

import { loadPreparedConfig, savePreparedConfig } from './prepared-config';

function backgroundKind(name: string): CustomBackgroundKind {
  const extension = name.split('.').at(-1)?.toLowerCase();
  if (['jpg', 'jpeg', 'png', 'webp'].includes(extension ?? '')) {
    return 'image';
  }
  if (['mp4', 'webm'].includes(extension ?? '')) {
    return 'video';
  }
  if (['glsl', 'frag', 'fs'].includes(extension ?? '')) {
    return 'shader';
  }
  throw new Error(t('android.background.unsupported'));
}

async function store(
  operation: 'get' | 'put' | 'delete',
  id: string,
  file?: Blob,
): Promise<unknown> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('nightingale-backgrounds', 1);
    request.addEventListener('upgradeneeded', () => request.result.createObjectStore('files'), {
      once: true,
    });
    request.addEventListener('success', () => resolve(request.result), { once: true });
    request.addEventListener('error', () => reject(request.error), { once: true });
  });
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const transaction = db.transaction('files', operation === 'get' ? 'readonly' : 'readwrite');
      const files = transaction.objectStore('files');
      let request: IDBRequest;
      if (operation === 'get') {
        request = files.get(id);
      } else if (operation === 'delete') {
        request = files.delete(id);
      } else {
        request = files.put(file, id);
      }
      transaction.addEventListener(
        'complete',
        () => {
          const value: unknown = request.result;
          resolve(value);
        },
        { once: true },
      );
      transaction.addEventListener('error', () => reject(transaction.error), { once: true });
      transaction.addEventListener(
        'abort',
        () => reject(transaction.error ?? new Error(t('android.background.storageError'))),
        { once: true },
      );
    });
  } finally {
    db.close();
  }
}

export async function addPreparedBackground(name: string, source: File | string) {
  const config = loadPreparedConfig();
  const id = crypto.randomUUID();
  let background: CustomBackground;
  if (typeof source === 'string') {
    const url = new URL(source);
    if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') {
      throw new Error(t('android.background.https'));
    }
    background = {
      id,
      name,
      background_type: backgroundKind(url.pathname),
      source: { kind: 'url', url: url.href },
    };
  } else {
    const kind = backgroundKind(source.name);
    const limit = kind === 'shader' ? 256 * 1024 : 128 * 1024 * 1024;
    if (source.size > limit) {
      throw new Error(t('android.background.tooLarge'));
    }
    await store('put', id, source);
    background = {
      id,
      name,
      background_type: kind,
      source: { kind: 'managed', file_name: source.name },
    };
  }
  try {
    return savePreparedConfig({
      ...config,
      custom_backgrounds: [...config.custom_backgrounds, background],
    });
  } catch (error) {
    if (typeof source !== 'string') {
      await store('delete', id);
    }
    throw error;
  }
}

export async function removePreparedBackground(id: string) {
  const config = loadPreparedConfig();
  const saved = savePreparedConfig({
    ...config,
    custom_backgrounds: config.custom_backgrounds.filter((item) => item.id !== id),
    last_background:
      config.last_background?.kind === 'custom' && config.last_background.id === id
        ? null
        : config.last_background,
  });
  await store('delete', id);
  return saved;
}

export async function readPreparedBackground(id: string): Promise<Blob> {
  const file = await store('get', id);
  if (!(file instanceof Blob)) {
    throw new Error(t('android.background.missing'));
  }
  return file;
}
