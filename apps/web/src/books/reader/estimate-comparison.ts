import type { OpeningContentsResult, OpeningObservation } from './opening-contents-read';

export const estimateFields = {
  'rezics:characterCount': 'characterCount',
  'schema:wordCount': 'wordCount',
  'rezics:chapterCount': 'chapterCount',
} as const;

export type EstimateProperty = keyof typeof estimateFields;

export function sameOpeningEstimate(
  source: Pick<OpeningObservation, 'sourceRevisionId' | 'estimates'> & { release: string },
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
