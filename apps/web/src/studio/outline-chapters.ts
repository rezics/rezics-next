import { hostedDepthLimit, type HostedOutlineWindowPage, type HostedTarget } from './hosted-contract';

/** A preorder cursor needs only the open ancestors and the number of earlier chapters. */
export type OutlinePosition = {
  number: number;
  parts: readonly { id: string; title: string }[];
};

export type DraftChapter = {
  occurrenceId: string;
  title: string;
  path: string;
  /** Zero until the author's outline stream has reached this placement. */
  number: number;
  language: string | null;
  target: HostedTarget;
};

export function outlineChapters(
  outline: { catalogueId: string; revision: string },
  page: HostedOutlineWindowPage,
  position?: OutlinePosition,
) {
  if (
    page.kind !== 'structure' ||
    page.catalogueId !== outline.catalogueId ||
    page.revisionId !== outline.revision ||
    page.sourceRevisionId !== null
  )
    throw new Error('Outline revision changed');
  const items: DraftChapter[] = [];
  const parts = [...(position?.parts ?? [])];
  let number = position?.number ?? 0;
  let skipped = 0;
  for (const row of page.items) {
    while (parts.length && parts.at(-1)?.id !== row.parentId) parts.pop();
    if (parts.length >= hostedDepthLimit) throw new Error('Outline depth exceeds the Book limit');
    if (row.kind === 'part') {
      parts.push({ id: row.occurrenceId, title: row.availability === 'available' ? row.title : '' });
      continue;
    }
    number++;
    if (row.availability !== 'available') {
      skipped++;
      continue;
    }
    items.push({
      occurrenceId: row.occurrenceId,
      number,
      title: row.title,
      path: parts
        .map((part) => part.title)
        .filter(Boolean)
        .join(' / '),
      language: row.selectedLanguage ?? null,
      target: row.target,
    });
  }
  return { items, skipped, nextCursor: page.nextCursor, position: { number, parts } };
}
