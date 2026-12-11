import { useMutation, useQuery } from '@tanstack/react-query';
import { Maximize, Minimize } from 'lucide-react';
import { useEffect } from 'react';
import { toast } from 'sonner';

import { FULLSCREEN_CHANGE_EVENT, isFullScreen, setFullScreen } from '@/bridge/fullScreen';
import { t, useTranslation } from '@/i18n';
import { Button } from '@/shared/components/ui/button';

export function PlayerFullscreenToggle() {
  useTranslation();
  const { data: fullscreen = false, refetch } = useQuery({
    queryKey: ['android-fullscreen'],
    queryFn: isFullScreen,
  });
  const { mutate: toggle, isLoading: pending } = useMutation({
    mutationFn: () => setFullScreen(!fullscreen),
    onSuccess: () => refetch(),
    onError: () => toast.error(t('android.fullscreen.failed')),
  });

  useEffect(() => {
    const refresh = () => void refetch();
    window.addEventListener(FULLSCREEN_CHANGE_EVENT, refresh);
    document.addEventListener('fullscreenchange', refresh);
    return () => {
      window.removeEventListener(FULLSCREEN_CHANGE_EVENT, refresh);
      document.removeEventListener('fullscreenchange', refresh);
    };
  }, [refetch]);
  const label = t(fullscreen ? 'android.fullscreen.exit' : 'android.fullscreen.enter');

  return (
    <Button
      variant="secondary"
      size="icon"
      className="pointer-events-auto fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(4rem,env(safe-area-inset-left))] z-[60] min-h-11 min-w-11 shadow-lg"
      aria-label={label}
      title={label}
      aria-pressed={fullscreen}
      disabled={pending}
      onClick={() => toggle()}
    >
      {fullscreen ? <Minimize /> : <Maximize />}
    </Button>
  );
}
