import { FilePlus2, FolderPlus } from 'lucide-react';
import { useRef } from 'react';

import type { PreparedImportReport } from '@/bridge/prepared';
import { t, tp } from '@/i18n';
import { Button } from '@/shared/components/ui/button';

export function SongImport({
  busy,
  importing,
  progress,
  report,
  onFiles,
  onFolder,
}: {
  busy: boolean;
  importing: boolean;
  progress: number;
  report: PreparedImportReport | undefined;
  onFiles: (files: File[]) => void;
  onFolder: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <section
      aria-label={t('android.library.importLabel')}
      className="space-y-3 rounded-xl border bg-card p-4"
    >
      <p className="text-sm text-muted-foreground" id="import-help">
        {t('android.library.batchImportHelp')}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} className="min-h-11" onClick={() => input.current?.click()}>
          <FilePlus2 />
          {t('android.library.importFiles')}
        </Button>
        <Button disabled={busy} className="min-h-11" variant="outline" onClick={onFolder}>
          <FolderPlus />
          {t('android.library.importFolder')}
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-describedby="import-help"
        aria-label={t('android.library.importFiles')}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (files.length > 0) {
            onFiles(files);
          }
        }}
      />
      {importing && (
        <div aria-live="polite">
          <output>{t('android.library.importing', { progress })}</output>
          <progress
            className="mt-2 w-full"
            value={progress}
            max={100}
            aria-label={t('android.library.importProgress')}
          />
        </div>
      )}
      {report && (
        <div aria-live="polite" className="text-sm">
          <p>{tp('android.library.importedSongs', report.imported)}</p>
          {report.failed.length > 0 && (
            <details>
              <summary className="cursor-pointer py-2">
                {tp('android.library.failedSongs', report.failed.length)}
              </summary>
              <ul className="max-h-40 overflow-auto text-muted-foreground">
                {[...new Set(report.failed)].map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
