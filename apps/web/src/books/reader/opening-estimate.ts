import type { Locale } from '../../paraglide/runtime.js';
import type { CandidateSessionLease } from '../../subject/candidate-lifetime';
import type { BookSubject } from '../book-subjects-read';
import type { OpeningContentsResult, OpeningObservation } from './opening-contents-read';

export type OpeningEstimate = OpeningObservation & {
  catalogueId: string;
  revisionId: string;
  release: string;
  title: string;
  locale: Locale;
  reader: string;
};

export const estimateFields = {
  'rezics:characterCount': 'characterCount',
  'schema:wordCount': 'wordCount',
  'rezics:chapterCount': 'chapterCount',
} as const;

export type EstimateProperty = keyof typeof estimateFields;
type Choice = {
  source: OpeningEstimate;
  target: string;
  type: NonNullable<BookSubject['countType']>;
  property: EstimateProperty;
  amount: number;
  lease: CandidateSessionLease;
};

export function sameOpeningEstimate(
  source: Pick<OpeningEstimate, 'release' | 'sourceRevisionId' | 'estimates'>,
  current: OpeningContentsResult,
) {
  if (
    !current ||
    !('release' in current) ||
    current.release !== source.release ||
    !current.observation ||
    current.observation.sourceRevisionId !== source.sourceRevisionId
  )
    return false;
  // Restrictions can change the totals without changing either revision.
  const { estimates } = current.observation;
  return Object.values(estimateFields).every((field) => estimates[field] === source.estimates[field]);
}

// Only a browser gesture creates a choice. Neither the source nor the proposed
// value travels through a URL, persisted storage or a server-side singleton.
let pending: { key: string; choice: Choice; stop: () => void } | undefined;

export function rememberOpeningEstimate(
  source: OpeningEstimate,
  subject: BookSubject,
  property: EstimateProperty,
  lease: CandidateSessionLease,
) {
  const amount = source.estimates[estimateFields[property]];
  if (
    typeof window === 'undefined' ||
    !subject.countType ||
    amount === undefined ||
    !lease.current() ||
    lease.reader !== source.reader
  )
    return;
  pending?.stop();
  const key = crypto.randomUUID();
  const choice = { source, target: subject.id, type: subject.countType, property, amount, lease };
  const forget = () => {
    if (pending?.key !== key) return;
    pending.stop();
    pending = undefined;
  };
  const unsubscribe = lease.subscribe(() => {
    if (!lease.current()) forget();
  });
  window.addEventListener('pagehide', forget);
  pending = {
    key,
    choice,
    stop: () => {
      unsubscribe();
      window.removeEventListener('pagehide', forget);
    },
  };
  return key;
}

export function selectedOpeningEstimate(
  key: string | undefined,
  target: string,
  property: string | undefined,
  reader: string | undefined,
  locale: Locale,
) {
  if (!pending || pending.key !== key) return;
  const { choice } = pending;
  if (
    choice.target === target &&
    choice.property === property &&
    choice.source.locale === locale &&
    choice.source.reader === reader &&
    choice.lease.current()
  )
    return choice;
}
