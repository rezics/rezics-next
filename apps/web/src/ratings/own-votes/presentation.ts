import type { OwnVoteEntry } from './types';
import { citationScore } from '../../threads/review-rating-display';
import { m } from '../../paraglide/messages.js';

export function ownVoteValue(entry: OwnVoteEntry, locale: string): string {
  return `${new Intl.NumberFormat(locale).format(entry.own.units)} / ${new Intl.NumberFormat(locale).format(entry.question.scale.max)}`;
}

export function ownVoteScale(entry: OwnVoteEntry, locale: string): string {
  const number = new Intl.NumberFormat(locale);
  return m.rating_native_scale(
    {
      min: number.format(entry.question.scale.min),
      max: number.format(entry.question.scale.max),
      step: number.format(entry.question.scale.displayStep),
    },
    { locale: locale as never },
  );
}

export function ownVoteChangedAt(entry: OwnVoteEntry, locale: string): string | null {
  const time = Date.parse(entry.own.at);
  if (!Number.isFinite(time)) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(time);
}

export function ownVoteSubjectLabel(entry: OwnVoteEntry, locale: string): string {
  return entry.subject.label?.value || m.subject_value_unlabelled({}, { locale: locale as never });
}

export function ownVoteReviewComparison(entry: OwnVoteEntry, locale: string): string | null {
  if (entry.question.grain !== 'work' || entry.question.id !== entry.questionId) return null;
  const { units, revision } = entry.own;
  const { id, label, scale } = entry.question;
  const score = citationScore({ questionId: id, units, revision }, { id, label, scale }, locale);
  if (!score) return null;
  return m.library_my_ratings_review_comparison(
    { score, revision: new Intl.NumberFormat(locale, { useGrouping: false }).format(revision) },
    { locale: locale as never },
  );
}
