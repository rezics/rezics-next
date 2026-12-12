import { cn } from '@rezics/ui/utils';
import { getLocale } from '../paraglide/runtime.js';

export function RealmClaimDate({
  value,
  className,
  compact,
}: {
  value: string;
  className?: string;
  compact?: boolean;
}) {
  const utc = new Intl.DateTimeFormat(getLocale(), {
    dateStyle: compact ? 'medium' : 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
  return (
    <time
      dateTime={value}
      title={compact ? value : undefined}
      className={cn('block min-w-0', className, '[overflow-wrap:anywhere]')}
    >
      <span className="block">{utc.format(new Date(value))} UTC</span>
      {compact ? null : (
        <span dir="ltr" className="mt-1 block select-all font-mono text-xs text-muted-foreground">
          {value}
        </span>
      )}
    </time>
  );
}
