import { initials } from '@rezics/ui/avatar-initials';
import { ContentItem } from '@rezics/ui/content-item';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { ArrowLeft, BookOpen, Boxes, Gamepad2, ImageOff, LayoutGrid, UsersRound, type LucideIcon } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { SecondaryNavigation } from '../../shell/secondary-navigation';
import { useSeparateSectionNavigation } from '../../shell/contextual-navigation';
import { ZoneSidebar } from '../zone-sidebar';
import { sampleNavigation } from './sample-navigation';
import { ZoneHeaderActions } from '../zone-header-actions';
import { ZoneStatistic } from '../zone-statistic';
import { sampleMenu, type SampleDestination, type SampleVisit } from './address';
import { previewStatistic } from './catalogue-population';
import type { SampleCatalogue } from './sample-catalogue';
import type { DiscoveryHomeData } from './discovery-home';
import './sample-page.css';

export { sampleDestinationHref, sampleVisit, type SampleDestination, type SampleVisit } from './address';

export type SamplePage = {
  title: string;
  list?: SampleList;
  catalogue?: SampleCatalogue;
  render: (visit: SampleVisit, zone: SampleZone) => ReactNode;
};
export type SampleZone = {
  detailPath?: (id: string) => string;
  name: string;
  slug: 'books' | 'games' | 'software' | 'zones' | 'realms';
  home: DiscoveryHomeData;
  menu: readonly { label: string; links: readonly SampleDestination[] }[];
  pages: ReadonlyMap<string, SamplePage>;
};

const sampleZoneMarks = {
  books: BookOpen,
  games: Gamepad2,
  software: Boxes,
  zones: LayoutGrid,
  realms: UsersRound,
} satisfies Record<SampleZone['slug'], LucideIcon>;

export function SampleFrame({
  zone,
  page,
  visit,
  followTargetId,
}: {
  zone: SampleZone;
  page: SamplePage;
  visit: SampleVisit;
  followTargetId?: string | undefined;
}) {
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

  const destinations = sampleMenu(zone.menu, visit);
  const { separate } = useSeparateSectionNavigation();
  const [origin, setOrigin] = useState<SampleLink>();
  const groups = sampleNavigation(zone, visit, destinations, origin?.href);
  const directory =
    zone.slug === 'zones' ? undefined : { href: visit.zoneHref('zones'), label: 'All Zones', parent: true };
  return (
    <section className="zone-sample" data-sample-zone={zone.slug} lang="en" aria-label={`${zone.name} Zone sample`}>
      <ZoneSidebar
        label={zone.name}
        scope={'preview/' + zone.slug}
        groups={groups}
        back={visit.path ? origin : directory}
        toggleLabel={m.zone_panel_categories()}
      />
      <SecondaryNavigation
        branding={{ mark: sampleZoneMarks[zone.slug] }}
        actions={
          <>
            <ZoneStatistic statistic={previewStatistic(zone, visit)} />
            <ZoneHeaderActions
              zoneId={zone.slug}
              followTargetId={followTargetId}
              name={zone.name}
              shareHref={visit.href(visit.path)}
              shareTitle={visit.path ? page.title : zone.name}
            />
          </>
        }
        menu={{
          label: m.zone_navigation({}, { locale: 'en' }),
          home: { label: zone.name, href: visit.href('', visit.homeQuery), current: visit.path === '' },
          destinations: separate ? [] : destinations,
        }}
        trail={[]}
      >
        <div ref={content} className="zone-sample-content">
          <SampleReturnContext value={setOrigin}>{page.render(visit, zone)}</SampleReturnContext>
        </div>
      </SecondaryNavigation>
    </section>
  );
}

const SampleReturnContext = createContext<((value: SampleLink | undefined) => void) | null>(null);
export function SampleReturn({ back: { href, label } }: { back: SampleLink }) {
  const setOrigin = useContext(SampleReturnContext);
  const { separate } = useSeparateSectionNavigation();
  useLayoutEffect(() => {
    setOrigin?.({ label, href });
    return () => setOrigin?.(undefined);
  }, [setOrigin, label, href]);
  return setOrigin && separate ? null : (
    <a className="zone-sample-back" href={href}>
      <ArrowLeft size={16} aria-hidden="true" /> {label}
    </a>
  );
}

export function SampleHeading({ title, subtitle, back }: { title: string; subtitle?: string; back?: SampleLink }) {
  return (
    <header className="zone-sample-heading">
      {back && <SampleReturn back={back} />}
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
  rememberSampleAnchor(event, event.currentTarget.id);
}

export function rememberSampleAnchor(event: MouseEvent, anchor: string) {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
    return;
  const location = new URL(window.location.href);
  if (!location.pathname.includes('/zones/preview/')) return;
  location.hash = anchor;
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
  /** Books use a route key in id and the canonical work identity here. */
  subjectId?: string;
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
