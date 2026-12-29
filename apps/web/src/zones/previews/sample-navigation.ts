import { House, Layers3, Library, Monitor, Shapes } from 'lucide-react';
import type { ZoneRailGroup } from '../zone-sidebar';
import { catalogueWindow, scopedCatalogue } from './sample-catalogue';
import { distinctWorks } from './catalogue-population';
import type { SampleVisit, SampleZone } from './sample-page';
import type { sampleMenu } from './address';

/** A platform choice on a task or genre changes that list, preserving its other criteria. */
export function sampleNavigation(
  zone: SampleZone,
  visit: SampleVisit,
  destinations: ReturnType<typeof sampleMenu>,
  back?: string,
): ZoneRailGroup[] {
  const page = zone.pages.get(visit.path);
  const all = zone.pages.get(zone.home.catalogue)?.catalogue;
  const scoped = page?.catalogue ?? (all && scopedCatalogue(all, visit.path, page?.list));
  const window = scoped && catalogueWindow(scoped, visit.query);
  const items = destinations.map(({ label, children }, i) => {
    const source = zone.menu[i]!;
    const platforms = source.links.every((link) => link.search?.platform);
    const icon = i === 0 ? Library : platforms ? Monitor : i === 1 ? Shapes : Layers3;
    const links = children.map(({ label, href, current }, j) => {
      const option = source.links[j]!;
      const target = option.zone ? undefined : zone.pages.get(option.path);
      const id = option.path + '-' + j;
      const platform = option.search?.platform;
      if (platform && platforms && scoped?.platform && window) {
        const query = window.selection(1);
        if (window.platform === platform) query.delete('platform');
        else query.set('platform', platform);
        for (const [key, value] of visit.homeQuery) query.set(key, value);
        if (visit.homeAnchor) query.set('shelf', visit.homeAnchor);
        const candidate = new URLSearchParams(query);
        candidate.set('platform', platform);
        return {
          id,
          label,
          href: visit.href(visit.path, query),
          current: window.platform === platform,
          count: catalogueWindow(scoped, candidate).total,
        };
      }
      const count = target?.catalogue
        ? catalogueWindow(target.catalogue, new URLSearchParams(option.search)).total
        : target?.list
          ? distinctWorks(target.list.entries.map(({ work }) => work)).length
          : undefined;
      return { id, href, label, current, count };
    });
    return { id: label, label, icon, expanded: i < 3, children: links };
  });
  const home = visit.href('', visit.homeQuery);
  const groups: ZoneRailGroup[] = [{ id: 'browse', items }];
  if (back?.split('#')[0] !== home)
    groups.unshift({
      id: 'start',
      items: [{ id: 'home', label: 'Home', icon: House, href: home, current: !visit.path }],
    });
  return groups;
}
