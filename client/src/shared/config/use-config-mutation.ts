import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { updateConfig } from '@/bridge/config';
import { t } from '@/i18n';
import { useConfig } from '@/shared/config/use-config';
import { CONFIG } from '@/shared/query-keys';

export const useConfigMutation = (enabled = true) => {
  const queryClient = useQueryClient();
  useConfig(enabled);

  return useMutation({
    mutationFn: updateConfig,
    onSuccess: (savedConfig) => {
      queryClient.setQueryData(CONFIG, savedConfig);
      void queryClient.invalidateQueries({ queryKey: CONFIG });
    },
    onError: (error: Error) => {
      toast.error(
        t('shared.config.useConfigMutation.errorUpdatingTheLocalConfig', { value1: error.message }),
      );
    },
  });
};
