import type { ZoneDirectoryEntry } from '@rezics/client';
import { pickText, pickZoneName } from '@rezics/composition';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@rezics/ui/shadcn/card';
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
    <Card role="article" aria-labelledby={titleId} className="h-full min-w-0 [--card-spacing:--spacing(5)]">
      <CardHeader className="gap-2">
        <CardTitle>
          <h2 id={titleId} lang={name.lang} className="wrap-anywhere text-lg/6 font-semibold">
            {name.text || m.zone_home({}, messages)}
          </h2>
        </CardTitle>
        {introduction?.text ? (
          <CardDescription lang={introduction.lang}>
            <p className="wrap-anywhere text-sm/6">{introduction.text}</p>
          </CardDescription>
        ) : null}
      </CardHeader>
      {zone.sections.length > 0 ? (
        <CardContent className="flex flex-col gap-2">
          <p className="font-medium text-muted-foreground">{m.zone_directory_sections({}, messages)}</p>
          <ul aria-label={m.zone_directory_sections({}, messages)} className="flex flex-wrap gap-2">
            {zone.sections.map(({ route, title }) => {
              const label = pickText(title, locale, zone.primaryLanguage ?? undefined);
              return (
                <li key={route} className="min-w-0 max-w-full">
                  <Badge
                    variant="outline"
                    className="h-auto min-h-6 max-w-full wrap-anywhere whitespace-normal"
                    render={<a href={zoneRouteHref(locale, zone.id, route)} lang={label.lang ?? undefined} />}
                  >
                    {label.text}
                  </Badge>
                </li>
              );
            })}
          </ul>
        </CardContent>
      ) : null}
      <CardFooter className="mt-auto border-t">
        <Button
          variant="outline"
          size="lg"
          nativeButton={false}
          render={<Link role="link" to="/zones/$id" params={{ id: zone.id }} preload={false} />}
          aria-labelledby={`${actionId} ${titleId}`}
        >
          <span id={actionId}>{m.zone_directory_open({}, messages)}</span>
          <ArrowRight data-icon="inline-end" aria-hidden="true" />
        </Button>
      </CardFooter>
    </Card>
  );
}
