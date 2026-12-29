import { pickZoneName } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { cn } from '@rezics/ui/utils';
import { useQuery } from '@tanstack/react-query';
import { Link, useHydrated, useRouter } from '@tanstack/react-router';
import { ArrowRight, LockKeyhole, Plus } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { DiscoveryCard } from '../discovery/discovery-card';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { loadZoneDirectory } from '../zones/directory/server';
import { directoryCopy } from './copy';

function usePublicGuides(locale: Locale) {
  const hydrated = useHydrated();
  // The optional sample is one current anonymous window. Never bypass an unavailable site binding.
  return useQuery({
    queryKey: ['products', 'public-guides', locale],
    queryFn: ({ signal }) => loadZoneDirectory({ data: {}, signal }),
    enabled: hydrated,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });
}

function PublicGuides({ locale, read }: { locale: Locale; read: ReturnType<typeof usePublicGuides> }) {
  const router = useRouter();
  const result = read.data;
  if (read.isPaused || read.isError || !result || result.kind === 'unavailable' || result.kind === 'read-failed')
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {directoryCopy[locale].unavailable}
      </p>
    );
  if (result.kind !== 'ready' || result.locale !== locale) return null;
  const examples = result.page.zones.slice(0, 3).flatMap((zone) => {
    const title = pickZoneName(zone, locale);
    if (!title.text) return [];
    const introduction = zone.introductions && pickZoneName({ ...zone, labels: zone.introductions }, locale);
    return [{ id: zone.id, title, introduction }];
  });
  if (!examples.length) return null;
  const peers = identityPeers(
    examples,
    (row) => row.id,
    (row) => [row.title.text],
  );
  return (
    <>
      <h3 className="text-sm font-medium text-muted-foreground">{directoryCopy[locale].publicExamples}</h3>
      <ul className="grid min-w-0 gap-x-8 @min-[50rem]:grid-cols-3">
        {examples.map(({ id, title, introduction }) => (
          <li key={id} className="min-w-0">
            <DiscoveryCard
              layout="tile"
              title={
                peers.has(id) ? { ...title, text: title.text + ' · ' + shortenIdentifier(id, peers.get(id)) } : title
              }
              {...(introduction ? { introduction } : {})}
              titleLink={
                <Link
                  to="/zones/$id"
                  params={{ id }}
                  preload={false}
                  className="ui-touch-target inline-flex items-center underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-foreground"
                  data-history-return-key={id}
                  onClick={(event) => rememberHistoryReturnFocus(router, 'zone-directory', event)}
                />
              }
            />
          </li>
        ))}
      </ul>
    </>
  );
}

export function TopicGuides({ locale, guest }: { locale: Locale; guest: boolean }) {
  const router = useRouter();
  const copy = directoryCopy[locale];
  const read = usePublicGuides(locale);
  const section = useRef<HTMLElement>(null);
  const settled = read.isPaused || (read.isFetchedAfterMount && !read.isFetching);
  // Directory links return immediately. A guide must first appear in a fresh window.
  useLayoutEffect(() => {
    const region = section.current;
    if (!region || !settled) return;
    const previous = region.ownerDocument.activeElement;
    if (restoreHistoryReturnFocus(router, 'zone-directory', region)) {
      const link = region.ownerDocument.activeElement;
      if (link && link !== previous && region.contains(link))
        link.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [router, settled]);
  return (
    <section ref={section} aria-label={copy.guides} className="min-w-0 space-y-3 border-t pt-6">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2
          id="guides"
          tabIndex={-1}
          className="scroll-mt-[calc(var(--shell-header-height)+1rem)] text-xl font-semibold tracking-tight"
        >
          {copy.guides}
        </h2>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link
            to="/zones"
            preload={false}
            data-history-return-heading=""
            data-history-return-key="zones"
            onClick={(event) => rememberHistoryReturnFocus(router, 'products', event)}
            className={cn(buttonVariants({ variant: 'ghost' }), 'ui-control')}
          >
            {m.discover_zones()}
            <ArrowRight aria-hidden />
          </Link>
          <Link
            to="/my/zones/new"
            preload={false}
            data-history-return-key="new-zone"
            onClick={(event) => rememberHistoryReturnFocus(router, 'products', event)}
            className={cn(buttonVariants({ variant: 'outline' }), 'ui-control')}
          >
            {guest ? <LockKeyhole aria-hidden /> : <Plus aria-hidden />}
            {m.zones_owner_create()}
            {guest && <span className="sr-only">{copy.signIn}</span>}
          </Link>
        </div>
      </div>
      <p className="max-w-2xl text-sm/6 text-muted-foreground">{copy.example}</p>
      {settled && <PublicGuides locale={locale} read={read} />}
    </section>
  );
}
