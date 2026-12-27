import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

/** Use the numeric quantity for agreement and the caller's number format for display. */
export function ratingCounts(locale: string, number = new Intl.NumberFormat(locale)) {
  const options = { locale: locale as Locale };
  const rules = new Intl.PluralRules(locale);
  const one = (count: number) => rules.select(count) === 'one';
  return {
    total(count: number) {
      const label = one(count) ? m.work_rating_count_one : m.work_rating_count;
      return label({ count: number.format(count) }, options);
    },
    remaining(count: number) {
      const label = one(count) ? m.subject_ratings_remaining_one : m.subject_ratings_remaining;
      return label({ count: number.format(count) }, options);
    },
    global(count: number) {
      const label = one(count) ? m.rating_public_count_one : m.rating_public_count;
      return label({ count: number.format(count) }, options);
    },
    imported(count: number, date: string) {
      const label = one(count) ? m.subject_ratings_imported_one : m.subject_ratings_imported;
      return label({ count: number.format(count), date }, options);
    },
    moreContexts(count: number) {
      const label = one(count) ? m.subject_ratings_more_comparisons_one : m.subject_ratings_more_comparisons;
      return label({ count: number.format(count) }, options);
    },
  };
}
