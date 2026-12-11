import { XIcon } from 'lucide-react';
import { useRef } from 'react';

import { t, useTranslation } from '@/i18n';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { cn } from '@/shared/utils/cn';

export function SearchInput({
  value,
  onValueChange,
  label,
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  className?: string;
}) {
  useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className={cn('relative min-w-0', className)}>
      <Input
        ref={inputRef}
        className="h-11 pr-12"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        placeholder={label}
        aria-label={label}
      />
      {value !== '' && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute inset-y-0 end-0 min-h-11 min-w-11"
          aria-label={t('remote.queue.clearSearch')}
          title={t('remote.queue.clearSearch')}
          onClick={() => {
            onValueChange('');
            inputRef.current?.focus();
          }}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}
