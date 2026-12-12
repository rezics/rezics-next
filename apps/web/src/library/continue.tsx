import { ResultEmptyState } from '../search/result-empty-state';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useOperation } from '../kernel/exposure';
import { sharedRatio } from '@rezics/ui/cover';
import { CoverCard, CoverRow, type CoverDensity } from '@rezics/ui/cover-card';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject } from '../media/summary';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { subjectHref } from '../subject/subject-href';
import { progressView } from './progress-label';
import { pageText } from '../features/pages/shared';
import { SectionHeading } from './section-heading';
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
 * What the visitor is in the middle of. Each card is a cover card: one link to carry on, on its title and stretched
 * over the whole card, named for what it does to that title, and a menu that opens the subject's page. The card
 * holds the cover, the title and one progress row. It uses the same scrollable cover row and card size at every
 * viewport, so it stays aligned with the catalogue rows.
 */
export function ContinueRow({
  entries,
  locale,
  density = 'medium',
  heading = true,
}: {
  entries: ContinueEntry[];
  locale: string;
  density?: CoverDensity;
  heading?: boolean;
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
    const progress = progressView(entry.progress, locale);
    const progressLabel = progress?.text ?? entry.stateLabel;
    const localizedTitle = pageText(entry.language ? { [entry.language]: entry.label } : entry.label, locale);
    const title = localizedTitle.text || m.subject_value_unlabelled();
    const href = entry.progress
      ? `/${locale}/library/progress/${encodeURIComponent(entry.progress.sessionId)}`
      : `/${locale}/library/progress?subjectId=${encodeURIComponent(entry.subjectId)}`;
    return (
      <CoverCard
        key={entry.subjectId}
        density={density}
        {...(admitted ? { href } : {})}
        cover={{ subject, cover: coverOf(entry.summary), src: coverSrc }}
        title={title}
        {...(localizedTitle.lang ? { titleLang: localizedTitle.lang } : {})}
        linkLabel={m.home_continue_label({ title }, options)}
        {...(progressLabel
          ? {
              progress: {
                value: progress?.percent == null ? null : progress.percent / 100,
                label: progressLabel,
              },
            }
          : {})}
        menuLabel={m.home_continue_actions({ title }, options)}
        menuEntries={[
          {
            type: 'link',
            label: m.home_continue_open_subject({}, options),
            href: subjectHref({ id: entry.subjectId, label: title }, locale).href,
          },
        ]}
      />
    );
  });
  useEffect(() => {
    const row = rowHost.current?.querySelector<HTMLElement>('[data-slot="cover-row"]');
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
      const titles = Array.from(row.querySelectorAll<HTMLAnchorElement>('a[data-slot="cover-card-title"]'));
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
  }, [entries.length]);
  return (
    <>
      {heading ? <SectionHeading>{m.home_continue_heading()}</SectionHeading> : null}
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
        <CoverRow ratio={ratio} label={m.home_continue_heading()} density={density}>
          {cards}
        </CoverRow>
        <div className="flex flex-wrap justify-end gap-2 max-md:pointer-fine:gap-6 max-md:pointer-fine:p-3">
          <Button
            type="button"
            variant="secondary"
            size="icon-xs"
            aria-label={m.home_continue_previous()}
            aria-hidden={!canScrollBack}
            data-available={canScrollBack}
            tabIndex={canScrollBack ? 0 : -1}
            disabled={!canScrollBack}
            onClick={() =>
              rowHost.current?.querySelector('[data-slot="cover-row"]')?.scrollBy({ left: -240, behavior: 'smooth' })
            }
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
            onClick={() =>
              rowHost.current?.querySelector('[data-slot="cover-row"]')?.scrollBy({ left: 240, behavior: 'smooth' })
            }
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
  read: () => Promise<ContinueResult>,
  scope: unknown,
) {
  const lifetime = useMemo(() => ({ active: false, latestRequest: 0 }), [initial, scope]);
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
      result = await read();
    } catch {
      result = { state: 'unavailable' };
    }
    if (lifetime.active && lifetime.latestRequest === request) {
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
  newestHref?: string;
  windowActions?: ContinueWindowAction[];
  windowBusy?: boolean;
  onWindowNavigate?: (action: ContinueWindowAction, restoreHeadingFocus: boolean) => void;
  onNewest?: () => void;
}) {
  const result = state ?? (entries ? { state: 'loaded', entries, next: null } : { state: 'unknown' });
  if (result.state === 'signed-out') return null;
  const options = { locale: locale as Locale };
  const title = m.home_continue_heading({}, options);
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
    <section aria-label={title} data-continue-state={result.state} className="min-w-0 max-w-full space-y-4">
      {!destination ? (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
            <SectionHeading>{title}</SectionHeading>
          </div>
          <a
            href={`/${locale}/library/continue`}
            className={cn(
              buttonVariants({ variant: 'link', size: 'sm' }),
              'h-auto min-h-6 min-w-6 max-w-full whitespace-normal px-0 wrap-anywhere max-md:m-3 max-md:hitbox-[11px] pointer-coarse:m-3 pointer-coarse:hitbox-[11px]',
            )}
          >
            {m.library_more({}, options)}
          </a>
        </div>
      ) : null}
      {result.state === 'loaded' && result.entries.length > 0 ? (
        <ContinueRow entries={result.entries} locale={locale} density={density} heading={false} />
      ) : result.state === 'loaded' ? (
        <div aria-busy={busy}>
          <ResultEmptyState locale={locale} headingLevel={destination ? 2 : 3} title={message} />
        </div>
      ) : (
        <div className="min-w-0 py-4" aria-busy={busy || result.state === 'unknown'}>
          <p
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
              variant="outline"
              size="sm"
              className="mt-4 h-auto min-h-6 max-w-full text-start whitespace-normal wrap-anywhere max-md:hitbox-[11px] pointer-coarse:hitbox-[11px]"
              disabled={busy}
              onClick={onRetry}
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
