import { useLayoutEffect, useMemo, useRef, useSyncExternalStore, type MouseEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { m } from '../paraglide/messages.js';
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
const controlClass = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere text-start sm:min-h-8';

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

function OwnedMutedDiscussions({ controller, canClear }: { controller: MutedDiscussionsInventory; canClear: boolean }) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(controller.mount, [controller]);
  useSettingsDisposal(controller.retire);
  if (state.kind === 'retired') return null;

  const busy = state.kind === 'loading' || state.kind === 'clearing';
  const moveFocus = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0 && document.activeElement === event.currentTarget) heading.current?.focus();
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
        <Button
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
              <ul className="divide-y divide-border">
                {state.page.items.map(({ id, target }) => (
                  <li key={id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3">
                    <span id={`muted-discussion-${id}`} className="min-w-0 flex-1 basis-48 wrap-anywhere">
                      {target ? (
                        <Link to={target.href as never} className="text-primary underline underline-offset-4">
                          {target.title.trim() || m.threads_untitled()}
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
                        moveFocus(event);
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
