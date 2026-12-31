import { ListToolbar } from '@rezics/ui/toolbar';
import {
  createContext,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, List, ListPlus, X } from 'lucide-react';
import { FilterButton } from '@rezics/ui/filter-panel';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@rezics/ui/shadcn/tabs';
import { SortMenu } from '@rezics/ui/sort-selector';
import { cn } from '@rezics/ui/utils';
import type { feedSort } from './page-sort';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { HomeFeedFilterSummary, type HomeFeedFilterSummary as Selection } from './home-feed-filter-summary';
import type { FeedStream } from '../pages/home-feed-read';
import { FeedNavigation, FeedPicker, useFeedTabs, type SelectHomeFeed } from '../../feeds/navigation';

export type FeedPanel = 'filters' | 'sort' | 'feeds';
type FeedSort = ReturnType<typeof feedSort>;

export const HomeFilterDialogContext = createContext<RefObject<HTMLDivElement | null> | undefined>(undefined);

const focusable =
  'button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), summary, a[href], [tabindex="0"]';
function targets(panel: HTMLElement) {
  return [...panel.querySelectorAll<HTMLElement>(focusable)].filter(
    (node) => node.tabIndex >= 0 && !node.closest('[hidden], [inert]'),
  );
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
  tabId = stream ?? 'home',
  signedIn,
  busy = false,
  refreshable,
  pendingStream,
  onSelect,
  sort,
  hasFilters,
  panel,
  onPanelChange,
  id,
  panelRef,
  selections,
  onClear,
  children,
}: {
  locale: string;
  stream?: FeedStream;
  tabId?: string;
  signedIn: boolean;
  busy?: boolean;
  refreshable?: boolean | undefined;
  pendingStream?: FeedStream | undefined;
  onSelect?: SelectHomeFeed | undefined;
  sort?: FeedSort | undefined;
  hasFilters: boolean;
  panel: FeedPanel | undefined;
  onPanelChange: (panel: FeedPanel | undefined) => void;
  id: string;
  panelRef: RefObject<HTMLDivElement | null>;
  selections: readonly Selection[];
  onClear?: (() => void) | undefined;
  children?: ReactNode;
}) {
  const options = { locale: locale as Locale };
  const trigger = useRef<HTMLButtonElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const closeIntent = useRef<'restore' | 'preserve' | null>(null);
  const [phone, setPhone] = useState<boolean>();
  const model = useFeedTabs({ locale, active: tabId, onSelect, busy, pendingStream });
  const navigation = signedIn && (!!onSelect || !stream);
  const canAdd = navigation && model.canChoose;
  const combined = phone && !!sort && (canAdd || hasFilters);
  const panels: FeedPanel[] = [];
  if (hasFilters) panels.push('filters');
  if (combined) panels.push('sort');
  if (canAdd) panels.push('feeds');
  const open = !!panel && panels.includes(panel);
  const active = open ? panel : panels[0];
  const multiple = !!phone && panels.length > 1;
  const labels = {
    filters: m.home_filter_title({}, options),
    sort: m.feeds_sort({}, options),
    feeds: (model.editable ? m.feeds_tabs_add : m.feeds_tabs_all)({}, options),
  };
  const title = multiple ? m.feeds_options({}, options) : active ? labels[active] : labels.filters;
  const singlePanel = multiple ? {} : { role: 'group', 'aria-label': title, tabIndex: -1 };
  const closePanel = useCallback(
    (restore = true) => {
      closeIntent.current = restore ? 'restore' : 'preserve';
      onPanelChange(undefined);
    },
    [onPanelChange],
  );
  function togglePanel(next: FeedPanel | undefined, opener: HTMLButtonElement) {
    if (open && (phone || panel === next)) return closePanel(false);
    returnTo.current = opener;
    onPanelChange(next);
  }
  useLayoutEffect(() => {
    if (panel && !open) closePanel();
  }, [panel, open, closePanel]);
  useLayoutEffect(() => {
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
    if (panel.contains(panel.ownerDocument.activeElement)) return;
    const first = targets(panel).find((target) => target !== close.current);
    (first ?? close.current ?? panel).focus({ preventScroll: true });
  }, [open, active, phone]);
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
          sibling.inert ||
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
      const target = event.target;
      if (
        target instanceof Node &&
        !popup.current?.contains(target) &&
        !trigger.current?.contains(target) &&
        !add.current?.contains(target)
      )
        closePanel();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        if (popup.current?.querySelector('[role="combobox"][aria-expanded="true"]')) return;
        event.preventDefault();
        closePanel();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, closePanel]);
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
        const currentTrigger = trigger.current ?? add.current;
        const target = visibleFocusTarget(returnTarget)
          ? returnTarget
          : visibleFocusTarget(currentTrigger)
            ? currentTrigger
            : null;
        target?.focus({ preventScroll: true });
      });
    };
  }, [open]);
  const failures = selections.filter((selection) => selection.state);
  const streamLabel = stream === 'following' ? m.home_feed_following({}, options) : m.nav_home({}, options);
  const picker = canAdd && !multiple && (
    <Button
      ref={add}
      type="button"
      variant="ghost"
      size="icon"
      className={cn('shrink-0 text-muted-foreground', phone ? 'size-11' : 'hidden sm:inline-flex')}
      data-feed-picker
      aria-label={labels.feeds}
      title={labels.feeds}
      aria-haspopup="dialog"
      aria-expanded={panel === 'feeds'}
      aria-controls={id}
      onClick={(event) => togglePanel('feeds', event.currentTarget)}
    >
      {model.editable ? <ListPlus aria-hidden /> : <List aria-hidden />}
    </Button>
  );
  return (
    <>
      <div data-feed-bar className="relative min-w-0">
        <ListToolbar
          label={streamLabel}
          className="min-h-11 flex-nowrap border-b border-border"
          scopeClassName="min-w-0 flex-1 flex-nowrap"
          scope={
            navigation ? (
              <>
                <FeedNavigation model={model} ready={phone !== undefined} refreshable={refreshable} />
                {!phone && picker}
              </>
            ) : (
              <h2 className="truncate text-base font-semibold">
                {signedIn ? streamLabel : m.home_feed_discovery({}, options)}
              </h2>
            )
          }
          sort={
            sort &&
            !combined && (
              <SortMenu
                {...sort}
                className={cn('shrink-0 text-muted-foreground', phone === undefined && 'hidden sm:inline-flex')}
              />
            )
          }
          actions={phone && picker}
          filters={
            (hasFilters || multiple) && (
              <FilterButton
                ref={trigger}
                label={multiple ? title : m.search_filters({}, options)}
                count={selections.length ? new Intl.NumberFormat(locale).format(selections.length) : undefined}
                className="size-11 shrink-0 text-muted-foreground"
                data-feed-picker={multiple && canAdd ? '' : undefined}
                aria-expanded={open && (phone || panel === 'filters')}
                aria-controls={id}
                aria-haspopup="dialog"
                onClick={(event) => togglePanel(panels[0], event.currentTarget)}
              />
            )
          }
        />
        {open && phone ? (
          <div
            data-home-filter-backdrop
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-black/40"
            onClick={() => closePanel()}
          />
        ) : null}
        <div
          ref={popup}
          id={id}
          hidden={!open}
          role="dialog"
          aria-modal={phone || undefined}
          aria-label={title}
          aria-description={panel === 'filters' ? m.home_filter_help({}, options) : undefined}
          tabIndex={-1}
          data-home-filter-surface={phone ? 'sheet' : 'panel'}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] min-w-0 flex-col rounded-t-2xl border border-border bg-popover pb-[env(safe-area-inset-bottom)] text-popover-foreground shadow-lg outline-none wrap-anywhere sm:absolute sm:top-full sm:bottom-auto sm:mt-1 sm:max-h-[min(74dvh,42rem)] sm:w-full sm:max-w-md sm:rounded-xl sm:pb-0',
            panel === 'feeds' ? 'sm:inset-e-auto' : 'sm:inset-s-auto',
            multiple && 'max-sm:h-[min(86dvh,24.5rem)]',
            panel === 'feeds' && 'max-sm:has-[[data-feed-tab-editor]]:h-[min(86dvh,40rem)]',
            !open && 'hidden',
          )}
          onKeyDown={(event) => {
            if (event.key !== 'Tab' || !popup.current || event.defaultPrevented) return;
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
          <Tabs
            value={active ?? 'filters'}
            onValueChange={(value) => onPanelChange(value as FeedPanel)}
            className="min-h-0 grow gap-0"
          >
            <div className="flex min-h-12 shrink-0 items-center justify-between gap-1 border-b ps-4 pe-1">
              {multiple ? (
                <TabsList
                  variant="line"
                  aria-label={title}
                  className="min-w-0 justify-start gap-2 overflow-x-auto overscroll-x-contain p-0 [scrollbar-width:none] max-[360px]:gap-1 group-data-horizontal/tabs:h-12"
                >
                  {panels.map((key) => (
                    <TabsTrigger
                      key={key}
                      value={key}
                      className="min-w-11 flex-none px-1 text-sm whitespace-nowrap focus-visible:ring-inset max-[360px]:text-[0.8125rem] group-data-horizontal/tabs:after:bottom-0 data-active:font-semibold"
                    >
                      {labels[key]}
                    </TabsTrigger>
                  ))}
                </TabsList>
              ) : (
                <h2 className="text-base font-semibold">{title}</h2>
              )}
              <Button
                ref={close}
                type="button"
                size="icon"
                variant="ghost"
                aria-label={m.feeds_options_close({}, options)}
                className="size-11 shrink-0 text-muted-foreground"
                onClick={() => closePanel()}
              >
                <X aria-hidden />
              </Button>
            </div>
            {hasFilters && (
              <TabsContent
                value="filters"
                {...singlePanel}
                keepMounted
                className="flex min-h-0 flex-col [&[hidden]]:hidden"
              >
                <div
                  ref={panelRef}
                  className="min-h-0 grow divide-y divide-border/60 overflow-y-auto overscroll-contain px-4 [&>section]:py-3"
                >
                  <HomeFilterDialogContext.Provider value={popup}>{children}</HomeFilterDialogContext.Provider>
                  {open && selections.length > 0 && (
                    <div className="py-3">
                      <HomeFeedFilterSummary selections={selections} locale={locale} fallback={close} editing />
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-4 py-3">
                  {onClear && selections.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="ui-control me-auto"
                      onClick={() => {
                        close.current?.focus();
                        onClear();
                      }}
                    >
                      {m.refinement_clear({}, options)}
                    </Button>
                  )}
                  <Button type="button" className="ui-control" onClick={() => closePanel()}>
                    {m.feeds_view_results({}, options)}
                  </Button>
                </div>
              </TabsContent>
            )}
            {combined && sort && (
              <TabsContent value="sort" className="min-h-0 overflow-y-auto overscroll-contain p-3">
                {sort.options.map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    variant="ghost"
                    aria-pressed={sort.value === option.value}
                    className="h-14 w-full justify-between rounded-lg px-3 text-base aria-pressed:bg-muted"
                    onClick={() => {
                      if (option.value !== sort.value) sort.onValueChange(option.value);
                      closePanel();
                    }}
                  >
                    {option.label}
                    {sort.value === option.value && <Check aria-hidden />}
                  </Button>
                ))}
              </TabsContent>
            )}
            {canAdd && open && (
              <TabsContent
                value="feeds"
                {...singlePanel}
                keepMounted
                className="flex min-h-0 flex-col [&[hidden]]:hidden"
              >
                <FeedPicker model={model} visible={panel === 'feeds'} close={closePanel} />
              </TabsContent>
            )}
          </Tabs>
        </div>
      </div>
      {!open && failures.length > 0 && (
        <div className="pt-3">
          <HomeFeedFilterSummary selections={failures} locale={locale} fallback={trigger} />
        </div>
      )}
    </>
  );
}

/** Saved feeds share Home navigation, with only the actions their reader supports. */
export function SavedFeedControls({ id, locale, sort }: { id: string; locale: string; sort?: FeedSort | undefined }) {
  const [panel, setPanel] = useState<FeedPanel>();
  const panelRef = useRef<HTMLDivElement>(null);
  const dialogId = useId();
  return (
    <HomeFeedControls
      signedIn
      locale={locale}
      tabId={id}
      sort={sort}
      hasFilters={false}
      panel={panel}
      onPanelChange={setPanel}
      id={dialogId}
      panelRef={panelRef}
      selections={[]}
    />
  );
}
