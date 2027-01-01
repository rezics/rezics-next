import { isSidebarSettings, type SidebarSettings } from '@rezics/client';
import { toast } from '@rezics/ui/toaster';
import { Menu } from '@rezics/ui/menu';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { Bookmark, BookmarkCheck, UserRoundSearch, X } from 'lucide-react';
import { useContext, useLayoutEffect, useReducer, useRef, useState, type MouseEvent } from 'react';
import { TextContentPreview } from '../features/feed/content-preview';
import { PageSort } from '../features/feed/page-sort';
import { isMentionHandle } from '../kernel/mention-handles';
import { useSparseFeed } from './sparse-feed';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { useReaderCurrentOrigin } from '../session/reader';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { SidebarContext } from '../shell/sidebar-controls';
import { firstPosition, targetPosition, type Position } from './feed-trail';
import { operations, Retry, useUpdateRead } from './update-read';
import { ChooseWriters } from './choose-writers';
import { IssueInbox, type InboxPosition, type InboxVisit } from './issue-inbox';
import { ArchiveStar, ArchiveStarSync } from './issue-star';
import { ReadingQueue, type QueueStart, type QueueVisit } from './reading-queue';
import { usePlaceChanges, type PlaceControls } from './place-change';
import { PullToRefresh } from '../features/feed/pull-to-refresh';
import type { Issue } from './next-issue';

type Subscription = NonNullable<SidebarSettings['authorUpdates']>[number];
type Order = 'newest' | 'oldest';
type Visit = { key: string; owner: string; accountId: string; order: Order; position: Position };
type Group = { subscriptions: string; ids: string[] };
const returns = new WeakMap<AnyRouter, Visit | InboxVisit | (QueueVisit & { group: Group })>();

// A Channel can open an exact preview without putting this account selection in a shared URL.
const previews = new WeakMap<AnyRouter, { visit: string; accountId: string; session: object }>();

export function ChannelUpdates({ accountId, title }: { accountId: string; title: string }) {
  const { feedSession } = useContext(SidebarContext);
  const router = useRouter();
  if (!feedSession) return null;
  return (
    <Button
      variant="ghost"
      className="ui-control"
      aria-label={m.feeds_author_updates_title() + ' · ' + title}
      onClick={() => {
        const visit = crypto.randomUUID();
        previews.set(router, { visit, accountId, session: feedSession });
        void router.navigate({
          to: '/feeds/$feedId',
          params: { feedId: 'updates' },
          state: (current) => ({ ...current, feedVisit: visit }),
        });
      }}
    >
      {m.feeds_author_updates_title()}
    </Button>
  );
}

