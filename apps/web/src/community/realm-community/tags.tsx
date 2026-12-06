import type { RealmThreadTagPage } from '@rezics/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { Tag } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type MouseEventHandler,
} from 'react';
import { operationIsAdmitted, useOperationAdmission } from '../../kernel/exposure';
import { viewerExposureLifetime, viewerExposureQuery, type ViewerExposure } from '../../kernel/viewer-exposure';
import { FollowTargetControl } from '../../library/follow-target-control';
import { m } from '../../paraglide/messages.js';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import { useSession } from '../../session/query';
import { subjectViewHref } from '../../subject/subject-href';
import { threadLocation } from '../../threads/thread-href';
import type { RealmHome } from '../space';
import { useSpacePageLifetime } from '../space-page-lifetime';
import { readRealmTags, realmTagAddress, type RealmTagAddress } from './tag-transport';

export type RealmCommunityTag = Readonly<{
  id: string;
  name: string;
  href?: string;
  topicCount?: number;
  minimumTopicCount?: number;
}>;

type TagDirectoryState = { kind: 'unavailable' } | { kind: 'ready'; tags: readonly RealmCommunityTag[] };

type RealmTaggedDiscussion = Readonly<{ id: string; title: string | null; boardId: string }>;

export type RealmTagDirectoryObservation = Readonly<{
  realmId: string;
  tags: readonly Readonly<{
    id: string;
    name: string;
    discussions: readonly RealmTaggedDiscussion[];
  }>[];
}>;

export const RealmTagDirectoryObservationContext = createContext<RealmTagDirectoryObservation | null>(null);

