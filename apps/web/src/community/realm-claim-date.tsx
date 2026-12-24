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
    timeStyle: compact ? 'short' : 'medium',
    timeZone: 'UTC',
  });
  return (
    <time dateTime={value} title={value} className={cn('block min-w-0', className, '[overflow-wrap:anywhere]')}>
      <span className="block">{utc.format(new Date(value))} UTC</span>
    </time>
  );
}
