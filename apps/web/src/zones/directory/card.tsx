import type { ZoneDirectoryEntry } from '@rezics/client';
import { pickText, pickZoneName } from '@rezics/composition';
import { Link, useRouter } from '@tanstack/react-router';
import { Languages } from 'lucide-react';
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
  const primaryLanguage =
    zone.primaryLanguage && new Intl.DisplayNames([locale], { type: 'language' }).of(zone.primaryLanguage);
  const sections = zone.sections.map(({ route, title }) => {
    const label = pickText(title, locale, zone.primaryLanguage ?? undefined);
    return {
      text: label.text,
      href: zoneRouteHref(locale, zone.id, route),
      ...(label.lang ? { lang: label.lang } : {}),
    };
  });

  return (
    <div
      data-zone-directory-entry
      onClick={(event) => {
        // Section links are native anchors supplied by DiscoveryCard. Keep modified clicks native.
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
        const section = link && sections.find(({ href }) => link.getAttribute('href') === href);
        if (!link || !section) return;
        if (!rememberHistoryReturnFocus(router, 'zone-directory', event, undefined, { link, key: zone.id })) return;
        event.preventDefault();
        void router.navigate({ href: section.href });
      }}
    >
      <DiscoveryCard
        layout="tile"
        kindLabel={m.library_following_kind_zone({}, messages)}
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
          <>
            {primaryLanguage && (
              <span
                data-zone-language
                className="flex min-w-0 items-center gap-1.5 text-xs/5 wrap-anywhere text-muted-foreground"
              >
                <Languages aria-hidden="true" className="size-3.5 shrink-0" />
                <span className="sr-only">{m.rw_zones_language({}, messages)}</span>
                {primaryLanguage}
              </span>
            )}
            <div data-zone-more>
              <ResourceMoreActions
                target={{ kind: 'zone', id: zone.id }}
                canonicalHref={zoneRouteHref(locale, zone.id)}
              />
            </div>
          </>
        }
        sections={{ label: m.zone_directory_sections({}, messages), links: sections }}
      />
    </div>
  );
}
