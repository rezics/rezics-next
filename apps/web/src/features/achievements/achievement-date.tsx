import { getLocale } from '../../paraglide/runtime.js';
import type { AchievementActiveWindow } from './contracts';

export function AchievementDate({ value }: { value: string }) {
  const date = new Date(value);
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(date)}
    </time>
  );
}

export function AchievementWindow({ startsOn, endsOn }: AchievementActiveWindow) {
  return (
    <p className="mt-1 text-sm text-muted-foreground">
      Qualifying dates <AchievementDate value={startsOn} />
      {startsOn !== endsOn && (
        <>
          {' through '}
          <AchievementDate value={endsOn} />
        </>
      )}{' '}
      (UTC)
    </p>
  );
}
