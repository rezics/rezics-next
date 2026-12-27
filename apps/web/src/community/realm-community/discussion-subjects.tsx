import type { RealmDiscussionSubjectsPage } from '@rezics/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { ContentItem } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { useEffect, useId, useSyncExternalStore } from 'react';
import { pagePositions } from '../../features/page-order';
import { PageOrderSelect } from '../../features/page-order-select';
import { FeedRows } from '../../features/feed/feed-results';
import { useOperationAdmission } from '../../kernel/exposure';
import { viewerExposureLifetime, viewerExposureQuery } from '../../kernel/viewer-exposure';
import { FollowTargetControl } from '../../library/follow-target-control';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { subjectHref } from '../../subject/subject-href';
import { threadLocation } from '../../threads/thread-href';
import type { RealmHome } from '../realm-page-model';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import { useDiscoveryNavigation } from './discovery-navigation';
import { readDiscussionSubjects } from './linked-subject-transport';
import { useSubjectFilter } from './linked-subject-filter';
import { LinkedSubjectReference } from './discovery-reference';
import { LinkedSubjectDirectory, directoryPaging } from './linked-subject-directory';
import { linkedSubjectAddress, classificationHref, type LinkedSubjectAddress } from './linked-subject-address';
import { type SubjectView, hasSubjectAccess, useSubjectTrail } from './linked-subject-trail';

const standaloneSubscribe = () => () => {};
const standaloneCurrent = () => true;
const serverCurrent = () => false;

