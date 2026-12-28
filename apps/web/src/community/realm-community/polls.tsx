import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
} from '@rezics/ui/shadcn/pagination';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { cn } from '@rezics/ui/utils';
import { useEffect, useId, useState, useSyncExternalStore, type MouseEvent } from 'react';
import type { OperationAdmission } from '../../kernel/exposure';
import { viewerExposureQuery } from '../../kernel/viewer-exposure';
import { browserObservation } from '../../reader/lifetime/index';
import { m } from '../../paraglide/messages.js';
import { usePageFind } from '../../search/header-search/page-find';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { threadLocation } from '../../threads/thread-href';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import {
  pollDirectoryHref,
  pollDirectoryReturnHref,
  pollDirectorySearch,
  type PollDirectorySearch,
} from './polls-address';
import { currentPollDirectoryViewer } from './polls-admission';
import type { PollDirectoryPage, PollDirectoryResult } from './polls-server';
import { realmVisit } from './views';

const statuses = ['open', 'closed'] as const;
const standaloneSubscribe = () => () => {};
const standaloneCurrent = () => true;
const serverCurrent = () => false;
const statusLabel = (status: (typeof statuses)[number]) =>
  status === 'open' ? m.realm_polls_open() : m.realm_polls_closed();

type DirectoryView = PollDirectoryResult | { state: 'loading' };

