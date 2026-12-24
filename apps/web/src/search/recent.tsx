import { Cover } from '@rezics/ui/cover';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ChevronRight, Search, X } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale, locales } from '../paraglide/runtime.js';
import { coverSrc } from '../media/cover-src';
import { PageHeading } from '../shell/page-heading';
import { useCallback, useRef, useState } from 'react';
import type { RecentHistory, RecentHistoryOwner, RecentEntry as HistoryEntry } from './recent-history';
import { useRecentHistory, useRecentSearches } from './recent-history-hook';
import { useHistoryRemovalFocus } from './history-removal-focus';
import { languageDisplayName } from './language-display-name';
import { useHistoryRetryFocus } from './history-retry-focus';
import { admitRecentRetryHeaders, type RecentRetryAdmission } from './recent-retry-admission';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import {
  recentBrowserHref,
  recentHistoryDestination,
  recentHistoryReference,
  recentReplayDestination,
} from './recent-replay';
import { recentItemAction } from './recent-response';
import { admitRecentCursor, admitRecentWrite } from './recent-request';
import {
  RECENT_LIFETIME_MS,
  RECENT_NATIVE_QUERY_TEXT_LIMIT,
  type RecentChange,
  type RecentNativeEntry,
  type RecentNativeItem,
  type RecentNativePage,
  type RecentPending,
} from './recent-contract';

export type RecentEntry = RecentNativeEntry;
export type RecentPage = RecentNativePage;
export type RecentItem = RecentNativeItem;
export type Change = RecentChange;
export type Pending = RecentPending;
export { useRecentSearches, useRecentHistory };

/** In-memory story data. Account persistence belongs to recent-history.ts and recent-sync.ts. */
export type LocalRecent = { revision: number; entries: RecentItem[]; pending: Pending[] };
export const emptyRecent = (): LocalRecent => ({ revision: 0, entries: [], pending: [] });
export const entryKey = (entry: RecentEntry) => JSON.stringify(entry);
const queryDisplay = (entry: Extract<RecentEntry, { kind: 'query' }>) => {
  const href = recentReplayDestination(entry);
  return !entry.scope && href ? { name: entry.text, href, avatar: null } : null;
};
export function localChange(
  state: LocalRecent,
  change: Change,
  signedIn: boolean,
  now = new Date(),
  inFlight?: string,
): LocalRecent {
  let entries = state.entries.filter((item) => Date.parse(item.lastUsed) > now.getTime() - RECENT_LIFETIME_MS);
  let pending = [...state.pending];
  if (change.kind === 'use') {
    const entry = change.entry;
    const existing = entries.find((item) => entryKey(item.entry) === entryKey(entry));
    entries = [
      {
        id: existing?.id ?? `local:${crypto.randomUUID()}`,
        entry: change.entry,
        revision: state.revision,
        lastUsed: now.toISOString(),
        display: change.entry.kind === 'query' ? queryDisplay(change.entry) : (existing?.display ?? null),
      },
      ...entries.filter((item) => entryKey(item.entry) !== entryKey(entry)),
    ].slice(0, 100);
  } else if (change.kind === 'remove') {
    const id = change.id;
    const removed = entries.find((item) => item.id === id);
    entries = entries.filter((item) => item.id !== id);
    if (change.id.startsWith('local:') && removed) {
      const sending = pending.find(
        (p) => p.key === inFlight && p.change.kind === 'use' && entryKey(p.change.entry) === entryKey(removed.entry),
      );
      pending = pending.filter(
        (p) => p.key === inFlight || p.change.kind !== 'use' || entryKey(p.change.entry) !== entryKey(removed.entry),
      );
      if (!sending) return { ...state, entries, pending };
      change = { kind: 'remove', id: `pending:${sending.key}` };
    }
  } else entries = [];
  if (signedIn) {
    if (pending.length >= 100) throw new Error('Recent queue is full');
    pending.push({ key: crypto.randomUUID(), change, queuedAt: now.toISOString() });
  }
  return { ...state, entries, pending };
}

