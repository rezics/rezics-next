import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowDownIcon, ArrowUpIcon, ChevronsDownIcon, CircleCheckIcon } from 'lucide-react';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { replaceReadingFragment } from '../shell/reading-history';
import { acceptedAnswerLabel } from './accepted-answer-card';
import { ConversationFind, type ConversationFindPage } from './conversation-find';
import { ConversationInspection } from './conversation-presentation';
import { threadLocation, threadPostsHeadingId } from './thread-href';
import {
  conversationBranchRoots,
  conversationDepth,
  conversationRowHidden,
  type ConversationPageModel,
  type ConversationRow,
} from './conversation-page-model';

const controlClass =
  'h-auto min-h-11 sm:min-h-8 max-w-full shrink text-left leading-snug whitespace-normal [overflow-wrap:anywhere]';

type ParentNavigation = {
  exactHref: (parentId: string) => string;
  follow: (event: MouseEvent<HTMLAnchorElement>, parentId: string) => void;
};
const ParentNavigationContext = createContext<ParentNavigation | undefined>(undefined);
/** A parent that is absent from the supplied page still has an exact native locator destination. */
export function useReplyParentNavigation() {
  return useContext(ParentNavigationContext);
}

/** A null page position returns to the finder above the list. */
type ReturnPoint = { index: number | null; element: HTMLElement | null };
type BranchVisit = {
  scope: object;
  generation: number;
  collapsed: ReadonlySet<number>;
  returns: readonly ReturnPoint[];
  focus: ReturnPoint | null;
};
const initialVisit = (scope: object, generation = 0): BranchVisit => ({
  scope,
  generation,
  collapsed: new Set(),
  returns: [],
  focus: null,
});

/** Return the actual post item, rather than its presentation wrapper. IDs are compared as data. */
export function conversationPostElement(list: HTMLOListElement | null, anchorId: string): HTMLElement | null {
  if (!list) return null;
  const constructor = list.ownerDocument.defaultView?.HTMLElement;
  if (!constructor) return null;
  const root = list.getRootNode();
  if (root.nodeType === 9 || root.nodeType === 11) {
    // Document and fragment ID lookup avoid materializing every ID in the thread.
    const indexed = (root as Document | DocumentFragment).getElementById(anchorId);
    if (!indexed) return null;
    if (indexed !== list && indexed instanceof constructor && list.contains(indexed)) return indexed;
  }
  // Duplicate IDs may point outside the admitted list. Detached trees also lack an ID index.
  for (const item of list.querySelectorAll('[id]'))
    if (item.id === anchorId && item instanceof constructor) return item as HTMLElement;
  return null;
}

/**
 * Keeps every passed Post mounted and in producer order. The nested, presentational list admits
 * the Post's existing li root without cloning or changing its actions, document or editor.
 * Only the outer reading wrapper is hidden; collapse never owns a draft or a command.
 */