export function RealmCommunityPolls({
  realmId,
  admission,
  current,
}: {
  realmId: string;
  admission: OperationAdmission;
  current: () => boolean;
}) {
  const client = useQueryClient();
  const session = useSession();
  const locale = getLocale();
  const lifetime = useRealmPageLifetime();
  const pageCurrent = useSyncExternalStore(
    lifetime?.subscribe ?? standaloneSubscribe,
    lifetime?.current ?? standaloneCurrent,
    serverCurrent,
  );
  const exposure = browserObservation(client);
  const reader = useSyncExternalStore(exposure.subscribe, exposure.getSnapshot, exposure.getServerSnapshot);
  const observation = reader.state === 'signed-in' ? reader.observation : undefined;
  const subject =
    session.state === 'signed-in' && observation?.subject === session.subject ? session.subject : undefined;
  const router = useRouter();
  const location = useLocation();
  const origin = location.publicHref;
  const { path } = realmVisit(origin);
  const search = pollDirectorySearch(location.search);
  const { status, cursor } = search;
  const queryKey = ['realm-polls', realmId, status, cursor, locale, origin, subject, observation?.id];
  function visitIsCurrent() {
    return (
      current() &&
      (!lifetime || lifetime.admission.realmId === realmId) &&
      getLocale() === locale &&
      router.state.location.publicHref === origin &&
      !!subject &&
      !!currentPollDirectoryViewer(client, observation)
    );
  }
  const authorized = admission === 'available' && pageCurrent && visitIsCurrent();
  const directory = useQuery({
    queryKey,
    enabled: authorized,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    queryFn: async ({ signal }): Promise<PollDirectoryResult> => {
      if (!subject || !visitIsCurrent()) return { state: 'denied' };
      const { readRealmPollDirectory } = await import('./polls-server');
      signal.throwIfAborted();
      if (!visitIsCurrent()) return { state: 'denied' };
      return readRealmPollDirectory({
        data: { realmId, status, ...(cursor === undefined ? {} : { cursor }), viewerId: subject },
        signal,
      });
    },
  });
  useEffect(() => {
    if (directory.data?.state === 'denied' && directory.data.refreshExposure && observation)
      void client.invalidateQueries(
        { queryKey: viewerExposureQuery(observation).queryKey, exact: true },
        { cancelRefetch: false },
      );
  }, [client, directory.data, observation]);

  const view: DirectoryView =
    admission === 'unknown' || (admission === 'available' && !authorized)
      ? { state: 'loading' }
      : !authorized
        ? { state: 'denied' }
        : directory.isError
          ? { state: 'unavailable' }
          : !directory.data
            ? { state: 'loading' }
            : directory.data;
  // Re-read the admitted window at a deadline. Only the server moves a poll to Closed.
  const openPage = view.state === 'ready' && status === 'open' ? view.page : undefined;
  const { refetch, dataUpdatedAt } = directory;
  useEffect(() => {
    if (!openPage) return;
    // A server response can arrive after the deadline, or the reader's clock can be fast.
    // Give an overdue open poll another server read without spinning on that same deadline.
    const next = Math.min(
      ...openPage.items
        .map(closingTime)
        .filter(Number.isFinite)
        .map((time) => (time > dataUpdatedAt ? time + 250 : dataUpdatedAt + 30_000)),
    );
    if (!Number.isFinite(next)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule() {
      clearTimeout(timer);
      if (document.hidden) return;
      const remaining = next - Date.now();
      if (remaining > 0) timer = setTimeout(schedule, Math.min(remaining, 2_147_483_647));
      else void refetch({ cancelRefetch: false });
    }
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [openPage, refetch, dataUpdatedAt]);

  const heading = useId();
  const navigate = useNavigate();
  const href = pollDirectoryHref(path, { status });
  function resultIsCurrent() {
    const active = client.getQueryState(queryKey);
    return visitIsCurrent() && active?.data === directory.data && active?.fetchStatus === 'idle';
  }

  function visit(event: MouseEvent<HTMLAnchorElement>, needsResult = false) {
    if (!(needsResult ? resultIsCurrent() : visitIsCurrent())) {
      event.preventDefault();
      return;
    }
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
      return;
    event.preventDefault();
    void navigate({ href: event.currentTarget.getAttribute('href')!, resetScroll: false });
  }

  return (
    <section
      aria-labelledby={heading}
      aria-busy={view.state === 'loading' || (authorized && directory.isFetching)}
      data-slot="realm-poll-directory"
      className="min-w-0 space-y-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border pb-3">
        <h2 id={heading} className="font-heading text-xl font-semibold">
          {m.realm_view_polls()}
        </h2>
        {authorized && view.state !== 'denied' ? (
          <nav aria-label={m.realm_polls_status()} className="flex flex-wrap gap-1">
            {statuses.map((filter) => (
              <a
                key={filter}
                href={pollDirectoryHref(path, { status: filter })}
                aria-current={filter === status ? 'page' : undefined}
                className={cn(
                  buttonVariants({ variant: filter === status ? 'secondary' : 'ghost', size: 'sm' }),
                  'ui-control-sm',
                )}
                onClick={visit}
              >
                {statusLabel(filter)}
              </a>
            ))}
            {view.state === 'ready' ? (
              <Button
                className="ui-control-sm"
                type="button"
                size="sm"
                variant="outline"
                disabled={directory.isFetching}
                onClick={() => {
                  if (resultIsCurrent()) void refetch();
                }}
              >
                {m.thread_poll_refresh()}
              </Button>
            ) : null}
          </nav>
        ) : null}
      </header>

      {view.state === 'ready' ? (
        <>
          {view.page.items.length ? (
            <PollRows
              key={JSON.stringify(queryKey)}
              items={view.page.items}
              search={search}
              locale={locale}
              realmId={realmId}
              resultIsCurrent={resultIsCurrent}
            />
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {cursor || view.page.next ? m.realm_polls_page_empty() : m.realm_polls_empty()}
            </p>
          )}
          {cursor || view.page.next ? (
            <Pagination aria-label={m.realm_view_polls()} className="justify-start border-t border-border pt-3">
              <PaginationContent role="list">
                {cursor ? (
                  <PaginationItem>
                    <PaginationLink href={href} size="default" onClick={(event) => visit(event, true)}>
                      {m.realms_first_page()}
                    </PaginationLink>
                  </PaginationItem>
                ) : null}
                {view.page.next ? (
                  <PaginationItem>
                    <PaginationNext
                      aria-label={m.prq_next()}
                      text={m.prq_next()}
                      href={pollDirectoryHref(path, { status, cursor: view.page.next })}
                      onClick={(event) => visit(event, true)}
                    />
                  </PaginationItem>
                ) : null}
              </PaginationContent>
            </Pagination>
          ) : null}
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="text-sm text-muted-foreground">
            {view.state === 'loading'
              ? m.realm_polls_loading()
              : view.state === 'expired'
                ? m.realm_polls_expired()
                : m.realm_polls_unavailable()}
          </p>
          {view.state === 'expired' ? (
            <a
              className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm' })}
              href={href}
              onClick={(event) => visit(event, true)}
            >
              {m.realms_first_page()}
            </a>
          ) : authorized && view.state === 'unavailable' ? (
            <Button
              className="ui-control-sm"
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (resultIsCurrent()) void directory.refetch();
              }}
            >
              {m.thread_poll_refresh()}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

function PollRows({
  items,
  search,
  locale,
  realmId,
  resultIsCurrent,
}: {
  items: PollDirectoryPage['items'];
  search: PollDirectorySearch;
  locale: string;
  realmId: string;
  resultIsCurrent: () => boolean;
}) {
  const id = useId();
  const [filter, setFilter] = useState('');
  const inHeader = usePageFind({
    label: m.realm_polls_filter_page(),
    query: filter,
    onSubmit: setFilter,
    isCurrent: resultIsCurrent,
  });
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const fold = (value: string) => value.normalize('NFC').toLocaleLowerCase(locale);
  const term = fold(filter.trim());
  const matches = items.filter((poll) => fold(poll.question).includes(term) || fold(poll.title ?? '').includes(term));
  const timed = search.status === 'open' && matches.some((poll) => poll.closesAt);
  if (timed) matches.sort((a, b) => closingTime(a) - closingTime(b));

  return (
    <>
      {!inHeader && (
        <Field>
          <FieldLabel htmlFor={id}>{m.realm_polls_filter_page()}</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={id}
              type="search"
              autoComplete="off"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className="min-w-0 flex-1"
            />
            {filter ? (
              <Button className="ui-control-sm" type="button" variant="outline" size="sm" onClick={() => setFilter('')}>
                {m.board_discussion_reset()}
              </Button>
            ) : null}
          </div>
        </Field>
      )}
      {timed && matches.length > 1 ? <p className="text-sm text-muted-foreground">{m.realm_polls_soonest()}</p> : null}
      {matches.length ? (
        <ul role="list" className="divide-y divide-border">
          {matches.map((poll) => (
            <li key={poll.threadId} className="min-w-0 space-y-1 py-3 first:pt-0">
              <h3 className="text-base font-semibold [overflow-wrap:anywhere]">
                <a
                  href={threadLocation(
                    locale,
                    { id: poll.threadId, title: poll.title },
                    undefined,
                    undefined,
                    undefined,
                    undefined,
                    pollDirectoryReturnHref(locale, realmId, search),
                  )}
                  className="ui-touch-target inline-flex min-h-8 items-center rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  onClick={(event) => {
                    if (!resultIsCurrent()) event.preventDefault();
                  }}
                >
                  {poll.question}
                </a>
              </h3>
              {poll.title && poll.title !== poll.question ? (
                <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{poll.title}</p>
              ) : null}
              {poll.state === 'open' ? (
                <p className="text-sm text-muted-foreground">
                  {poll.closesAt
                    ? m.thread_poll_closes_at({ time: dates.format(new Date(poll.closesAt)) })
                    : m.realm_polls_no_deadline()}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {m.realm_polls_no_matches()}
        </p>
      )}
    </>
  );
}

function closingTime(poll: PollDirectoryPage['items'][number]) {
  return poll.closesAt ? Date.parse(poll.closesAt) : Infinity;
}
