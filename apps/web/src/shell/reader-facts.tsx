import { pickText } from '@rezics/composition';
import { bundledLibraryStateLabels } from '@rezics/definitions/bundled-display';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { PUBLIC_RATING_SCALE } from '../ratings/question-contract';

export function readerStateText(type: string, state: string, locale: string) {
  const labels = bundledLibraryStateLabels(type, state);
  return labels ? pickText(labels, locale).text : null;
}

/** score is on the public display scale, not the stored vote units. */
export function PersonalRating({ score, locale }: { score: number; locale: string }) {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  return m.subject_ratings_yours(
    { score: `${number.format(score)} / ${number.format(PUBLIC_RATING_SCALE.max)}` },
    { locale: locales.find((value) => value === locale) ?? 'en' },
  );
}
