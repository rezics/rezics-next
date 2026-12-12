import type { BookFeedRead } from '@rezics/composition';
import { isCalendarDate } from '@rezics/filter';
import { MetaLine } from '@rezics/ui/meta-line';
import { PublicRatingLine } from '../features/pages/public-rating-line';
import { isRecord } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { PUBLIC_RATING_SCALE } from '../ratings/question-contract';
import { releaseDateText } from '../search/release-search-date';

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function publishedWorkRating(value: unknown) {
  if (!isRecord(value)) return;
  const { mean, count, scale } = value;
  // Only a published Global work mean reaches this order. The ranking score is never a fallback.
  if (
    typeof mean !== 'number' ||
    !Number.isFinite(mean) ||
    mean < PUBLIC_RATING_SCALE.min ||
    mean > PUBLIC_RATING_SCALE.max ||
    !positiveInteger(count) ||
    count < 5 ||
    !isRecord(scale) ||
    typeof scale.min !== 'number' ||
    typeof scale.max !== 'number' ||
    !Number.isSafeInteger(scale.min) ||
    !Number.isSafeInteger(scale.max) ||
    scale.max <= scale.min ||
    !positiveInteger(scale.displayStep) ||
    (scale.max - scale.min) % scale.displayStep !== 0
  )
    return;
  return { mean, count };
}

function completionDate(value: unknown, locale: Locale) {
  if (!isCalendarDate(value) || value.month === undefined || value.day === undefined) return;
  const text = releaseDateText(value, locale);
  if (!text) return;
  if (value.year < 1 || value.year > 9999) return <span>{text}</span>;
  const date = [
    String(value.year).padStart(4, '0'),
    String(value.month).padStart(2, '0'),
    String(value.day).padStart(2, '0'),
  ];
  return <time dateTime={date.join('-')}>{text}</time>;
}

function ownerStamp(value: unknown, date: Intl.DateTimeFormat, className?: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(value)) return;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString().slice(0, 19) !== value.slice(0, 19)) return;
  return (
    <time dateTime={value} className={className}>
      {date.format(instant)}
    </time>
  );
}

/** Format only the active order's native facts. Never derive a rank or a date from the visible page. */
export function bookFeedCaption(order: BookFeedRead['order'], locale: Locale) {
  const options = { locale };
  if (order === 'recentlyCompleted') {
    return (row: Record<string, unknown>) => {
      const day = completionDate(row.completionDay, locale);
      return day && <MetaLine items={[m.book_feed_completed({}, options), day]} />;
    };
  }
  if (order === 'latestChapters' || order === 'updated' || order === 'recentReviews') {
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
    return (row: Record<string, unknown>) => {
      if (order !== 'recentReviews' && (!isRecord(row.chapter) || row.chapter.releasedAt !== row.publishedAt)) return;
      return ownerStamp(row.publishedAt, date, 'text-sm text-muted-foreground');
    };
  }
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  if (order === 'topRatedCompleted') {
    return (row: Record<string, unknown>) => {
      const rating = publishedWorkRating(row.rating);
      return rating && <PublicRatingLine {...rating} number={number} locale={locale} />;
    };
  }
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return (row: Record<string, unknown>) => {
    const stamp = ownerStamp(order === 'new' ? row.listedAt : row.startedAt, date);
    if (!stamp) return;
    if (order === 'new') return <MetaLine items={[m.book_feed_listed({}, options), stamp]} />;
    const count = row.chapterCount;
    if (count !== undefined && !positiveInteger(count)) return;
    return (
      <MetaLine
        items={[
          m.book_feed_started({}, options),
          stamp,
          count === undefined
            ? null
            : count === 1
              ? m.studio_release_chapters_one({ count: number.format(count) }, options)
              : m.studio_release_chapters_other({ count: number.format(count) }, options),
        ]}
      />
    );
  };
}
