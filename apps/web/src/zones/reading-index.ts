import type { CompositionNode } from '@rezics/composition';
import { pageText } from '../features/pages/shared';
import { sectionId, sectionSelector } from './reading-origin';
import { validZoneFocus } from './visit';

export type ReadingEntry = { id: string; text: string; lang?: string | undefined; anchor?: boolean };

// A declaration can contain inactive tabs, folded headings and future picks. Only offer mounted destinations.
export function mountedReadingEntries(
  root: HTMLElement,
  nodes: ReadonlyMap<string, CompositionNode> | undefined,
  locale: string,
  headings: readonly ReadingEntry[] = [],
) {
  const entries: ReadingEntry[] = [];
  const anchors = new Map(headings.map((heading) => [heading.id, heading]));
  const selector = sectionSelector + ', [data-slot="page-section"], [data-zone-heading]';
  for (const section of root.querySelectorAll<HTMLElement>(selector)) {
    if (section.closest('[hidden], [inert]')) continue;
    const id = sectionId(section);
    if (!id) {
      const anchor = anchors.get(section.getAttribute('aria-labelledby') ?? section.id);
      if (anchor) entries.push(anchor);
      continue;
    }
    if (
      !validZoneFocus(id) ||
      section.parentElement?.closest(sectionSelector) ||
      section.querySelector('[data-page-read-state]')
    )
      continue;
    const node = nodes?.get(id);
    // The tab group is a single destination. Its active list must also be present in this response.
    if (node?.type === 'ListTabs' && !section.querySelector(sectionSelector)) continue;
    const label = section.dataset.zoneList
      ? section.querySelector('h2')?.textContent
      : node?.type === 'BookEditorial'
        ? section.getAttribute('aria-label')
        : node?.props.title;
    const title = pageText(label, locale);
    if (title.text.trim()) entries.push({ id, ...title });
  }
  return entries;
}
