import { initials } from '@rezics/ui/avatar-initials';
import { ContentItem } from '@rezics/ui/content-item';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { ArrowLeft, ImageOff, type LucideIcon } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, type MouseEvent, type ReactNode } from 'react';
import { useSeparateSectionNavigation } from '../../shell/contextual-navigation';
import type { SampleDestination, SampleVisit } from './address';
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

export const SampleReturnContext = createContext<((value: SampleLink | undefined) => void) | null>(null);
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
