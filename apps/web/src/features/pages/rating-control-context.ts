import { createContext } from 'react';
import type { WorkRatingVisit } from './work-rating-sources';
import type { SubjectOwnRating } from './subject-ratings';
import type { OwnRatingRetry, SubjectPersonalLease } from './subject-personal-reader';
import type { SubjectRatingFormHint } from './rating-actions';

export const RatingControlContext = createContext<{
  subjectId: string;
  locale: string;
  returnTo: string;
  session: 'unknown' | 'unavailable' | 'signed-out' | 'signed-in';
  own: SubjectOwnRating | undefined;
  reviews?: { domain: WorkRatingVisit['domain']; readOverall: () => void };
  ownRatingRetry?: OwnRatingRetry | undefined;
  binding?: SubjectPersonalLease;
  result?: SubjectRatingFormHint;
  failure?: boolean;
} | null>(null);
