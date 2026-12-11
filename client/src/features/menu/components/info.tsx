import { useRef } from 'react';

import { AboutContent } from '@/features/about/about-content';
import { useDialog } from '@/features/menu/hooks/use-dialog';
import { useDialogNav } from '@/features/menu/hooks/use-dialog-nav';
import { t, useTranslation } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import { cn } from '@/shared/utils/cn';

export const InfoDialog = () => {
  useTranslation();
  const { mode, close } = useDialog();
  const containerRef = useRef<HTMLDivElement>(null);
  const open = mode === 'about';
  const { focusedIndex } = useDialogNav({
    open,
    itemCount: 3,
    onBack: close,
    containerRef,
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <div ref={containerRef} className="contents">
          <DialogHeader>
            <DialogTitle className="text-2xl">Nightingale</DialogTitle>
          </DialogHeader>
          <AboutContent
            linkClassName={(index) =>
              cn(
                'focus-visible:ring-0 focus-visible:border-transparent',
                focusedIndex === index &&
                  (index === 0
                    ? 'outline-2 outline-primary outline-offset-2'
                    : 'ring-2 ring-primary'),
              )
            }
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={close}
              className={cn(
                'focus-visible:ring-0 focus-visible:border-transparent',
                focusedIndex === 2 && 'ring-2 ring-primary',
              )}
            >
              {t('common.actions.close')}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
};
