import type { ZoneDirectoryEntry } from '@rezics/client';
import { pickText, pickZoneName } from '@rezics/composition';
import { Link, useRouter } from '@tanstack/react-router';
import { DiscoveryCard } from '../../discovery/discovery-card';
import { ResourceMoreActions } from '../../report/content-actions';
import { m } from '../../paraglide/messages.js';
import type { getLocale } from '../../paraglide/runtime.js';
import { zoneRouteHref } from '../visit';
import { rememberHistoryReturnFocus } from '../../shell/history-return-focus';

export function ZoneDirectoryCard({
  zone,
  locale,
}: {
  zone: ZoneDirectoryEntry;
  locale: ReturnType<typeof getLocale>;
}) {
  const router = useRouter();
  const messages = { locale };
  const name = pickZoneName(zone, locale);
  const introduction = zone.introductions && pickZoneName({ ...zone, labels: zone.introductions }, locale);
  const sections = zone.sections.map(({ route, title }) => {
    const label = pickText(title, locale, zone.primaryLanguage ?? undefined);
    return {
      text: label.text,
      href: zoneRouteHref(locale, zone.id, route),
      ...(label.lang ? { lang: label.lang } : {}),
    };
  });

  return (
    <DiscoveryCard
      layout="tile"
      title={{ ...name, text: name.text || m.zone_home({}, messages) }}
      {...(introduction ? { introduction } : {})}
      open={{
        label: m.zone_directory_open({}, messages),
        link: (
          <Link
            to="/zones/$id"
            params={{ id: zone.id }}
            preload={false}
            data-history-return-key={zone.id}
            onClick={(event) => rememberHistoryReturnFocus(router, 'zone-directory', event)}
          />
        ),
      }}
      actions={
        <ResourceMoreActions target={{ kind: 'zone', id: zone.id }} canonicalHref={zoneRouteHref(locale, zone.id)} />
      }
      sections={{ label: m.zone_directory_sections({}, messages), links: sections }}
    />
  );
}
