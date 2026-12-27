import { m } from '../../paraglide/messages.js';
import { sourceHref, type Source } from './evidence';

// Project the reviewed public fields before any selection or formatting. Never serialize a Source.
export function reviewedCitations(sources: Source[]) {
  return sources.flatMap(({ document, request }, index) => {
    if (!document) return [];
    const { title, publishedAt, licence, revisionId } = document;
    return [{ number: index + 1, title, publishedAt, licence, revisionId, request, path: sourceHref(request) }];
  });
}

export type Citation = ReturnType<typeof reviewedCitations>[number];

export function locator(row: Citation) {
  return row.request.citation?.blockId ?? m.knowledge_reference_whole();
}
