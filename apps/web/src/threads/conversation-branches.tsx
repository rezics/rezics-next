import { ListToolbar } from '@rezics/ui/toolbar';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  ArrowDownIcon,
  ChevronsDownIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CircleCheckIcon,
  GitBranchIcon,
  ListTreeIcon,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { replaceReadingFragment, type LocatorHistory } from '../shell/reading-history';
import { acceptedAnswerLabels } from './accepted-answer-labels';
import { ConversationFind, type ConversationFindPage } from './conversation-find';
import { ReplySearch } from './reply-search';
import { ConversationPostVisible, ConversationRowControls } from './conversation-visibility';
import { PhoneBarRef } from '../shell/page-content';
import { PageSort, type PageOrder } from '../features/feed/page-sort';
import { ReplyLine, useReplyLines } from './reply-lines';
import { conversationTree } from './conversation-tree';
import { useCurrentPostJump } from './thread-reading-position';
import { ConversationPath } from './conversation-path';
import type { MenuEntry } from '@rezics/ui/menu';
import { ResourceDetailsDialog } from '../resource-details';
import { ConversationMenu, ConversationTool } from './conversation-tool';
import { threadLocation, threadPostsHeadingId } from './thread-href';
import {
  conversationBranchRoots,
  conversationDepth,
  conversationRowHidden,
  type ConversationPageModel,
  type ConversationRow,
} from './conversation-page-model';

const controlClass = 'ui-control-sm shrink text-left leading-snug';

