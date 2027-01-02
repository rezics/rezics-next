import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { BookOpen, ListTree } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { BookReader } from './reader-state';
import type { BookDestination } from './hosted-book-reader';
import { ChapterContentsList, ChapterContentsRow } from './chapter-contents-list';
import { ContentsPagination } from './contents-pagination';
import { BOOK_OUTLINE_WINDOW_SIZE, type BookOutlineBranch } from './outline-state';
import { ContentsProgress } from './contents-progress';
import { rememberCursor, seenCursor, type CursorHistory } from '../../search/visited-pages';
import { sameSelection, type BookContentsAddress, type BookPage, type BookSelection } from './source';

const control = 'ui-control-sm text-start';
type OutlineProps = {
  reader: BookReader;
  locale: string;
  page: BookPage | null;
  selection: BookSelection | null;
  destination: BookDestination;
  registerRow: (id: string, element: HTMLElement | null) => void;
};
type BranchAction = (parent: string | null, action: () => void, keyboard: boolean, rowIndex?: number) => void;

// A repeated occurrence belongs to its first window, including when a continuation repeats every row.
function sparseBranch(reader: BookReader, branch: BookOutlineBranch) {
  const page = branch.page;
  return (
    (branch.state === 'loading' || branch.state === 'ready') &&
    page?.continuation.state === 'more' &&
    branch.visibleStart + BOOK_OUTLINE_WINDOW_SIZE >= branch.rows.length &&
    page.rows.every((row) => reader.outline.origin(row.occurrenceId) !== page.address)
  );
}

