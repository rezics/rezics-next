import { ReadingDate } from '../../pages/reading-date';
import type { SoftwareOverviewReading } from './model';

export function SoftwareMetrics({ facts, locale }: { facts: SoftwareOverviewReading['quickFacts']; locale: string }) {
  if (!facts.length) return null;
  return (
    <dl data-slot="software-metrics" className="min-w-0 divide-y divide-border">
      {facts.map(({ label, value, dateTime, dateValue }) => (
        <div
          key={label.text}
          className="flex min-w-0 flex-wrap items-baseline justify-between gap-2 py-2.5 wrap-anywhere"
        >
          <dt lang={label.lang} className="text-sm text-muted-foreground first-letter:uppercase">
            {label.text}
          </dt>
          <dd className="text-sm font-semibold">
            {dateTime ? <ReadingDate value={dateValue} locale={locale} /> : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
