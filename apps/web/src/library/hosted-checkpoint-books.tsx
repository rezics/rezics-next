import { ResultEmptyState } from '../search/result-empty-state';
import { useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { useLibraryApplication, useSession } from './application';
import { SectionHeading } from './section-heading';
import { readLibraryHostedCheckpoints } from './hosted-checkpoint-read';
import { hostedCheckpointHref, type HostedCheckpointHref, type HostedCheckpointRead } from './hosted-checkpoint-source';
import { HostedCheckpointWindow, type HostedCheckpointWindowSnapshot } from './hosted-checkpoint-window';

const read: HostedCheckpointRead = (data, signal) => readLibraryHostedCheckpoints({ data, signal });
type Props = { locale: Locale; bookHref: HostedCheckpointHref };

/** Mounted alongside Entry progress, with no shared address or cursor state. */
export function HostedCheckpointBooks(props: Props) {
  const session = useSession();
  if (session.state !== 'signed-in' || !session.subject) {
    const state =
      session.state === 'signed-out' ? 'signed-out' : session.state === 'unknown' ? 'loading' : 'unavailable';
    return (
      <HostedCheckpointBooksView
        {...props}
        snapshot={{
          result: { state },
          busy: state === 'loading',
          cursor: null,
          previous: false,
          first: false,
        }}
      />
    );
  }
  return <CurrentHostedCheckpointBooks {...props} />;
}

function CurrentHostedCheckpointBooks(props: Props) {
  const application = useLibraryApplication();
  const client = useQueryClient();
  const router = useRouter();
  const observer = useMemo(() => application.recoveryObservation(client), [application, client]);
  const controller = useMemo(() => new HostedCheckpointWindow(observer, props.locale, read), [observer, props.locale]);
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getServerSnapshot);
  useLayoutEffect(() => controller.start(), [controller]);
  const captureFocusScope = useCallback(() => {
    const identity = observer.read().identity;
    const location = router.history.location;
    return () => observer.read().identity === identity && router.history.location === location;
  }, [observer, router, controller]);
  return (
    <HostedCheckpointBooksView
      {...props}
      snapshot={snapshot}
      captureFocusScope={captureFocusScope}
      openChapter={(event) => {
        if (event.defaultPrevented) return;
        if (controller.getSnapshot() !== snapshot) {
          event.preventDefault();
          return;
        }
        const link = event.currentTarget;
        if (
          event.button !== 0 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          link.target ||
          link.hasAttribute('download')
        )
          return;
        const href = link.getAttribute('href');
        if (!href?.startsWith(`/${props.locale}/books/`) || link.origin !== link.ownerDocument.location.origin) return;
        // Keep the document. The reader loader still opens the pinned chapter under the current session.
        event.preventDefault();
        void router.navigate({ href });
      }}
      actions={{
        next: () => controller.next(snapshot),
        previous: () => controller.previous(snapshot),
        first: () => controller.first(snapshot),
        retry: () => controller.retry(snapshot),
        refresh: () => controller.refresh(snapshot),
      }}
    />
  );
}

type Actions = { next: () => void; previous: () => void; first: () => void; retry: () => void; refresh: () => void };
type CaptureFocusScope = () => () => boolean;
type FocusIntent = {
  action: keyof Actions;
  from: HostedCheckpointWindowSnapshot;
  origin: HTMLElement;
  scope: CaptureFocusScope;
  current: () => boolean;
};

