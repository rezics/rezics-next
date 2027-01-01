import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { addressLease, readLease } from '../session';
import type { ReaderOrigin } from '../session/reader';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { SearchProgress } from './search-window/progress';
import { discoveryMessage } from './discovery-results';
import { ReleaseResultRow } from './release-child-row';
import { localizedLabel } from './results';
import {
  readReleaseSearchChildren,
  type ReleaseSearchChildrenState,
  type ReleaseSearchGroup,
} from './release-search-query';
import type { ParsedReleaseSearch } from './release-search';
import { VisitedPageNavigation } from './visited-page-navigation';
import {
  firstCursorPage,
  cursorPageNavigation,
  rememberCursor,
  seenCursor,
  type CursorPage,
  type CursorHistory,
} from './visited-pages';

type ChildOwner = ReturnType<typeof useReleaseChildOwner>;

/** Search owns the address; Web owns reader replacement. Retired visits never revive on A/B/A. */
export function useReleaseChildOwner(key: string, reader?: ReaderOrigin) {
  const ref = useRef<{
    key: string;
    parent?: object;
    id: number;
    address: ReturnType<typeof addressLease>;
    read: ReturnType<typeof readLease>;
    requests: Set<AbortController>;
    mounted: boolean;
  } | null>(null);
  if (
    !ref.current ||
    ref.current.key !== key ||
    ref.current.parent !== reader?.lifetime ||
    !ref.current.address.current()
  ) {
    const previous = ref.current;
    previous?.address.retire();
    previous?.requests.forEach((request) => request.abort());
    const address = addressLease(() => !reader || reader.isCurrent());
    ref.current = {
      key,
      ...(reader ? { parent: reader.lifetime } : {}),
      id: (previous?.id ?? 0) + 1,
      address,
      read: readLease('release-search', address, () => true),
      requests: new Set(),
      mounted: false,
    };
  }
  const owner = ref.current;
  useLayoutEffect(() => {
    owner.mounted = true;
    return () => {
      owner.mounted = false;
      owner.requests.forEach((request) => request.abort());
      owner.requests.clear();
    };
  }, [owner]);
  return owner;
}

type ChildRead = { pages: CursorPage[]; token: string; history?: CursorHistory | undefined };
type View = {
  pages: CursorPage[];
  retry?: ChildRead | undefined;
  advancing?: boolean;
  status: 'idle' | 'loading' | ReleaseSearchChildrenState['status'];
  // null means the native preview; [] is a legitimate sparse accepted window.
  children: Extract<ReleaseSearchChildrenState, { status: 'ready' }>['page']['children'] | null;
  next: string | null;
  history?: CursorHistory | undefined;
  cycle?: boolean;
};

