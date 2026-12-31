import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { addressLease, readLease } from '../session';
import type { ReaderOrigin } from '../session/reader';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { discoveryMessage } from './discovery-results';
import { ReleaseResultRow } from './release-child-row';
import { localizedLabel } from './results';
import {
  readReleaseSearchChildren,
  type ReleaseSearchChildrenState,
  type ReleaseSearchGroup,
} from './release-search-query';
import type { ParsedReleaseSearch } from './release-search';
import { rememberCursor, seenCursor, type CursorHistory } from './visited-pages';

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

type View = {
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
  const [view, setView] = useState<View>({ status: 'idle', children: null, next: group.next });
  const pending = useRef<AbortController | null>(null);
  const region = useRef<HTMLDetailsElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const focus = useRef<HTMLElement | null>(null);
  // An individual group can leave the retained list while neighboring groups stay mounted.
  useLayoutEffect(() => () => pending.current?.abort(), []);
  const visible = owner.read.current();
  const children = visible ? (view.children ?? group.releases) : [];
  const blocked = ['restart', 'denied', 'invalid', 'unsupported'].includes(view.status);
  const canContinue = visible && parsed && !parsed.invalid.length && !blocked && !view.cycle && view.next !== null;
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
    if (view.status === 'loading' || !focus.current) return;
    const source = focus.current;
    focus.current = null;
    if (!owner.mounted || !owner.read.current() || !region.current?.open) return;
    const active = source.ownerDocument.activeElement;
    if (active !== source && active !== source.ownerDocument.body) return;
    if (action.current && !action.current.disabled) action.current.focus();
    else region.current.focus();
  }, [view, open, visible, owner]);

  const load = async (button: HTMLButtonElement) => {
    const token = view.next;
    // Capture before React can render: two activations in the same event batch send once.
    if (!canContinue || !token || pending.current || !owner.mounted || !owner.read.current()) return;
    const request = new AbortController();
    pending.current = request;
    owner.requests.add(request);
    focus.current = button.ownerDocument.activeElement === button ? button : null;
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
      setView({
        status: result.status,
        children: result.status === 'ready' ? result.page.children : view.children,
        next,
        history: waiting ? view.history : rememberCursor(view.history, token),
        cycle: !waiting && next !== null && (next === token || seenCursor(view.history, next)),
      });
    } else {
      const withhold = ['restart', 'denied', 'invalid', 'unsupported'].includes(result.status);
      setView({ ...view, status: result.status, ...(withhold ? { children: [] } : {}) });
    }
  };

  return (
    <li data-release-work={group.id} className="ms-4 min-w-0 list-none pb-2 sm:ms-6">
      <details
        ref={region}
        tabIndex={-1}
        aria-label={`${m.release_search_related_releases({}, options)}: ${localizedLabel(group.work.labels, locale).text || group.id}`}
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
        {view.status !== 'idle' && view.status !== 'ready' && (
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
        {canContinue && (
          <Button
            ref={action}
            type="button"
            variant="outline"
            disabled={view.status === 'loading'}
            onClick={(event) => void load(event.currentTarget)}
          >
            {view.status === 'loading'
              ? m.discovery_loading({}, options)
              : view.status !== 'idle' && view.status !== 'ready'
                ? m.search_facet_retry({}, options)
                : m.release_search_continue({}, options)}
          </Button>
        )}
        <a
          href={firstResultsHref}
          className={buttonVariants({ variant: 'link', size: 'sm', className: 'ui-control-sm text-start underline' })}
        >
          {m.release_search_child_first({}, options)}
        </a>
      </details>
    </li>
  );
}
