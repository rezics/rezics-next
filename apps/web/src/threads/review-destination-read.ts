import type { SubjectPublicationInput } from './new-thread-read';
import { readSubjectPublicationPage } from './reads';

type Page = Awaited<ReturnType<typeof readSubjectPublicationPage>>;

/** The review chooser needs advice for a local copy. The publication route checks admission independently. */
export function readReviewDestination(
  { expectedReaderSubject, subjectId, placeId }: Omit<SubjectPublicationInput, 'kind'>,
  signal: AbortSignal,
): Promise<Pick<Page, 'readerSubject' | 'publication' | 'place' | 'existingReview'>> {
  return readSubjectPublicationPage({ data: { expectedReaderSubject, subjectId, placeId, kind: 'review' }, signal });
}
