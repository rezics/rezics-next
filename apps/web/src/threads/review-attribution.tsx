import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { citationScore, type ReviewRatingQuestionChoice } from './review-rating-display';

// A mixed result's kind directory can end before the reviewed work's type.
// Only use names for the actual type supplied by the current projection.
function knownMedium(type: string | undefined, locale: Locale) {
  switch (type) {
    case 'schema:Book':
      return m.work_franchise_kind_book({}, { locale });
    case 'bf:Instance':
      return m.bd_list_edition({}, { locale });
    case 'schema:BookSeries':
      return m.work_franchise_kind_book_series({}, { locale });
    case 'schema:Movie':
      return m.work_franchise_kind_film({}, { locale });
    case 'schema:TVSeries':
      return m.work_franchise_kind_tv_series({}, { locale });
    case 'schema:Episode':
      return m.work_franchise_kind_episode({}, { locale });
    case 'schema:VideoGame':
      return m.work_franchise_kind_game({}, { locale });
  }
}

export function ReviewedSubjectLink({
  id,
  title,
  language,
  locale,
  type,
  typeLabel,
  compact,
  hrefFor,
}: {
  id: string;
  title: string | null;
  language?: string | null | undefined;
  locale: string;
  type?: string | undefined;
  compact?: boolean;
  typeLabel?: { text: string; lang?: string | undefined } | undefined;
  hrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
}) {
  const options = { locale: locale as Locale };
  const label = title || m.subject_value_unlabelled({}, options);
  const released = typeLabel?.text && typeLabel.text !== type ? typeLabel : undefined;
  const medium = released?.text || knownMedium(type, options.locale);
  return (
    <span className="flex min-w-0 items-baseline gap-2" data-feed-card-reviewed-subject>
      <span
        lang={released?.lang}
        className={compact ? 'sr-only' : 'max-w-[45%] shrink-0 text-muted-foreground [overflow-wrap:anywhere]'}
      >
        {medium || m.home_card_review_subject({}, options)}
      </span>
      <a
        href={hrefFor?.({ id, label }) ?? subjectHref({ id, label }, locale).href}
        className="min-w-0 font-medium text-primary [overflow-wrap:anywhere] hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        lang={language ?? undefined}
      >
        <bdi>{label}</bdi>
      </a>
    </span>
  );
}

export function RecordedRating({
  questionId,
  label,
  units,
  scale,
  locale,
}: {
  questionId: string;
  label?: string | undefined;
  units: number;
  scale?: ReviewRatingQuestionChoice['scale'] | undefined;
  locale: string;
}) {
  const options = { locale: locale as Locale };
  const score = citationScore(
    { questionId, units },
    scale ? { id: questionId, label: label ?? '', scale } : undefined,
    locale,
  );
  return (
    <span className="inline-flex max-w-full items-baseline gap-2 text-sm text-muted-foreground" data-recorded-rating>
      <bdi className="shrink-0 font-semibold text-foreground tabular-nums">
        {score ??
          m.discussion_provenance_details_rating_units({ units: new Intl.NumberFormat(locale).format(units) }, options)}
      </bdi>
      <bdi className="min-w-0 text-start [overflow-wrap:anywhere]">
        {label || m.thread_provenance_rating({}, options)}
      </bdi>
    </span>
  );
}