async function authenticatedRecent() {
  const { env } = await import('cloudflare:workers');
  const { prepareSession, sessionSubject, viewerCredential } = await import('../session/request');
  const request = getRequest();
  setResponseHeader('Cache-Control', 'private, no-store');
  await prepareSession(request, env);
  const accountId = sessionSubject(request),
    authorization = viewerCredential(request);
  if (!accountId || !authorization) return null;
  // This personal resource always uses the configured BFF transport; development fixtures cannot grant sync.
  if (!(env as { KERNEL_ORIGIN?: string }).KERNEL_ORIGIN) throw new Error('KERNEL_ORIGIN is required for recent sync');
  const { kernelClient } = await import('../kernel/client');
  return { accountId, authorization, api: kernelClient() };
}
function nativeRecentFailure(result: {
  error?: { value?: unknown } | undefined;
  headers?: HeadersInit | undefined;
}): { code: string } & RecentRetryAdmission {
  const failure = result.error?.value;
  const retryAt = admitRecentRetryHeaders(result.headers, Date.now());
  return {
    code:
      failure && typeof failure === 'object' && 'code' in failure && typeof failure.code === 'string'
        ? failure.code
        : 'unavailable',
    ...(retryAt === undefined ? {} : { retryAt }),
  };
}
export const readRecent = createServerFn({ method: 'GET' })
  .validator(admitRecentCursor)
  .handler(async ({ data: cursor }) => {
    const auth = await authenticatedRecent();
    if (!auth) return { accountId: null, page: null };
    const result = await auth.api.recentSearches.get({
      query: { limit: 20, ...(cursor ? { cursor } : {}) },
      headers: { authorization: auth.authorization },
      fetch: { cache: 'no-store', signal: getRequest().signal },
    });
    if (result.error || !result.data) {
      return { accountId: auth.accountId, page: null, ...nativeRecentFailure(result) };
    }
    return { accountId: auth.accountId, page: result.data };
  });
export const writeRecent = createServerFn({ method: 'POST' })
  .validator(admitRecentWrite)
  .handler(async ({ data }) => {
    const auth = await authenticatedRecent();
    if (!auth || auth.accountId !== data.accountId) return { ok: false as const, code: 'forbidden' };
    const headers = { authorization: auth.authorization, 'idempotency-key': JSON.stringify(data.pending.key) },
      fetch = { signal: getRequest().signal },
      change = data.pending.change;
    const result =
      change.kind === 'use'
        ? await auth.api.recentSearches.post(
            { entry: change.entry, expectedRevision: data.expectedRevision },
            { headers, fetch },
          )
        : change.kind === 'clear'
          ? await auth.api.recentSearches.$clear.post({ expectedRevision: data.expectedRevision }, { headers, fetch })
          : await auth.api
              .recentSearches({ id: change.id })
              .delete(undefined, { query: { expectedRevision: data.expectedRevision }, headers, fetch });
    if (result.error || !result.data) {
      return { ok: false as const, ...nativeRecentFailure(result) };
    }
    return { ok: true as const, value: result.data };
  });
