import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type SyntheticEvent,
} from 'react';
import { Link } from '@tanstack/react-router';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { PageButton, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { Input } from '@rezics/ui/shadcn/input';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSettingsAmbient } from './adapters/ambient-view';
import { managedReadTimeout, withManagedReadDeadline, withScheduledDeadline } from './managed-read-deadline';
import { clearMutedDiscussion, readMutedDiscussions } from './muted-discussions-actions';
import type { ClearMutedDiscussion, MutedDiscussionsIO, MutedDiscussionsPage } from './muted-discussions-native';
import type { SettingsTimer } from './ports/ambient';
import { useSettingsDisposal, useSettingsSessionOwner, type SettingsSessionOwner } from './settings-session-owner';

const nativeIO: MutedDiscussionsIO = {
  read: (accountId, cursor, signal) => readMutedDiscussions({ data: { accountId, cursor }, signal }),
  clear: (accountId, muteId, csrfToken, signal) =>
    clearMutedDiscussion({ data: { accountId, muteId, csrfToken }, headers: { 'X-CSRF-Token': csrfToken }, signal }),
};
const previousLimit = 8;
const controlClass = 'ui-control text-start';

type Window = Readonly<{ cursor: string | null; previous: readonly (string | null)[] }>;
type Notice = 'unavailable' | 'cleared' | 'original-cleared';
type Inventory = { notice?: Notice } & (
  | { kind: 'closed' | 'loading' | 'clearing' | 'denied' | 'invalid-cursor' | 'unavailable' | 'retired' }
  | { kind: 'ready'; page: MutedDiscussionsPage; window: Window; retryId?: string }
);

/** Keep one private page and no cursor or result from a retired Settings observation. */
class MutedDiscussionsInventory {
  private state: Inventory = { kind: 'closed' };
  private address: Window = { cursor: null, previous: [] };
  private pending: AbortController | undefined;
  // Only the mute episode survives an uncertain clear. This owner already binds the account and credential.
  private original: string | undefined;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly io: MutedDiscussionsIO,
    private readonly owner: SettingsSessionOwner,
    private readonly timer: SettingsTimer,
  ) {}

  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  mount = () => this.owner.subscribe(this.current);
  retire = () => {
    if (this.state.kind === 'retired') return;
    this.pending?.abort();
    this.original = undefined;
    this.address = { cursor: null, previous: [] };
    this.update({ kind: 'retired' });
  };

  private update(state: Inventory) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  private current = () => {
    if (!this.owner.readCurrent()) this.retire();
    return this.state.kind !== 'retired';
  };

  ownsPage = (page: Inventory) => this.current() && this.state === page && page.kind === 'ready';

  private denied() {
    this.original = undefined;
    this.address = { cursor: null, previous: [] };
    this.update({ kind: 'denied' });
  }

  first = () => this.load({ cursor: null, previous: [] });
  canRestart = () => this.state.kind === 'unavailable' && this.address.cursor !== null;
  refresh = () => this.load(this.state.kind === 'invalid-cursor' ? { cursor: null, previous: [] } : this.address);

  previous = () => {
    if (this.state.kind !== 'ready') return;
    const { previous } = this.state.window;
    if (previous.length) void this.load({ cursor: previous.at(-1) ?? null, previous: previous.slice(0, -1) });
  };

  next = () => {
    if (this.state.kind !== 'ready' || this.state.page.next === null) return;
    const { cursor, previous } = this.state.window;
    void this.load({ cursor: this.state.page.next, previous: [...previous, cursor].slice(-previousLimit) });
  };

  private async load(address: Window, notice?: Notice) {
    const accountId = this.owner.subject;
    if (this.pending || !accountId || !this.current()) return;
    const pending = new AbortController();
    this.pending = pending;
    this.address = address;
    this.update({ kind: 'loading' });
    const feedback = this.original ? { notice: 'unavailable' as const } : notice ? { notice } : {};
    try {
      const read = await this.owner.guardRead(() =>
        withManagedReadDeadline(
          (signal) => this.io.read(accountId, address.cursor, signal),
          pending.signal,
          this.timer,
        ),
      );
      if (!this.current()) return;
      if (read.kind === 'denied') this.denied();
      else if (read.kind !== 'page') this.update({ kind: read.kind, ...feedback });
      else if (read.page.accountId !== accountId) this.denied();
      else if (read.page.next && (read.page.next === address.cursor || address.previous.includes(read.page.next)))
        this.update({ kind: 'unavailable', ...feedback });
      else
        this.update({
          kind: 'ready',
          page: read.page,
          window: address,
          ...feedback,
          ...(this.original ? { retryId: this.original } : {}),
        });
    } catch {
      if (this.current()) this.update({ kind: 'unavailable', ...feedback });
    } finally {
      this.pending = undefined;
    }
  }

  dismissRetry(page: Inventory) {
    if (!this.ownsPage(page) || page.kind !== 'ready' || !this.original || this.pending) return;
    this.original = undefined;
    this.update({ kind: 'ready', page: page.page, window: page.window });
  }

  async clear(muteId: string, page: Inventory) {
    const accountId = this.owner.subject;
    if (this.pending || !accountId || !this.ownsPage(page) || !this.owner.isCurrent() || page.kind !== 'ready') return;
    const present = page.page.items.some((item) => item.id === muteId);
    if (this.original ? this.original !== muteId : !present) return;
    const address = page.window;
    const pending = new AbortController();
    this.pending = pending;
    this.update({ kind: 'clearing' });
    let result: ClearMutedDiscussion = 'unavailable';
    try {
      result = await this.owner.guard((token) =>
        withScheduledDeadline(
          (signal) => this.io.clear(accountId, muteId, token, signal),
          pending.signal,
          this.timer,
          managedReadTimeout,
          'Mute clear timed out',
        ),
      );
    } catch {
      // A read can disclose a later mute, but only the original clear can settle this episode.
    } finally {
      this.pending = undefined;
    }
    if (!this.current()) return;
    if (result === 'denied') return this.denied();
    this.original = result === 'unavailable' ? muteId : undefined;
    await this.load(address, result === 'cleared' && !present ? 'original-cleared' : result);
  }
}