/** Titles come only from the native available metadata branch; withheld rows have no link operands. */
export function HostedCheckpointBooksView({
  locale,
  bookHref,
  snapshot,
  actions,
  captureFocusScope,
  openChapter,
}: Props & {
  snapshot: HostedCheckpointWindowSnapshot;
  actions?: Actions;
  captureFocusScope?: CaptureFocusScope;
  openChapter?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const options = { locale };
  const { result } = snapshot;
  const section = useRef<HTMLElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const focusIntent = useRef<FocusIntent | null>(null);
  const message =
    result.state === 'loading'
      ? m.library_hosted_loading({}, options)
      : result.state === 'signed-out'
        ? m.library_hosted_signed_out({}, options)
        : result.state === 'denied'
          ? m.library_hosted_denied({}, options)
          : result.state === 'stale'
            ? m.library_hosted_stale({}, options)
            : result.state === 'unavailable'
              ? m.library_hosted_unavailable({}, options)
              : null;
  const empty = result.state === 'loaded' && result.items.length === 0;
  const continuation = result.state === 'loaded' && (snapshot.cursor !== null || result.nextCursor !== null);
  const recoverable = result.state === 'loaded' || result.state === 'unavailable' || result.state === 'stale';

  useLayoutEffect(() => {
    const intent = focusIntent.current;
    const host = section.current;
    if (!intent || !host) return;
    const { activeElement, body } = host.ownerDocument;
    // Removing the activating button can briefly return focus to the body.
    const removedTrigger = activeElement === body && !intent.origin.isConnected;
    const ownsFocus = activeElement === intent.origin || removedTrigger;
    if (intent.scope !== captureFocusScope || !intent.current() || !ownsFocus) {
      focusIntent.current = null;
      return;
    }
    if (snapshot === intent.from) return;
    if (snapshot.busy) {
      intent.origin = host;
      if (activeElement !== host) host.focus({ preventScroll: true });
      return;
    }
    focusIntent.current = null;
    if (!recoverable) return;
    const preferred = result.state === 'unavailable' ? 'retry' : result.state === 'stale' ? 'first' : intent.action;
    const control =
      navigation.current?.querySelector<HTMLButtonElement>(
        `button[data-books-action="${preferred}"]:not([disabled])`,
      ) ?? navigation.current?.querySelector<HTMLButtonElement>('button:not([disabled])');
    (control ?? host).focus();
  }, [captureFocusScope, recoverable, result.state, snapshot]);

  const actionProps = (action: keyof Actions) => ({
    disabled: snapshot.busy,
    'data-books-action': action,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      const origin = event.currentTarget;
      focusIntent.current =
        event.detail === 0 && origin === origin.ownerDocument.activeElement && captureFocusScope
          ? { action, from: snapshot, origin, scope: captureFocusScope, current: captureFocusScope() }
          : null;
      actions?.[action]();
    },
  });

  return (
    <section
      ref={section}
      aria-labelledby="library-hosted-books"
      aria-busy={snapshot.busy}
      tabIndex={-1}
      onBlur={(event) => {
        if (
          event.relatedTarget !== event.currentTarget &&
          (event.target === event.currentTarget || event.relatedTarget !== null)
        )
          focusIntent.current = null;
      }}
      className="space-y-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      <SectionHeading id="library-hosted-books">{m.library_hosted_title({}, options)}</SectionHeading>
      <p className="max-w-prose text-sm text-muted-foreground">{m.library_hosted_help({}, options)}</p>
      <div aria-live="polite" aria-atomic="true">
        {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
      </div>
      {empty ? (
        <ResultEmptyState
          locale={locale}
          title={continuation ? m.library_hosted_empty_page({}, options) : m.library_hosted_empty({}, options)}
        />
      ) : null}
      {result.state === 'loaded' && result.items.length > 0 ? (
        <ul className="divide-y divide-border">
          {result.items.map((item, index) => (
            <li key={`${item.subjectId}:${item.revision}:${index}`} className="py-3 first:pt-0 last:pb-0">
              {item.availability === 'available' ? (
                <a
                  href={hostedCheckpointHref(item, locale, bookHref)}
                  onClick={openChapter}
                  className="inline-block max-w-full rounded-sm font-medium break-words text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  {item.title}
                </a>
              ) : (
                <p className="text-sm text-muted-foreground">{m.book_reader_checkpoint_withheld({}, options)}</p>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {actions && recoverable ? (
        <nav ref={navigation} aria-label={m.library_hosted_title({}, options)} className="flex flex-wrap gap-2">
          {snapshot.previous ? (
            <Button className="ui-control-sm" variant="outline" size="sm" {...actionProps('previous')}>
              {m.library_continue_previous_window({}, options)}
            </Button>
          ) : null}
          {result.state === 'loaded' && result.nextCursor !== null ? (
            <Button className="ui-control-sm" variant="outline" size="sm" {...actionProps('next')}>
              {m.library_next_page({}, options)}
            </Button>
          ) : null}
          {snapshot.first ? (
            <Button className="ui-control-sm" variant="outline" size="sm" {...actionProps('first')}>
              {m.library_continue_address_newest({}, options)}
            </Button>
          ) : null}
          {result.state === 'unavailable' ? (
            <Button className="ui-control-sm" variant="outline" size="sm" {...actionProps('retry')}>
              {m.library_hosted_retry({}, options)}
            </Button>
          ) : null}
          {result.state === 'loaded' ? (
            <Button className="ui-control-sm" variant="ghost" size="sm" {...actionProps('refresh')}>
              {m.library_hosted_refresh({}, options)}
            </Button>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
