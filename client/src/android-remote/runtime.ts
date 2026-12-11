import { catalogs } from 'virtual:phone-translations';
import { z } from 'zod';

import type { TranslationKey } from '@/i18n';

export type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;
export function isTranslationKey(key: string): key is TranslationKey {
  return Object.hasOwn(catalogs.en, key);
}
export function createTranslator() {
  let locale =
    Object.keys(catalogs).find((key) => navigator.language.toLowerCase().startsWith(key)) ?? 'en';
  const t: Translate = (key, values = {}) =>
    (catalogs[locale][key] ?? catalogs.en[key] ?? key).replace(
      /\{\{(\w+)\}\}/g,
      (placeholder, name: string) => String(values[name] ?? placeholder),
    );
  const change = (next: string) => {
    const selected = Object.hasOwn(catalogs, next) ? next : 'en';
    if (selected === locale) {
      return false;
    }
    locale = selected;
    document.documentElement.lang = locale;
    return true;
  };
  document.documentElement.lang = locale;
  return { t, change };
}

export class PairingRequired extends Error {}
export async function request(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (response.status === 401) {
    throw new PairingRequired();
  }
  if (!response.ok) {
    const raw: unknown = await response.json().catch(() => null);
    const error = z.object({ error: z.string() }).safeParse(raw);
    throw new Error(error.success ? error.data.error : `HTTP ${response.status}`);
  }
  return response.status === 204 ? null : response.json();
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string,
) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}
export const BUTTON =
  'min-h-11 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold focus-visible:outline-primary';
export function button(text: string, click: () => void, label?: string) {
  const node = element('button', BUTTON, text);
  node.type = 'button';
  node.addEventListener('click', click);
  if (label !== undefined) {
    node.setAttribute('aria-label', label);
  }
  return node;
}
export function seconds(value: number) {
  const whole = Math.max(0, Math.floor(value));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
export function reportFailure(t: Translate, error: unknown) {
  return error instanceof PairingRequired
    ? t('android.remote.pairAgain')
    : t('android.remote.failed', {
        error: error instanceof Error ? error.message : JSON.stringify(error),
      });
}