export function MutedDiscussionsSection({
  io = nativeIO,
  requested = false,
}: {
  io?: MutedDiscussionsIO | undefined;
  requested?: boolean;
}) {
  const owner = useSettingsSessionOwner(undefined);
  const ambient = useSettingsAmbient();
  const controller = useMemo(
    () => (owner ? new MutedDiscussionsInventory(io, owner, ambient.timer) : null),
    [ambient.timer, io, owner],
  );
  if (!controller || !owner?.subject || owner.snapshot()) return null;
  return <OwnedMutedDiscussions controller={controller} canClear={!!owner.token} requested={requested} />;
}

function mutedTitle(title: string) {
  return title.trim() || m.threads_untitled();
}

/** Jump to the supplied link without navigating, filtering out withheld rows or dispatching a command. */
function MutedTitleFinder({
  items,
  linkFor,
}: {
  items: MutedDiscussionsPage['items'];
  linkFor: (id: string) => HTMLAnchorElement | null;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const destination = useRef<HTMLAnchorElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const locale = getLocale();
  const needle = query.trim().toLocaleLowerCase(locale);
  const matches = open
    ? items.flatMap(({ id, target }, index) => {
        if (!target) return [];
        const title = mutedTitle(target.title);
        return title.toLocaleLowerCase(locale).includes(needle) ? [{ id, title, position: index + 1 }] : [];
      })
    : [];
  function jump(muteId: string) {
    const link = linkFor(muteId);
    if (!link?.isConnected) return;
    destination.current = link;
    setOpen(false);
  }
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        className={controlClass}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          destination.current = null;
          setQuery('');
          setOpen(true);
        }}
      >
        {m.rwmuterows_find()}
      </Button>
      <ResponsiveDialog
        id={id}
        open={open}
        onOpenChange={setOpen}
        title={m.rwmuterows_find()}
        description={m.rwmuterows_hint()}
        closeLabel={m.rwmuterows_cancel()}
        finalFocus={() => (destination.current?.isConnected ? destination.current : (trigger.current ?? false))}
        onOpenChangeComplete={(visible) => {
          const link = destination.current;
          if (!visible && link?.isConnected && link.ownerDocument.activeElement === link)
            link.scrollIntoView?.({ block: 'center' });
        }}
      >
        <Input
          type="search"
          autoComplete="off"
          aria-label={m.rwmuterows_find()}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || !matches[0]) return;
            event.preventDefault();
            jump(matches[0].id);
          }}
        />
        {matches.length ? (
          <ul className="mt-2 max-h-[45dvh] min-w-0 divide-y overflow-y-auto overscroll-contain">
            {matches.map(({ id, position, title }) => (
              <li key={id}>
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control w-full justify-start gap-3 text-start"
                  onClick={() => jump(id)}
                >
                  <span className="min-w-6 text-end text-muted-foreground tabular-nums">{position}</span>
                  <bdi className="min-w-0 wrap-anywhere">{title}</bdi>
                </Button>
              </li>
            ))}
          </ul>
        ) : open ? (
          <p role="status" className="py-4 text-sm text-muted-foreground">
            {m.search_no_results()}
          </p>
        ) : null}
      </ResponsiveDialog>
    </>
  );
}

