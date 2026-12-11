import type { RealmThreadTagPage } from '@rezics/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useRouter } from '@tanstack/react-router';
import { ContentItem } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowUpRight, Tag } from 'lucide-react';
import { useEffect, useId, useSyncExternalStore } from 'react';
import { FeedRows } from '../../features/feed/feed-results';
import { operationIsAdmitted, useOperationAdmission } from '../../kernel/exposure';
import { viewerExposureLifetime, viewerExposureQuery, type ViewerExposure } from '../../kernel/viewer-exposure';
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
import { readRealmTags } from './tag-transport';
import { realmTagAddress, selectTag, tagsHref, type RealmTagAddress } from './tag-address';

const standaloneSubscribe = () => () => {};
const standaloneCurrent = () => true;
const serverCurrent = () => false;
const paging = buttonVariants({ variant: 'outline', size: 'sm', className: 'pointer-coarse:min-h-11' });

function TagDirectory({ page, path, address }: { page: RealmThreadTagPage; path: string; address: RealmTagAddress }) {
  const heading = useId();
  const numbers = new Intl.NumberFormat(getLocale());
  const { tagCursor, ...selection } = address;
  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-4" data-slot="realm-tags-directory">
      <div className="space-y-1">
        <h2
          id={heading}
          tabIndex={-1}
          data-history-return-heading
          data-discovery-heading="tags"
          className="font-heading text-2xl font-semibold"
        >
          {m.subject_tags()}
        </h2>
        <p className="text-sm text-muted-foreground">{m.rw_discover_tags()}</p>
      </div>
      {page.tags.length ? (
        <ul
          role="list"
          className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-3 sm:gap-x-5"
        >
          {page.tags.map(({ id, name, minimumTopicCount }) => (
            <li key={id} className="min-w-0 border-b border-border py-1">
              <a
                href={tagsHref(path, selectTag(address, id))}
                aria-current={page.selection?.id === id ? 'true' : undefined}
                data-history-return-key={id}
                data-discovery-focus="results"
                aria-labelledby={`${heading}-${id}`}
                aria-describedby={minimumTopicCount ? `${heading}-count-${id}` : undefined}
                className="group flex min-h-14 min-w-0 items-start gap-2.5 rounded-md p-2.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=true]:bg-accent aria-[current=true]:text-accent-foreground"
              >
                <Tag aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
                <span className="min-w-0 space-y-0.5">
                  <span
                    id={`${heading}-${id}`}
                    className="block font-medium wrap-anywhere underline-offset-4 group-hover:underline group-aria-[current=true]:underline"
                  >
                    {name}
                  </span>
                  {minimumTopicCount ? (
                    <span id={`${heading}-count-${id}`} className="block text-xs text-muted-foreground tabular-nums">
                      {minimumTopicCount === 1
                        ? m.rw_discover_one_topic()
                        : m.realm_tags_minimum_topic_count({ count: numbers.format(minimumTopicCount) })}
                    </span>
                  ) : null}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          {m.realm_tags_empty()}
        </p>
      )}
      {tagCursor || page.nextTagCursor ? (
        <nav aria-label={m.subject_tags()} className="flex flex-wrap gap-2">
          {tagCursor ? (
            <a
              className={paging}
              data-history-return-key="tags-start"
              data-discovery-focus="tags"
              href={tagsHref(path, selection)}
            >
              {m.realms_first_page()}
            </a>
          ) : null}
          {page.nextTagCursor ? (
            <a
              className={paging}
              data-history-return-key="tags-next"
              data-discovery-focus="tags"
              href={tagsHref(path, { ...selection, tagCursor: page.nextTagCursor })}
            >
              {m.prq_next()}
            </a>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

function TaggedDiscussions({
  selected,
  path,
  address,
  current,
}: {
  selected: NonNullable<RealmThreadTagPage['selection']>;
  path: string;
  address: RealmTagAddress;
  current: () => boolean;
}) {
  const locale = getLocale();
  const heading = useId();
  const { threadCursor, ...first } = address;
  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="min-w-0 flex-1 basis-40">
          <h2
            id={heading}
            tabIndex={-1}
            data-discovery-heading="results"
            className="scroll-mt-20 text-xl font-semibold wrap-anywhere"
          >
            {selected.name}
          </h2>
          <a
            className="inline-flex min-h-8 items-center gap-1 text-sm underline underline-offset-4 pointer-coarse:min-h-11"
            href={subjectHref({ id: selected.id, label: selected.name }, locale).href}
            data-history-return-key="concept"
          >
            {m.rw_discover_concept()}
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </a>
        </div>
        <FollowTargetControl key={selected.id} targetId={selected.id} disabled={!current()} />
      </header>
      {selected.discussions.length ? (
        <FeedRows aria-label={selected.name}>
          {selected.discussions.map((discussion) => (
            <ContentItem
              key={discussion.id}
              headingLevel={3}
              title={discussion.title ?? m.threads_untitled()}
              primaryLinkDataSlot={discussion.id}
              href={threadLocation(locale, discussion)}
            />
          ))}
        </FeedRows>
      ) : (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          {selected.nextThreadCursor ? m.board_threads_page_empty() : m.board_discussion_search_end()}
        </p>
      )}
      {threadCursor || selected.nextThreadCursor ? (
        <nav aria-label={selected.name} className="flex flex-wrap gap-2">
          {threadCursor ? (
            <a
              className={paging}
              data-history-return-key="results-start"
              data-discovery-focus="results"
              href={tagsHref(path, first)}
            >
              {m.realms_first_page()}
            </a>
          ) : null}
          {selected.nextThreadCursor ? (
            <a
              className={paging}
              data-history-return-key="results-next"
              data-discovery-focus="results"
              href={tagsHref(path, { ...first, threadCursor: selected.nextThreadCursor })}
            >
              {m.threads_next_page()}
            </a>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}

export function RealmCommunityTags({ realm }: { realm: RealmHome }) {
  const { id: realmId } = realm;
  const { publicHref: origin, state } = useLocation();
  const url = new URL(origin, 'https://rezics.invalid');
  const path = url.pathname;
  const address = realmTagAddress(url.searchParams);
  const router = useRouter();
  const client = useQueryClient();
  const session = useSession();
  const admission = useOperationAdmission('realm.thread_tags', undefined, true);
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
    'realm-thread-tags',
    realmId,
    locale,
    origin,
    state.__TSR_key,
    lifetime?.admission.readId,
    viewer?.subject,
    viewer?.id,
  ];
  const exposureKey = viewerExposureQuery(viewer).queryKey;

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
    const exposure = client.getQueryState<ViewerExposure>(exposureKey);
    return (
      exposure?.status === 'success' &&
      !exposure.isInvalidated &&
      exposure.data?.subject === viewer.subject &&
      exposure.data.state !== 'denied' &&
      exposure.data.state !== 'unavailable' &&
      operationIsAdmitted('realm.thread_tags', exposure.data.admitted)
    );
  }

  const admitted = admission === 'available' && pageCurrent && current();
  const enabled = admitted && !address.expired;
  const loaded = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      if (!viewer || !current()) return { kind: 'denied' as const };
      const result = await readRealmTags({ data: { realmId, subject: viewer.subject, locale, ...address }, signal });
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
  const navigation = useDiscoveryNavigation(
    JSON.stringify([realmId, viewer?.subject, viewer?.id]),
    resultCurrent,
    !!page,
  );
  if (page) {
    return (
      <div ref={navigation.root} className="@container/discovery min-w-0">
        <div
          className={cn(
            'grid min-w-0 items-start gap-8',
            address.tag && '@3xl/discovery:grid-cols-[minmax(15rem,0.8fr)_minmax(0,1.2fr)]',
          )}
          onClick={navigation.visit}
          onAuxClick={navigation.guard}
          onContextMenu={navigation.guard}
        >
          <TagDirectory page={page} path={path} address={address} />
          {page.selection ? (
            <TaggedDiscussions selected={page.selection} path={path} address={address} current={resultCurrent} />
          ) : address.tag ? (
            <p role="status" tabIndex={-1} data-discovery-heading="results" className="text-sm text-muted-foreground">
              {m.board_discussion_search_empty()}
            </p>
          ) : null}
        </div>
      </div>
    );
  }
  const stale = admitted && (address.expired || result?.kind === 'stale');
  const unavailable = enabled && (loaded.isError || result?.kind === 'unavailable');
  return (
    <section aria-label={m.subject_tags()} className="space-y-3 py-4 text-sm text-muted-foreground">
      {session.state === 'signed-out' ? (
        <a className={paging} href={websiteSignInHref(origin)}>
          {m.rw_discover_sign_in()}
        </a>
      ) : admission === 'unknown' || (enabled && (loaded.isPending || loaded.isFetching)) ? (
        <p role="status">{m.realm_shelf_loading()}</p>
      ) : stale ? (
        <>
          <p role="status">{m.realm_shelf_stale()}</p>
          <a
            className={paging}
            href={tagsHref(path, address.tag ? { tag: address.tag } : {})}
            onClick={(event) => {
              if (!current()) event.preventDefault();
            }}
          >
            {m.realm_shelf_restart()}
          </a>
        </>
      ) : (
        <>
          <p role="status">{m.realm_tags_unavailable()}</p>
          {unavailable ? (
            <Button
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
