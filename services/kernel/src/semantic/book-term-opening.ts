import type { DiscoveryReadContext, RetainedBookKeywordPage, SubjectSnapshot, SubjectSource } from '../search/index.ts';
import {
  openingBookTermKeywordPage,
  openingBookTermMembership,
  openingBookTermObservation,
} from './search-candidate-page.ts';

export { openingBookTermMembership };

type KeywordReader = NonNullable<SubjectSource['prepareBookKeywords']>;

/** Recheck the terms at the keyword request's deadline. Only the last native page
 * returned for this window can share the closing check of its original anchors. */
export function openBookTermWindow(
  context: Readonly<{ initialBookTerms?: ReadonlyMap<number, SubjectSnapshot> | null | undefined; deadline: number }>,
  observeRelationRelease: DiscoveryReadContext['observeRelationRelease'],
) {
  const observation =
    context.initialBookTerms && observeRelationRelease
      ? openingBookTermObservation(context.initialBookTerms, observeRelationRelease, context.deadline)
      : undefined;
  let retained: RetainedBookKeywordPage | undefined;
  return {
    observation,
    provisionalKeywords(reader: KeywordReader, ...[ids, values, deadline, options]: Parameters<KeywordReader>) {
      const opening =
        options?.provisional && context.initialBookTerms && observeRelationRelease
          ? openingBookTermKeywordPage(context.initialBookTerms, observeRelationRelease, reader, ids, values, deadline)
          : undefined;
      if (opening) retained = opening;
      return opening;
    },
    retainBookCandidateAnchors: (keywords: RetainedBookKeywordPage) => keywords === retained,
  };
}
