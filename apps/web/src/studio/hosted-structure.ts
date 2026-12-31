import * as v from 'valibot';
import { bookTocRows } from './book-toc';
import type { BookPlacement, BookStructure } from './contract';
import {
  hostedBookDocument,
  hostedChapterFor,
  hostedDepthLimit,
  hostedRoute,
  hostedPlacement,
  type HostedBook,
  type HostedPlacement,
} from './hosted-contract';

export { hostedRoute };
export { hostedOccurrenceId } from '@rezics/client';

/** Preserve occurrence identity and sibling position while adapting the native, body-free outline. */
export function hostedBookStructure(book: HostedBook): BookStructure {
  if (book.placements.length > 512) throw new Error('The hosted structure exceeds its placement limit');
  const route = hostedRoute(book.revision.catalogueId);
  if (
    hostedRoute(book.revision.revisionId) !== route ||
    (book.revision.sourceRevisionId !== null && hostedRoute(book.revision.sourceRevisionId) !== route)
  )
    throw new Error('Invalid hosted revision address');
  const children = new Map<string | null, HostedPlacement[]>();
  for (const raw of book.placements) {
    const placement = v.parse(hostedPlacement, raw);
    if (
      hostedRoute(placement.occurrenceId) !== route ||
      (placement.parentId !== null && hostedRoute(placement.parentId) !== route) ||
      !placement.title.trim()
    )
      throw new Error('Invalid hosted occurrence address');
    if (placement.kind === 'chapter' && !hostedChapterFor(book.revision.catalogueId, placement.target))
      throw new Error('Invalid hosted chapter address');
    const siblings = children.get(placement.parentId) ?? [];
    siblings.push(placement);
    children.set(placement.parentId, siblings);
  }
  const placements: BookPlacement[] = [];
  for (const siblings of children.values()) {
    siblings.sort((a, b) => a.position - b.position);
    siblings.forEach((entry, index) => {
      if (entry.position !== index) throw new Error('Invalid hosted sibling order');
      placements.push({
        occurrenceId: entry.occurrenceId,
        parentOccurrenceId: entry.parentId,
        title: entry.title,
        ...(entry.kind === 'chapter' && entry.chapterRole ? { chapterRole: entry.chapterRole } : {}),
        ...(entry.kind === 'chapter' && book.defaultLanguages?.[entry.occurrenceId]
          ? { defaultLanguage: book.defaultLanguages[entry.occurrenceId]! }
          : {}),
        target:
          entry.kind === 'part'
            ? { kind: 'part' }
            : {
                kind: 'chapter',
                document: hostedBookDocument(entry.target),
              },
      });
    });
  }
  const structure: BookStructure = {
    catalogueId: book.revision.catalogueId,
    revision: book.revision.revisionId,
    placements,
    limits: { maxDepth: hostedDepthLimit, maxPlacements: 512 },
    canOrganize: book.revision.kind === 'structure',
  };
  return { ...structure, placements: bookTocRows(structure).map((row) => row.placement) };
}
