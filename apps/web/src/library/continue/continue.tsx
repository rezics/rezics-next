import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { QueryClientContext } from '@tanstack/react-query';
import { cachedBrowserSession } from '../../session/browser-state';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { useOperation } from '../../kernel/exposure';
import { Cover, sharedRatio } from '@rezics/ui/cover';
import { ContentItem } from '@rezics/ui/content-item';
import { Menu } from '@rezics/ui/menu';
import { ProgressRow } from '@rezics/ui/progress-row';
import { CoverCard, CoverRow, type CoverDensity } from '@rezics/ui/cover-card';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ChevronLeft, ChevronRight, EllipsisIcon } from 'lucide-react';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { bookReadLink } from '../../books/reader/book-link';
import { subjectHref } from '../../subject/subject-href';
import { progressView, shelfProgress } from '../activity/progress/progress-label';
import { pageText } from '../../features/pages/shared';
import { SectionHeading } from '../section-heading';
import { continueRetryDelay, type ContinueEntry, type ContinueResult, type ContinueView } from './continue-source';
import { continueNewestHref } from './continue-address';
import type { ContinueWindowDirection, ContinueCursor } from './continue-window-navigation';

export type ContinueWindowAction = {
  direction: ContinueWindowDirection;
  target: ContinueCursor;
  href: string;
  label: string;
};

/**
 * Library uses a compact preview so the tracked shelf remains in reach. Both presentations
 * link to the exact session or progress index and keep the Subject in an independent menu.
 */