function LinkedDiscussions({
  page,
  typeLabel,
  path,
  address,
  previous,
  view,
  remember,
  current,
}: {
  page: RealmDiscussionSubjectsPage;
  typeLabel: string;
  path: string;
  address: LinkedSubjectAddress;
  view: SubjectView | undefined;
  remember: (view: SubjectView) => void;
  previous: string | undefined;
  current: () => boolean;
}) {
  const locale = getLocale();
  const heading = useId();
  const { selection: selected } = page;
  const title = (discussion: (typeof page.discussions)[number]) => discussion.title ?? m.threads_untitled();
  const { order, query }: SubjectView = view ?? { order: 'original', query: '' };
  const { matches, control } = useSubjectFilter(page.discussions, title, locale, {
    active: !!selected,
    current,
    query,
    change: (query) => remember({ query, order }),
  });
  const positions = pagePositions(
    matches.map((row) => row.title?.trim()),
    order,
    locale,
  );

  const { threadCursor, ...first } = address;
  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-3">
      {selected ? (
        <>
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="min-w-0 flex-1 basis-40">
              <h2
                id={heading}
                tabIndex={-1}
                data-discovery-heading="results"
                className="scroll-my-28 rounded-sm font-heading text-2xl font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
              >
                <bdi>{selected.name}</bdi>
              </h2>
            </div>
            <FollowTargetControl
              key={selected.id}
              targetId={selected.id}
              panelTarget={selected.name}
              disabled={!current()}
            />
            <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-2 gap-y-2 sm:gap-x-4">
              <a
                className="inline-flex ui-control items-center gap-1 rounded-sm text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                href={subjectHref({ id: selected.id, label: selected.name }, locale).href}
                data-history-return-key="subject"
              >
                <bdi>{typeLabel}</bdi>
                <ArrowUpRight aria-hidden="true" className="size-3.5" />
              </a>
              <LinkedSubjectReference id={selected.id} type={selected.type} path={path} current={current} />
              {page.discussions.length > 1 && (
                <PageOrderSelect
                  compact
                  label={m.rw_collections_page_order()}
                  value={order}
                  orders={[
                    { value: 'original', label: m.rw_collections_original() },
                    { value: 'title', label: m.rw_collections_title() },
                  ]}
                  onChange={(value) => {
                    if (current() && value !== 'title-desc') remember({ order: value, query });
                  }}
                />
              )}
            </div>
          </header>
          {control}
          {matches.length ? (
            <FeedRows aria-label={selected.name}>
              {positions
                .map((index) => matches[index]!)
                .map((discussion) => (
                  <ContentItem
                    key={discussion.id}
                    headingLevel={3}
                    title={title(discussion)}
                    primaryLinkDataSlot={discussion.id}
                    href={threadLocation(locale, discussion)}
                  />
                ))}
            </FeedRows>
          ) : !page.discussions.length ? (
            <p role="status" className="py-4 text-sm text-muted-foreground">
              {page.nextThreadCursor
                ? m.board_threads_page_empty()
                : page.coverage === 'current'
                  ? m.board_discussion_search_end()
                  : m.realm_linked_no_discussions()}
            </p>
          ) : null}
        </>
      ) : (
        <p
          id={heading}
          role="status"
          tabIndex={-1}
          data-discovery-heading="results"
          className="max-w-prose scroll-my-28 rounded-sm text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {page.nextThreadCursor ? m.board_threads_page_empty() : m.realm_linked_no_discussions()}
        </p>
      )}
      {threadCursor || page.nextThreadCursor ? (
        <nav aria-label={selected?.name ?? m.board_threads_heading()} className="flex flex-wrap gap-2">
          {threadCursor ? (
            <a
              className={directoryPaging}
              data-history-return-key="results-start"
              data-discovery-focus="results"
              href={classificationHref(path, first)}
            >
              {m.subject_discussion_first_page()}
            </a>
          ) : null}
          {threadCursor && previous ? (
            <a
              className={directoryPaging}
              data-history-return-key="results-previous"
              data-discovery-focus="results"
              href={classificationHref(path, { ...first, threadCursor: previous })}
            >
              {m.realm_linked_previous_results()}
            </a>
          ) : null}
          {page.nextThreadCursor ? (
            <a
              className={directoryPaging}
              data-history-return-key="results-next"
              data-discovery-focus="results"
              href={classificationHref(path, { ...first, threadCursor: page.nextThreadCursor })}
            >
              {m.threads_next_page()}
            </a>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

export function RealmDiscussionSubjects({ realm }: { realm: RealmHome }) {
  const { id: realmId } = realm;
  const { publicHref: origin, state } = useLocation();
  const url = new URL(origin, 'https://rezics.invalid');
  const path = url.pathname;
  const address = linkedSubjectAddress(url.searchParams);
  const router = useRouter();
  const client = useQueryClient();
  const session = useSession();
  const admission = useOperationAdmission('realm.discussion_subjects', undefined, true);
  const lifetime = useRealmPageLifetime();
  const pageCurrent = useSyncExternalStore(
    lifetime?.subscribe ?? standaloneSubscribe,
    lifetime?.current ?? standaloneCurrent,
    serverCurrent,
  );
  const readers = viewerExposureLifetime(client);
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const viewer =
    reader.state === 'signed-in' && session.state === 'signed-in' && session.subject === reader.observation.subject
      ? reader.observation
      : undefined;
  const locale = getLocale();
  const queryKey = [
    'realm-discussion-subjects',
    realmId,
    locale,
    origin,
    state.__TSR_key,
    lifetime?.admission.readId,
    viewer?.subject,
    viewer?.id,
  ];

  function current() {
    const observed = readers.getSnapshot();
    if (
      !viewer ||
      observed.state !== 'signed-in' ||
      observed.observation !== viewer ||
      getLocale() !== locale ||
      router.latestLocation.publicHref !== origin ||
      router.latestLocation.state.__TSR_key !== state.__TSR_key ||
      (lifetime && (!lifetime.current() || lifetime.admission.realmId !== realmId))
    )
      return false;
    return hasSubjectAccess(client, viewer);
  }

  const admitted = admission === 'available' && pageCurrent && current();
  const enabled = admitted && !address.expired;
  const loaded = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      if (!viewer || !current()) return { kind: 'denied' as const };
      const result = await readDiscussionSubjects({
        data: { realmId, subject: viewer.subject, locale, ...address },
        signal,
      });
      signal.throwIfAborted();
      return current() ? result : { kind: 'denied' as const };
    },
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  const result = loaded.data;
  useEffect(() => {
    if (result?.kind === 'denied' && 'refreshExposure' in result && result.refreshExposure && viewer)
      void client.invalidateQueries({ queryKey: viewerExposureQuery(viewer).queryKey, exact: true });
  }, [client, result, viewer]);

  function resultCurrent() {
    const active = client.getQueryState(queryKey);
    return current() && active?.data === result && active?.fetchStatus === 'idle' && !active.isInvalidated;
  }

  const page = enabled && loaded.isSuccess && !loaded.isFetching && result?.kind === 'ready' ? result.page : null;
  const owner = JSON.stringify([realmId, path, locale, viewer?.subject, viewer?.id]);
  const closed = admission === 'denied' || admission === 'unavailable' || !!address.expired;
  const navigation = useDiscoveryNavigation(
    owner,
    resultCurrent,
    closed || (enabled && !loaded.isPending && !loaded.isFetching),
    'classification',
  );
  const trail = useSubjectTrail({
    client,
    router,
    reader: viewer,
    owner,
    path,
    address,
    page,
    retired: closed || result?.kind === 'stale' || result?.kind === 'denied',
    current: resultCurrent,
    visit: navigation.visit,
  });
  if (page && result?.kind === 'ready') {
    const typeLabels = result.typeLabels;
    const { threadCursor, subjectId, ...directory } = address;
    return (
      <div key={state.__TSR_key} ref={navigation.root} className="@container/discovery min-w-0">
        {page.coverage === 'incomplete' ? (
          <p role="status" className="mb-3 max-w-prose text-sm text-muted-foreground">
            {m.realm_linked_incomplete()}{' '}
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => {
                if (resultCurrent()) void loaded.refetch();
              }}
            >
              {m.realm_shelf_retry()}
            </button>
          </p>
        ) : null}
        <div
          className={cn(
            'grid min-w-0 items-start gap-8',
            address.subjectId && '@3xl/discovery:grid-cols-[minmax(0,1.2fr)_minmax(19rem,0.8fr)]',
          )}
          onClick={(event) => {
            const link = event.target instanceof Element ? event.target.closest('a[aria-current="true"]') : null;
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
              return navigation.visit(event);
            if (link?.getAttribute('data-discovery-focus') !== 'results') return trail.follow(event);
            // The current Subject already points at this window. Jump without adding a duplicate history entry.
            event.preventDefault();
            if (resultCurrent()) {
              const heading = event.currentTarget.querySelector<HTMLElement>('[data-discovery-heading="results"]');
              heading?.focus();
              heading?.scrollIntoView?.({ block: 'nearest' });
            }
          }}
          onAuxClick={navigation.guard}
          onContextMenu={navigation.guard}
        >
          {address.subjectId ? (
            <div className="min-w-0 space-y-2">
              <a
                href={classificationHref(path, directory)}
                data-history-return-key="directory"
                data-discovery-focus={page.selection ? `subject-${page.selection.id}` : 'classification'}
                className="inline-flex ui-control items-center gap-2 rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
                {m.realm_linked_directory_back()}
              </a>
              <LinkedDiscussions
                page={page}
                typeLabel={page.selection ? (typeLabels[page.selection.type] ?? page.selection.type) : ''}
                path={path}
                address={address}
                previous={trail.previousResults}
                view={trail.view}
                remember={trail.remember}
                current={resultCurrent}
              />
            </div>
          ) : null}
          <LinkedSubjectDirectory
            page={page}
            typeLabels={typeLabels}
            path={path}
            address={address}
            locale={locale}
            previous={trail.previousDirectory}
            filter={{ query: trail.directory, change: trail.rememberDirectory }}
            current={resultCurrent}
          />
        </div>
      </div>
    );
  }
  const { directoryCursor, threadCursor, ...restart } = address;
  const stale = admitted && (address.expired || result?.kind === 'stale');
  const unavailable = enabled && (loaded.isError || result?.kind === 'unavailable');
  return (
    <section aria-label={m.realm_linked_subjects()} className="space-y-3 text-sm text-muted-foreground">
      <h2 className="font-heading text-2xl font-semibold text-foreground">{m.realm_linked_subjects()}</h2>
      {session.state === 'signed-out' ? (
        <a className={directoryPaging} href={websiteSignInHref(origin)}>
          {m.realm_linked_sign_in()}
        </a>
      ) : admission === 'unknown' || (enabled && (loaded.isPending || loaded.isFetching)) ? (
        <p role="status">{m.realm_shelf_loading()}</p>
      ) : stale ? (
        <>
          <p role="status">{m.realm_shelf_stale()}</p>
          <a
            className={directoryPaging}
            href={classificationHref(path, restart)}
            onClick={(event) => {
              if (!current()) event.preventDefault();
            }}
          >
            {m.realm_shelf_restart()}
          </a>
        </>
      ) : (
        <>
          <p role="status">{m.realm_linked_unavailable()}</p>
          {unavailable ? (
            <Button
              className="ui-control-sm"
              size="sm"
              variant="outline"
              onClick={() => {
                if (resultCurrent()) void loaded.refetch();
              }}
            >
              {m.realm_shelf_retry()}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}
