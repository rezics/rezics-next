import { REVIEW_TAG_LIMIT } from '@rezics/composition';
import { routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import type { SummaryReaderDependencies } from '../semantic/summaries.ts';
import { InvalidDocumentError } from './document.ts';

/** Same identity rule as Realm discussion tags. Redirects must be explicitly reselected. */
export async function readReviewConcepts(deps: SummaryReaderDependencies, ids: string[]) {
  const current = await readCurrentSubjectSummaries(deps, ids);
  return {
    name(id: string) {
      const concept = current.summaries.get(id);
      if (concept?.id !== id || concept.type !== 'skos:Concept') return;
      return concept.label?.value.trim().slice(0, 512) || undefined;
    },
    verify: current.verify,
  };
}

export async function requireReviewTags(deps: SummaryReaderDependencies, ids: string[] | undefined) {
  if (ids === undefined) return;
  if (
    !Array.isArray(ids) ||
    ids.length > REVIEW_TAG_LIMIT ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => typeof id !== 'string' || routeOf(id) === null)
  )
    throw new InvalidDocumentError('Invalid review tags');
  if (!ids.length) return;
  const concepts = await readReviewConcepts(deps, ids);
  if (ids.some((id) => !concepts.name(id))) throw new InvalidDocumentError('Review tag unavailable');
  await concepts.verify();
}
