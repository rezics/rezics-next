import { getLocale } from '../../paraglide/runtime.js';
import type { AchievementActiveWindow } from './contracts';

export function AchievementDate({ value, showZone = true }: { value: string; showZone?: boolean }) {
  const date = new Date(value);
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(date)}
      {showZone && ' UTC'}
    </time>
  );
}

export function AchievementWindow({ startsOn, endsOn }: AchievementActiveWindow) {
  return (
    <p className="mt-1 text-sm text-muted-foreground">
      Qualifying dates <AchievementDate showZone={false} value={startsOn} />
      {startsOn !== endsOn && (
        <>
          {' through '}
          <AchievementDate showZone={false} value={endsOn} />
        </>
      )}{' '}
      (UTC)
    </p>
  );
}
