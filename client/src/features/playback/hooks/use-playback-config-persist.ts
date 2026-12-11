/**
 * Keeps a ref to the latest app config so partial updates can be persisted
 * without listing `config` in callback dependency arrays.
 */

import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { toast } from 'sonner';

import { updateConfig } from '@/bridge/config';
import { t } from '@/i18n';
import { useLatestRef } from '@/shared/hooks/use-latest-ref';
import { CONFIG } from '@/shared/query-keys';
import type { AppConfig } from '@/types/AppConfig';

export function usePlaybackConfigPersist(config: AppConfig | null) {
  const queryClient = useQueryClient();
  const configRef = useLatestRef(config);

  const persistConfig = useCallback(
    (patch: Partial<AppConfig>) => {
      const current = queryClient.getQueryData<AppConfig>(CONFIG) ?? configRef.current;
      if (!current) {
        return;
      }

      const next = queryClient.setQueryData<AppConfig>(CONFIG, { ...current, ...patch });
      void updateConfig(patch)
        .then((savedConfig) => {
          if (queryClient.getQueryData(CONFIG) === next) {
            queryClient.setQueryData(CONFIG, savedConfig);
          }
          return undefined;
        })
        .catch((error: unknown) => {
          if (queryClient.getQueryData(CONFIG) === next) {
            void queryClient.invalidateQueries({ queryKey: CONFIG });
          }
          toast.error(
            t('shared.config.useConfigMutation.errorUpdatingTheLocalConfig', {
              value1: error instanceof Error ? error.message : String(error),
            }),
          );
        });
    },
    [configRef, queryClient],
  );

  return persistConfig;
}
