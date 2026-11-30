import { decimalNumber } from '@rezics/ui/utils';
import { createContext, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ListFilter } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { HomeFeedFilterSummary, type HomeFeedFilterSummary as Selection } from './home-feed-filter-summary';
import type { FeedStream } from './home-feed-read';

export const HomeFilterDialog = createContext<RefObject<HTMLDivElement | null> | undefined>(undefined);

const focusable = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]';
const streamButton =
  'relative whitespace-normal text-muted-foreground aria-pressed:font-semibold aria-pressed:text-foreground aria-pressed:after:absolute aria-pressed:after:inset-x-2 aria-pressed:after:bottom-0 aria-pressed:after:h-0.5 aria-pressed:after:bg-current';
function targets(panel: HTMLElement) {
  return [...panel.querySelectorAll<HTMLElement>(focusable)].filter((node) => !node.closest('[hidden], [inert]'));
}

function visibleFocusTarget(node: HTMLElement | null): node is HTMLElement {
  if (!node?.isConnected || node.matches(':disabled') || node.closest('[hidden], [inert], [aria-hidden="true"]'))
    return false;
  const style = node.ownerDocument.defaultView?.getComputedStyle(node);
  return node.getClientRects().length > 0 && style?.display !== 'none' && style?.visibility !== 'hidden';
}