export function ContinueRow({
  entries,
  locale,
  density = 'medium',
  heading = true,
  shelfPreview = false,
  destination = false,
}: {
  entries: ContinueEntry[];
  locale: string;
  density?: CoverDensity;
  heading?: boolean;
  shelfPreview?: boolean;
  destination?: boolean;
}) {
  const admitted = useOperation('progress_session.list');
  const rowHost = useRef<HTMLDivElement>(null);
  const [canScrollBack, setCanScrollBack] = useState(false);
  const [canScrollForward, setCanScrollForward] = useState(false);
  const options = { locale: locale as Locale };
  const subjects = entries.map((entry) => ({
    entry,
    subject: coverSubject(entry.subjectId, entry.label, entry.summary),
  }));
  const ratio = sharedRatio(subjects.map(({ subject }) => subject));
  const cards = subjects.map(({ entry, subject }) => {
    const localizedTitle = pageText(entry.language ? { [entry.language]: entry.label } : entry.label, locale);
    const title = localizedTitle.text || m.subject_value_unlabelled();
    const href = entry.progress
      ? `/${locale}/library/progress/${encodeURIComponent(entry.progress.sessionId)}`
      : `/${locale}/library/progress?subjectId=${encodeURIComponent(entry.subjectId)}`;
    const cover = { subject, cover: coverOf(entry.summary), src: coverSrc };
    const linkLabel = m.home_continue_label({ title }, options);
    const menuLabel = m.home_continue_actions({ title }, options);
    const details = subjectHref({ id: entry.subjectId, label: title }, locale).href;
    const read =
      entry.summary?.id === entry.subjectId ? bookReadLink(details, entry.summary, options.locale) : undefined;
    const menuEntries = [
      ...(read ? [{ type: 'link' as const, ...read }] : []),
      {
        type: 'link' as const,
        label: m.library_menu_open({}, options),
        href: details,
      },
    ];
    if (shelfPreview || destination) {
      const meter = shelfProgress(entry.progress, locale);
      return (
        <ContentItem
          key={entry.subjectId}
          density="compact"
          headingLevel={3}
          className={cn(
            'min-w-0 items-center rounded-lg border px-3',
            shelfPreview && 'flex-[1_0_min(85%,18rem)] snap-start',
          )}
          title={title}
          {...(localizedTitle.lang ? { titleLang: localizedTitle.lang } : {})}
          {...(admitted ? { href } : {})}
          primaryLinkDataSlot="continue-title"
          primaryLinkLabel={linkLabel}
          visual={
            destination && !cover.cover ? null : (
              <div className="w-10">
                <Cover {...cover} decorative size="fill" />
              </div>
            )
          }
          metadata={meter ? <ProgressRow {...meter} /> : entry.stateLabel}
          railPlacement="beside"
          trailing={
            <Menu
              title={menuLabel}
              entries={menuEntries}
              trigger={
                <Button type="button" variant="ghost" size="icon-sm" className="ui-touch-target" aria-label={menuLabel}>
                  <EllipsisIcon aria-hidden />
                </Button>
              }
            />
          }
        />
      );
    }
    const progress = progressView(entry.progress, locale);
    const progressLabel = progress?.text ?? entry.stateLabel;
    return (
      <CoverCard
        key={entry.subjectId}
        density={density}
        {...(admitted ? { href } : {})}
        cover={cover}
        title={title}
        {...(localizedTitle.lang ? { titleLang: localizedTitle.lang } : {})}
        linkLabel={linkLabel}
        {...(progressLabel
          ? {
              progress: {
                value: progress?.percent == null ? null : progress.percent / 100,
                label: progressLabel,
              },
            }
          : {})}
        menuLabel={menuLabel}
        menuEntries={menuEntries}
      />
    );
  });
  const rowSelector = shelfPreview ? '[data-continue-rail]' : '[data-slot="cover-row"]';
  useEffect(() => {
    if (destination) return;
    const row = rowHost.current?.querySelector<HTMLElement>(rowSelector);
    if (!row) return;
    const update = () => {
      setCanScrollBack(row.scrollLeft > 1);
      setCanScrollForward(row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
    };
    // Keep the row's native scrolling and the menu's own keys. Only title links move between works.
    const moveTitle = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
      )
        return;
      const titles = Array.from(
        row.querySelectorAll<HTMLAnchorElement>(
          'a[data-slot="cover-card-title"], a[data-content-item-link="continue-title"]',
        ),
      );
      const index = titles.findIndex((title) => title === event.target);
      if (index < 0) return;
      const forward = (event.key === 'ArrowRight') !== (getComputedStyle(row).direction === 'rtl');
      const next = titles[index + (forward ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      next.focus();
    };
    update();
    row.addEventListener('scroll', update, { passive: true });
    row.addEventListener('keydown', moveTitle);
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => {
      row.removeEventListener('scroll', update);
      row.removeEventListener('keydown', moveTitle);
      observer.disconnect();
    };
  }, [entries.length, rowSelector, destination]);
  if (destination) {
    return <ul className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">{cards}</ul>;
  }
  return (
    <>
      {heading ? <SectionHeading>{m.library_progress_index_list_heading()}</SectionHeading> : null}
      {/* Keep the card's extended interaction area and focus ring inside the snapping viewport. */}
      <div
        ref={rowHost}
        className={cn(
          'min-w-0 space-y-2',
          '[&_[data-slot=cover-row]]:-mx-1.5 [&_[data-slot=cover-row]]:scroll-px-1.5 [&_[data-slot=cover-row]]:p-1.5',
          '[&_[data-slot=cover-card]]:h-auto [&_[data-slot=cover-card]]:self-stretch',
          'max-md:[&_[data-slot=cover-card-actions]_button]:size-11 pointer-coarse:[&_[data-slot=cover-card-actions]_button]:size-11',
        )}
      >
        {shelfPreview ? (
          <ul
            data-continue-rail
            aria-label={m.library_progress_index_list_heading()}
            className="-mx-1 flex min-w-0 snap-x scroll-px-1 gap-3 overflow-x-auto overscroll-x-contain p-1"
          >
            {cards}
          </ul>
        ) : (
          <CoverRow ratio={ratio} label={m.library_progress_index_list_heading()} density={density}>
            {cards}
          </CoverRow>
        )}
        <div
          className={cn(
            'flex flex-wrap justify-end gap-2 max-md:pointer-fine:gap-6 max-md:pointer-fine:p-3',
            shelfPreview && !canScrollBack && !canScrollForward && 'hidden',
          )}
        >
          <Button
            type="button"
            variant="secondary"
            size="icon-xs"
            aria-label={m.home_continue_previous()}
            aria-hidden={!canScrollBack}
            data-available={canScrollBack}
            tabIndex={canScrollBack ? 0 : -1}
            disabled={!canScrollBack}
            onClick={() => rowHost.current?.querySelector(rowSelector)?.scrollBy({ left: -240, behavior: 'smooth' })}
            className="pointer-fine:flex pointer-coarse:hidden hidden data-[available=false]:hidden max-md:hitbox-[11px]"
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="icon-xs"
            aria-label={m.home_continue_next()}
            aria-hidden={!canScrollForward}
            data-available={canScrollForward}
            tabIndex={canScrollForward ? 0 : -1}
            disabled={!canScrollForward}
            onClick={() => rowHost.current?.querySelector(rowSelector)?.scrollBy({ left: 240, behavior: 'smooth' })}
            className="pointer-fine:flex pointer-coarse:hidden hidden data-[available=false]:hidden max-md:hitbox-[11px]"
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
    </>
  );
}

/** Retry preparation twice, respecting the producer's delay; unavailable reads never poll. */
export function useContinuePreparation(
  result: ContinueView | undefined,
  refresh: () => Promise<object>,
  scope: unknown,
) {
  const attempts = useRef(0);
  useEffect(() => {
    attempts.current = 0;
  }, [refresh, scope]);
  useEffect(() => {
    if (!result) return;
    const delay = continueRetryDelay(result, attempts.current);
    if (delay === null) return;
    const timer = setTimeout(() => {
      attempts.current += 1;
      void refresh();
    }, delay);
    return () => clearTimeout(timer);
  }, [result, refresh, scope]);
}

/** A loader result stays current across navigation; retry discards old personal data immediately. */
export function useContinueRefresh(
  initial: ContinueView | undefined,
  read: (position?: string) => Promise<ContinueResult>,
  scope: unknown,
) {
  const lifetime = useMemo(
    () => ({
      active: false,
      latestRequest: 0,
      position: initial?.state === 'preparing' ? initial.position : undefined,
    }),
    [initial, scope],
  );
  useLayoutEffect(() => {
    lifetime.active = true;
    return () => {
      lifetime.active = false;
    };
  }, [lifetime]);
  const [snapshot, setSnapshot] = useState(() => ({ lifetime, result: initial, busy: false }));
  const current = snapshot.lifetime === lifetime;
  const result = (current ? snapshot.result : initial) ?? { state: 'unknown' as const };
  const busy = current && snapshot.busy;
  const refresh = useCallback(async () => {
    // A timeout or callback retained by a replaced view must not start another native read.
    if (!lifetime.active) return { state: 'unavailable' } as const;
    const request = ++lifetime.latestRequest;
    setSnapshot({ lifetime, result: { state: 'unknown' }, busy: true });
    let result: ContinueResult;
    try {
      result = await read(lifetime.position);
    } catch {
      result = { state: 'unavailable' };
    }
    if (lifetime.active && lifetime.latestRequest === request) {
      if (result.state === 'preparing') lifetime.position = result.position ?? lifetime.position;
      else if (result.state !== 'unavailable' || result.reason) lifetime.position = undefined;
      setSnapshot((previous) =>
        previous.lifetime === lifetime && lifetime.latestRequest === request
          ? { lifetime, result, busy: false }
          : previous,
      );
    }
    return result;
  }, [lifetime, read]);
  useContinuePreparation(result, refresh, scope);
  return { result, busy, refresh };
}

/** The same honest personal region appears on Home, Library and Continue. */
export function ContinueSection({
  entries,
  state,
  locale,
  density = 'medium',
  onRetry,
  busy = false,
  destination = false,
  shelfPreview = false,
  newestHref,
  windowActions,
  windowBusy = false,
  onWindowNavigate,
  onNewest,
}: {
  /** Retained for existing component consumers that already have a successful page. */
  entries?: ContinueEntry[];
  state?: ContinueView;
  locale: string;
  density?: CoverDensity;
  onRetry?: () => void;
  busy?: boolean;
  destination?: boolean;
  shelfPreview?: boolean;
  newestHref?: string;
  windowActions?: ContinueWindowAction[];
  windowBusy?: boolean;
  onWindowNavigate?: (action: ContinueWindowAction, restoreHeadingFocus: boolean) => void;
  onNewest?: () => void;
}) {
  const result = state ?? (entries ? { state: 'loaded', entries, next: null } : { state: 'unknown' });
  const region = useRef<HTMLElement>(null);
  const router = useRouter({ warn: false });
  const client = useContext(QueryClientContext);
  const owner = () => {
    const session = client && cachedBrowserSession(client);
    return session?.state === 'signed-in' ? session.subject : undefined;
  };
  useLayoutEffect(() => {
    const rows = region.current;
    if (!rows || !router || !(shelfPreview || destination) || result.state !== 'loaded' || busy) return;
    const viewer = owner();
    if (!viewer) return;
    restoreHistoryReturnFocus(router, 'library-continue', rows, viewer, (key) =>
      Array.from(rows.querySelectorAll<HTMLAnchorElement>('a[data-content-item-link="continue-title"]')).find(
        (link) => link.getAttribute('href') === key,
      ),
    );
  }, [router, client, result, shelfPreview, destination, busy]);
  const retry = useRef<HTMLButtonElement>(null);
  const messageId = useId();
  const localRetry = destination || shelfPreview;
  useLayoutEffect(() => {
    if (localRetry && region.current === document.activeElement && !busy) retry.current?.focus();
  }, [localRetry, busy, result.state]);
  if (result.state === 'signed-out') return null;
  const options = { locale: locale as Locale };
  const title = m.library_progress_index_list_heading({}, options);
  const address =
    result.state === 'unavailable' && (result.reason === 'invalid-address' || result.reason === 'stale-address')
      ? result.reason
      : null;
  const message =
    address === 'invalid-address'
      ? m.library_continue_address_malformed({}, options)
      : address === 'stale-address'
        ? m.library_continue_address_expired({}, options)
        : result.state === 'loaded'
          ? m.library_continue_empty({}, options)
          : result.state === 'preparing'
            ? m.library_continue_preparing({}, options)
            : result.state === 'unknown'
              ? m.library_continue_loading({}, options)
              : result.state === 'closed'
                ? m.platform_closed_message({}, options)
                : result.state === 'denied'
                  ? m.library_continue_denied({}, options)
                  : m.library_continue_unavailable({}, options);
  return (
    <section
      aria-label={title}
      ref={region}
      onClickCapture={(event) => {
        if (!router || !(shelfPreview || destination) || !(event.target instanceof Element)) return;
        const link = event.target.closest<HTMLAnchorElement>('a[data-content-item-link="continue-title"]');
        const key = link?.getAttribute('href');
        const viewer = owner();
        if (
          !link ||
          !viewer ||
          !key?.startsWith(`/${locale}/library/progress`) ||
          link.origin !== link.ownerDocument.location.origin
        )
          return;
        if (!rememberHistoryReturnFocus(router, 'library-continue', event, viewer, { link, key })) return;
        // Keep the opener's history entry alive. The destination still performs its own private read.
        event.preventDefault();
        void router.navigate({ href: key });
      }}
      tabIndex={localRetry ? -1 : undefined}
      data-continue-state={result.state}
      className={cn(
        'min-w-0 max-w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        shelfPreview ? 'space-y-1' : 'space-y-4',
      )}
    >
      {!destination ? (
        <div
          className={cn(
            'flex flex-wrap justify-between gap-x-4 gap-y-2',
            shelfPreview ? 'items-center' : 'items-start',
          )}
        >
          <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
            {shelfPreview ? (
              <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            ) : (
              <SectionHeading>{title}</SectionHeading>
            )}
          </div>
          <a
            href={`/${locale}/library/continue`}
            className={cn(
              buttonVariants({ variant: 'link', size: 'sm' }),
              'h-auto min-h-6 min-w-6 max-w-full whitespace-normal px-0 wrap-anywhere',
              shelfPreview
                ? 'ui-control-sm'
                : 'max-md:m-3 max-md:hitbox-[11px] pointer-coarse:m-3 pointer-coarse:hitbox-[11px]',
            )}
          >
            {m.library_more({}, options)}
          </a>
        </div>
      ) : null}
      {result.state === 'loaded' && result.entries.length > 0 ? (
        <ContinueRow
          entries={result.entries}
          locale={locale}
          density={density}
          heading={false}
          destination={destination}
          shelfPreview={shelfPreview}
        />
      ) : result.state === 'loaded' ? (
        <p role="status" aria-busy={busy} className="text-sm text-muted-foreground">
          {message}
        </p>
      ) : (
        <div
          className={
            shelfPreview
              ? 'flex min-w-0 items-center justify-between gap-3 rounded-lg bg-muted/60 px-3 py-1'
              : destination
                ? 'min-w-0'
                : 'min-w-0 py-4'
          }
          aria-busy={busy || result.state === 'unknown'}
        >
          <p
            id={messageId}
            role={result.state === 'unavailable' ? 'alert' : 'status'}
            className="text-sm leading-relaxed wrap-anywhere text-muted-foreground"
          >
            {message}
          </p>
          {address ? (
            <a
              href={newestHref ?? continueNewestHref(locale)}
              onClick={(event) => {
                if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
                  onNewest?.();
              }}
              className={cn(
                buttonVariants({ variant: 'link', size: 'sm' }),
                'mt-4 h-auto min-h-6 max-w-full whitespace-normal px-0 wrap-anywhere',
              )}
            >
              {m.library_continue_address_newest({}, options)}
            </a>
          ) : null}
          {!address && onRetry && (result.state === 'unavailable' || result.state === 'preparing') ? (
            <Button
              type="button"
              variant={shelfPreview ? 'link' : 'outline'}
              size="sm"
              className={
                shelfPreview
                  ? 'ui-control-sm max-w-[45%] whitespace-normal'
                  : destination
                    ? 'ui-control-sm mt-4 max-w-full whitespace-normal wrap-anywhere'
                    : 'mt-4 h-auto min-h-6 max-w-full text-start whitespace-normal wrap-anywhere max-md:hitbox-[11px] pointer-coarse:hitbox-[11px]'
              }
              disabled={busy}
              ref={retry}
              aria-describedby={messageId}
              onClick={(event) => {
                if (localRetry && event.detail === 0) region.current?.focus();
                onRetry();
              }}
            >
              {m.library_follow_retry({}, options)}
            </Button>
          ) : null}
        </div>
      )}
      {destination && result.state === 'loaded' ? (
        <WindowNavigation
          actions={
            windowActions ??
            (result.next
              ? [
                  {
                    direction: 'next',
                    target: result.next,
                    href: `/${locale}/library/continue?cursor=${encodeURIComponent(result.next)}`,
                    label: m.library_next_page({}, options),
                  },
                ]
              : [])
          }
          busy={windowBusy}
          {...(onWindowNavigate ? { onNavigate: onWindowNavigate } : {})}
        />
      ) : null}
    </section>
  );
}

function WindowNavigation({
  actions,
  busy,
  onNavigate,
}: {
  actions: ContinueWindowAction[];
  busy: boolean;
  onNavigate?: (action: ContinueWindowAction, restoreHeadingFocus: boolean) => void;
}) {
  const keyboardIntent = useRef<{
    element: HTMLAnchorElement;
    direction: ContinueWindowDirection;
    target: ContinueCursor;
    href: string;
  } | null>(null);
  const controlSignature = JSON.stringify(
    actions.map(({ direction, target, href, label }) => [direction, target, href, label]),
  );
  useLayoutEffect(() => {
    keyboardIntent.current = null;
  }, [busy, controlSignature]);
  if (actions.length === 0) return null;
  return (
    <div className="space-y-2">
      <nav
        aria-label={m.library_continue()}
        aria-busy={busy || undefined}
        className="flex flex-wrap gap-2 max-md:gap-6 max-md:p-3 pointer-coarse:gap-6 pointer-coarse:p-3"
      >
        {actions.map((action) => (
          <a
            key={`${action.direction}:${action.target ?? 'first'}`}
            href={action.href}
            aria-disabled={busy || undefined}
            onPointerDown={() => {
              keyboardIntent.current = null;
            }}
            onKeyDown={(event) => {
              const admittedEnter =
                event.key === 'Enter' &&
                !event.repeat &&
                !event.defaultPrevented &&
                !busy &&
                !!onNavigate &&
                !event.metaKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.altKey;
              keyboardIntent.current = admittedEnter
                ? {
                    element: event.currentTarget,
                    direction: action.direction,
                    target: action.target,
                    href: action.href,
                  }
                : null;
            }}
            onBlur={(event) => {
              if (keyboardIntent.current?.element === event.currentTarget) keyboardIntent.current = null;
            }}
            onClick={(event) => {
              const intent = keyboardIntent.current;
              keyboardIntent.current = null;
              if (busy) {
                event.preventDefault();
                return;
              }
              if (
                !onNavigate ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              const restoreHeadingFocus =
                event.detail === 0 &&
                intent?.element === event.currentTarget &&
                intent.direction === action.direction &&
                intent.target === action.target &&
                intent.href === action.href &&
                document.activeElement === event.currentTarget;
              event.preventDefault();
              onNavigate(action, restoreHeadingFocus);
            }}
            onAuxClick={(event) => {
              keyboardIntent.current = null;
              if (busy) event.preventDefault();
            }}
            className={cn(
              buttonVariants({ variant: 'outline', size: 'sm' }),
              'h-auto min-h-6 max-w-full whitespace-normal wrap-anywhere aria-disabled:cursor-wait aria-disabled:opacity-60 max-md:hitbox-[11px] pointer-coarse:hitbox-[11px]',
            )}
          >
            {action.label}
          </a>
        ))}
      </nav>
      {busy ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.library_continue_loading()}
        </p>
      ) : null}
    </div>
  );
}
