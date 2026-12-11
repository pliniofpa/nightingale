import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toast } from 'sonner';

import {
  loadPreparedRemoteInfo,
  onPreparedRemoteChanged,
  onPreparedRemoteClients,
  onPreparedRemoteRequest,
  setPreparedRemoteHost,
  type PreparedRemoteInfo,
} from '@/bridge/prepared-remote';
import type { RemoteAction } from '@/bridge/prepared-remote-schema';
import { t, useLocale } from '@/i18n';
import { useLatestRef } from '@/shared/hooks/use-latest-ref';

const key = ['prepared-remote-info'];
export function usePreparedRemoteInfo() {
  return useQuery({ queryKey: key, queryFn: loadPreparedRemoteInfo, refetchOnWindowFocus: true });
}
export function reportRemoteError(error: unknown) {
  toast.error(
    t('android.remote.failed', {
      error: error instanceof Error ? error.message : JSON.stringify(error),
    }),
  );
}

export function usePreparedRemote(handle: (action: RemoteAction) => Promise<void>) {
  const client = useQueryClient();
  const handleRef = useLatestRef(handle);
  const locale = useLocale();
  useEffect(() => {
    let cancelled = false;
    const unlisteners: (() => void)[] = [];
    const keep = (unlisten: () => void) => {
      if (cancelled) {
        unlisten();
      } else {
        unlisteners.push(unlisten);
      }
    };
    const refresh = () => {
      void client.invalidateQueries({ queryKey: key });
    };
    const setup = async () => {
      keep(
        await onPreparedRemoteRequest(
          'library',
          (action) => handleRef.current(action),
          reportRemoteError,
        ),
      );
      keep(
        await onPreparedRemoteClients((connected) =>
          client.setQueryData<PreparedRemoteInfo>(key, (previous) =>
            previous === undefined ? undefined : { ...previous, connected },
          ),
        ),
      );
      keep(
        await onPreparedRemoteChanged('queue', () => {
          void client.invalidateQueries({ queryKey: ['prepared-queue'] });
        }),
      );
      keep(
        await onPreparedRemoteChanged('library', () => {
          void client.invalidateQueries({ queryKey: ['prepared-library'] });
        }),
      );
      keep(await onPreparedRemoteChanged('ready', refresh));
      if (!cancelled) {
        await setPreparedRemoteHost(!document.hidden, locale);
      }
    };
    const visibility = () => {
      void setPreparedRemoteHost(!document.hidden, locale).catch(reportRemoteError);
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('nightingale:network-change', refresh);
    void setup().catch(reportRemoteError);
    return () => {
      cancelled = true;
      void setPreparedRemoteHost(false, locale).catch(reportRemoteError);
      for (const unlisten of unlisteners) {
        unlisten();
      }
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('nightingale:network-change', refresh);
    };
  }, [client, handleRef, locale]);
}