export function RealmCommunityTagsDirectory({
  state,
  locale = getLocale(),
  selectedId,
  onTagClick,
}: {
  state: TagDirectoryState;
  locale?: Locale;
  selectedId?: string | undefined;
  onTagClick?: MouseEventHandler<HTMLAnchorElement>;
}) {
  const headingId = useId();
  const [sort, setSort] = useState<'name' | 'count'>('count');
  const options = { locale };
  const tags = state.kind === 'ready' ? state.tags : [];
  const countSortable = tags.length > 1 && tags.every((tag) => tag.topicCount !== undefined);
  const currentSort = countSortable ? sort : 'name';
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const numberFormat = new Intl.NumberFormat(locale);
  const sorted = [...tags].sort((first, second) => {
    if (currentSort === 'count' && first.topicCount !== undefined && second.topicCount !== undefined) {
      const byCount = second.topicCount - first.topicCount;
      if (byCount !== 0) return byCount;
    }
    return collator.compare(first.name, second.name);
  });
  return (
    <section aria-labelledby={headingId} className="min-w-0" data-slot="realm-tags-directory">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border pb-3">
        <h2 id={headingId} className="font-heading text-xl font-semibold">
          {m.subject_tags({}, options)}
        </h2>
        {countSortable ? (
          <ToggleGroup
            aria-label={m.search_sort_label({}, options)}
            size="sm"
            value={[currentSort]}
            onValueChange={([next]) => {
              if (next === 'name' || next === 'count') setSort(next);
            }}
          >
            <ToggleGroupItem value="count">{m.realm_tags_sort_count({}, options)}</ToggleGroupItem>
            <ToggleGroupItem value="name">{m.release_search_sort_name({}, options)}</ToggleGroupItem>
          </ToggleGroup>
        ) : null}
      </div>
      {sorted.length ? (
        <ul role="list" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,12rem),1fr))] gap-x-6 gap-y-1 py-3">
          {sorted.map((tag) => {
            const topicCount = tag.topicCount ?? tag.minimumTopicCount;
            const count = topicCount === undefined ? undefined : numberFormat.format(topicCount);
            const minimum = tag.topicCount === undefined;
            return (
              <li key={tag.id} className="flex min-w-0 items-center gap-2 py-1">
                <Tag aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                {tag.href ? (
                  <a
                    href={tag.href}
                    onClick={onTagClick}
                    aria-current={selectedId === tag.id ? 'true' : undefined}
                    className="flex min-h-8 min-w-0 items-center rounded-sm text-sm font-medium underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11 aria-[current=true]:underline"
                  >
                    {tag.name}
                  </a>
                ) : (
                  <span className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{tag.name}</span>
                )}
                {count !== undefined ? (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    <span aria-hidden="true">{minimum ? `≥${count}` : count}</span>
                    <span className="sr-only">
                      {minimum
                        ? m.realm_tags_minimum_topic_count({ count }, options)
                        : m.realm_tags_topic_count({ count }, options)}
                    </span>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p role="status" className="py-5 text-sm text-muted-foreground">
          {state.kind === 'unavailable' ? m.realm_tags_unavailable({}, options) : m.realm_tags_empty({}, options)}
        </p>
      )}
    </section>
  );
}

function tagsHref(path: string, address: RealmTagAddress = {}) {
  const params = new URLSearchParams({ view: 'tags' });
  if (address.tag) params.set('tag', address.tag);
  if (address.tagCursor) params.set('tagCursor', address.tagCursor);
  if (address.threadCursor) params.set('threadCursor', address.threadCursor);
  return `${path}?${params}`;
}

const standaloneSubscribe = () => () => {};
const standaloneCurrent = () => true;
const serverCurrent = () => false;

function useTagNavigation(current: () => boolean): MouseEventHandler<HTMLAnchorElement> {
  const navigate = useNavigate();
  return (event) => {
    if (!current()) {
      event.preventDefault();
      return;
    }
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
      return;
    const href = event.currentTarget.getAttribute('href');
    if (!href) return;
    event.preventDefault();
    void navigate({ href, resetScroll: false });
  };
}

function RealmTagPage({
  page,
  path,
  address,
  current = standaloneCurrent,
}: {
  page: Omit<RealmThreadTagPage, 'tags'> & { tags: readonly RealmCommunityTag[] };
  path: string;
  address: RealmTagAddress;
  current?: () => boolean;
}) {
  const headingId = useId();
  const locale = getLocale();
  const selected = page.selection?.id === address.tag ? page.selection : null;
  const visit = useTagNavigation(current);
  const { tagCursor: _tagCursor, ...selectionAddress } = address;
  const tags = page.tags.map((tag) => {
    const listing = { tag: tag.id, ...(address.tagCursor ? { tagCursor: address.tagCursor } : {}) };
    return { ...tag, href: tagsHref(path, listing) };
  });
  return (
    <>
      <RealmCommunityTagsDirectory
        state={{ kind: 'ready', tags }}
        locale={locale}
        selectedId={selected?.id}
        onTagClick={visit}
      />
      {address.tagCursor || page.nextTagCursor ? (
        <nav aria-label={m.subject_tags()} className="flex flex-wrap gap-2">
          {address.tagCursor ? (
            <a
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
              href={tagsHref(path, selectionAddress)}
              onClick={visit}
            >
              {m.realms_first_page()}
            </a>
          ) : null}
          {page.nextTagCursor ? (
            <a
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
              href={tagsHref(path, { ...selectionAddress, tagCursor: page.nextTagCursor })}
              onClick={visit}
            >
              {m.prq_next()}
            </a>
          ) : null}
        </nav>
      ) : null}
      {selected ? (
        <section aria-labelledby={headingId} className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <h2 id={headingId} className="text-lg font-semibold">
              <a
                className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                href={subjectViewHref(
                  { id: selected.id, label: selected.name },
                  locale,
                  'discussion',
                  new URLSearchParams({ realm: page.realmId }).toString(),
                )}
                onClick={visit}
              >
                {selected.name}
              </a>
            </h2>
            <FollowTargetControl key={selected.id} targetId={selected.id} disabled={!current()} />
          </div>
          {selected.discussions.length ? (
            <ul role="list" className="divide-y divide-border">
              {selected.discussions.map((discussion) => {
                const href = threadLocation(locale, discussion);
                return (
                  <li key={discussion.id} className="py-2">
                    <a
                      href={href}
                      onClick={(event) => {
                        if (!current()) event.preventDefault();
                      }}
                      className="inline-flex min-h-8 items-center rounded-sm text-sm font-medium underline-offset-4 [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
                    >
                      {discussion.title ?? m.threads_untitled()}
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p role="status" className="py-5 text-sm text-muted-foreground">
              {m.subject_threads_empty()}
            </p>
          )}
          {selected.nextThreadCursor ? (
            <a
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
              href={tagsHref(path, { ...address, threadCursor: selected.nextThreadCursor })}
              onClick={visit}
            >
              {m.threads_next_page()}
            </a>
          ) : null}
        </section>
      ) : address.tag ? (
        <p role="status" className="py-5 text-sm text-muted-foreground">
          {m.subject_threads_empty()}
        </p>
      ) : null}
    </>
  );
}

function RecordedRealmTags({
  observation,
  path,
  tag,
}: {
  observation: RealmTagDirectoryObservation;
  path: string;
  tag: string | null;
}) {
  const selected = observation.tags.find(({ id }) => id === tag);
  return (
    <RealmTagPage
      path={path}
      address={tag === null ? {} : { tag }}
      page={{
        realmId: observation.realmId,
        tags: observation.tags.map(({ id, name, discussions }) => ({ id, name, topicCount: discussions.length })),
        nextTagCursor: null,
        selection: selected ? { ...selected, nextThreadCursor: null } : null,
      }}
    />
  );
}

function CurrentRealmTags({
  realmId,
  origin,
  path,
  address,
}: {
  realmId: string;
  origin: string;
  path: string;
  address: RealmTagAddress;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const session = useSession();
  const admission = useOperationAdmission('realm.thread_tags');
  const lifetime = useSpacePageLifetime();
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
  const queryKey = ['realm-thread-tags', realmId, locale, origin, address, viewer?.subject, viewer?.id];
  const exposureKey = viewerExposureQuery(viewer).queryKey;

  function current() {
    const observed = readers.getSnapshot();
    if (
      !viewer ||
      observed.state !== 'signed-in' ||
      observed.observation !== viewer ||
      getLocale() !== locale ||
      router.state.location.publicHref !== origin ||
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

  const enabled = admission === 'available' && pageCurrent && current();
  const loaded = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      if (!viewer || !current()) return { kind: 'denied' as const };
      return readRealmTags({ data: { realmId, subject: viewer.subject, locale, ...address }, signal });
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
    return current() && active?.data === result && active?.fetchStatus === 'idle';
  }
  const visit = useTagNavigation(resultCurrent);
  if (enabled && (loaded.isFetching || loaded.isPending)) {
    return (
      <p role="status" className="py-5 text-sm text-muted-foreground">
        {m.realm_shelf_loading()}
      </p>
    );
  }
  if (enabled && loaded.isSuccess && result?.kind === 'ready') {
    return <RealmTagPage page={result.page} path={path} address={address} current={resultCurrent} />;
  }
  const stale = enabled && result?.kind === 'stale';
  const unavailable = enabled && (loaded.isError || result?.kind === 'unavailable');
  return (
    <>
      <RealmCommunityTagsDirectory state={{ kind: 'unavailable' }} />
      {stale ? (
        <a
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
          href={tagsHref(path, address.tag ? { tag: address.tag } : {})}
          onClick={visit}
        >
          {m.realm_shelf_restart()}
        </a>
      ) : unavailable ? (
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
  );
}

export function RealmCommunityTags({ realm }: { realm: RealmHome }) {
  const { publicHref } = useLocation();
  const url = new URL(publicHref, 'https://rezics.invalid');
  const recorded = useContext(RealmTagDirectoryObservationContext);
  return recorded?.realmId === realm.id ? (
    <RecordedRealmTags key={realm.id} observation={recorded} path={url.pathname} tag={url.searchParams.get('tag')} />
  ) : (
    <CurrentRealmTags
      key={realm.id}
      realmId={realm.id}
      origin={publicHref}
      path={url.pathname}
      address={realmTagAddress(url.searchParams)}
    />
  );
}