export type RecentState = 'loading' | 'local' | 'ready' | 'unavailable' | 'conflict';
/** Render local entries without inventing an available scoped destination. */
function historyItem(entry: HistoryEntry): RecentItem {
  const ref = entry.scope;
  const native = recentHistoryReference(entry);
  const href = recentHistoryDestination(entry, locales);
  return {
    id: entry.id,
    entry: native ?? { kind: 'query', text: entry.query },
    revision: 0,
    lastUsed: new Date(entry.visitedAt).toISOString(),
    display: href ? { name: ref?.name ?? entry.query, href, avatar: null } : null,
  };
}
type NativeViewProps = {
  owner?: RecentHistoryOwner;
  entries: RecentItem[];
  status: RecentState;
  onRemove(id: string): void;
  onClear?(): void;
  onReload?(): void;
  history?: boolean;
  onMore?(): void;
  next?: string | null;
};
export function RecentHistoryView(props: NativeViewProps | (RecentHistory & { history?: boolean })) {
  const local = 'persistence' in props ? props : undefined;
  const native = 'status' in props ? props : undefined;
  const entries = local ? local.entries.map(historyItem) : native!.entries;
  const status: RecentState = local
    ? (local.failure ?? (local.sync === 'pending' ? 'loading' : 'local'))
    : native!.status;
  const onRemove = local?.remove ?? native!.onRemove;
  const onClear = local?.clear ?? native?.onClear;
  const onReload = local?.retry ?? native?.onReload;
  const history = props.history ?? false,
    onMore = native?.onMore,
    next = native?.next;
  const account = local?.account ?? (local ? local.sync !== 'local-only' : status !== 'local');
  const [confirmation, setConfirmation] = useState<{ owner: RecentHistoryOwner | undefined; account: boolean }>();
  const clearButton = useRef<HTMLButtonElement>(null);
  const confirming =
    status !== 'conflict' &&
    confirmation &&
    confirmation.owner === props.owner &&
    confirmation.account === account &&
    entries.length > 0;
  if (confirmation && !confirming) setConfirmation(undefined);
  const cancel = () => {
    setConfirmation(undefined);
    clearButton.current?.focus();
  };
  const locale = getLocale();
  const [announcement, setAnnouncement] = useState('');
  const announce = useCallback((message: string) => setAnnouncement(message), []);
  const visibleEntries = entries.slice(0, history ? 100 : 5);
  const focus = useHistoryRemovalFocus(entries, visibleEntries, announce, props.owner);
  const retry = useHistoryRetryFocus(focus.regionRef, props.owner, status === 'loading', status);
  return (
    <section
      ref={focus.regionRef}
      tabIndex={-1}
      className={history ? 'mx-auto min-w-0 max-w-3xl space-y-4' : 'space-y-2 px-3 py-3'}
      aria-label={history ? m.search_history() : m.search_recent()}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {history ? (
          <>
            <div>
              <PageHeading>{m.search_history()}</PageHeading>
              {local?.persistence !== 'unavailable' && (
                <p className="text-sm text-muted-foreground">
                  {account
                    ? m.search_history_account()
                    : local?.persistence === 'memory'
                      ? m.search_history_temporary()
                      : m.search_history_browser()}
                </p>
              )}
            </div>
            <Button
              ref={clearButton}
              type="button"
              variant="ghost"
              size="sm"
              className="ui-touch-target"
              aria-expanded={Boolean(confirming)}
              onClick={() => (confirming ? cancel() : setConfirmation({ owner: props.owner, account }))}
              disabled={!entries.length || !onClear || status === 'conflict'}
            >
              {m.search_history_clear()}
            </Button>
          </>
        ) : (
          <h2 className="text-sm font-semibold">
            <a
              href={`/${locale}/search/history`}
              className="ui-touch-target inline-flex items-center gap-1 hover:underline"
            >
              {m.search_recent()}
              <ChevronRight aria-hidden="true" className="size-4" />
            </a>
          </h2>
        )}
      </div>
      {confirming && onClear && (
        <div
          role="group"
          aria-label={account ? m.search_history_confirm_account() : m.search_history_confirm_browser()}
          className="flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3 text-sm"
          onKeyDown={(event) => {
            if (event.key === 'Escape') cancel();
          }}
        >
          <p className="w-full sm:w-auto sm:flex-1">
            {account ? m.search_history_confirm_account() : m.search_history_confirm_browser()}
          </p>
          <div className="ms-auto flex flex-wrap justify-end gap-2">
            <Button autoFocus type="button" variant="outline" onClick={cancel}>
              {m.action_cancel()}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={(event) => {
                if (props.owner?.() === false) return;
                focus.requestClear(event.currentTarget, m.search_history_management_cleared());
                setConfirmation(undefined);
                onClear();
              }}
            >
              {m.search_history_clear()}
            </Button>
          </div>
        </div>
      )}
      {status === 'loading' && <p role="status">{local ? m.search_history_syncing() : m.header_search_loading()}</p>}
      {(status === 'unavailable' || status === 'conflict') && (
        <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span>{status === 'conflict' ? m.search_history_conflict() : m.search_history_offline()}</span>
          {onReload && (
            <Button
              ref={retry.reloadRef}
              type="button"
              variant="ghost"
              size="sm"
              className="ui-touch-target"
              onClick={(event) => {
                retry.requestReloadFocus(event.currentTarget);
                onReload();
              }}
            >
              {m.search_history_reload()}
            </Button>
          )}
        </p>
      )}
      {local?.persistence === 'unavailable' && !local.failure && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.shell_account_unavailable()}
        </p>
      )}
      {!entries.length && (status === 'ready' || status === 'local') && local?.persistence !== 'unavailable' && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{m.search_history_empty()}</p>
          {history && (
            <a href={`/${locale}/discover`} className={buttonVariants({ variant: 'outline', className: 'ui-control' })}>
              {m.discover_by_type()}
            </a>
          )}
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      <ul ref={focus.listRef}>
        {visibleEntries.map((item, index) => {
          const name =
            item.entry.kind === 'query'
              ? item.entry.text
              : item.entry.scope.kind === 'route' && item.display
                ? m.nav_library()
                : (item.display?.name ?? m.search_history_unavailable());
          const action = recentItemAction(item);
          const href = action ? recentBrowserHref(locale, action) : undefined;
          const Tag = href ? 'a' : 'span';
          const context =
            item.entry.kind === 'query'
              ? [
                  item.entry.scope && (item.display?.name || m.search_history_unavailable()),
                  account &&
                    item.entry.text.length > RECENT_NATIVE_QUERY_TEXT_LIMIT &&
                    (local?.persistence === 'memory' ? m.search_history_temporary() : m.search_history_browser()),
                  item.entry.languages?.map((tag) => languageDisplayName(tag, locale)).join(' → '),
                  item.entry.syntax === 'advanced' && m.search_text_operators(),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : '';
          return (
            <li
              key={item.id}
              className={`flex min-w-0 items-center gap-1 ${href ? 'rounded-xl hover:bg-accent' : 'text-muted-foreground'}`}
            >
              <Tag
                href={href}
                onClick={(event) => {
                  if (props.owner && !props.owner()) event.preventDefault();
                }}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">
                  {item.display?.avatar ? (
                    <Cover
                      subject={{ id: item.id, title: name, types: [] }}
                      cover={item.display.avatar}
                      size="xs"
                      ratio="1:1"
                      src={coverSrc}
                      decorative
                    />
                  ) : (
                    <Search aria-hidden="true" className="size-4 text-muted-foreground" />
                  )}
                </span>
                <span className="min-w-0 text-sm">
                  <bdi className={history ? 'block whitespace-pre-wrap wrap-anywhere' : 'block truncate'}>{name}</bdi>
                  {context && <span className="block text-xs text-muted-foreground wrap-anywhere">{context}</span>}
                </span>
              </Tag>
              <Button
                type="button"
                size="icon"
                className="ui-touch-target"
                variant="ghost"
                aria-label={m.search_history_remove({ name: context ? `${name} · ${context}` : name })}
                data-history-action=""
                data-history-id={item.id}
                onClick={(event) => {
                  focus.requestRemove(
                    item.id,
                    index,
                    event.currentTarget,
                    m.search_history_management_removed({ name }),
                  );
                  onRemove(item.id);
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ul>
      {history && next && (
        <Button type="button" variant="outline" className="ui-touch-target" onClick={onMore}>
          {m.search_more()}
        </Button>
      )}
    </section>
  );
}
export function SearchHistoryPage() {
  const recent = useRecentSearches();
  return <RecentHistoryView {...recent} history />;
}
