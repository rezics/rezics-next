import { initials } from '@rezics/ui/avatar-initials';
import { ContentItem } from '@rezics/ui/content-item';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { ArrowLeft, BookOpen, Boxes, Gamepad2, ImageOff, LayoutGrid, UsersRound, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { SecondaryNavigation } from '../../shell/secondary-navigation';
import type { DiscoveryHomeData } from './discovery-home';
import './sample-page.css';

export type SampleVisit = {
  path: string;
  query: URLSearchParams;
  anchor: string;
  href: (path?: string, search?: URLSearchParams, anchor?: string) => string;
  zoneHref: (slug: string, path?: string, search?: URLSearchParams, anchor?: string) => string;
};

export type SampleDestination = {
  label: string;
  path: string;
  search?: Readonly<Record<string, string>>;
  zone?: string;
};
export type SamplePage = {
  title: string;
  list?: SampleList;
  render: (visit: SampleVisit, zone: SampleZone) => ReactNode;
};
export type SampleZone = {
  name: string;
  slug: 'books' | 'games' | 'software' | 'zones' | 'realms';
  home: DiscoveryHomeData;
  menu: readonly { label: string; links: readonly SampleDestination[] }[];
  pages: ReadonlyMap<string, SamplePage>;
};

export function sampleVisit(locale: string, zone: SampleZone, path: string, search: string, anchor = ''): SampleVisit {
  const zoneHref: SampleVisit['zoneHref'] = (slug, target = '', query, destinationAnchor) => {
    const root = `/${encodeURIComponent(locale)}/zones/preview/${encodeURIComponent(slug)}`;
    const suffix = target ? `/${target.split('/').map(encodeURIComponent).join('/')}` : '';
    const params = query?.toString();
    return `${root}${suffix}${params ? `?${params}` : ''}${destinationAnchor ? `#${encodeURIComponent(destinationAnchor)}` : ''}`;
  };
  return {
    path,
    query: new URLSearchParams(search),
    anchor,
    href: (target, query, destinationAnchor) => zoneHref(zone.slug, target, query, destinationAnchor),
    zoneHref,
  };
}

export function sampleDestinationHref(visit: SampleVisit, { path, search, zone }: SampleDestination) {
  const query = new URLSearchParams(search);
  return zone ? visit.zoneHref(zone, path, query) : visit.href(path, query);
}

const sampleZoneMarks = {
  books: BookOpen,
  games: Gamepad2,
  software: Boxes,
  zones: LayoutGrid,
  realms: UsersRound,
} satisfies Record<SampleZone['slug'], LucideIcon>;

export function SampleFrame({ zone, page, visit }: { zone: SampleZone; page: SamplePage; visit: SampleVisit }) {
  const content = useRef<HTMLDivElement>(null);
  const search = visit.query.toString();
  useEffect(() => {
    const root = content.current;
    const view = root?.ownerDocument.defaultView;
    if (!root || !view) return;
    const restoreFocus = () => {
      const anchor = visit.anchor.replace(/^#/, '') || view.location.hash.slice(1);
      if (/^entry-[a-z0-9-]+$/.test(anchor)) root.querySelector<HTMLElement>(`#${anchor}`)?.focus();
    };
    restoreFocus();
    view.addEventListener('pageshow', restoreFocus);
    return () => view.removeEventListener('pageshow', restoreFocus);
  }, [visit.path, search, visit.anchor]);

  const destinations = zone.menu.map(({ label, links }) => ({
    label,
    children: links.map((link) => ({
      label: link.label,
      href: sampleDestinationHref(visit, link),
      current:
        !link.zone &&
        link.path === visit.path &&
        (!link.search || Object.entries(link.search).every(([key, value]) => visit.query.get(key) === value)),
    })),
  }));

  return (
    <section className="zone-sample" data-sample-zone={zone.slug} lang="en" aria-label={`${zone.name} Zone sample`}>
      <SecondaryNavigation
        branding={{ mark: sampleZoneMarks[zone.slug] }}
        menu={{
          label: m.zone_navigation({}, { locale: 'en' }),
          home: { label: zone.name, href: visit.href(), current: visit.path === '' },
          destinations,
        }}
        trail={[]}
      >
        <div ref={content} className="zone-sample-content">
          {page.render(visit, zone)}
        </div>
      </SecondaryNavigation>
    </section>
  );
}

export function SampleHeading({ title, subtitle, back }: { title: string; subtitle?: string; back?: SampleLink }) {
  return (
    <header className="zone-sample-heading">
      {back && (
        <a className="zone-sample-back" href={back.href}>
          <ArrowLeft size={16} aria-hidden="true" /> {back.label}
        </a>
      )}
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </header>
  );
}

export type SampleLink = { label: string; href: string };

export function sampleSectionAnchor(route: string): string {
  return `entry-section-${route.replaceAll('/', '--')}`;
}

export function rememberSectionHeading(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return;
  const location = new URL(window.location.href);
  location.hash = event.currentTarget.id;
  window.history.replaceState(window.history.state, '', location);
}

export function SampleSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="zone-sample-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function SampleLinks({ links, label }: { links: readonly SampleLink[]; label: string }) {
  return (
    <nav className="zone-sample-chips" aria-label={label}>
      {links.map(({ label, href }) => (
        <a key={href} href={href}>
          {label}
        </a>
      ))}
    </nav>
  );
}

export type SampleWork = {
  id: string;
  title: string;
  creator: string;
  category: string;
  summary: string;
  intent: string;
  intents?: readonly string[];
  modes: readonly string[];
  platforms?: readonly string[];
  art?: string;
  icon?: LucideIcon;
  artStyle?: 'avatar';
  previewGallery?: readonly { src: string; alt: string }[];
  primaryColor?: { light?: string; dark?: string; default?: string };
};

export type SampleEntry = { work: SampleWork; note?: string; href?: string };
export type SampleList = {
  title: string;
  entries: readonly SampleEntry[];
  description?: string;
  ordered?: boolean;
  fixedFilters?: { intent?: string; mode?: string };
};

export function sampleEntries(works: readonly SampleWork[]): SampleEntry[] {
  return works.map((work) => ({ work }));
}

export function sampleWorkAnchor(id: string): string {
  return `entry-work-${id}`;
}

export function SampleArt({ work, eager }: { work: SampleWork; eager?: boolean }) {
  const Mark = work.icon ?? ImageOff;
  if (work.artStyle === 'avatar') {
    return (
      <Avatar className="zone-sample-art zone-sample-avatar after:hidden" aria-hidden="true">
        {work.art && <AvatarImage src={work.art} alt="" loading={eager ? 'eager' : 'lazy'} />}
        <AvatarFallback>{initials(work.title)}</AvatarFallback>
      </Avatar>
    );
  }
  return (
    <div className="zone-sample-art" aria-hidden="true">
      {work.art ? <img src={work.art} alt="" loading={eager ? 'eager' : 'lazy'} /> : <Mark strokeWidth={1.6} />}
    </div>
  );
}

export function SampleEntries({ entries, ordered = false }: { entries: readonly SampleEntry[]; ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List role="list" className={ordered ? 'zone-sample-entries zone-sample-entries-ordered' : 'zone-sample-entries'}>
      {entries.map(({ work, note, href }) => (
        <li key={work.id} className="zone-sample-entry" id={sampleWorkAnchor(work.id)} tabIndex={-1}>
          <ContentItem
            as="div"
            title={work.title}
            {...(href === undefined ? {} : { href })}
            className="items-center"
            visual={<SampleArt work={work} />}
            metadata={`${work.creator} · ${work.category}`}
            preview={note ?? work.summary}
          />
        </li>
      ))}
    </List>
  );
}