function StopUpdates({ author, remove }: { author: string; remove: () => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const { busy } = useContext(SidebarContext);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" className="ui-control" disabled={busy}>
            {m.feeds_author_updates_stop()}
          </Button>
        }
      />
      <DialogContent showCloseButton={false}>
        <DialogTitle className="leading-snug wrap-anywhere">{m.feeds_author_updates_confirm({ author })}</DialogTitle>
        <DialogDescription>{m.feeds_author_updates_effect()}</DialogDescription>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" className="ui-control" onClick={() => setOpen(false)}>
            {m.action_cancel()}
          </Button>
          <Button
            className="ui-control"
            disabled={busy}
            onClick={async () => {
              if (await remove()) setOpen(false);
            }}
          >
            {m.feeds_author_updates_stop()}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AuthorUpdates() {
  const { settings, busy, save, feedSession } = useContext(SidebarContext);
  const origin = useReaderCurrentOrigin('updates-directory', operations);
  const owner = JSON.stringify(['updates', origin.admissionKey(0), getLocale()]);
  const router = useRouter();
  const subscriptions = settings.authorUpdates ?? [];
  const [resume] = useState(() => {
    const last = returns.get(router);
    return last?.owner === owner && last.key === router.history.location.state.__TSR_key ? last : undefined;
  });
  const [queueStart, setQueueStart] = useState<QueueStart>({ filter: 'unread' });
  const [group, setGroup] = useState<Group | undefined>(() => (resume && 'queue' in resume ? resume.group : undefined));
  const inboxVisit = resume && 'inbox' in resume ? resume : undefined;
  const [position, move] = useState<InboxPosition>(() => inboxVisit?.inbox ?? { offset: 0, scans: {} });
  const [selected, select] = useState(() => {
    if (inboxVisit) return undefined;
    const channel = previews.get(router);
    const { feedVisit } = router.history.location.state as { feedVisit?: string };
    return (
      resume?.accountId ??
      (channel && channel.session === feedSession && channel.visit === feedVisit ? channel.accountId : undefined)
    );
  });
  const [input, setInput] = useState('');
  const [handle, setHandle] = useState('');
  const [invalid, setInvalid] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  useLayoutEffect(() => {
    if (restore.current && !busy) {
      restore.current = false;
      (choose.current ?? field.current)?.focus();
    }
  }, [busy, subscriptions.length, position, handle]);

  const ids = subscriptions.map((row) => row.accountId);
  const signature = JSON.stringify(ids);
  const chosen = group?.subscriptions === signature ? group.ids : ids;
  const queue = selected === 'queue' && subscriptions.length > 0 && !handle;
  if (selected && selected !== 'queue' && !ids.includes(selected)) ids.push(selected);
  const directory = useUpdateRead(ids, ids.length > 0, async (options) => {
    const { updateAuthors } = await import('./actions');
    return updateAuthors({ ...options, data: { ...options.data, lookup: { ids } } });
  });
  const preview = useUpdateRead(handle, !!handle, async (options) => {
    const { updateAuthors } = await import('./actions');
    return updateAuthors({ ...options, data: { ...options.data, lookup: { handle } } });
  });
  const found = preview.isError ? undefined : preview.data?.[0];
  const accountId = handle ? found?.id : selected === 'queue' ? undefined : selected;
  const inbox = !handle && (!selected || queue) && subscriptions.length > 0;
  const author = handle ? found : directory.isError ? undefined : directory.data?.find((row) => row.id === accountId);
  const saved = subscriptions.find((item) => item.accountId === accountId);
  const full = subscriptions.length >= 16;
  const name = (id: string) => {
    const person =
      found?.id === id ? found : directory.isError ? undefined : directory.data?.find((row) => row.id === id);
    return person ? '@' + person.handle : id;
  };
  function refresh() {
    restore.current = true;
    move({ offset: position.offset, scans: {} });
    void directory.refetch();
  }
  const [archiveRevision, reloadArchive] = useState(0);
  const places = usePlaceChanges(() => {
    reloadArchive((value) => value + 1);
    refresh();
    if (handle) void preview.refetch();
  });
  function switchTo(id: string) {
    setGroup(undefined);
    if (resume && 'queue' in resume) returns.delete(router);
    setQueueStart({ filter: 'unread' });
    setInput('');
    setHandle('');
    setInvalid(false);
    select(id === 'inbox' ? undefined : id);
  }
  async function saveAuthors(authorUpdates: Subscription[]) {
    if (!save || busy || !origin.current(0)) return false;
    const updated = { ...settings, authorUpdates };
    if (!isSidebarSettings(updated)) {
      toast.add({ title: m.feeds_topic_space() });
      return false;
    }
    return (await save(updated)) && origin.current(0);
  }
  async function startGroup(picked: string[]) {
    if (busy || !origin.current(0)) return false;
    const existing = subscriptions.map((row) => row.accountId);
    const additions = picked.filter((id) => !existing.includes(id)).map((accountId) => ({ accountId }));
    const next = [...subscriptions, ...additions];
    if (additions.length && !(await saveAuthors(next))) return false;
    const all = next.map((row) => row.accountId);
    switchTo('queue');
    setGroup({ subscriptions: JSON.stringify(all), ids: all.filter((id) => picked.includes(id)) });
    move({ offset: 0, scans: {} });
    restore.current = true;
    return true;
  }
  async function subscribe(next: Subscription | null) {
    const target = next?.accountId ?? accountId;
    const existing = subscriptions.some((item) => item.accountId === target);
    if (!!next === existing || !target || !save || busy || !origin.current(0)) return false;
    const authorUpdates = next ? [...subscriptions, next] : subscriptions.filter((item) => item.accountId !== target);
    if (!(await saveAuthors(authorUpdates))) return false;
    setHandle('');
    move({ offset: 0, scans: {} });
    setInput('');
    select(next?.accountId);
    restore.current = true;
    return true;
  }

  const lookup = (close?: () => void) => (
    <div className="min-w-0 flex-1 basis-full space-y-2">
      <form
        className="flex min-w-0 flex-1 basis-full items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const value = input.trim().replace(/^@/, '').toLowerCase();
          setInvalid(!isMentionHandle(value));
          if (!isMentionHandle(value)) return;
          if (close && value !== handle) restore.current = true;
          close?.();
          if (value === handle) void preview.refetch();
          else setHandle(value);
        }}
      >
        <Input
          ref={field}
          aria-label={m.knowledge_collaboration_account_handle()}
          aria-invalid={invalid}
          placeholder={'@' + m.knowledge_collaboration_account_handle()}
          maxLength={65}
          disabled={busy}
          autoCapitalize="none"
          autoComplete="off"
          value={input}
          onChange={(event) => {
            setInvalid(false);
            setInput(event.target.value);
          }}
        />
        <Button variant="outline" type="submit" disabled={busy || !input.trim()}>
          {m.search_preview()}
        </Button>
      </form>
      {invalid && <p role="alert">{m.economy_wallet_recipient_invalid()}</p>}
    </div>
  );

  return (
    <div className="grid min-w-0 gap-3 px-3 sm:px-0">
      {places.dialog}
      <PageHeading>{m.feeds_author_updates_title()}</PageHeading>
      {!saved && !inbox && <p className="text-sm text-muted-foreground">{m.feeds_author_updates_intro()}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {subscriptions.length > 0 && (
          <ChoiceField
            wrap
            className="w-auto flex-1 basis-36"
            ref={choose}
            aria-label={m.feeds_authors()}
            disabled={busy}
            value={queue ? 'queue' : inbox ? 'inbox' : (saved?.accountId ?? '')}
            items={[
              ...(!saved && !inbox ? [{ value: '', label: m.feeds_authors() }] : []),
              { value: 'inbox', label: m.feeds_issues_inbox() },
              { value: 'queue', label: m.feeds_queue_title() },
              ...subscriptions.map(({ accountId }) => ({ value: accountId, label: name(accountId) })),
            ]}
            onValueChange={(id) => {
              if (!id) return;
              switchTo(id);
            }}
          />
        )}
        {save && (
          <ChooseWriters
            key={JSON.stringify([owner, signature])}
            busy={busy}
            subscribed={subscriptions.map((row) => row.accountId)}
            authors={
              directory.isError || directory.isFetching
                ? []
                : subscriptions.flatMap(
                    ({ accountId }) => directory.data?.find((writer) => writer.id === accountId) ?? [],
                  )
            }
            start={startGroup}
          />
        )}
        {saved || inbox ? (
          <Menu
            title={m.access_find_account()}
            onOpenChange={() => setInvalid(false)}
            trigger={
              <Button
                type="button"
                variant="outline"
                className="ui-control max-sm:px-3"
                title={m.access_find_account()}
              >
                <UserRoundSearch aria-hidden />
                <span className="max-sm:sr-only">{m.access_find_account()}</span>
              </Button>
            }
            content={lookup}
          />
        ) : (
          lookup()
        )}
      </div>
      {!subscriptions.length && !accountId && (
        <ShellPathLink
          className="ui-control inline-flex w-fit items-center underline underline-offset-4"
          path="/feeds/channels"
          search={{ view: 'sources' }}
          href={'/' + getLocale() + '/feeds/channels?view=sources'}
        >
          {m.feeds_channels()} · {m.feeds_sources()}
        </ShellPathLink>
      )}
      {directory.isError && <Retry retry={() => void directory.refetch()} />}
      {handle &&
        (preview.isError ? (
          <Retry retry={() => void preview.refetch()} />
        ) : preview.isPending ? (
          <p role="status">{m.candidate_loading()}</p>
        ) : (
          !found && <p role="status">{m.account_profile_missing()}</p>
        ))}
      {inbox &&
        !directory.isError &&
        (queue && directory.isPaused ? (
          <p role="status">{m.feeds_issuefind_offline()}</p>
        ) : directory.isFetching || !directory.data ? (
          <p role="status">{m.candidate_loading()}</p>
        ) : queue ? (
          <ReadingQueue
            key={JSON.stringify([owner, ids, chosen, directory.data.map((author) => author.id)])}
            owner={owner}
            ids={chosen}
            allAuthors={chosen.length < ids.length ? () => switchTo('queue') : undefined}
            authors={directory.data}
            resume={
              resume && 'queue' in resume && resume.group.subscriptions === signature && returns.get(router) === resume
                ? resume
                : undefined
            }
            remember={(visit) => returns.set(router, { ...visit, group: { subscriptions: signature, ids: chosen } })}
            initial={queueStart}
            refresh={(start) => {
              returns.delete(router);
              setQueueStart(start);
              refresh();
            }}
          />
        ) : (
          <IssueInbox
            owner={owner}
            subscriptions={subscriptions}
            authors={directory.data}
            choose={(id) => {
              switchTo(id);
              choose.current?.focus();
            }}
            places={places}
            position={position}
            move={move}
            returnTo={inboxVisit?.accountId}
            remember={(visit) => returns.set(router, visit)}
            refresh={refresh}
          />
        ))}
      {accountId && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t pt-3">
          <h2 className="grid min-w-0 flex-1 basis-44 wrap-anywhere text-lg font-semibold">
            {author ? (
              <>
                {author.name && <bdi>{author.name}</bdi>}
                {(!saved || !author.name) && (
                  <bdi className="text-sm font-normal text-muted-foreground">@{author.handle}</bdi>
                )}
              </>
            ) : directory.isPending ? (
              m.candidate_loading()
            ) : (
              <>
                {m.access_unknown_account()} <bdi className="text-sm font-normal">{accountId}</bdi>
              </>
            )}
          </h2>
          {save &&
            (saved ? (
              <StopUpdates
                key={accountId}
                author={author ? '@' + author.handle : accountId}
                remove={() => subscribe(null)}
              />
            ) : (
              author &&
              (full ? (
                <p role="status">{m.feeds_author_updates_limit()}</p>
              ) : (
                <Button disabled={busy} onClick={() => void subscribe({ accountId })}>
                  {m.feeds_author_updates_subscribe()}
                </Button>
              ))
            ))}
        </div>
      )}
      {author && (
        <Issues
          key={JSON.stringify([owner, author.id])}
          accountId={author.id}
          archiveRevision={archiveRevision}
          saved={saved}
          owner={owner}
          resume={resume && 'order' in resume ? resume : undefined}
          places={places}
        />
      )}
    </div>
  );
}

