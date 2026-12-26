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

const listSelector = '[data-slot="type-list"], [data-slot="member-list"]';

/** Members uses a per-mount title ID. Keep only the authored node and resolve its current heading on return. */
function listPosition(list: HTMLElement, readableLists: ReadonlySet<string>) {
  const title = list.getAttribute('aria-labelledby');
  if (!title) return;
  const node = list.dataset.slot === 'member-list' ? list.dataset.node : title.replace(/-title$/, '');
  if (!node || !readableLists.has(node)) return;
  const heading = list.querySelector('h2');
  if (!heading || heading.id !== title || !heading.textContent?.trim()) return;
  if (list.querySelector('[data-page-read-state]')) return;
  return { id: `${list.dataset.slot}:${node}`, heading };
}

function returnHeading(root: HTMLElement, id: unknown, sections: Sections, readableLists: ReadonlySet<string>) {
  const section = sections.find((item) => item.id === id);
  if (section) return headingFor(root, section.id);
  for (const list of root.querySelectorAll<HTMLElement>(listSelector)) {
    const position = listPosition(list, readableLists);
    if (position && position.id === id) return position.heading;
  }
}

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
  focus,
  sections,
  readableLists,
  children,
}: {
  address: string;
  focus?: string | undefined;
  sections: Sections;
  readableLists: ReadonlySet<string>;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const arrived = useRef<string | null>(null);
  useLayoutEffect(() => {
    const root = content.current;
    // A refresh of the current lists must not pull focus back to an earlier reading position.
    if (!root || arrived.current === address) return;
    arrived.current = address;
    const document = root.ownerDocument;
    const saved: unknown = document.defaultView?.history.state?.zoneReadingSection;
    const id =
      saved && typeof saved === 'object' && 'address' in saved && saved.address === address && 'id' in saved
        ? saved.id
        : focus && 'type-list:' + focus;
    if (!id) return;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement && active.id !== 'main-content')
      return;
    const heading = returnHeading(root, id, sections, readableLists);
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
  }, [address, focus, sections, readableLists]);

  function leaving(event: MouseEvent<HTMLDivElement>) {
    if (!ordinaryClick(event)) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const browser = link.ownerDocument.defaultView;
    if (!browser || !event.currentTarget.contains(link)) return;
    const list = link.closest<HTMLElement>(listSelector);
    if (list) {
      const position = listPosition(list, readableLists);
      if (position) remember(browser, address, position.id);
      return;
    }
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
  const compact = sections.length <= 3;
  const links = (
    <ol className={cn('min-w-0 gap-x-5', compact ? 'flex flex-wrap' : 'grid sm:grid-cols-2 xl:grid-cols-3')}>
      {sections.map(({ id, text, lang }) => (
        <li key={id} className="min-w-0">
          <a
            href={`#${id}`}
            lang={lang}
            className={cn(
              buttonVariants({ variant: 'link', size: 'sm' }),
              'ui-control-sm justify-start px-0 text-start wrap-anywhere',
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
  );
  const index = sections.length > 1 && (
    <nav aria-label={label} className="mb-4 min-w-0 border-b border-border">
      {compact ? (
        links
      ) : (
        <NativeDisclosure key={address} ref={menu} label={label}>
          {links}
        </NativeDisclosure>
      )}
    </nav>
  );
  return (
    <>
      {index}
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
