import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';

import { onPreparedBack } from '@/bridge/prepared';
import { t } from '@/i18n';

export function usePlayerBack() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (location.pathname === '/') {
      return undefined;
    }
    let disposed = false;
    let unregister: (() => Promise<void>) | undefined;
    const report = () => toast.error(t('android.playback.backError'));
    void onPreparedBack(() => {
      if (
        location.pathname === '/settings' &&
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return;
      }
      void navigate(
        location.pathname === '/settings' && new URLSearchParams(location.search).has('playback')
          ? '/playback'
          : '/',
        { replace: true },
      );
    })
      .then((remove) => {
        if (disposed) {
          void remove().catch(report);
        } else {
          unregister = remove;
        }
        return undefined;
      })
      .catch(report);
    return () => {
      disposed = true;
      if (unregister) {
        void unregister().catch(report);
      }
    };
  }, [location.pathname, location.search, navigate]);
}
