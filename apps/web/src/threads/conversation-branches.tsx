import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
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
import { ConversationInspection } from './conversation-presentation';
import { threadLocation } from './thread-href';
import {
  conversationDepth,
  conversationRowHidden,
  type ConversationPageModel,
  type ConversationRow,
} from './conversation-page-model';

const controlClass =
  'h-auto min-h-11 sm:min-h-8 max-w-full shrink text-left leading-snug whitespace-normal [overflow-wrap:anywhere]';

type ParentNavigation = { exactHref: (parentId: string) => string };
const ParentNavigationContext = createContext<ParentNavigation | undefined>(undefined);
/** A parent that is absent from the supplied page still has an exact native locator destination. */
export function useReplyParentNavigation() {
  return useContext(ParentNavigationContext);
}

type ReturnPoint = { index: number; element: HTMLElement | null };
type BranchVisit = {
  scope: object;
  collapsed: ReadonlySet<number>;
  returns: readonly ReturnPoint[];
  focus: { index: number; element: HTMLElement | null } | null;
};
const initialVisit = (scope: object): BranchVisit => ({ scope, collapsed: new Set(), returns: [], focus: null });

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
  thread,
  scope,
  current,
  isCurrent,
  hash,
  listRef,
  renderPost,
  boardReturn,
  openingPostId,
}: {
  model: ConversationPageModel;
  thread: { id: string; title: string | null };
  scope: object;
  current: boolean;
  isCurrent: () => boolean;
  hash: string;
  listRef: RefObject<HTMLOListElement | null>;
  renderPost: (row: ConversationRow) => ReactNode;
  boardReturn?: string | undefined;
  openingPostId?: string | undefined;
}) {
  const [stored, setVisit] = useState(() => initialVisit(scope));
  // Reset presentation in place: keying the region would discard mounted post editors.
  const visit = stored.scope === scope ? stored : initialVisit(scope);
  if (stored.scope !== scope) setVisit(visit);
  const live = useRef({ scope, current, isCurrent });
  live.current = { scope, current, isCurrent };
  const ownsVisit = () => live.current.scope === scope && live.current.current && live.current.isCurrent();
  const navigation: ParentNavigation = {
    exactHref: (parentId) => threadLocation(getLocale(), thread, undefined, parentId, undefined, boardReturn),
  };
  const reveal = (collapsed: ReadonlySet<number>, row: ConversationRow) => {
    const next = new Set(collapsed);
    for (const ancestor of row.ancestors) next.delete(ancestor);
    return next;
  };
  const setFragment = (row: ConversationRow) => {
    const view = listRef.current?.ownerDocument.defaultView;
    // replaceState preserves the current opaque cursor and route. Following a page relation
    // does not start a router page read or create an authoring-departure transition.
    if (view) replaceReadingFragment(view, `#${row.anchorId}`);
  };
  useLayoutEffect(() => {
    if (!ownsVisit() || !visit.focus) return;
    const row = model.rows[visit.focus.index];
    if (!row) return;
    const target = conversationPostElement(listRef.current, row.anchorId);
    if (!target) return;
    target.scrollIntoView?.({ block: 'start' });
    const origin = visit.focus.element;
    // The ancestry controls and the Post share a row, but the controls sit outside the Post.
    if (origin?.isConnected && target.closest('[data-conversation-row]')?.contains(origin))
      origin.focus({ preventScroll: true });
    else target.focus({ preventScroll: true });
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

  function follow(event: MouseEvent, origin: ConversationRow) {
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
    const link = (event.target as Element).closest('a');
    const href = link?.getAttribute('href');
    if (!href?.startsWith('#post-')) return;
    let id: string;
    try {
      id = decodeURIComponent(href.slice('#post-'.length));
    } catch {
      return;
    }
    const destination = model.byId.get(id);
    if (!destination || destination.index === origin.index) return;
    event.preventDefault();
    const source = link as HTMLElement;
    setVisit((previous) => {
      if (previous.scope !== scope || !ownsVisit()) return previous;
      return {
        ...previous,
        collapsed: reveal(previous.collapsed, destination),
        returns: [...previous.returns.slice(-(conversationDepth - 1)), { index: origin.index, element: source }],
        focus: { index: destination.index, element: null },
      };
    });
    setFragment(destination);
  }

  function returnToOrigin() {
    if (!ownsVisit()) return;
    const point = visit.returns.at(-1);
    const row = point && model.rows[point.index];
    if (!point || !row) return;
    setVisit((previous) => ({
      ...previous,
      collapsed: reveal(previous.collapsed, row),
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

  const returnPoint = visit.returns.at(-1);
  return (
    <ParentNavigationContext.Provider value={navigation}>
      <div data-slot="conversation-branches" className="min-w-0 space-y-3">
        <ConversationInspection label={m.conversation_scope()} className="px-1">
          <p className="text-xs leading-relaxed text-muted-foreground">{m.thread_branch_scope()}</p>
        </ConversationInspection>
        {current && returnPoint ? (
          <nav
            data-slot="conversation-return-navigation"
            aria-label={m.thread_branch_return_navigation()}
            className="sticky top-20 z-10 flex min-w-0 flex-wrap items-center gap-1 rounded-xl border border-border p-2"
          >
            <Button type="button" variant="outline" className={controlClass} onClick={returnToOrigin}>
              {m.thread_branch_return({ position: returnPoint.index + 1 })}
            </Button>
          </nav>
        ) : null}
        <ol
          id={`thread-${thread.id}`}
          ref={listRef}
          aria-hidden={!current}
          inert={!current}
          className={current ? 'space-y-3 scroll-mt-24' : 'invisible space-y-3 scroll-mt-24'}
        >
          {model.rows.map((row) => {
            const collapsed = visit.collapsed.has(row.index);
            const opening = row.id === openingPostId;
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
                className={
                  opening
                    ? 'min-w-0 space-y-2 rounded-xl border border-border/70 bg-muted/30 p-2 sm:p-3'
                    : 'min-w-0 space-y-2 border-s-2 border-border ps-2 sm:ps-3'
                }
                style={{ marginInlineStart: `min(${Math.min(row.ancestors.length, 3) * 0.5}rem, 4vw)` }}
              >
                <div
                  data-slot="conversation-row-controls"
                  className="flex min-w-0 flex-wrap items-center gap-1 px-1 text-xs text-muted-foreground [overflow-wrap:anywhere]"
                >
                  {opening ? (
                    <span
                      data-slot="conversation-opening-label"
                      className="inline-flex min-h-6 items-center rounded-full border border-border/70 bg-background px-2 font-semibold text-foreground"
                    >
                      {m.conversation_opening()}
                    </span>
                  ) : null}
                  <a href={`#${row.anchorId}`} className={cn(controlClass, 'inline-flex items-center hover:underline')}>
                    {m.thread_branch_position({ position: row.index + 1 })}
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
                </div>
                {row.ancestors.length ? (
                  <ConversationInspection label={m.conversation_reply_path()} className="px-2 [overflow-wrap:anywhere]">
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
              </li>
            );
          })}
        </ol>
      </div>
    </ParentNavigationContext.Provider>
  );
}
