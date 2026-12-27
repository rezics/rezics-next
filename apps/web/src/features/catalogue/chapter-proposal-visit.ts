import type { QueryClient } from '@tanstack/react-query';
import { chapterRecordFragment } from '../../books/reader/book-link';
import { chapterReading } from '../../books/reader/catalogue-chapters';
import { browserObservation, type BrowserObservationSnapshot } from '../../session';
import { candidateContext } from './candidate-context';

type Visit = { subject: string; candidate: string; locale: string; href: string };

// Keep the submitted placement out of the shared review URL and retire it with this reader.
const visits = new WeakMap<BrowserObservationSnapshot, Visit>();

export function rememberChapterProposal(owner: BrowserObservationSnapshot, visit: Visit) {
  if (owner.state === 'signed-in' && visit.href.endsWith(chapterRecordFragment)) visits.set(owner, visit);
}

export function chapterProposalReturn(
  client: QueryClient | undefined,
  subject: string,
  locale: string,
  review: { candidate: string; property: string; context?: string },
) {
  if (!client || review.property !== chapterReading || review.context !== candidateContext) return;
  const visit = visits.get(browserObservation(client).getSnapshot());
  if (visit?.subject === subject && visit.candidate === review.candidate && visit.locale === locale) return visit.href;
}
