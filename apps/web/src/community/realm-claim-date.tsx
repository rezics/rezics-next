import { getLocale } from '../paraglide/runtime.js';

/** The review, submission and status views describe the same original UTC instants. */
export function RealmClaimDate({ value }: { value: string }) {
  return (
    <time dateTime={value} title={value} className="select-text tabular-nums [overflow-wrap:anywhere]">
      {new Intl.DateTimeFormat(getLocale(), {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(new Date(value))}{' '}
      UTC
    </time>
  );
}
