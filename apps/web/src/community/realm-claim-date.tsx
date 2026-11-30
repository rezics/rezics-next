import { cn } from '@rezics/ui/utils';
import { getLocale } from '../paraglide/runtime.js';

export function RealmClaimDate({ value, className }: { value: string; className?: string }) {
  const utc = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
  return (
    <time dateTime={value} className={cn('block min-w-0', className, '[overflow-wrap:anywhere]')}>
      <span className="block">{utc.format(new Date(value))} UTC</span>
      <span dir="ltr" className="mt-1 block select-all font-mono text-xs text-muted-foreground">
        {value}
      </span>
    </time>
  );
}
