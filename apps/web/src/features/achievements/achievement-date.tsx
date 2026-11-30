import { getLocale } from '../../paraglide/runtime.js';

export function AchievementDate({ value }: { value: string }) {
  const date = new Date(value);
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(date)}
    </time>
  );
}
