import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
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
const controlClass = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere text-start sm:pointer-fine:min-h-8';

type Window = Readonly<{ cursor: string | null; previous: readonly (string | null)[] }>;
type Inventory = { notice?: ClearMutedDiscussion } & (
  | { kind: 'closed' | 'loading' | 'clearing' | 'denied' | 'invalid-cursor' | 'unavailable' | 'retired' }
  | { kind: 'ready'; page: MutedDiscussionsPage; window: Window }
);

/** Keep one private page and no cursor or result from a retired Settings observation. */
class MutedDiscussionsInventory {
  private state: Inventory = { kind: 'closed' };
  private address: Window = { cursor: null, previous: [] };
  private pending: AbortController | undefined;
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

  private async load(address: Window, notice?: ClearMutedDiscussion) {
    const accountId = this.owner.subject;
    if (this.pending || !accountId || !this.current()) return;
    const pending = new AbortController();
    this.pending = pending;
    this.address = address;
    this.update({ kind: 'loading' });
    try {
      const read = await this.owner.guardRead(() =>
        withManagedReadDeadline(
          (signal) => this.io.read(accountId, address.cursor, signal),
          pending.signal,
          this.timer,
        ),
      );
      if (!this.current()) return;
      if (read.kind !== 'page') this.update({ kind: read.kind, ...(notice && { notice }) });
      else if (read.page.accountId !== accountId) this.update({ kind: 'denied' });
      else this.update({ kind: 'ready', page: read.page, window: address, ...(notice && { notice }) });
    } catch {
      if (this.current()) this.update({ kind: 'unavailable', ...(notice && { notice }) });
    } finally {
      this.pending = undefined;
    }
  }

  async clear(muteId: string) {
    const accountId = this.owner.subject;
    if (
      this.pending ||
      !accountId ||
      !this.current() ||
      !this.owner.isCurrent() ||
      this.state.kind !== 'ready' ||
      !this.state.page.items.some((item) => item.id === muteId)
    )
      return;
    const address = this.state.window;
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
      // Without a receipt, only a new read can establish what is still muted.
    } finally {
      this.pending = undefined;
    }
    await this.load(address, result);
  }
}

export function MutedDiscussionsSection({ io = nativeIO }: { io?: MutedDiscussionsIO | undefined }) {
  const owner = useSettingsSessionOwner(undefined);
  const ambient = useSettingsAmbient();
  const controller = useMemo(
    () => (owner ? new MutedDiscussionsInventory(io, owner, ambient.timer) : null),
    [ambient.timer, io, owner],
  );
  if (!controller || !owner?.subject || owner.snapshot()) return null;
  return <OwnedMutedDiscussions controller={controller} canClear={!!owner.token} />;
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
                  className="h-auto min-h-11 w-full justify-start gap-3 py-2 text-start whitespace-normal"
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

function OwnedMutedDiscussions({ controller, canClear }: { controller: MutedDiscussionsInventory; canClear: boolean }) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const heading = useRef<HTMLHeadingElement>(null);
  const refresh = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const returnTo = useRef<{ owner: MutedDiscussionsInventory; ids: string[] } | null>(null);
  useLayoutEffect(controller.mount, [controller]);
  useSettingsDisposal(controller.retire);
  useLayoutEffect(() => {
    const request = returnTo.current;
    if (!request || state.kind === 'clearing' || state.kind === 'loading') return;
    returnTo.current = null;
    const anchor = heading.current;
    if (request.owner !== controller || !anchor || anchor.ownerDocument.activeElement !== anchor) return;
    // A failed read may be retried at this same cursor. No title, URL or command survives with the focus request.
    if (state.kind === 'unavailable') returnTo.current = request;
    if (state.kind === 'ready') {
      for (const id of request.ids) {
        const button = list.current?.querySelector<HTMLButtonElement>(`[data-mute-id="${id}"] button:enabled`);
        if (button) {
          button.focus();
          return;
        }
      }
    }
    refresh.current?.focus();
  }, [controller, state]);
  if (state.kind === 'retired') return null;

  const busy = state.kind === 'loading' || state.kind === 'clearing';
  const moveFocus = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.currentTarget.ownerDocument.activeElement !== event.currentTarget) return;
    if (returnTo.current) heading.current?.focus({ preventScroll: true });
    else if (event.detail === 0) heading.current?.focus();
  };
  return (
    <ContentSection role="region" aria-labelledby="settings-muted-discussions-heading">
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
          <p role="status">
            {state.notice === 'cleared'
              ? m.settings_muted_discussions_cleared()
              : state.notice === 'denied'
                ? m.settings_muted_discussions_denied()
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
              <ul ref={list} className="divide-y divide-border">
                {state.page.items.map(({ id, target }, index, items) => (
                  <li
                    key={id}
                    data-mute-id={id}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <span id={`muted-discussion-${id}`} className="min-w-0 flex-1 basis-48 wrap-anywhere">
                      {target ? (
                        <Link
                          to={target.href as never}
                          className="inline-flex min-h-11 max-w-full items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring sm:pointer-fine:min-h-8"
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
                      disabled={!canClear}
                      onClick={(event) => {
                        if (event.currentTarget.ownerDocument.activeElement === event.currentTarget) {
                          const ids = [id, items[index + 1]?.id, items[index - 1]?.id].filter(
                            (candidate): candidate is string => candidate !== undefined,
                          );
                          returnTo.current = { owner: controller, ids };
                          moveFocus(event);
                        }
                        void controller.clear(id);
                      }}
                    >
                      {m.settings_muted_discussions_unmute()}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {state.window.previous.length || state.page.next !== null ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className={controlClass}
                  disabled={!state.window.previous.length}
                  onClick={(event) => {
                    moveFocus(event);
                    controller.previous();
                  }}
                >
                  {m.settings_watches_previous()}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={controlClass}
                  disabled={state.page.next === null}
                  onClick={(event) => {
                    moveFocus(event);
                    controller.next();
                  }}
                >
                  {m.settings_muted_discussions_next()}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </ContentSectionBody>
    </ContentSection>
  );
}
