import { Play } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';

import { t } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu';

export function SongPlayButton({
  title,
  disabled,
  onPlay,
  onQueue,
}: {
  title: string;
  disabled: boolean;
  onPlay: () => void;
  onQueue: (front: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const gesture = useRef({ x: 0, y: 0, suppress: false });
  const cancel = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };
  useEffect(
    () => () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
      }
    },
    [],
  );
  const start = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    cancel();
    if (disabled || !event.isPrimary || event.button !== 0) {
      return;
    }
    gesture.current = { x: event.clientX, y: event.clientY, suppress: false };
    timer.current = window.setTimeout(() => {
      gesture.current.suppress = true;
      timer.current = null;
      setOpen(true);
    }, 1000);
  };
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          disabled={disabled}
          className="min-h-11"
          aria-label={t('android.library.playSong', { title })}
          title={t('android.queue.holdActions')}
          onPointerDown={start}
          onPointerMove={(event) => {
            if (
              timer.current !== null &&
              Math.hypot(event.clientX - gesture.current.x, event.clientY - gesture.current.y) > 8
            ) {
              gesture.current.suppress = true;
              cancel();
            }
          }}
          onPointerUp={cancel}
          onPointerCancel={() => {
            gesture.current.suppress = true;
            cancel();
          }}
          onPointerLeave={cancel}
          onContextMenu={(event) => {
            event.preventDefault();
            if (event.button === 2) {
              cancel();
              gesture.current.suppress = true;
              setOpen(true);
            }
          }}
          onClick={(event) => {
            cancel();
            if (gesture.current.suppress || open) {
              event.preventDefault();
              return;
            }
            onPlay();
          }}
        >
          <Play />
          {t('common.actions.play')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-44" align="end">
        <DropdownMenuItem disabled={disabled} className="min-h-11" onSelect={onPlay}>
          {t('common.actions.play')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={disabled} className="min-h-11" onSelect={() => onQueue(false)}>
          {t('android.queue.back')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={disabled} className="min-h-11" onSelect={() => onQueue(true)}>
          {t('android.queue.next')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
