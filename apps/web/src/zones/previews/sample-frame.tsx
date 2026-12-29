import { BookOpen, Boxes, Gamepad2, LayoutGrid, UsersRound, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { SecondaryNavigation } from '../../shell/secondary-navigation';
import { useSeparateSectionNavigation } from '../../shell/contextual-navigation';
import { ZoneSidebar } from '../zone-sidebar';
import { ZoneHeaderActions } from '../zone-header-actions';
import { ZoneStatistic } from '../zone-statistic';
import { sampleMenu, type SampleVisit } from './address';
import { previewStatistic } from './catalogue-population';
import { sampleNavigation } from './sample-navigation';
import { SampleReturnContext, type SampleLink, type SamplePage, type SampleZone } from './sample-page';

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
