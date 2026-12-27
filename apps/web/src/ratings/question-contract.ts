import type { KernelClient } from '@rezics/client';
import { QUESTION } from './question-ids';

export type RatingQuestion = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['rating-questions']>['get']>>['data']
>;

/** Only an observed, visible vote can supply a revision for a conditional clear. */
export function validVoteRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 2_147_483_647;
}

/** PublicFigure numbers already use this documented display domain, rather than vote units. */
export const PUBLIC_RATING_SCALE = { min: 0, max: 10 } as const;

/** The standard question maps its stored bounds and step to the published display domain. */
export function displayRating(units: number, scale: RatingQuestion['scale']): number {
  return (
    PUBLIC_RATING_SCALE.min +
    ((units - scale.min) / (scale.max - scale.min)) * (PUBLIC_RATING_SCALE.max - PUBLIC_RATING_SCALE.min)
  );
}

/** Only the standard question changes units. Custom scales, including 0–20, are literal. */
export function voteDisplayScale({ id, scale }: Pick<RatingQuestion, 'id' | 'scale'>) {
  if (id !== QUESTION) return { ...scale, value: (units: number) => units, units: (value: number) => value };
  const unitsPerPoint = (scale.max - scale.min) / PUBLIC_RATING_SCALE.max;
  return {
    ...PUBLIC_RATING_SCALE,
    displayStep: scale.displayStep / unitsPerPoint,
    value: (units: number) => displayRating(units, scale),
    units: (value: number) => scale.min + value * unitsPerPoint,
  };
}

export function voteDisplayNumber(locale: string, question: Pick<RatingQuestion, 'id' | 'scale'>) {
  const number = new Intl.NumberFormat(locale);
  const display = voteDisplayScale(question);
  return {
    value: (units: number) => number.format(display.value(units)),
    min: number.format(display.min),
    max: number.format(display.max),
    step: number.format(display.displayStep),
  };
}
