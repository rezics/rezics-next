import { voteDisplayNumber } from '../ratings/question-contract';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { STANDARD_QUESTION_ID } from './review-vote';
import type { VoteCitation } from './post-writes';

export type ReviewRatingQuestionChoice = {
  id: string;
  label: string;
  meaning?: string;
  scale: { min: number; max: number; displayStep: number };
  realmId?: string;
  realmLabel?: string;
  retired?: boolean;
};

/** A custom citation records units without the question's historical scale. */
export function recordedUnits(units: number, locale: string): string {
  const format = Math.abs(units) === 1 ? m.review_rating_recorded_unit : m.review_rating_recorded_units;
  return format({ units: new Intl.NumberFormat(locale).format(units) }, { locale: locale as Locale });
}

export function citationScore(
  vote: Pick<VoteCitation, 'questionId' | 'units'>,
  question: ReviewRatingQuestionChoice | undefined,
  locale: string,
): string | undefined {
  const scale =
    question?.scale ?? (vote.questionId === STANDARD_QUESTION_ID ? { min: 0, max: 20, displayStep: 1 } : undefined);
  if (!scale || scale.max <= scale.min) return;
  const display = voteDisplayNumber(locale, { id: vote.questionId, scale });
  return `${display.value(vote.units)}/${display.max}`;
}

export function citationLabel(question: ReviewRatingQuestionChoice | undefined, fallback: string): string {
  return question?.realmLabel ? `${question.realmLabel} · ${question.label}` : question?.label || fallback;
}
