import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import type { EventSelection } from '@rezics/filter';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { subjectHref } from '../../subject/subject-href';
import { PageHeading } from '../../shell/page-heading';
import { useAdvancedSearchAccess } from '../advanced-admission';
import { captureSearchResultReturn, settleSearchResultReturn } from '../search-window/result-return';
import { eventAddress, eventHref, type EventAddress, type EventSourceSelection } from './address';
import { readEvents, type EventRead } from './server';
import { TimelineSource } from './source';
import { EventTimeline } from './timeline';
import { TimelineControls } from './timeline-controls';
import { EventRelationFields } from './relation-fields';

const initial: EventSourceSelection = { scope: { axis: 'calendar' } };

export function EventSearchPage({ locale }: { locale: Locale }) {
  const access = useAdvancedSearchAccess();
  const location = useLocation();
  const address = eventAddress(location.searchStr);
  const source = readerSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const [lifetime, setLifetime] = useState({ departed: false, visit: 0 });
  useLayoutEffect(() => {
    function leave() {
      setLifetime(({ visit }) => ({ departed: true, visit: visit + 1 }));
    }
    function resume(event: PageTransitionEvent) {
      if (event.persisted) setLifetime(({ visit }) => ({ departed: false, visit: visit + 1 }));
    }
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', resume);
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', resume);
    };
  }, []);
  if (!address)
    return (
      <div className="space-y-4">
        <PageHeading>{m.event_title()}</PageHeading>
        <p role="alert">{m.event_invalid()}</p>
        <a className="ui-touch-target underline" href={eventHref(locale, initial)}>
          {m.prq_start_over()}
        </a>
      </div>
    );
  if (access.pending || lifetime.departed) return <p role="status">{m.header_search_loading()}</p>;
  if (!access.reader)
    return (
      <div className="space-y-4">
        <PageHeading>{m.event_title()}</PageHeading>
        <p role="alert">
          {access.search === 'denied' || access.advanced === 'denied' ? m.event_denied() : m.event_unavailable()}
        </p>
      </div>
    );
  const identity = JSON.stringify([access.reader, revision, lifetime.visit]);
  return <Visit key={identity} owner={access.reader} reader={identity} locale={locale} address={address} />;
}

type Failure = Exclude<EventRead, { state: 'accepted' }>;
function message(state: Failure['state']) {
  switch (state) {
    case 'restart':
      return m.event_restart();
    case 'session':
      return m.search_recovery_session();
    case 'denied':
      return m.event_denied();
    case 'invalid':
      return m.event_invalid();
    case 'not-ready':
      return m.event_pending();
    default:
      return m.event_unavailable();
  }
}

function Visit({
  owner,
  reader,
  locale,
  address,
}: {
  owner: string;
  reader: string;
  locale: Locale;
  address: EventAddress;
}) {
  const { scope, selection, cursor } = address;
  const router = useRouter();
  const results = useRef<HTMLDivElement>(null);
  const href = (next: EventSelection, token?: string) => eventHref(locale, address, next, token);
  const current = href(selection, cursor);
  const query = current.split('?')[1] ?? '';
  const response = useQuery({
    queryKey: ['event-timeline', locale, reader, query],
    queryFn: ({ signal }) => readEvents({ data: { locale, owner, query }, signal }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const data: EventRead = response.isError || !response.data ? { state: 'unavailable' } : response.data;
  const loading = response.isFetching || response.isPending;
  const wait = useRetryWait(data.state !== 'accepted' ? data.retryAt : undefined);
  const page = data.state === 'accepted' ? data.page : undefined;
  useLayoutEffect(() => {
    settleSearchResultReturn(
      router,
      reader,
      cursor ?? null,
      locale,
      !loading,
      results.current,
      page?.state === 'ready',
    );
  }, [loading, page, reader, cursor, locale, router]);

  function go(url: string) {
    if (url === current) void response.refetch();
    else void router.navigate({ href: url });
  }

  function updateSource(next: EventSourceSelection) {
    const sameAxis =
      scope.axis === next.scope.axis &&
      (scope.axis === 'calendar' || (next.scope.axis === 'story' && next.scope.work === scope.work));
    const { relations, ...rest } = selection;
    const updated = sameAxis ? (scope.contextId === next.scope.contextId ? selection : rest) : {};
    go(eventHref(locale, next, updated));
  }

  const source = (
    <TimelineSource key={current} visit={address} metadata={data.metadata} locale={locale} onChange={updateSource} />
  );
  if (loading)
    return (
      <p role="status" className="text-muted-foreground">
        {m.header_search_loading()}
      </p>
    );
  if (data.state !== 'accepted')
    return (
      <div className="space-y-5">
        <PageHeading>{m.event_title()}</PageHeading>
        <p role="alert">{message(data.state)}</p>
        <div className="flex flex-wrap gap-3">
          {cursor && (
            <a className="ui-touch-target underline" href={href(selection)}>
              {m.prq_start_over()}
            </a>
          )}
          {(!cursor || data.state !== 'restart') && data.state !== 'invalid' && (
            <Button type="button" variant="outline" disabled={wait} onClick={() => void response.refetch()}>
              {wait ? m.search_recovery_wait() : m.prq_retry()}
            </Button>
          )}
          <a className="ui-touch-target underline" href={eventHref(locale, initial)}>
            {m.refinement_clear()}
          </a>
        </div>
        {data.state !== 'session' && (
          <div className="max-w-sm space-y-4">
            {source}
            <TimelineControls
              key={current}
              locale={locale}
              scope={scope}
              selection={selection}
              apply={(next) => go(href(next))}
              editRelations={(editor) => (
                <EventRelationFields
                  {...editor}
                  locale={locale}
                  metadata={data.metadata}
                  contextId={scope.contextId}
                  choices={scope.axis === 'story' ? [] : undefined}
                />
              )}
            />
          </div>
        )}
      </div>
    );
  return (
    <div
      ref={results}
      className="min-w-0"
      onClickCapture={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-event-subject]');
        if (link) captureSearchResultReturn(router, reader, cursor ?? null, locale, link);
      }}
    >
      <EventTimeline
        locale={locale}
        primary
        page={data.page}
        reader={reader}
        selection={selection}
        cursor={cursor}
        scope={scope}
        controls={source}
        href={href}
        navigate={go}
        metadata={data.metadata}
        subjectHref={(id, label) => subjectHref({ id, label: label ?? '' }, locale).href}
      />
    </div>
  );
}