function Issues({
  archiveRevision,
  accountId,
  owner,
  saved,
  resume,
  places,
}: {
  archiveRevision: number;
  accountId: string;
  owner: string;
  saved: Subscription | undefined;
  resume: Visit | undefined;
  places: PlaceControls;
}) {
  const locale = getLocale();
  const router = useRouter();
  const { save, busy } = useContext(SidebarContext);
  const [starRevision, reloadStars] = useReducer((value: number) => value + 1, 0);
  const start = resume?.accountId === accountId && returns.get(router) === resume ? resume : undefined;
  const [order, sort] = useState<Order>(start?.order ?? 'newest');
  const [position, move] = useState(() => start?.position ?? firstPosition());
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef<HTMLButtonElement | null>(null);
  const selection = { order, cursor: position.cursor ?? null };
  const page = useUpdateRead([accountId, selection, archiveRevision], true, async (options) => {
    const { loadAuthorUpdates } = await import('./actions');
    return loadAuthorUpdates({ ...options, data: { ...options.data, accountId, selection } });
  });
  const result = page.isError || page.data === 'expired' ? undefined : page.data;
  const items = result?.items ?? [];
  const sparse = useSparseFeed({
    owner: JSON.stringify([owner, accountId, order, archiveRevision]),
    position,
    next: !items.length ? result?.next : undefined,
    busy: page.isFetching || page.isPaused,
    move,
  });
  const threadId = saved?.threadId;
  const here = items.find((item) => item.threadId === threadId);
  const marker = useUpdateRead(
    [accountId, threadId, page.dataUpdatedAt],
    !!threadId && !!result && !here && !sparse.progress,
    async (options) => {
      const { loadAuthorUpdates } = await import('./actions');
      if (!threadId) return null;
      const data = await loadAuthorUpdates({
        ...options,
        data: { ...options.data, accountId, selection: { threadId } },
      });
      return data && data !== 'expired' ? (data.items[0] ?? null) : null;
    },
  );
  const place = threadId && result ? (here ?? (marker.isError ? null : marker.data)) : null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const boundary = here ? items.indexOf(here) : -1;
  const newer = items.map(
    (item, index) =>
      place &&
      (here
        ? order === 'newest'
          ? index < boundary
          : index > boundary
        : Date.parse(item.at) > Date.parse(place.at) || (item.at === place.at && item.threadId < place.threadId)),
  );
  const stalled =
    sparse.stalled ||
    page.data === 'expired' ||
    (!!result?.next && (position.cursor === result.next || position.trail.prior.includes(result.next)));

  function open(event: MouseEvent<HTMLAnchorElement>, item: Issue) {
    const key = router.history.location.state.__TSR_key;
    if (!key || !rememberHistoryReturnFocus(router, 'home-feed', event, owner)) return;
    returns.set(router, { key, owner, accountId, position, order });
    event.preventDefault();
    void router.navigate({ href: item.href });
  }

  useLayoutEffect(() => {
    const list = root.current;
    if (!list || page.isFetching || marker.isFetching || sparse.progress) return;
    if (start) {
      returns.delete(router);
      restoreHistoryReturnFocus(router, 'home-feed', list, owner);
    }
    const trigger = moving.current;
    moving.current = null;
    if (!trigger || (document.activeElement !== document.body && document.activeElement !== trigger)) return;
    const target = list.querySelector<HTMLElement>('ol a, [role=alert] button') ?? list;
    target.focus({ preventScroll: true });
    list.scrollIntoView({ block: 'start' });
  }, [owner, router, start, position, page.isFetching, marker.isFetching, sparse.progress]);

  return (
    <div ref={root} tabIndex={-1} className="min-w-0 scroll-mt-20">
      {saved && places.notice(saved)}
      {threadId && result && !sparse.progress && (
        <div role="status" className="mb-2 flex flex-wrap items-center gap-2 border-s-2 border-primary ps-3 text-sm">
          <div className="grid min-w-0 flex-1 basis-48 gap-1 wrap-anywhere">
            <span className="text-muted-foreground">{m.book_reader_checkpoint_place()}</span>
            {place ? (
              <a
                className="font-medium underline underline-offset-4"
                data-history-return-key={'place-' + threadId}
                href={place.href}
                onClick={(event) => open(event, place)}
              >
                <bdi>{place.title}</bdi>
              </a>
            ) : marker.isError ? (
              <Retry retry={() => void marker.refetch()} />
            ) : marker.isFetching ? (
              m.candidate_loading()
            ) : (
              m.feeds_reading_missing()
            )}
          </div>
          {save && (
            <Button
              variant="ghost"
              size="icon"
              className="ui-touch-target"
              aria-label={m.feeds_author_updates_clear()}
              title={m.feeds_author_updates_clear()}
              disabled={busy}
              onClick={(event) => saved && places.change(saved, undefined, event.currentTarget)}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 border-b">
        {saved && (
          <div className="min-w-0 flex-1">
            <ArchiveStarSync onApplied={reloadStars} />
          </div>
        )}
        <PageSort<'new' | 'oldest'>
          scope={m.library_sort_by()}
          order={order === 'newest' ? 'new' : 'oldest'}
          orders={['new', 'oldest']}
          onChange={(value) => {
            sort(value === 'new' ? 'newest' : 'oldest');
            move(firstPosition());
          }}
        />
      </div>
      {result && !stalled && !page.isPaused && !sparse.progress && (
        <PullToRefresh
          key={JSON.stringify(selection)}
          root={root}
          busy={busy || page.isFetching || marker.isFetching}
          onRefresh={() => void page.refetch()}
        />
      )}
      {sparse.progress ?? (page.isPending && <p role="status">{m.candidate_loading()}</p>)}
      {(page.isError || page.data === null) && <Retry retry={() => void page.refetch()} />}
      {result && !items.length && !stalled && !sparse.progress && (
        <p role="status" className="py-4 text-muted-foreground">
          {m.feeds_author_updates_empty()}
        </p>
      )}
      <ol className="divide-y">
        {items.map((item, index) => {
          const marked = item.threadId === threadId;
          return (
            <li key={item.threadId} className="grid min-w-0 gap-1 py-3 wrap-anywhere">
              {newer[index] && !newer[index - 1] && (
                <p className="mb-1 text-sm font-semibold">{m.feeds_author_updates_newer()}</p>
              )}
              <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                <time dateTime={item.at}>{date.format(new Date(item.at))}</time>
                {saved && (
                  <ArchiveStar
                    revision={starRevision}
                    accountId={accountId}
                    threadId={item.threadId}
                    title={item.title}
                  />
                )}
                {save && saved && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ui-touch-target ms-auto"
                    focusableWhenDisabled
                    aria-pressed={marked}
                    aria-label={
                      (marked ? m.feeds_author_updates_clear() : m.feeds_author_updates_place()) + ' · ' + item.title
                    }
                    disabled={busy}
                    onClick={(event) => places.change(saved, marked ? undefined : item.threadId, event.currentTarget)}
                  >
                    {marked ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
                    {marked ? m.book_reader_checkpoint_place() : m.feeds_author_updates_place()}
                  </Button>
                )}
              </div>
              <h3 className="text-lg leading-snug font-semibold">
                <a
                  href={item.href}
                  data-history-return-key={item.threadId}
                  className="hover:underline"
                  onClick={(event) => open(event, item)}
                >
                  <bdi>{item.title}</bdi>
                </a>
              </h3>
              {item.detail && <TextContentPreview text={item.detail} locale={locale} />}
            </li>
          );
        })}
      </ol>
      {stalled ? (
        <div role="alert">
          {m.home_feed_cursor()}{' '}
          <Button variant="outline" onClick={() => move(firstPosition())}>
            {m.home_feed_restart()}
          </Button>
        </div>
      ) : (
        <VisitedPageNavigation
          current={position.cursor}
          trail={position.trail}
          offered={sparse.progress ? undefined : result?.next}
          section={m.feeds_author_updates_title()}
          busy={page.isFetching}
          onSelect={(cursor, direction, trigger) => {
            moving.current = trigger;
            move(targetPosition(position, cursor, direction));
          }}
        />
      )}
    </div>
  );
}