export function ReleaseChildWindow({
  owner,
  group,
  parsed,
  locale,
  firstResultsHref,
}: {
  owner: ChildOwner;
  group: Extract<ReleaseSearchGroup, { kind: 'work' }>;
  parsed?: ParsedReleaseSearch;
  locale: string;
  firstResultsHref: string;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const [open, setOpen] = useState(false);
  const preview = (): View => ({ status: 'idle', children: null, next: group.next, pages: firstCursorPage() });
  const [view, setView] = useState<View>(preview);
  const pending = useRef<AbortController | null>(null);
  const region = useRef<HTMLDetailsElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const focus = useRef<HTMLElement | null>(null);
  // An individual group can leave the retained list while neighboring groups stay mounted.
  useLayoutEffect(() => () => pending.current?.abort(), []);
  const visible = owner.read.current();
  const children = visible ? (view.children ?? group.releases) : [];
  const blocked = ['restart', 'denied', 'invalid', 'unsupported'].includes(view.status);
  const section =
    m.release_search_related_releases({}, options) +
    ' · ' +
    (localizedLabel(group.work.labels, locale).text || group.id);
  const available = visible && parsed && !parsed.invalid.length && !blocked;
  const navigation = cursorPageNavigation(view.pages, view.retry || view.cycle ? null : view.next, (pages, button) => {
    if (!available || pending.current || !owner.mounted || !owner.read.current()) return;
    const token = pages.at(-1)?.cursor;
    if (!token) {
      setView(preview());
      region.current?.focus();
      return;
    }
    // Revisiting a page retires its former successors, including their cycle history.
    const history =
      token === view.next
        ? view.history
        : pages
            .slice(0, -1)
            .reduce<CursorHistory | undefined>(
              (seen, page) => (page.cursor ? rememberCursor(seen, page.cursor) : seen),
              undefined,
            );
    void load({ pages, token, history }, button);
  });
  const current = (request: AbortController) => owner.mounted && owner.read.current() && !request.signal.aborted;

  useLayoutEffect(() => {
    const source = focus.current;
    if (view.status !== 'loading' || !source) return;
    const moved = (event: Event) => {
      if (event.target !== source) focus.current = null;
    };
    source.ownerDocument.addEventListener('pointerdown', moved, true);
    return () => source.ownerDocument.removeEventListener('pointerdown', moved, true);
  }, [view.status]);

  useLayoutEffect(() => {
    // Keep dispatch captured until the settled view is committed, even for an immediately resolved transport.
    if (view.status !== 'loading') pending.current = null;
    if (!open || !visible) focus.current = null;
    if (view.status === 'loading' || view.advancing || !focus.current) return;
    const source = focus.current;
    focus.current = null;
    if (!owner.mounted || !owner.read.current() || !region.current?.open) return;
    const active = source.ownerDocument.activeElement;
    if (active !== source && active !== source.ownerDocument.body) return;
    const next =
      action.current ?? region.current.querySelector<HTMLButtonElement>('button[data-page-direction="next"]');
    (next ?? region.current).focus();
  }, [view, open, visible, owner]);

  async function load(read: ChildRead, button?: HTMLButtonElement) {
    const { pages, token, history } = read;
    // Capture before React can render: two activations in the same event batch send once.
    if (!available || !parsed || pending.current || !owner.mounted || !owner.read.current()) return;
    const request = new AbortController();
    pending.current = request;
    owner.requests.add(request);
    if (button) focus.current = button.ownerDocument.activeElement === button ? button : null;
    setView({ ...view, status: 'loading' });
    let result: ReleaseSearchChildrenState;
    try {
      result = await readReleaseSearchChildren({
        data: { locale, rawJson: JSON.stringify(parsed.form), work: group.id, cursor: token },
        signal: request.signal,
      });
    } catch {
      result = { status: 'unavailable' };
    }
    owner.requests.delete(request);
    if (pending.current !== request) return;
    if (!current(request)) return;
    if (result.status === 'ready' || result.status === 'preparing') {
      const next = result.page.next;
      // A preparing response can ask for the same token again without consuming it.
      const waiting = result.status === 'preparing' && next === token;
      const cycle = !waiting && next !== null && (next === token || seenCursor(history, next));
      const seen = waiting ? history : rememberCursor(history, token);
      if (result.status === 'preparing' || (!cycle && !result.page.children.length && next)) {
        // A preparation or undisclosed batch is never another page number.

        setView({
          ...view,
          status: 'preparing',
          advancing: !cycle && !!next,
          cycle,
          retry: !cycle && next ? { pages, token: next, history: seen } : undefined,
        });
        return;
      }
      setView({ pages, status: result.status, children: result.page.children, next, history: seen, cycle });
    } else if (['restart', 'denied', 'invalid', 'unsupported'].includes(result.status)) {
      setView({ ...preview(), status: result.status, children: [], next: null });
    } else {
      setView({ ...view, status: result.status, advancing: false, retry: read });
    }
  }

  return (
    <li data-release-work={group.id} className="ms-4 min-w-0 list-none pb-2 sm:ms-6">
      <details
        ref={region}
        tabIndex={-1}
        aria-label={section}
        open={open}
        onToggle={(event) => {
          setOpen(event.currentTarget.open);
          if (!event.currentTarget.open) focus.current = null;
        }}
        onBlurCapture={(event) => {
          if (
            focus.current &&
            event.relatedTarget !== null &&
            event.relatedTarget !== focus.current &&
            event.relatedTarget !== event.currentTarget.ownerDocument.body
          )
            focus.current = null;
        }}
      >
        <NativeDisclosureSummary className="cursor-pointer text-sm font-medium">
          {m.release_search_related_releases({}, options)}
        </NativeDisclosureSummary>
        <p role="status" aria-live="polite" className="py-2 text-sm text-muted-foreground">
          {view.children === null
            ? m.release_search_child_preview({}, options)
            : m.release_search_child_window({ count: children.length }, options)}
        </p>
        <ul role="list" className="mt-2 divide-y">
          {children.map((child) => (
            <ReleaseResultRow key={child.id} card={child} locale={locale} />
          ))}
        </ul>
        {!view.advancing && view.status !== 'idle' && view.status !== 'ready' && (
          <p
            role={blocked || view.status === 'unavailable' ? 'alert' : 'status'}
            aria-live="polite"
            className="py-2 text-sm text-muted-foreground"
          >
            {discoveryMessage(view.status, locale)}
          </p>
        )}
        {view.cycle && <p role="status">{m.release_search_child_restart_needed({}, options)}</p>}
        {(view.status === 'idle' || view.status === 'ready') && view.next === null && (
          <p role="status" className="text-sm text-muted-foreground">
            {m.release_search_child_terminal({}, options)}
          </p>
        )}
        {available && (
          <VisitedPageNavigation {...navigation} section={section} locale={locale} busy={view.status === 'loading'} />
        )}
        {available && view.retry && view.advancing ? (
          <div
            className="flex flex-wrap items-center gap-2 py-2 text-sm text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            <SearchProgress
              receipt={view.retry}
              limit={32}
              progress={discoveryMessage('preparing', locale)}
              locale={locale}
              suspended={!open || view.status === 'loading'}
              read={() => {
                if (region.current?.open) void load(view.retry!);
              }}
            />
          </div>
        ) : (
          available &&
          view.retry && (
            <Button
              ref={action}
              data-release-retry
              type="button"
              variant="outline"
              disabled={view.status === 'loading'}
              onClick={(event) => void load(view.retry!, event.currentTarget)}
            >
              {m.search_facet_retry({}, options)}
            </Button>
          )
        )}
        {(view.cycle || blocked) && (
          <a
            href={firstResultsHref}
            className={buttonVariants({ variant: 'link', size: 'sm', className: 'ui-control-sm text-start underline' })}
          >
            {m.release_search_child_first({}, options)}
          </a>
        )}
      </details>
    </li>
  );
}
