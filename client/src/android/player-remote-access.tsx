import { Smartphone } from 'lucide-react';
import type { ReactNode, CSSProperties } from 'react';

import { usePreparedRemoteInfo } from '@/android/use-prepared-remote';
import type { PreparedRemoteInfo } from '@/bridge/prepared-remote';
import { t, useTranslation } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/shared/components/ui/dialog';

function imageUrl(qr: string | null | undefined) {
  if (qr === null || qr === undefined) {
    return null;
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr)}`;
}

export function RemotePlaybackFrame({ children }: { children: ReactNode }) {
  const { data: info } = usePreparedRemoteInfo();
  const style: CSSProperties & { '--remote-qr-size': string } = {
    '--remote-qr-size': `${info?.inchCssPx ?? 96}px`,
  };
  const available = info?.url !== null && info?.url !== undefined;
  return (
    <main
      className="group/remote fixed inset-0 overflow-hidden bg-black text-white"
      data-remote={available}
      style={style}
    >
      {children}
    </main>
  );
}

function RemoteUnavailable({
  info,
  error,
}: {
  info: PreparedRemoteInfo | undefined;
  error: unknown;
}) {
  if (error !== null && error !== undefined) {
    return (
      <output>
        {t('android.remote.failed', {
          error: error instanceof Error ? error.message : JSON.stringify(error),
        })}
      </output>
    );
  }
  return (
    <output>
      {t(info?.available === false ? 'android.remote.unavailable' : 'android.remote.network')}
    </output>
  );
}

function RemoteBody({
  info,
  error,
  image,
}: {
  info: PreparedRemoteInfo | undefined;
  error: unknown;
  image: string | null;
}) {
  if (image === null) {
    return <RemoteUnavailable info={info} error={error} />;
  }
  return (
    <>
      <img src={image} alt={t('android.remote.scan')} className="mx-auto size-60" />
      <p className="text-sm text-muted-foreground">{t('android.remote.access')}</p>
      <p className="break-all text-xs select-all">{info?.url}</p>
    </>
  );
}

export function PlayerRemoteAccess({ badge = false }: { badge?: boolean }) {
  useTranslation();
  const { data: info, error } = usePreparedRemoteInfo();
  const image = imageUrl(info?.qrSvg);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className={
            badge
              ? 'absolute right-4 bottom-4 z-30 h-auto flex-col gap-1 bg-black/70 p-1.5 text-white'
              : 'min-h-11'
          }
          aria-label={t('android.remote.title')}
        >
          {badge && image !== null ? (
            <img
              src={image}
              alt={t('android.remote.scan')}
              className="size-[var(--remote-qr-size)]"
            />
          ) : (
            <Smartphone />
          )}
          <span className={badge ? 'text-xs' : undefined}>{t('android.remote.title')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{t('android.remote.title')}</DialogTitle>
        <DialogDescription>{t('android.remote.scan')}</DialogDescription>
        <RemoteBody info={info} error={error} image={image} />
      </DialogContent>
    </Dialog>
  );
}
