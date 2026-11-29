import type { ZoneDirectoryEntry } from '@rezics/client';
import { pickText, pickZoneName } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@rezics/ui/shadcn/card';
import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import type { getLocale } from '../../paraglide/runtime.js';
import { zoneRouteHref } from '../visit';

export function ZoneDirectoryCard({
  zone,
  locale,
}: {
  zone: ZoneDirectoryEntry;
  locale: ReturnType<typeof getLocale>;
}) {
  const titleId = useId();
  const actionId = useId();
  const messages = { locale };
  const name = pickZoneName(zone, locale);
  const introduction = zone.introductions && pickZoneName({ ...zone, labels: zone.introductions }, locale);
  return (
    <Card size="sm" role="article" aria-labelledby={titleId} className="h-full min-w-0 gap-2">
      <CardHeader className="items-baseline gap-x-3 gap-y-1">
        <CardTitle>
          <h2 id={titleId} lang={name.lang} className="wrap-anywhere text-lg/6 font-semibold">
            {name.text || m.zone_home({}, messages)}
          </h2>
        </CardTitle>
        <CardAction className="row-span-1 self-center">
          <Button
            variant="secondary"
            size="lg"
            nativeButton={false}
            render={<Link role="link" to="/zones/$id" params={{ id: zone.id }} preload={false} />}
            aria-labelledby={`${actionId} ${titleId}`}
          >
            <span id={actionId}>{m.zone_directory_open({}, messages)}</span>
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Button>
        </CardAction>
        {introduction?.text ? (
          <CardDescription lang={introduction.lang} className="col-span-full">
            <p className="line-clamp-3 wrap-anywhere text-sm/6">{introduction.text}</p>
          </CardDescription>
        ) : null}
      </CardHeader>
      {zone.sections.length > 0 ? (
        <CardContent className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p className="font-medium text-muted-foreground">{m.zone_directory_sections({}, messages)}</p>
          <ul aria-label={m.zone_directory_sections({}, messages)} className="flex min-w-0 flex-wrap gap-x-1">
            {zone.sections.map(({ route, title }) => {
              const label = pickText(title, locale, zone.primaryLanguage ?? undefined);
              return (
                <li key={route} className="min-w-0 max-w-full">
                  <Button
                    variant="link"
                    size="lg"
                    nativeButton={false}
                    className="h-auto min-h-8 max-w-full wrap-anywhere whitespace-normal underline"
                    render={
                      <a role="link" href={zoneRouteHref(locale, zone.id, route)} lang={label.lang ?? undefined} />
                    }
                  >
                    <span className="text-sm">{label.text}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </CardContent>
      ) : null}
    </Card>
  );
}