type ParentNavigation = { exactHref: (parentId: string) => string };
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
  order: PageOrder;
  tool: 'scope' | 'path' | null;
  pathIndex: number | null;
  collapsed: ReadonlySet<number>;
  returns: readonly ReturnPoint[];
  focus: ReturnPoint | null;
};
const initialVisit = (scope: object, generation = 0): BranchVisit => ({
  scope,
  generation,
  order: 'best',
  tool: null,
  pathIndex: null,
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
 * Keeps every passed Post mounted with a stable producer key. The nested, presentational list admits
 * the Post's existing li root without cloning or changing its actions, document or editor.
 * Only the outer reading wrapper is hidden; collapse never owns a draft or a command.
 */
export function ConversationBranches({
  model,
  findPage,
  findKey,
  replySearchViewer,
  thread,
  scope,
  current,
  isCurrent,
  hash,
  history,
  listRef,
  renderPost,
  placeReturn,
  openingPostId,
  afterOpening,
  beforeReplies,
  tail,
  complete = true,
  streamOrder = 'oldest',
  onStreamOrder,
  onRefreshNewest,
  menuTools = false,
  embedded = false,
  commentHeader,
  replyComposer,
  acceptedPostId,
  pollReturn,
  subjectReturn,
}: {
  model: ConversationPageModel;
  findPage?: ConversationFindPage | undefined;
  findKey?: string | undefined;
  replySearchViewer?: string | null | undefined;
  thread: { id: string; title: string | null };
  scope: object;
  current: boolean;
  isCurrent: () => boolean;
  hash: string;
  history?: LocatorHistory;
  listRef: RefObject<HTMLOListElement | null>;
  renderPost: (row: ConversationRow, parentInPath: boolean, firstAnchor?: string) => ReactNode;
  placeReturn?: string | undefined;
  openingPostId?: string | undefined;
  afterOpening?: ReactNode;
  beforeReplies?: ReactNode;
  tail?: ReactNode;
  complete?: boolean;
  onRefreshNewest?: (() => void) | undefined;
  streamOrder?: 'oldest' | 'new';
  onStreamOrder?: ((order: 'oldest' | 'new') => void) | undefined;
  menuTools?: boolean;
  embedded?: boolean;
  commentHeader?: (firstAnchor?: string) => ReactNode;
  replyComposer?: {
    parentId: string | null;
    activity?: ReactNode;
    docked: boolean;
    trigger: ReactNode;
    editor: ReactNode;
    receipt: ReactNode;
    expanded: boolean;
  };
  acceptedPostId?: string | undefined;
  pollReturn?: string | undefined;
  subjectReturn?: string | undefined;
}) {
  const phoneBar = useContext(PhoneBarRef);
  // Moving the same portal host keeps the live editor and its undo history when the
  // writer changes targets, a branch folds or the phone dock replaces the inline slot.
  const [editorHost, setEditorHost] = useState<HTMLDivElement>();
  const mountEditor = useCallback(
    (slot: HTMLDivElement | null) => {
      if (!slot) return;
      const host = editorHost ?? slot.ownerDocument.createElement('div');
      if (!editorHost) {
        host.className = 'contents';
        setEditorHost(host);
      }
      if (host.parentElement !== slot) slot.append(host);
    },
    [editorHost],
  );
  const pathTrigger = useRef<HTMLButtonElement>(null);
  const scopeTrigger = useRef<HTMLButtonElement>(null);
  const returnNavigation = useRef<HTMLElement>(null);
  const findInput = useRef<HTMLInputElement>(null);
  const [stored, setVisit] = useState(() => initialVisit(scope));
  // Only the search and navigation tools reset on each visit. Keying the region would discard mounted editors.
  const visit = stored.scope === scope ? stored : initialVisit(scope, stored.generation + 1);
  if (stored.scope !== scope) setVisit(visit);
  const live = useRef({ scope, current, isCurrent });
  live.current = { scope, current, isCurrent };
  const ownsVisit = () => live.current.scope === scope && live.current.current && live.current.isCurrent();
  const navigation: ParentNavigation = {
    exactHref: (parentId) =>
      threadLocation(getLocale(), thread, undefined, parentId, undefined, placeReturn, pollReturn, subjectReturn),
  };
  const reveal = (collapsed: ReadonlySet<number>, row: ConversationRow) => {
    const next = new Set(collapsed);
    for (const ancestor of row.ancestors) next.delete(ancestor);
    return next;
  };
  const setFragment = (row: ConversationRow | null) => {
    const view = listRef.current?.ownerDocument.defaultView;
    if (!view) return;
    const fragment = `#${row?.anchorId ?? threadPostsHeadingId}` as const;
    // An embedded discussion has its own address. Keep its cursor and entry without navigating the host.
    if (history?.replaceLocator) {
      const url = new URL(history.location.href, view.location.href);
      url.hash = fragment;
      history.replaceLocator(url);
    } else replaceReadingFragment(view, fragment);
  };
  useLayoutEffect(() => {
    if (!ownsVisit() || !visit.focus) return;
    const origin = visit.focus.element;
    // The finder restores its match after its dialog is connected.
    if (visit.focus.index === null) return;
    const row = model.rows[visit.focus.index];
    if (!row) return;
    const target = conversationPostElement(listRef.current, row.anchorId);
    if (!target) return;
    const wrapper = target.closest<HTMLElement>('[data-conversation-row]');
    // On a long opening the originating answer link may be several screens below the post's start.
    if (origin?.isConnected && listRef.current?.contains(origin)) {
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
  useCurrentPostJump((postId) => {
    const row = model.byId.get(postId);
    if (!row?.readable || !ownsVisit()) return false;
    setVisit((previous) =>
      previous.scope === scope
        ? {
            ...previous,
            collapsed: reveal(previous.collapsed, row),
            returns: [],
            focus: { index: row.index, element: null },
          }
        : previous,
    );
    setFragment(row);
    return true;
  });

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
    const path = visit.tool === 'path';
    if (!destination || (origin === 'matches' ? !destination.readable : !path && destination.index === origin?.index))
      return;
    event.preventDefault();
    const control = path ? pathTrigger.current : link;
    setVisit((previous) => {
      if (previous.scope !== scope || !ownsVisit()) return previous;
      return {
        ...previous,
        tool: null,
        collapsed: reveal(previous.collapsed, destination),
        returns:
          origin === 'matches'
            ? [{ index: null, element: link }]
            : origin && origin !== destination
              ? [...previous.returns.slice(-(conversationDepth - 1)), { index: origin.index, element: control }]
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
      tool: point.index === null ? 'scope' : null,
    }));
    setFragment(row);
  }

  useReplyLines(listRef, current);
  const foldedFromLine = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const button = foldedFromLine.current;
    foldedFromLine.current = null;
    if (button?.isConnected && button.getAttribute('aria-expanded') === 'false') {
      // A click near the last child can leave the newly folded count above the viewport.
      button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }, [visit.collapsed]);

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
  const currentOrder = complete ? visit.order : streamOrder;
  const tree = conversationTree(model, openingRow, findPage?.posts, complete ? visit.order : null, visit.collapsed);
  // Keep the same gutter under the pointer when folding the deepest branch on a narrow screen.
  const columns = model.rows.reduce((max, row) => {
    const includesOpening = openingRow && row.ancestors.includes(openingRow.index);
    return Math.max(max, row.ancestors.length - (includesOpening ? 1 : 0));
  }, 1);
  const readableReplies = current ? tree.map(({ row }) => row).filter((row) => row.readable && row !== openingRow) : [];
  // Respect visible sibling order. A missing parent or an indentation restart at the depth limit
  // is not evidence of another top-level reply.
  const nextBranch = new Map<number, ConversationRow>();
  const parentInPath = new Set<number>();
  let next: ConversationRow | undefined;
  let following: ConversationRow | undefined;
  for (let i = tree.length - 1; i >= 0; i--) {
    const { row, hidden } = tree[i]!;
    if (hidden) continue;
    // The opening is already the context of every top-level reply. Keep the inline target
    // when siblings or their children interrupt an exchange farther down.
    if (findPage && row.readable && openingRow?.readable && row.ancestors[0] === openingRow.index)
      parentInPath.add(row.index);
    if (findPage && row.readable && following?.readable && following.ancestors[0] === row.index)
      parentInPath.add(following.index);
    following = row;
    if (!row.readable || row === openingRow || row.stop !== 'root') continue;
    if (next) nextBranch.set(row.index, next);
    if (!row.parentId || row.ancestors[0] === openingRow?.index) next = row;
  }
  const roots = current ? conversationBranchRoots(model, openingRow) : null;
  const folded =
    roots !== null && roots.size === visit.collapsed.size && [...roots].every((index) => visit.collapsed.has(index));
  const first = readableReplies[0];
  const last = readableReplies.at(-1);
  const jumpClass =
    'ui-touch-target inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';
  function branchToggle(row: ConversationRow) {
    if (!row.relatedCount) return null;
    const collapsed = visit.collapsed.has(row.index);
    const label = collapsed
      ? m.thread_branch_expand({ count: row.relatedCount })
      : m.thread_branch_collapse({ count: row.relatedCount });
    const showCount = collapsed && row !== openingRow;
    const opening = row === openingRow;
    return (
      <Button
        type="button"
        variant="ghost"
        size={showCount ? 'sm' : 'icon'}
        className={cn(
          'ui-touch-target pointer-events-auto min-h-11 rounded-full',
          opening ? 'ms-auto size-11 text-muted-foreground' : 'reply-toggle',
        )}
        aria-label={label}
        title={label}
        aria-expanded={!collapsed}
        aria-controls={row.related.map((index) => `branch-row-${thread.id}-${index}`).join(' ')}
        onClick={(event) => {
          if (!opening && !collapsed) foldedFromLine.current = event.currentTarget;
          toggle(row, event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          toggle(row, event.currentTarget, event.key === 'ArrowRight');
        }}
      >
        {!opening && <ReplyLine />}
        {showCount &&
          (row.relatedCount === 1
            ? m.thread_branch_reply({ count: row.relatedCount })
            : m.thread_branch_replies({ count: row.relatedCount }))}
        {collapsed ? (
          <ChevronDownIcon aria-hidden="true" className="size-4" />
        ) : opening ? (
          <ChevronUpIcon aria-hidden="true" className="size-4" />
        ) : null}
      </Button>
    );
  }

  // Keep the title and links in place until the closing sheet has left the screen.
  const path = visit.pathIndex === null ? undefined : model.rows[visit.pathIndex];
  function openTool(tool: 'scope' | number, trigger: HTMLButtonElement | null) {
    if (!ownsVisit()) return;
    const origin = tool === 'scope' ? scopeTrigger : pathTrigger;
    origin.current = trigger;
    setVisit((previous) => ({
      ...previous,
      tool: tool === 'scope' ? 'scope' : 'path',
      pathIndex: tool === 'scope' ? null : tool,
      focus: null,
    }));
  }
  function closeTool(open: boolean) {
    if (!open && ownsVisit()) setVisit((previous) => ({ ...previous, tool: null, focus: null }));
  }
  function menuEntry(row: ConversationRow, trigger: RefObject<HTMLButtonElement | null>): MenuEntry | undefined {
    const opening = row === openingRow;
    if (
      !menuTools ||
      !row.readable ||
      !current ||
      (opening ? !first : !row.ancestors.length && !nextBranch.has(row.index))
    )
      return;
    return {
      type: 'item',
      label: opening || !row.ancestors.length ? m.conversation_scope() : m.conversation_show_reply_chain(),
      icon: opening ? <ListTreeIcon /> : <GitBranchIcon />,
      onSelect: () => openTool(opening ? 'scope' : row.index, trigger.current),
    };
  }
  function toolFocus(trigger: HTMLButtonElement | null) {
    // The dialog would return to an article's first tabbable link. Let the jump focus the article itself.
    return ownsVisit() && visit.focus?.index == null ? (trigger ?? false) : false;
  }
  function finishJump() {
    if (!ownsVisit() || visit.focus?.index == null || visit.focus.element) return;
    const row = model.rows[visit.focus.index];
    const post = row && conversationPostElement(listRef.current, row.anchorId);
    // The post may have been inert until the phone sheet finished closing.
    if (post && post.ownerDocument.activeElement === post.ownerDocument.body) post.focus({ preventScroll: true });
  }
  const comments = embedded ? (
    beforeReplies
  ) : (
    <div
      data-slot="conversation-comments"
      data-inline-tools={first && !beforeReplies && menuTools && openingRow?.readable ? '' : undefined}
      onClick={(event) => follow(event, openingRow)}
      className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 pt-1 pb-1"
    >
      {commentHeader?.(first?.anchorId)}
      {beforeReplies}
      <ListToolbar
        label={m.thread_posts_heading()}
        className="comment-tools flex-nowrap gap-2"
        sort={
          (onRefreshNewest || (complete ? readableReplies.length > 1 : onStreamOrder && readableReplies.length > 0)) &&
          findPage ? (
            <PageSort<PageOrder>
              scope={m.search_sort_label()}
              compact
              orders={complete ? ['best', 'new', 'oldest'] : ['new', 'oldest']}
              order={currentOrder}
              onOpen={() => {
                // The selected radio item cannot be selected again.
                if (currentOrder === 'new' && ownsVisit()) onRefreshNewest?.();
              }}
              onChange={(order) => {
                if (!ownsVisit()) return;
                if (!complete) {
                  if (order !== 'best' && order !== streamOrder) onStreamOrder?.(order);
                  return;
                }
                if (order === 'new' && onRefreshNewest) {
                  // The formerly complete discussion may now span several pages.
                  if (onStreamOrder) return onStreamOrder(order);
                  onRefreshNewest();
                }
                setVisit((previous) => ({ ...previous, order, focus: null }));
              }}
            />
          ) : null
        }
        actions={
          current && replySearchViewer !== undefined ? (
            <ReplySearch
              key={JSON.stringify([visit.generation, findKey, replySearchViewer])}
              thread={thread}
              viewerId={replySearchViewer}
              locale={getLocale()}
              isCurrent={ownsVisit}
              placeReturn={placeReturn}
              pollReturn={pollReturn}
              subjectReturn={subjectReturn}
            />
          ) : null
        }
      />
      {first && !(menuTools && openingRow?.readable) ? (
        <ConversationTool
          label={m.conversation_scope()}
          icon={ListTreeIcon}
          onOpen={(trigger) => openTool('scope', trigger)}
        />
      ) : null}
      {first ? (
        <ResourceDetailsDialog
          key={findKey ?? visit.generation}
          label={m.conversation_scope()}
          open={visit.tool === 'scope'}
          triggerRef={scopeTrigger}
          finalFocus={() => toolFocus(scopeTrigger.current)}
          onOpenChange={closeTool}
          onOpenChangeComplete={(open) => {
            if (!open) return finishJump();
            if (visit.focus?.index !== null || !ownsVisit()) return;
            const match = visit.focus.element;
            (match?.isConnected ? match : findInput.current)?.focus();
          }}
        >
          <nav
            aria-label={m.thread_posts_heading()}
            data-slot="conversation-jumps"
            className="flex min-w-0 flex-wrap items-center gap-x-4"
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
            {tail}
            {openingRow ? branchToggle(openingRow) : null}
          </nav>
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
          <p className="text-xs leading-relaxed text-muted-foreground">{m.thread_branch_scope()}</p>
          {findPage ? (
            <ConversationFind
              model={model}
              page={findPage}
              inputRef={findInput}
              onJump={(event) => follow(event, 'matches')}
            />
          ) : null}
        </ResourceDetailsDialog>
      ) : null}
    </div>
  );

  function replyControls(row: ConversationRow) {
    const nextRoot = nextBranch.get(row.index);
    const position = (
      <a
        href={`#${row.anchorId}`}
        aria-label={m.thread_branch_position({ position: row.index + 1 })}
        title={m.thread_branch_position({ position: row.index + 1 })}
        className="sr-only focus:not-sr-only focus:underline"
      >
        #{row.index + 1}
      </a>
    );
    return (
      <div
        data-slot="conversation-row-controls"
        className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-x-1 text-xs text-muted-foreground"
      >
        {current && row.readable && row.id === acceptedPostId ? (
          <span data-slot="accepted-reply" className="inline-flex items-center gap-1 font-semibold text-primary">
            <CircleCheckIcon aria-hidden="true" className="size-4" />
            {acceptedAnswerLabels(getLocale()).heading}
          </span>
        ) : null}
        {row.ancestors.length || nextRoot ? (
          menuTools && row.readable ? null : (
            <ConversationTool
              label={`#${row.index + 1} ${row.ancestors.length ? m.conversation_reply_path() : m.conversation_scope()}`}
              icon={GitBranchIcon}
              onOpen={(trigger) => openTool(row.index, trigger)}
            />
          )
        ) : (
          position
        )}
      </div>
    );
  }

  const target = replyComposer?.parentId ? model.byId.get(replyComposer.parentId) : undefined;
  const inlineTarget =
    !replyComposer?.docked &&
    target?.readable &&
    target !== openingRow &&
    tree.some(({ row, hidden }) => row === target && !hidden)
      ? target
      : undefined;
  const { docked, expanded, trigger, editor, receipt } = replyComposer ?? {};
  const slot =
    replyComposer && (trigger || editor || receipt) ? (
      <div
        ref={docked ? phoneBar : null}
        data-reply-dock={docked ? (expanded ? 'writing' : 'rest') : undefined}
        data-reply-entry={!docked && !inlineTarget && trigger && !expanded && !receipt ? '' : undefined}
        className={cn('min-w-0', inlineTarget && 'reply-composer-target')}
      >
        {!inlineTarget && !(docked && expanded) ? receipt : null}
        <div ref={editor ? mountEditor : null} className={cn('grid min-w-0', !inlineTarget && trigger && 'min-h-15')}>
          {!inlineTarget && !expanded ? trigger : null}
        </div>
      </div>
    ) : null;
  const header = (
    <div className={embedded ? 'min-w-0' : 'conversation-tools min-w-0'}>
      {replyComposer?.activity}
      {inlineTarget ? (
        trigger || receipt ? (
          <div data-reply-entry={trigger && !receipt ? '' : undefined} className="min-w-0">
            {receipt}
            {trigger}
          </div>
        ) : null
      ) : (
        slot
      )}
      {comments}
    </div>
  );

  // Only posts are list items. Their controls follow the associated post in reading order.
  const items = tree.map(({ row, depth, hidden }) => {
    const collapsed = visit.collapsed.has(row.index);
    const opening = row === openingRow;
    return (
      <li
        key={row.key}
        id={`branch-row-${thread.id}-${row.index}`}
        data-conversation-row={row.index}
        data-relationship-stop={row.stop}
        data-conversation-part={opening ? 'opening' : 'reply'}
        hidden={hidden}
        className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+var(--conversation-return-height,0px))]"
        data-reply-parent={depth ? row.ancestors[0] : undefined}
        style={{ '--reply-depth': depth } as CSSProperties}
      >
        <div
          data-slot={opening ? 'conversation-opening' : 'conversation-reply'}
          onClickCapture={(event) => follow(event, row)}
        >
          {row.continuation ? (
            <a
              href={
                model.byId.has(row.continuation) ? `#post-${row.continuation}` : navigation.exactHref(row.continuation)
              }
              className={`${controlClass} inline-flex items-center underline underline-offset-4`}
            >
              {m.thread_branch_continue()}
            </a>
          ) : null}
          {row.parentId !== null && !row.ancestors.length && ['duplicate', 'cycle', 'unrelated'].includes(row.stop) ? (
            <p className="px-2 text-xs leading-relaxed text-muted-foreground">{m.thread_branch_incomplete()}</p>
          ) : null}
          <p role="status" className="sr-only">
            {collapsed ? m.thread_branch_collapsed({ count: row.relatedCount }) : null}
          </p>
          <div className="reply-node">
            <ol
              role="presentation"
              data-reply-id={opening ? undefined : row.id}
              data-readable={row.readable ? '' : undefined}
              className="min-w-0 list-none"
            >
              <ConversationPostVisible.Provider value={current && !hidden}>
                <ConversationRowControls.Provider value={opening ? null : replyControls(row)}>
                  <ConversationMenu.Provider value={(trigger) => menuEntry(row, trigger)}>
                    {renderPost(row, parentInPath.has(row.index), first?.anchorId)}
                  </ConversationMenu.Provider>
                </ConversationRowControls.Provider>
              </ConversationPostVisible.Provider>
            </ol>
            {!opening && branchToggle(row)}
          </div>
          {opening && current ? afterOpening : null}
        </div>
        {opening ? header : row === inlineTarget ? slot : null}
      </li>
    );
  });
  return (
    <ParentNavigationContext.Provider value={navigation}>
      <div data-slot="conversation-branches" className="min-w-0">
        {current && (
          <ResourceDetailsDialog
            key={visit.generation}
            label={
              path
                ? `#${path.index + 1} ${path.ancestors.length ? m.conversation_reply_path() : m.conversation_scope()}`
                : m.conversation_scope()
            }
            open={visit.tool === 'path' && !!path}
            triggerRef={pathTrigger}
            finalFocus={() => toolFocus(pathTrigger.current)}
            onOpenChangeComplete={(open) => {
              if (!open) finishJump();
            }}
            onOpenChange={closeTool}
          >
            {path && (
              <div className="space-y-2" onClick={(event) => follow(event, path)}>
                <ConversationPath row={path} model={model} page={findPage} nextRoot={nextBranch.get(path.index)} />
              </div>
            )}
          </ResourceDetailsDialog>
        )}
        {current && returnPoint ? (
          <nav
            ref={returnNavigation}
            data-slot="conversation-return-navigation"
            aria-label={returnPoint.index === null ? m.thread_find_return() : m.thread_branch_return_navigation()}
            className="sticky top-[var(--shell-header-height,4rem)] z-10 flex min-w-0 flex-wrap items-center gap-1 border-b bg-background py-1"
          >
            <Button type="button" variant="outline" size="sm" className={controlClass} onClick={returnToOrigin}>
              {returnPoint.index === null
                ? m.thread_find_return()
                : m.thread_branch_return({ position: returnPoint.index + 1 })}
            </Button>
          </nav>
        ) : null}
        <div
          className={cn('conversation-tree min-w-0', !current && 'invisible')}
          aria-hidden={!current}
          inert={!current}
        >
          {!openingRow && header}
          <ol
            id={`thread-${thread.id}`}
            ref={listRef}
            style={{ '--branch-columns': columns } as CSSProperties}
            aria-hidden={!current}
            inert={!current}
            className="min-w-0 scroll-mt-24"
          >
            {items}
          </ol>
          {editor && editorHost
            ? createPortal(
                <div className="contents" onClick={(event) => follow(event)}>
                  {editor}
                </div>,
                editorHost,
              )
            : null}
        </div>
      </div>
    </ParentNavigationContext.Provider>
  );
}
