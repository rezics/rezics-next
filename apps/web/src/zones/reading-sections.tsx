import { platformRegistry, walkStructuralContent, type CompositionDocument } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { layoutComponents } from '../features/pages/layout';
import { pageText } from '../features/pages/shared';
import { m } from '../paraglide/messages.js';
import { saveReadingEntry } from '../shell/reading-history';

// Section already supplies a heading ID. A stand-alone Heading needs an anchor of its own.
export const readingComponents = {
  Heading(props: Record<string, unknown>) {
    const heading = <layoutComponents.Heading {...props} />;
    return props.level === 2 ? <div id={`zone-heading-${props.id}`}>{heading}</div> : heading;
  },
};

export function readingSections(document: CompositionDocument, locale: string) {
  const sections = [];
  const omitted = new Set<string>();
  for (const { type, props } of walkStructuralContent(platformRegistry, document.content)) {
    if (omitted.has(props.id)) continue;
    // Zone RoutePage supplies no personal content, so the shared layout drops this entire slot.
    if (type === 'Slot' && props.name === 'personal') {
      for (const child of walkStructuralContent(platformRegistry, props.children)) omitted.add(child.props.id);
      continue;
    }
    if (type !== 'Section' && !(type === 'Heading' && props.level === 2)) continue;
    const title = pageText(type === 'Section' ? props.title : props.text, locale);
    if (!title.text.trim()) continue;
    sections.push({ id: `${type === 'Section' ? 'section' : 'zone-heading'}-${props.id}`, ...title });
  }
  return sections;
}

type Sections = ReturnType<typeof readingSections>;

function headingFor(root: HTMLElement, id: string) {
  const anchor = root.ownerDocument.getElementById(id);
  if (!anchor || !root.contains(anchor)) return;
  return anchor.matches('h2') ? anchor : anchor.querySelector('h2');
}

function reveal(heading: HTMLElement) {
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'start', inline: 'nearest' });
}

function ordinaryClick(event: MouseEvent) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey
  );
}

// The history entry owns a reading position, never a destination or a source read.
function remember(browser: Window, address: string, id: string) {
  try {
    saveReadingEntry(browser, 'replace', { ...browser.history.state, zoneReadingSection: { address, id } });
  } catch {
    // An embedded reader can deny history writes. The link must still work.
  }
}

export function ZoneReadingSections({
  address,
  sections,
  children,
}: {
  address: string;
  sections: Sections;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  useLayoutEffect(() => {
    const root = content.current;
    if (!root) return;
    const document = root.ownerDocument;
    const saved: unknown = document.defaultView?.history.state?.zoneReadingSection;
    if (!saved || typeof saved !== 'object' || !('address' in saved) || saved.address !== address || !('id' in saved))
      return;
    const section = sections.find(({ id }) => id === saved.id);
    if (!section) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement && active.id !== 'main-content')
      return;
    const heading = headingFor(root, section.id);
    if (!heading) return;
    reveal(heading);
    // The router can restore scroll after the newly admitted document mounts.
    const browser = document.defaultView;
    if (!browser) return;
    const frame = browser.requestAnimationFrame(() => {
      if (heading.isConnected && document.activeElement === heading)
        heading.scrollIntoView({ block: 'start', inline: 'nearest' });
    });
    return () => browser.cancelAnimationFrame(frame);
  }, [address, sections]);

  function leaving(event: MouseEvent<HTMLDivElement>) {
    if (!ordinaryClick(event)) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const browser = link.ownerDocument.defaultView;
    if (!browser) return;
    // Readers can scroll directly to a later section without opening the index.
    const parent = link.closest('[data-slot="page-section"]')?.getAttribute('aria-labelledby');
    const section = sections.findLast(({ id }) => {
      if (parent) return id === parent;
      const heading = headingFor(event.currentTarget, id);
      return heading && (heading.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    });
    if (section) remember(browser, address, section.id);
  }

  const label = m.rwzonespot_on_this_page();
  return (
    <>
      <nav aria-label={label} className="mb-4 min-w-0">
        <NativeDisclosure key={address} ref={menu} label={label}>
          <ol className="grid min-w-0 gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
            {sections.map(({ id, text, lang }) => (
              <li key={id} className="min-w-0">
                <a
                  href={`#${id}`}
                  lang={lang}
                  className={cn(
                    buttonVariants({ variant: 'link', size: 'sm' }),
                    'h-auto min-h-11 max-w-full justify-start px-0 text-start whitespace-normal wrap-anywhere md:min-h-8 pointer-coarse:min-h-11',
                  )}
                  onClick={(event) => {
                    if (!ordinaryClick(event)) return;
                    const root = content.current;
                    const heading = root && headingFor(root, id);
                    if (!heading) return;
                    event.preventDefault();
                    if (menu.current) menu.current.open = false;
                    reveal(heading);
                    const browser = heading.ownerDocument.defaultView;
                    if (browser) remember(browser, address, id);
                  }}
                >
                  {text}
                </a>
              </li>
            ))}
          </ol>
        </NativeDisclosure>
      </nav>
      <div
        ref={content}
        className="min-w-0 [&_h2]:scroll-mt-[calc(var(--shell-header-height,4rem)+6rem)] [&_h2:focus-visible]:outline-2 [&_h2:focus-visible]:outline-offset-4 [&_h2:focus-visible]:outline-ring"
        onClick={leaving}
      >
        {children}
      </div>
    </>
  );
}