export function BookOutlineView({ reader, locale, page, selection, destination, registerRow }: OutlineProps) {
  const outline = reader.outline;
  const snapshot = useSyncExternalStore(outline.subscribe, outline.getRootSnapshot, outline.getRootSnapshot);
  const options = { locale: locale as never };
  const outlineId = useId();
  const regions = useRef(new Map<string | null, HTMLElement>());
  const registerRegion = useCallback((parent: string | null, element: HTMLElement | null) => {
    if (element) regions.current.set(parent, element);
    else regions.current.delete(parent);
  }, []);
  const intent = useMemo<{
    current: { owner: Element | null; parent: string | null; before: number; start: number; keyboard: boolean } | null;
  }>(() => ({ current: null }), [reader]);
  useEffect(() => {
    const cancel = () => {
      intent.current = null;
    };
    const moved = (event: FocusEvent) => {
      const owner = intent.current?.owner;
      // The shared pager may briefly restore focus when the activating number becomes the current page.
      if (
        intent.current &&
        !owner?.isConnected &&
        event.target instanceof Element &&
        event.target.matches('[aria-current="page"]') &&
        event.target.closest('[data-branch]') === regions.current.get(intent.current.parent)
      ) {
        intent.current.owner = event.target;
        return;
      }
      if (intent.current && event.target !== owner && !(event.target === document.body && !owner?.isConnected))
        cancel();
    };
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      cancel();
      document.removeEventListener('focusin', moved);
      document.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, [intent]);
  useLayoutEffect(() => {
    let frame: number | undefined;
    const cancel = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    };
    const schedule = () => {
      cancel();
      const pending = intent.current;
      if (!pending || outline.branch(pending.parent)?.state === 'loading') return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (intent.current !== pending || !reader.current()) return;
        const branch = outline.branch(pending.parent);
        const region = regions.current.get(pending.parent);
        if (!branch?.expanded || !region) {
          intent.current = null;
          return;
        }
        // Preserve the original requester through an empty reply. More must focus the first new row.
        if (sparseBranch(reader, branch)) return;
        const active = document.activeElement;
        if (active !== pending.owner && !(active === document.body && !pending.owner?.isConnected)) return;
        const offset = pending.before - branch.visibleStart;
        const added = region.querySelectorAll<HTMLElement>(':scope > ol > li[data-occurrence]')[offset];
        intent.current = null;
        if (!pending.keyboard) {
          if (branch.visibleStart !== pending.start) added?.scrollIntoView({ block: 'nearest' });
          return;
        }
        const target =
          added?.querySelector<HTMLElement>('a, button') ??
          region.querySelector<HTMLElement>(':scope > :not(ol) [data-branch-result], :scope > [data-branch-result]');
        target?.focus();
      });
    };
    const stop = outline.subscribe(schedule);
    schedule();
    return () => {
      stop();
      cancel();
    };
  }, [reader, outline, intent]);
  const request: BranchAction = (parent, action, keyboard, rowIndex) => {
    if (!reader.current()) return;
    const branch = outline.branch(parent);
    intent.current = {
      owner: document.activeElement,
      parent,
      before: rowIndex ?? branch?.rows.length ?? 0,
      start: branch?.visibleStart ?? 0,
      keyboard,
    };
    action();
  };
  if (!reader.canShow()) return null;
  return (
    <div id={outlineId} className="grid min-w-0 gap-3 [overflow-wrap:anywhere]" data-slot="book-outline">
      {page?.kind === 'chapter' ? (
        <p className="grid gap-1 border-b px-2 pb-3 text-sm" aria-live="polite">
          <span className="text-xs text-muted-foreground">{m.book_reader_selected({}, options)}</span>
          <bdi className="font-medium">{page.title}</bdi>
        </p>
      ) : null}
      {snapshot.opened ? (
        <nav aria-label={m.book_reader_contents({}, options)}>
          <OutlineBranch
            {...{ reader, locale, selection, registerRow, request }}
            destination={destination}
            parent={snapshot.root}
            registerRegion={registerRegion}
          />
        </nav>
      ) : page?.kind === 'chapter' ? (
        <nav aria-label={m.book_reader_contents({}, options)} className="grid gap-1">
          <Button
            size="sm"
            variant="ghost"
            className={`${control} justify-start`}
            aria-expanded={false}
            aria-controls={outlineId}
            onClick={(event) =>
              request(
                null,
                () =>
                  reader.openOutline({
                    kind: 'contents',
                    publication: page.address.publication,
                    parentOccurrenceId: null,
                    cursor: null,
                    selection: page.address.selection,
                    ...(page.address.languagePreference ? { languagePreference: page.address.languagePreference } : {}),
                  }),
                event.detail === 0,
              )
            }
          >
            <ListTree aria-hidden="true" className="size-4 shrink-0" />
            {m.book_reader_expand_outline({}, options)}
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

function SparseContents({ reader, branch, locale }: { reader: BookReader; branch: BookOutlineBranch; locale: string }) {
  const [history, setHistory] = useState<CursorHistory>();
  const continuation = branch.page?.continuation;
  if (continuation?.state !== 'more') return null;
  const { cursor } = continuation;
  const parent = branch.address.parentOccurrenceId;
  const busy = branch.state === 'loading';
  if (!busy && seenCursor(history, cursor)) {
    const options = { locale: locale as never };
    return (
      <div className="flex flex-wrap items-center gap-2 px-2 text-sm text-muted-foreground">
        <p role="status">{m.book_reader_unavailable({}, options)}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setHistory(undefined);
            reader.retryBranch(parent);
          }}
        >
          {m.book_reader_retry({}, options)}
        </Button>
      </div>
    );
  }
  return (
    <ContentsProgress
      locale={locale}
      cursor={cursor}
      pending={busy}
      read={() => {
        if (!reader.current() || reader.outline.branch(parent) !== branch) return;
        setHistory(rememberCursor(history, cursor));
        reader.moreBranch(parent);
      }}
    />
  );
}

const OutlineBranch = memo(function BookOutlineBranchView({
  reader,
  locale,
  parent,
  selection,
  destination,
  registerRow,
  request,
  registerRegion,
}: Omit<OutlineProps, 'page'> & {
  parent: string | null;
  request: BranchAction;
  registerRegion: (parent: string | null, element: HTMLElement | null) => void;
}) {
  const options = { locale: locale as never };
  const outline = reader.outline;
  const readView = useCallback(() => outline.branchView(parent), [outline, parent]);
  const region = useCallback(
    (element: HTMLDivElement | null) => registerRegion(parent, element),
    [parent, registerRegion],
  );
  const branch = useSyncExternalStore(outline.subscribe, readView, readView)?.branch;
  if (!branch?.expanded) return null;
  const busy = branch.state === 'loading';
  const failed = branch.state !== 'ready' && branch.state !== 'idle' && !busy;
  const more = branch.page?.continuation;
  const { visibleStart } = branch;
  const visibleEnd = visibleStart + BOOK_OUTLINE_WINDOW_SIZE;
  const visible = branch.rows.slice(visibleStart, visibleEnd);
  const cachedNext = visibleEnd < branch.rows.length;
  const scanning = sparseBranch(reader, branch);
  const retry =
    !cachedNext && (failed || more?.state === 'unavailable' || (branch.state === 'idle' && !!branch.attempt));
  const showWindow = (start: number, keyboard: boolean) =>
    request(parent, () => outline.showWindow(parent, start), keyboard, start);
  const pagination = {
    locale,
    title: branch.page?.title || m.book_reader_contents({}, options),
    start: visibleStart,
    length: branch.rows.length,
    busy,
    showWindow,
  };
  const address = (value: BookContentsAddress): BookContentsAddress => ({ ...value, selection });
  return (
    <div ref={region} className="grid min-w-0 gap-2" aria-busy={busy} data-branch={parent ?? ''}>
      {visible.length > 8 && <ContentsPagination {...pagination} />}
      <ChapterContentsList start={visibleStart + 1}>
        {visible.map((row) => {
          const entry =
            'position' in row &&
            typeof row.position === 'number' &&
            visible.some((other) => other !== row && other.title === row.title) &&
            m.literary_edition_chapters_entry({ number: row.position + 1 }, options);
          const selected = 'chapter' in row && sameSelection(row.chapter.selection, selection);
          return (
            <ChapterContentsRow
              key={row.occurrenceId}
              occurrenceId={row.occurrenceId}
              chapter={
                'chapter' in row
                  ? destination(
                      row.chapter,
                      <span className="flex min-w-0 items-start gap-2 leading-relaxed">
                        {selected && <BookOpen aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
                        <span className="min-w-0 wrap-anywhere">
                          <span className="sr-only">{m.book_reader_open_chapter({}, options)} · </span>
                          <bdi>{row.title}</bdi>
                          {entry && <span className="text-muted-foreground"> · {entry}</span>}
                        </span>
                      </span>,
                      { selected, row: row.occurrenceId, appearance: 'row' },
                    )
                  : null
              }
              branch={
                'contents' in row
                  ? {
                      title: row.title,
                      label: entry || m.book_reader_contents({}, options),
                      showLabel: !!entry || 'chapter' in row,
                      expanded: outline.branch(row.occurrenceId)?.expanded ?? false,
                      triggerRef: 'chapter' in row ? undefined : (element) => registerRow(row.occurrenceId, element),
                      toggle: () => reader.toggleBranch(address(row.contents)),
                      children: (
                        <OutlineBranch
                          {...{ reader, locale, selection, destination, registerRow, request, registerRegion }}
                          parent={row.occurrenceId}
                        />
                      ),
                    }
                  : undefined
              }
              unavailable={
                row.kind === 'unavailable' ? (
                  <>
                    <bdi>{row.title}</bdi> · {m.book_reader_selection_unavailable({}, options)}
                  </>
                ) : null
              }
            />
          );
        })}
      </ChapterContentsList>
      {scanning ? (
        <SparseContents reader={reader} branch={branch} locale={locale} />
      ) : busy ? (
        <p role="status" className="px-2 text-sm text-muted-foreground">
          {m.book_reader_loading({}, options)}
        </p>
      ) : null}
      {retry ? (
        <div className="grid justify-items-start gap-1 px-2">
          <p role="status" className="text-sm text-muted-foreground">
            {branch.state === 'denied'
              ? m.book_reader_denied({}, options)
              : branch.state === 'changed'
                ? m.book_reader_changed({}, options)
                : branch.state === 'not-found'
                  ? m.book_reader_not_found({}, options)
                  : m.book_reader_unavailable({}, options)}
          </p>
        </div>
      ) : null}
      <ContentsPagination
        {...pagination}
        footer={visible.length > 8}
        retry={retry}
        read={
          retry
            ? (keyboard) => request(parent, () => reader.retryBranch(parent), keyboard)
            : !scanning && !cachedNext && more?.state === 'more'
              ? (keyboard) => request(parent, () => reader.moreBranch(parent), keyboard)
              : undefined
        }
      />
      {!retry && !cachedNext && more?.state !== 'more' && !busy && branch.page ? (
        <p
          tabIndex={-1}
          data-branch-result
          className={
            branch.rows.length && !branch.page.address.cursor
              ? 'sr-only focus:not-sr-only focus:outline-ring'
              : 'px-2 py-2 text-xs text-muted-foreground focus-visible:outline-ring'
          }
        >
          {branch.rows.length ? m.book_reader_level_end({}, options) : m.book_reader_empty({}, options)}
        </p>
      ) : null}
    </div>
  );
});
