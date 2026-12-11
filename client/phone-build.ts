import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import type { Plugin } from 'vite';

export function phoneTranslations(): Plugin {
  const id = 'virtual:phone-translations';
  return {
    name: 'phone-translations',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (!/\.(js|css)$/.test(output.fileName)) {
          continue;
        }
        const source = output.type === 'chunk' ? output.code : output.source;
        this.emitFile({
          type: 'asset',
          fileName: `${output.fileName}.gz`,
          source: gzipSync(source, { level: 9 }),
        });
      }
    },
    resolveId(source) {
      return source === id ? `\0${id}` : undefined;
    },
    load(source) {
      if (source !== `\0${id}`) {
        return undefined;
      }
      const prefixes = [
        'android.remote.',
        'android.queue.',
        'common.actions.',
        'playback.playbackTransportControls.',
        'playback.playbackHud.',
        'playback.hud.',
        'remote.queue.',
        'settings.microphone.',
        'playbackQueue.queueSidebar.',
        'playbackQueue.queueList.',
        'library.libraryToolbar.searchSongs',
      ];
      const catalogs = Object.fromEntries(
        ['en', 'de', 'fr', 'zh-cn'].map((locale) => {
          const entries: unknown = JSON.parse(
            readFileSync(
              path.resolve(import.meta.dirname, `src/i18n/translations/${locale}.json`),
              'utf8',
            ),
          );
          if (typeof entries !== 'object' || entries === null) {
            throw new Error('Invalid translation catalog');
          }
          return [
            locale,
            Object.fromEntries(
              Object.entries(entries).filter(
                ([key, value]) =>
                  typeof value === 'string' && prefixes.some((prefix) => key.startsWith(prefix)),
              ),
            ),
          ];
        }),
      );
      return `export const catalogs = ${JSON.stringify(catalogs)};`;
    },
  };
}
