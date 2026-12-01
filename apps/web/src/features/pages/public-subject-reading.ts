import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { pageContext } from './page-model';
import type { SubjectPageLoad } from './subject-page-load';
import { subjectBody } from './subject-read';

export function concealedPublicSubjectStatus(status: number): boolean {
  return [401, 403, 404, 410, 451].includes(status);
}

/** Classify an exact Subject from a current anonymous Global page read. */
export function publicSubjectReading(loaded: SubjectPageLoad, id: string) {
  if (loaded.kind === 'missing') return { kind: 'missing' } as const;
  if (loaded.kind !== 'page') return { kind: 'unavailable' } as const;
  const page = loaded.page;
  if (page.subject !== id || page.requestedRealm || page.requestedBoard || page.context?.population.kind === 'realm')
    return { kind: 'unavailable' } as const;
  const reading = subjectBody(page);
  if (reading) return { kind: 'ready', reading } as const;

  const planned = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page)).reads;
  const subject = Object.entries(planned).find(([, read]) => read.kind === 'subject' && read.id === id);
  const status = subject ? page.reads[subject[0]]?.status : undefined;
  if (status !== undefined && concealedPublicSubjectStatus(status)) return { kind: 'missing' } as const;
  return { kind: 'unavailable' } as const;
}
