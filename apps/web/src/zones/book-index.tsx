import type { CompositionNode } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { pageText } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import { isLocale } from '../paraglide/runtime.js';
import { validZoneFocus, zoneVisitHref, type ZoneVisit } from './visit';

type Entry = { id: string; text: string; lang?: string | undefined };

// A configuration includes inactive tabs, withheld reads and future daily picks. Only offer mounted destinations.
export function bookIndexEntries(root: HTMLElement, nodes: ReadonlyMap<string, CompositionNode>, locale: string) {
  const entries: Entry[] = [];
  for (const section of root.querySelectorAll<HTMLElement>('[data-book-section]')) {
    const id = section.dataset.bookSection;
    if (!validZoneFocus(id) || section.parentElement?.closest('[data-book-section]')) continue;
    const node = nodes.get(id);
    if (!node || section.closest('[hidden]') || section.querySelector('[data-page-read-state]')) continue;
    // The tab group is a single destination. Its active list must also be present in this response.
    if (node.type === 'BookTabs' && !section.querySelector('[data-book-section]')) continue;
    const label = node.type === 'BookEditorial' ? section.getAttribute('aria-label') : node.props.title;
    const title = pageText(label, locale);
    if (title.text.trim()) entries.push({ id, ...title });
  }
  return entries;
}

export function useBookIndex(
  root: RefObject<HTMLElement | null>,
  nodes: ReadonlyMap<string, CompositionNode>,
  visit: ZoneVisit,
  withdrawn: boolean,
) {
  const menu = useRef<HTMLDetailsElement>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  useLayoutEffect(() => {
    setEntries(root.current && !withdrawn ? bookIndexEntries(root.current, nodes, visit.locale) : []);
  }, [root, nodes, visit.locale, withdrawn]);
  if (entries.length < 2 || withdrawn) return null;
  const label = m.rwzonespot_on_this_page({}, { locale: isLocale(visit.locale) ? visit.locale : 'en' });
  return (
    <nav aria-label={label} data-book-index="" className="mb-4 min-w-0">
      <NativeDisclosure ref={menu} key={zoneVisitHref(visit)} label={label}>
        <ol className="grid min-w-0 gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
          {entries.map(({ id, text, lang }) => (
            <li key={id} className="min-w-0">
              <a
                lang={lang}
                href={zoneVisitHref({ ...visit, focus: id })}
                className={cn(
                  buttonVariants({ variant: 'link', size: 'sm' }),
                  'h-auto min-h-11 max-w-full justify-start px-0 text-start whitespace-normal wrap-anywhere md:min-h-8 pointer-coarse:min-h-11',
                )}
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.altKey ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey
                  )
                    return;
                  // A normal jump does not consume the row return or create a second history entry.
                  const target = root.current?.querySelector<HTMLElement>(`[data-book-section="${id}"]`);
                  if (!target || target.closest('[hidden]') || target.querySelector('[data-page-read-state]')) return;
                  event.preventDefault();
                  if (menu.current) menu.current.open = false;
                  target.focus({ preventScroll: true });
                  target.scrollIntoView({ block: 'start', inline: 'nearest' });
                }}
              >
                {text}
              </a>
            </li>
          ))}
        </ol>
      </NativeDisclosure>
    </nav>
  );
}