/** One mounted control tree: changing the surface never remounts or reads a selector. */
export function HomeFeedControls({
  locale,
  stream,
  signedIn,
  busy,
  onSelect,
  open,
  onOpenChange,
  id,
  panelRef,
  selections,
  onClear,
  legacySummary,
  refreshAction,
  children,
}: {
  locale: string;
  stream: FeedStream;
  signedIn: boolean;
  busy: boolean;
  onSelect: ((stream: FeedStream) => void) | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  id: string;
  panelRef: RefObject<HTMLDivElement | null>;
  selections: readonly Selection[];
  onClear?: (() => void) | undefined;
  /** Compatibility for prepared reading/recovery callers; the native adapter uses typed selections. */
  legacySummary?: readonly ReactNode[] | undefined;
  refreshAction?: ReactNode;
  children: ReactNode;
}) {
  const options = { locale: locale as Locale };
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const closeIntent = useRef<'restore' | 'preserve' | null>(null);
  const [phone, setPhone] = useState(false);
  const changeOpen = useCallback(
    (next: boolean, intent: 'restore' | 'preserve' = 'preserve') => {
      closeIntent.current = next ? null : intent;
      onOpenChange(next);
    },
    [onOpenChange],
  );
  useEffect(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const update = () => setPhone(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    const panel = popup.current;
    if (!panel) return;
    if (returnTo.current === null) {
      const document = panel.ownerDocument;
      const active = document.activeElement;
      returnTo.current =
        active instanceof HTMLElement && active !== document.body && active !== document.documentElement
          ? active
          : trigger.current;
    }
    closeIntent.current = null;
    // Focus the existing selector first, including recovery opened from an empty result.
    const fields = panelRef.current;
    const first = fields?.querySelector<HTMLElement>(focusable);
    (first ?? close.current ?? panel).focus({ preventScroll: true });
    const Observer = panel.ownerDocument.defaultView?.MutationObserver;
    if (first || !Observer || !fields?.querySelector('[data-home-filter-loading]')) return;
    // Keep the dialog keyboard-accessible while its controls load. Honor focus moved by the user.
    const observer = new Observer(() => {
      if (fields.querySelector('[data-home-filter-loading]')) return;
      observer.disconnect();
      if (panel.ownerDocument.activeElement === close.current)
        fields.querySelector<HTMLElement>(focusable)?.focus({ preventScroll: true });
    });
    observer.observe(fields, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [open, panelRef]);
  useEffect(() => {
    if (!open || !phone || !popup.current) return;
    const panel = popup.current;
    const document = panel.ownerDocument;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Inert only sibling branches: the sheet remains in the same React tree as its selectors.
    const retired: Array<{ node: HTMLElement; inert: boolean }> = [];
    let branch: HTMLElement = panel;
    while (branch.parentElement) {
      for (const sibling of branch.parentElement.children) {
        if (
          sibling === branch ||
          !(sibling instanceof HTMLElement) ||
          sibling.hasAttribute('data-home-filter-backdrop')
        )
          continue;
        retired.push({ node: sibling, inert: sibling.inert });
        sibling.inert = true;
      }
      branch = branch.parentElement;
      if (branch === document.body) break;
    }
    const contain = (event: FocusEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target)) {
        (targets(panel)[0] ?? panel).focus();
      }
    };
    document.addEventListener('focusin', contain);
    return () => {
      document.removeEventListener('focusin', contain);
      document.body.style.overflow = previousOverflow;
      for (const { node, inert } of retired) node.inert = inert;
    };
  }, [open, phone]);
  useEffect(() => {
    if (!open) return;
    const document = popup.current!.ownerDocument;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) changeOpen(false, 'preserve');
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        if (popup.current?.querySelector('[role="combobox"][aria-expanded="true"]')) return;
        event.preventDefault();
        changeOpen(false, 'restore');
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, changeOpen]);
  useEffect(() => {
    if (!open || !popup.current) return;
    const panel = popup.current;
    const document = panel.ownerDocument;
    return () => {
      if (!panel.isConnected || !panel.hidden) return;
      const intent = closeIntent.current;
      closeIntent.current = null;
      const returnTarget = returnTo.current;
      returnTo.current = null;
      if (intent !== 'restore') return;
      const focusedAtClose = document.activeElement;
      const focusWasInPanel = focusedAtClose instanceof Node && panel.contains(focusedAtClose);
      const focusWasClearedByClose = focusedAtClose === document.body || focusedAtClose === document.documentElement;
      if (!focusWasInPanel && !focusWasClearedByClose) return;
      queueMicrotask(() => {
        if (!panel.isConnected || !panel.hidden || document.activeElement !== focusedAtClose) return;
        const currentTrigger = trigger.current;
        const target = visibleFocusTarget(returnTarget)
          ? returnTarget
          : visibleFocusTarget(currentTrigger)
            ? currentTrigger
            : null;
        target?.focus({ preventScroll: true });
      });
    };
  }, [open]);
  const streamLabel = stream === 'following' ? m.home_feed_following({}, options) : m.nav_home({}, options);
  const context = selections.length ? m.home_filter_context({ stream: streamLabel }, options) : streamLabel;
  return (
    <div ref={wrapper} className="relative min-w-0">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border pb-1">
        {signedIn ? (
          <nav aria-label={m.nav_home({}, options)} className="flex min-w-0 flex-wrap items-center gap-1">
            <Button
              variant="ghost"
              className={streamButton}
              aria-pressed={stream === 'home'}
              disabled={busy}
              onClick={() => onSelect?.('home')}
            >
              {m.nav_home({}, options)}
            </Button>
            <Button
              variant="ghost"
              className={streamButton}
              aria-pressed={stream === 'following'}
              disabled={busy}
              onClick={() => onSelect?.('following')}
            >
              {m.home_feed_following({}, options)}
            </Button>
          </nav>
        ) : (
          <h2 className="text-lg font-semibold">{m.home_feed_discovery({}, options)}</h2>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {refreshAction}
          <a
            href={`/${locale}/boards`}
            className={`${buttonVariants({ variant: 'ghost' })} whitespace-normal text-muted-foreground`}
          >
            {m.board_directory_heading({}, options)}
          </a>
          <Button
            ref={trigger}
            type="button"
            variant="ghost"
            className="whitespace-normal"
            aria-expanded={open}
            aria-controls={id}
            aria-haspopup="dialog"
            onClick={() => changeOpen(!open, 'preserve')}
          >
            <ListFilter aria-hidden="true" />
            {open ? m.search_close_filters({}, options) : m.search_filters({}, options)}
            {selections.length ? (
              <span aria-hidden="true" className="rounded-full bg-muted px-2 tabular-nums">
                {decimalNumber(locale).format(selections.length)}
              </span>
            ) : null}
          </Button>
        </div>
      </div>
      {selections.length || legacySummary?.length ? (
        <div className="space-y-2 pt-3">
          <h2 className="sr-only">{m.refinement_selected({}, options)}</h2>
          {selections.length ? (
            <HomeFeedFilterSummary selections={selections} locale={locale} onClear={onClear} fallback={trigger} />
          ) : null}
          {legacySummary?.length ? (
            <ul
              aria-label={m.refinement_selected({}, options)}
              className="flex flex-wrap gap-2 text-sm text-muted-foreground"
            >
              {legacySummary.map((label, index) => (
                <li key={index}>{label}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {open && phone ? (
        <div
          data-home-filter-backdrop
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/40"
          onClick={() => changeOpen(false, 'preserve')}
        />
      ) : null}
      <div
        ref={popup}
        id={id}
        hidden={!open}
        role="dialog"
        aria-modal={phone || undefined}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-help`}
        tabIndex={-1}
        data-home-filter-surface={phone ? 'sheet' : 'panel'}
        className={
          open
            ? 'fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] min-w-0 flex-col rounded-t-lg border border-border bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none [overflow-wrap:anywhere] sm:absolute sm:inset-s-auto sm:inset-e-0 sm:top-full sm:bottom-auto sm:mt-2 sm:max-h-[min(80dvh,48rem)] sm:w-full sm:max-w-xl sm:rounded-lg'
            : 'hidden'
        }
        onKeyDown={(event) => {
          if (!phone || event.key !== 'Tab' || !popup.current) return;
          const buttons = targets(popup.current);
          const first = buttons[0];
          const last = buttons.at(-1);
          const active = popup.current.ownerDocument.activeElement;
          if (!first) {
            event.preventDefault();
            popup.current.focus();
          } else if (event.shiftKey && (active === first || active === popup.current)) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <div className="shrink-0 space-y-2 border-b border-border p-4">
          <div className="flex items-start justify-between gap-3">
            <h2 id={`${id}-title`} className="pt-2 text-base font-semibold">
              {m.home_filter_title({}, options)}
            </h2>
            <Button
              ref={close}
              type="button"
              variant="ghost"
              className="whitespace-normal"
              onClick={() => changeOpen(false, 'restore')}
            >
              {m.search_close_filters({}, options)}
            </Button>
          </div>
          <p id={`${id}-help`} className="text-sm text-muted-foreground">
            {m.home_filter_help({}, options)}
          </p>
        </div>
        <div ref={panelRef} className="min-h-0 space-y-5 overflow-y-auto overscroll-contain p-4">
          <HomeFilterDialog.Provider value={popup}>{children}</HomeFilterDialog.Provider>
        </div>
        <footer className="max-h-[35dvh] shrink-0 space-y-2 overflow-y-auto border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <p className="text-sm text-muted-foreground">{context}</p>
          {selections.length ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">{m.refinement_selected({}, options)}</h3>
              <HomeFeedFilterSummary selections={selections} locale={locale} onClear={onClear} fallback={close} />
            </div>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
