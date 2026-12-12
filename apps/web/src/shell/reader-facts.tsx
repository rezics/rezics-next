import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { PUBLIC_RATING_SCALE } from '../ratings/question-contract';

export function readerStateText(state: string, locale: string) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  switch (state) {
    case 'planned':
      return m.library_state_planned({}, options);
    case 'in_progress':
      return m.library_state_in_progress({}, options);
    case 'completed':
      return m.library_state_completed({}, options);
    case 'paused':
      return m.library_state_paused({}, options);
    case 'dropped':
      return m.library_state_dropped({}, options);
    default:
      return null;
  }
}

/** score is on the public display scale, not the stored vote units. */
export function PersonalRating({ score, locale }: { score: number; locale: string }) {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  return m.subject_ratings_yours(
    { score: `${number.format(score)} / ${number.format(PUBLIC_RATING_SCALE.max)}` },
    { locale: locales.find((value) => value === locale) ?? 'en' },
  );
}