export function ConversationBranches({
  model,
  findPage,
  findKey,
  onOpenParent,
  publicParentSource,
  thread,
  scope,
  current,
  isCurrent,
  hash,
  listRef,
  renderPost,
  placeReturn,
  openingPostId,
  afterOpening,
  acceptedPostId,
  pollReturn,
  subjectReturn,
}: {
  model: ConversationPageModel;
  findPage?: ConversationFindPage | undefined;
  findKey?: string | undefined;
  onOpenParent?: ((href: string) => void) | undefined;
  publicParentSource?: string | undefined;
  thread: { id: string; title: string | null };
  scope: object;
  current: boolean;
  isCurrent: () => boolean;
  hash: string;
  listRef: RefObject<HTMLOListElement | null>;
  renderPost: (row: ConversationRow) => ReactNode;
  placeReturn?: string | undefined;
  openingPostId?: string | undefined;
  afterOpening?: ReactNode;
  acceptedPostId?: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
}) {
  const returnNavigation = useRef<HTMLElement>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const [stored, setVisit] = useState(() => initialVisit(scope));
  // Only the finder is keyed by visit. Keying the region would discard mounted post editors.
  const visit = stored.scope === scope ? stored : initialVisit(scope, stored.generation + 1);
  if (stored.scope !== scope) setVisit(visit);
  const live = useRef({ scope, current, isCurrent });
  live.current = { scope, current, isCurrent };
  const ownsVisit = () => live.current.scope === scope && live.current.current && live.current.isCurrent();
  const exactHref = (parentId: string) =>
    threadLocation(getLocale(), thread, undefined, parentId, undefined, placeReturn, pollReturn, subjectReturn);
  const navigation: ParentNavigation = {
    exactHref,
    follow(event, parentId) {
      // Private measurement. The old document can disappear before diagnostics samples it.
      window.dispatchEvent(new Event(!onOpenParent ? 'f2-parent-fallback' :
        publicParentSource ? 'f2-parent-public' :  'f2-parent-account'));
      if (
        !onOpenParent ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.currentTarget.target ||
        event.currentTarget.hasAttribute('download')
      )
        return;
      if (publicParentSource !== undefined) {
        // Only the exact reply that survived the public locator can supply this relationship.
        // Other links on the page retain native behavior while the member read is pending.
        const row = model.byId.get(publicParentSource);
        if (!row?.readable || row.stop !== 'missing' || row.parentId !== parentId || model.byId.has(parentId))
          return;
        const source = conversationPostElement(listRef.current, row.anchorId);
        const here = source?.ownerDocument.defaultView?.location;
        if (
          !source?.contains(event.currentTarget) ||
          !here ||
          here.hash !== `#${row.anchorId}` ||
          new URLSearchParams(here.search).get('post') !== row.id
        )
          return;
      }
      event.preventDefault();
      if (!ownsVisit()) return;
      const href = exactHref(parentId);
      if (event.currentTarget.getAttribute('href') !== href) return;
      // Keep the exact locator and go through the normal router departure decision and page loader.
      onOpenParent(href);
      window.dispatchEvent(new Event('f2-parent-dispatch'));
    },
  };
  const reveal = (collapsed: ReadonlySet<number>, row: ConversationRow) => {
    const next = new Set(collapsed);
    for (const ancestor of row.ancestors) next.delete(ancestor);
    return next;
  };
  const setFragment = (row: ConversationRow | null) => {
    const view = listRef.current?.ownerDocument.defaultView;
    // replaceState preserves the current opaque cursor and route. Following a page relation
    // does not start a router page read or create an authoring-departure transition.
    if (view) replaceReadingFragment(view, `#${row?.anchorId ?? threadPostsHeadingId}`);
  };
  useLayoutEffect(() => {
    if (!ownsVisit() || !visit.focus) return;
    const origin = visit.focus.element;
    if (visit.focus.index === null) {
      const control = origin?.isConnected ? origin : findInput.current;
      const disclosure = control?.closest('details');
      if (disclosure) disclosure.open = true;
      control?.scrollIntoView?.({ block: 'center' });
      control?.focus({ preventScroll: true });
      return;
    }
    const row = model.rows[visit.focus.index];
    if (!row) return;
    const target = conversationPostElement(listRef.current, row.anchorId);
    if (!target) return;
    const wrapper = target.closest<HTMLElement>('[data-conversation-row]');
    // On a long opening the originating answer link may be several screens below the post's start.
    if (origin?.isConnected && wrapper?.contains(origin)) {
      origin.scrollIntoView?.({ block: 'center' });
      origin.focus({ preventScroll: true });
    } else {
      // Include the relationship controls and answer marker. A localized return bar may wrap on phones.
      const destination = wrapper ?? target;
      destination.style.setProperty('--conversation-return-height', `${returnNavigation.current?.offsetHeight ?? 0}px`);
      destination.scrollIntoView?.({ block: 'start' });
      target.focus({ preventScroll: true });
    }
  }, [visit.focus, scope]);
  // External fragment navigation also opens a collapsed destination, without creating a
  // fabricated return point. The list's regular deep-link focus runs after this disclosure.
  useLayoutEffect(() => {
    if (!ownsVisit()) return;
    const fragment = hash.replace(/^#/, '');
    const row = model.rows.find((item) => item.anchorId === fragment);
    if (!row || !conversationRowHidden(row, visit.collapsed)) return;
    setVisit((previous) =>
      previous.scope === scope
        ? { ...previous, collapsed: reveal(previous.collapsed, row), focus: { index: row.index, element: null } }
        : previous,
    );
  }, [hash, scope, model]);

  function follow(event: MouseEvent, origin?: ConversationRow | 'matches') {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (!ownsVisit()) return;
    const constructor = event.currentTarget.ownerDocument.defaultView?.Element;
    if (!constructor || !(event.target instanceof constructor)) return;
    const link = event.target.closest('a');
    const href = link?.getAttribute('href');
    if (!link || !href?.startsWith('#post-')) return;
    let id: string;
    try {
      id = decodeURIComponent(href.slice('#post-'.length));
    } catch {
      return;
    }
    const destination = model.byId.get(id);
    if (!destination || (origin === 'matches' ? !destination.readable : destination.index === origin?.index)) return;
    event.preventDefault();
    setVisit((previous) => {
      if (previous.scope !== scope || !ownsVisit()) return previous;
      return {
        ...previous,
        collapsed: reveal(previous.collapsed, destination),
        returns:
          origin === 'matches'
            ? [{ index: null, element: link }]
            : origin
              ? [...previous.returns.slice(-(conversationDepth - 1)), { index: origin.index, element: link }]
              : [],
        focus: { index: destination.index, element: null },
      };
    });
    setFragment(destination);
  }

  function returnToOrigin() {
    if (!ownsVisit()) return;
    const point = visit.returns.at(-1);
    if (!point) return;
    const row = point.index === null ? null : model.rows[point.index];
    if (row === undefined) return;
    setVisit((previous) => ({
      ...previous,
      collapsed: row ? reveal(previous.collapsed, row) : previous.collapsed,
      returns: previous.returns.slice(0, -1),
      focus: point,
    }));
    setFragment(row);
  }

  function toggle(row: ConversationRow, button: HTMLButtonElement, expanded?: boolean) {
    if (!ownsVisit()) return;
    button.focus({ preventScroll: true });
    setVisit((previous) => {
      if (previous.scope !== scope) return previous;
      const collapsed = new Set(previous.collapsed);
      const open = expanded ?? collapsed.has(row.index);
      if (open) collapsed.delete(row.index);
      else collapsed.add(row.index);
      return { ...previous, collapsed, focus: null };
    });
  }

  function setPageBranches(collapsed: ReadonlySet<number>, button: HTMLButtonElement) {
    if (!ownsVisit()) return;
    button.focus({ preventScroll: true });
    setVisit((previous) => (previous.scope === scope ? { ...previous, collapsed, focus: null } : previous));
  }

  const returnPoint = visit.returns.at(-1);
  const openingRow = openingPostId ? model.byId.get(openingPostId) : undefined;
  const readableReplies = current ? model.rows.filter((row) => row.readable && row !== openingRow) : [];
  const roots = current ? conversationBranchRoots(model, openingRow) : null;
  const folded =
    roots !== null && roots.size === visit.collapsed.size && [...roots].every((index) => visit.collapsed.has(index));
  const first = readableReplies[0];
  const last = readableReplies.at(-1);
  const jumpClass =
    'inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11';
  return (
    <ParentNavigationContext.Provider value={navigation}>
      <div data-slot="conversation-branches" className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 border-b pb-1">
          {first ? (
            <nav
              aria-label={m.thread_posts_heading()}
              data-slot="conversation-jumps"
              className={cn(
                'flex min-w-0 items-center gap-x-2 text-balance sm:flex-wrap sm:gap-x-4',
                last !== first && 'max-sm:grid max-sm:grid-cols-2',
              )}
            >
              <a href={`#${first.anchorId}`} onClick={(event) => follow(event)} className={jumpClass}>
                <ArrowDownIcon aria-hidden="true" className="size-4 shrink-0" />
                {m.rw_discussion_first_reply()}
              </a>
              {last && last !== first ? (
                <a href={`#${last.anchorId}`} onClick={(event) => follow(event)} className={jumpClass}>
                  <ChevronsDownIcon aria-hidden="true" className="size-4 shrink-0" />
                  {m.rw_discussion_last_reply()}
                </a>
              ) : null}
            </nav>
          ) : null}
          {roots && roots.size > 0 ? (
            <div className="flex min-w-0 flex-wrap gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={controlClass}
                aria-controls={`thread-${thread.id}`}
                disabled={folded}
                focusableWhenDisabled
                onClick={(event) => setPageBranches(roots, event.currentTarget)}
              >
                {m.thread_branch_collapse_all()}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={controlClass}
                aria-controls={`thread-${thread.id}`}
                disabled={visit.collapsed.size === 0}
                focusableWhenDisabled
                onClick={(event) => setPageBranches(new Set(), event.currentTarget)}
              >
                {m.thread_branch_expand_all()}
              </Button>
            </div>
          ) : null}
          {first && findPage ? (
            <ConversationFind
              key={findKey ?? visit.generation}
              model={model}
              page={findPage}
              inputRef={findInput}
              onJump={(event) => follow(event, 'matches')}
            />
          ) : null}
          <ConversationInspection label={m.conversation_scope()} className="max-w-full open:basis-full">
            <p className="text-xs leading-relaxed text-muted-foreground">{m.thread_branch_scope()}</p>
          </ConversationInspection>
        </div>
        {current && returnPoint ? (
          <nav
            ref={returnNavigation}
            data-slot="conversation-return-navigation"
            aria-label={returnPoint.index === null ? m.thread_find_return() : m.thread_branch_return_navigation()}
            className="sticky top-[var(--shell-header-height,4rem)] z-10 flex min-w-0 flex-wrap items-center gap-1 border-b bg-background py-1"
          >
            <Button type="button" variant="outline" className={controlClass} onClick={returnToOrigin}>
              {returnPoint.index === null
                ? m.thread_find_return()
                : m.thread_branch_return({ position: returnPoint.index + 1 })}
            </Button>
          </nav>
        ) : null}
        <ol
          id={`thread-${thread.id}`}
          ref={listRef}
          aria-hidden={!current}
          inert={!current}
          className={cn(
            'scroll-mt-24 [&>li:not([hidden])~li:not([hidden])]:border-t [&>li]:border-border',
            !current && 'invisible',
          )}
        >
          {model.rows.map((row) => {
            const collapsed = visit.collapsed.has(row.index);
            const opening = row === openingRow;
            const regionId = `branch-content-${thread.id}-${row.index}`;
            return (
              <li
                key={row.key}
                id={`branch-row-${thread.id}-${row.index}`}
                data-conversation-row={row.index}
                data-relationship-stop={row.stop}
                data-conversation-part={opening ? 'opening' : 'reply'}
                data-slot={opening ? 'conversation-opening' : 'conversation-reply'}
                hidden={conversationRowHidden(row, visit.collapsed)}
                onClickCapture={(event) => follow(event, row)}
                className={cn(
                  'min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+var(--conversation-return-height,0px))] pt-2',
                  opening && 'pb-2',
                  row.ancestors.length > 0 && 'border-s-2 ps-2 sm:ps-3',
                )}
                style={{ marginInlineStart: `min(${Math.min(Math.max(row.ancestors.length - 1, 0), 3)}rem, 5vw)` }}
              >
                <div
                  data-slot="conversation-row-controls"
                  className="flex min-w-0 flex-wrap items-center gap-x-2 px-1 text-xs text-muted-foreground [overflow-wrap:anywhere] sm:px-2"
                >
                  {opening ? (
                    <span
                      data-slot="conversation-opening-label"
                      className="inline-flex min-h-6 items-center font-semibold text-foreground"
                    >
                      {m.conversation_opening()}
                    </span>
                  ) : null}
                  {current && row.readable && row.id === acceptedPostId ? (
                    <span
                      data-slot="accepted-reply"
                      className="inline-flex items-center gap-1 font-semibold text-primary"
                    >
                      <CircleCheckIcon aria-hidden="true" className="size-4" />
                      {acceptedAnswerLabel(getLocale())}
                    </span>
                  ) : null}
                  <a
                    href={`#${row.anchorId}`}
                    aria-label={m.thread_branch_position({ position: row.index + 1 })}
                    title={m.thread_branch_position({ position: row.index + 1 })}
                    className={cn(
                      controlClass,
                      'inline-flex min-w-8 items-center font-medium tabular-nums hover:underline',
                    )}
                  >
                    #{row.index + 1}
                  </a>
                  {row.relatedCount > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={controlClass}
                      aria-expanded={!collapsed}
                      aria-controls={row.related.map((index) => `branch-row-${thread.id}-${index}`).join(' ')}
                      onClick={(event) => toggle(row, event.currentTarget)}
                      onKeyDown={(event) => {
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        toggle(row, event.currentTarget, event.key === 'ArrowRight');
                      }}
                    >
                      {collapsed
                        ? m.thread_branch_expand({ count: row.relatedCount })
                        : m.thread_branch_collapse({ count: row.relatedCount })}
                    </Button>
                  ) : null}
                  {row.ancestors.length ? (
                    <ConversationInspection
                      label={m.conversation_reply_path()}
                      className="ms-auto text-xs open:basis-full"
                    >
                      <nav aria-label={m.thread_branch_path()} className="min-w-0">
                        <ol className="flex min-w-0 flex-wrap items-center gap-1">
                          {row.ancestors.map((index) => (
                            <li key={index} className="min-w-0">
                              <a
                                href={`#${model.rows[index]!.anchorId}`}
                                className={`${controlClass} inline-flex items-center underline underline-offset-4`}
                              >
                                {m.thread_branch_position({ position: index + 1 })}
                              </a>
                            </li>
                          ))}
                        </ol>
                      </nav>
                    </ConversationInspection>
                  ) : null}
                </div>
                {row.continuation ? (
                  <a
                    href={
                      model.byId.has(row.continuation)
                        ? `#post-${row.continuation}`
                        : navigation.exactHref(row.continuation)
                    }
                    className={`${controlClass} inline-flex items-center underline underline-offset-4`}
                  >
                    {m.thread_branch_continue()}
                  </a>
                ) : null}
                {row.parentId !== null && ['missing', 'duplicate', 'cycle', 'unrelated'].includes(row.stop) ? (
                  <p className="px-2 text-xs leading-relaxed text-muted-foreground">{m.thread_branch_incomplete()}</p>
                ) : null}
                <p role="status" className={collapsed ? 'px-2 text-sm text-muted-foreground' : 'sr-only'}>
                  {collapsed ? m.thread_branch_collapsed({ count: row.relatedCount }) : null}
                </p>
                <ol id={regionId} role="presentation" className="min-w-0 list-none">
                  {renderPost(row)}
                </ol>
                {opening && current ? afterOpening : null}
              </li>
            );
          })}
        </ol>
        {first && openingRow?.readable ? (
          <a href={`#${openingRow.anchorId}`} className={jumpClass} onClick={(event) => follow(event)}>
            <ArrowUpIcon aria-hidden="true" className="size-4 shrink-0" />
            {m.conversation_opening()}
          </a>
        ) : null}
      </div>
    </ParentNavigationContext.Provider>
  );
}