function OwnedMutedDiscussions({
  controller,
  canClear,
  requested,
}: {
  controller: MutedDiscussionsInventory;
  canClear: boolean;
  requested: boolean;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const heading = useRef<HTMLHeadingElement>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const returnTo = useRef<MutedDiscussionsInventory | null>(null);
  useLayoutEffect(controller.mount, [controller]);
  useSettingsDisposal(controller.retire);
  useLayoutEffect(() => {
    if (requested && controller.snapshot().kind === 'closed') void controller.first();
  }, [controller, requested]);
  useLayoutEffect(() => {
    const request = returnTo.current;
    if (!request || state.kind === 'clearing' || state.kind === 'loading') return;
    returnTo.current = null;
    const anchor = heading.current;
    if (request !== controller || !anchor || anchor.ownerDocument.activeElement !== anchor) return;
    if (state.kind === 'unavailable') {
      returnTo.current = request;
      refresh.current?.focus();
      return;
    }
    if (state.kind === 'ready' && state.retryId) {
      const retry = list.current?.querySelector<HTMLButtonElement>(`[data-mute-id="${state.retryId}"] button:enabled`);
      if (retry) {
        retry.focus();
        return;
      }
    }
    // A second Enter must never unmute the next discussion.
    (feedback.current ?? refresh.current)?.focus();
  }, [controller, state]);
  if (state.kind === 'retired') return null;

  const busy = state.kind === 'loading' || state.kind === 'clearing';
  const trail = state.kind === 'ready' ? state.window : undefined;
  const pageNumber = trail?.cursor === null ? 1 : trail?.previous[0] === null ? trail.previous.length + 1 : null;
  const moveFocus = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.currentTarget.ownerDocument.activeElement !== event.currentTarget) return;
    if (returnTo.current) heading.current?.focus({ preventScroll: true });
    else if (event.detail === 0) heading.current?.focus();
  };
  const guardPage = (event: SyntheticEvent) => {
    if (controller.ownsPage(state)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <ContentSection
      id="muted-discussions"
      className="scroll-mt-20"
      role="region"
      aria-labelledby="settings-muted-discussions-heading"
    >
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h2 ref={heading} id="settings-muted-discussions-heading" tabIndex={-1}>
            {m.settings_muted_discussions_heading()}
          </h2>
        </ContentSectionTitle>
      </ContentSectionHeader>
      <ContentSectionBody className="min-w-0 space-y-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            ref={refresh}
            type="button"
            variant="outline"
            className={controlClass}
            disabled={busy}
            onClick={(event) => {
              moveFocus(event);
              void controller.refresh();
            }}
          >
            {state.kind === 'closed'
              ? m.settings_muted_discussions_show()
              : state.kind === 'invalid-cursor'
                ? m.settings_watches_restart()
                : m.settings_muted_discussions_refresh()}
          </Button>
          {controller.canRestart() && (
            <Button
              type="button"
              variant="outline"
              className={controlClass}
              onClick={(event) => {
                returnTo.current = null;
                moveFocus(event);
                void controller.first();
              }}
            >
              {m.settings_watches_first()}
            </Button>
          )}
          {state.kind === 'ready' && state.page.items.length > 1 && state.page.items.some((item) => item.target) ? (
            <MutedTitleFinder
              items={state.page.items}
              linkFor={(id) => list.current?.querySelector<HTMLAnchorElement>(`[data-mute-id="${id}"] a`) ?? null}
            />
          ) : null}
        </div>
        {busy ? (
          <p role="status">
            {state.kind === 'clearing'
              ? m.settings_muted_discussions_clearing()
              : m.settings_muted_discussions_loading()}
          </p>
        ) : null}
        {state.notice ? (
          <p
            ref={feedback}
            role="status"
            tabIndex={-1}
            className="w-fit max-w-prose rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {state.notice === 'original-cleared'
              ? m.settings_watches_original_cleared()
              : state.notice === 'cleared'
                ? m.settings_muted_discussions_cleared()
                : m.settings_muted_discussions_unconfirmed()}
          </p>
        ) : null}
        {state.kind === 'denied' || state.kind === 'unavailable' || state.kind === 'invalid-cursor' ? (
          <p role="alert">
            {state.kind === 'denied'
              ? m.settings_muted_discussions_denied()
              : state.kind === 'invalid-cursor'
                ? m.settings_watches_invalid_cursor()
                : m.settings_muted_discussions_unavailable()}
          </p>
        ) : null}
        {state.kind === 'ready' ? (
          <>
            {state.retryId && canClear ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="w-full max-w-prose text-sm text-muted-foreground">{m.settings_watches_retry_help()}</p>
                {!state.page.items.some((item) => item.id === state.retryId) && (
                  <Button
                    type="button"
                    variant="outline"
                    className={controlClass}
                    onClick={(event) => {
                      if (!state.retryId || !controller.ownsPage(state)) return;
                      returnTo.current = controller;
                      moveFocus(event);
                      void controller.clear(state.retryId, state);
                    }}
                  >
                    {m.settings_watches_retry_mute()}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  className={controlClass}
                  onClick={(event) => {
                    moveFocus(event);
                    controller.dismissRetry(state);
                  }}
                >
                  {m.settings_watches_dismiss_retry()}
                </Button>
              </div>
            ) : null}
            {!canClear && state.page.items.length > 0 ? (
              <p role="status" className="text-sm text-muted-foreground">
                {m.rwmutevisit_read_only()}
              </p>
            ) : null}
            {state.page.items.length === 0 ? (
              <p role="status">
                {state.window.cursor === null && state.page.next === null
                  ? m.settings_muted_discussions_empty()
                  : m.settings_muted_discussions_empty_page()}
              </p>
            ) : (
              <ul
                ref={list}
                className="divide-y divide-border"
                onClickCapture={guardPage}
                onAuxClickCapture={guardPage}
                onContextMenuCapture={guardPage}
                onDragStartCapture={guardPage}
              >
                {state.page.items.map(({ id, target }, index) => (
                  <li
                    key={id}
                    data-mute-id={id}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <span
                      id={`muted-discussion-${id}`}
                      className="flex min-w-0 flex-1 basis-40 items-center gap-3 wrap-anywhere"
                    >
                      <span className="min-w-6 text-end text-sm text-muted-foreground tabular-nums">{index + 1}</span>
                      {target ? (
                        <Link
                          to={target.href as never}
                          className="inline-flex min-w-0 ui-control items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <bdi className="min-w-0 wrap-anywhere">{mutedTitle(target.title)}</bdi>
                        </Link>
                      ) : (
                        m.settings_muted_discussions_withheld()
                      )}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      className={controlClass}
                      aria-describedby={`muted-discussion-${id}`}
                      disabled={!canClear || (!!state.retryId && state.retryId !== id)}
                      onClick={(event) => {
                        if (event.currentTarget.ownerDocument.activeElement === event.currentTarget) {
                          returnTo.current = controller;
                          moveFocus(event);
                        }
                        void controller.clear(id, state);
                      }}
                    >
                      {state.retryId === id ? m.settings_watches_retry_mute() : m.settings_muted_discussions_unmute()}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {state.window.cursor !== null || state.page.next !== null ? (
              <PageNavigation aria-label={m.settings_muted_discussions_heading()}>
                {state.window.cursor !== null && state.window.previous.at(-1) !== null && (
                  <PageButton
                    onClick={(event) => {
                      moveFocus(event);
                      void controller.first();
                    }}
                  >
                    {m.settings_watches_first()}
                  </PageButton>
                )}
                <PageButton
                  direction="previous"
                  disabled={!state.window.previous.length}
                  onClick={(event) => {
                    moveFocus(event);
                    controller.previous();
                  }}
                >
                  {m.settings_watches_previous()}
                </PageButton>
                <PagePosition>
                  {pageNumber === null
                    ? m.subject_connections_current_page()
                    : m.library_window_number({ page: pageNumber })}
                </PagePosition>
                <PageButton
                  direction="next"
                  disabled={state.page.next === null}
                  onClick={(event) => {
                    moveFocus(event);
                    controller.next();
                  }}
                >
                  {m.settings_muted_discussions_next()}
                </PageButton>
              </PageNavigation>
            ) : null}
          </>
        ) : null}
      </ContentSectionBody>
    </ContentSection>
  );
}
