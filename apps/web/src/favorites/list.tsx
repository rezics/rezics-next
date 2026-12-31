import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { collectionTargetIdentity } from '@rezics/operations/resource';
import { SelectionBar } from '@rezics/ui/selection-bar';
import { PageButton, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { SortMenu } from '@rezics/ui/sort-selector';
import { activeFilterClass, FilterOption, FilterPanel } from '@rezics/ui/filter-panel';
import { Menu } from '@rezics/ui/menu';
import { cn } from '@rezics/ui/utils';
import { ListToolbar, ToolbarButton } from '@rezics/ui/toolbar';
import { postAuthorName } from './post';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { audienceLabel } from '../library/record-audience';
import { recordHref } from '../library/record-links';
import { Bookmark, Check, Ellipsis, ListChecks, LockKeyhole, X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { PageHeading } from '../shell/page-heading';
import { AddToCollection } from './save-dialog';
import { LinkVisibility } from './link-visibility';
import { SaveDetails, SavedItem } from './saved-item';
import { savedIdentities, type SavedIdentity } from './saved-source';
import { favoriteNoteLimit, type FavoriteCommand, type FavoriteEntry, type FavoriteSort } from './contract';
import type { FavoriteMoveBatch } from './current';
import { SelectedFavoriteLinks } from './selected-links';

const controlClass = 'ui-control';

export type FavoriteFilters = { text: string; kind: 'all' | 'discussion' | 'post' | 'resource' | 'unavailable' };
const allEntries: FavoriteFilters = { text: '', kind: 'all' };

function FavoriteKindFilter({
  value,
  disabled,
  onChange,
}: {
  value: FavoriteFilters['kind'];
  disabled: boolean;
  onChange: (kind: FavoriteFilters['kind']) => void;
}) {
  const kinds = {
    all: m.favorites_filter_all(),
    resource: m.favorites_pages(),
    discussion: m.favorites_filter_discussions(),
    post: m.favorites_filter_posts(),
    unavailable: m.favorites_content_unavailable(),
  };
  const kindFilter = useRef<HTMLButtonElement>(null);
  const restricted = value !== 'all';
  return (
    <div className={cn('me-auto flex min-w-0 max-w-full items-center rounded-md', restricted && activeFilterClass)}>
      <Menu
        closeOnNavigation
        title={m.favorites_filter_kind()}
        content={(close) => (
          <FilterPanel
            placement="stack"
            role="group"
            aria-label={m.favorites_filter_loaded()}
            className="grid gap-1.5 divide-y-0"
          >
            {(Object.keys(kinds) as FavoriteFilters['kind'][]).map((kind) => (
              <FilterOption
                key={kind}
                selected={value === kind}
                unrestricted={kind === 'all'}
                className="justify-start"
                disabled={disabled}
                onClick={() => {
                  onChange(kind);
                  close();
                }}
              >
                {kinds[kind]}
              </FilterOption>
            ))}
          </FilterPanel>
        )}
        trigger={
          <ToolbarButton
            ref={kindFilter}
            label={kinds[value]}
            aria-label={[m.favorites_filter_kind(), kinds[value]].join(' · ')}
            icon={restricted ? <Check /> : undefined}
            disclosure
            disabled={disabled}
            className={cn('max-sm:gap-1 max-sm:px-1.5', restricted && 'font-semibold')}
          />
        }
      />
      {restricted && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          className="ui-touch-target rounded-md"
          aria-label={m.notes_filter_clear({ label: kinds[value] })}
          onClick={() => {
            onChange('all');
            kindFilter.current?.focus();
          }}
        >
          <X aria-hidden />
        </Button>
      )}
    </div>
  );
}

export function FavoritesList({
  canAdd = false,
  linkVisit,
  recovery,
  refresh,
  noteConflict,
  removalConflict,
  moves,
  initialFilters,
  returnEntry,
  pageTurn,
  lastSavedId,
  onVisit,
  onEditing,
  onFilters,
  entries,
  sort,
  loading,
  updating,
  failed,
  currentPage = 1,
  onFirst,
  onPrevious,
  onNext,
  canUpdate,
  canRemove,
  onSort,
  onCommand,
}: {
  canAdd?: boolean;
  linkVisit?: (() => boolean) | undefined;
  recovery?: ReactNode;
  refresh?: () => void;
  removalConflict?: string | undefined;
  noteConflict?: { id: string; phase: 'reload' | 'compare' } | null;
  moves?:
    | {
        visit: object;
        progress: FavoriteMoveBatch | null;
        submit: (ids: string[], done: () => void) => void;
        dismiss: () => void;
      }
    | undefined;
  initialFilters?: FavoriteFilters | undefined;
  returnEntry?: string | undefined;
  pageTurn?: string | undefined;
  lastSavedId?: string | undefined;
  onVisit?: (event: MouseEvent<HTMLAnchorElement>, id: string, filters: FavoriteFilters) => void;
  onEditing?: (editing: boolean) => void;
  onFilters?: (filters: FavoriteFilters) => void;
  entries: FavoriteEntry[];
  sort: FavoriteSort;
  loading: boolean;
  updating: boolean;
  failed: boolean;
  currentPage?: number | null;
  onFirst?: (() => void) | undefined;
  onPrevious?: ((number?: number) => void) | undefined;
  onNext?: (() => void) | undefined;
  canUpdate: boolean;
  canRemove: boolean;
  onSort: (sort: FavoriteSort) => void;
  onCommand: (command: FavoriteCommand, onSuccess?: () => void) => void;
}) {
  const [attempt, setAttempt] = useState<string>();
  const [filters, setFilters] = useState(initialFilters ?? allEntries);
  useLayoutEffect(() => onFilters?.(filters), [onFilters, filters]);
  // A refresh can replace every row. Keep only the local edit, never a former source projection.
  const [draft, setDraft] = useState<{ id: string; text: string | null; base: string | null } | null>(null);
  const editor = canUpdate ? draft?.id : undefined;
  const editing = editor !== undefined;
  useLayoutEffect(() => {
    if (!canUpdate) setDraft(null);
  }, [canUpdate]);
  useLayoutEffect(() => {
    onEditing?.(editing);
    return () => onEditing?.(false);
  }, [editing, onEditing]);
  const locale = getLocale();
  const fold = (value: string) => value.normalize().toLocaleLowerCase(locale);
  const needle = fold(filters.text.trim());
  const filtered = !!needle || filters.kind !== 'all';
  const fromCursor = currentPage !== 1;
  const showControls = entries.length > 0 || fromCursor || !!onNext || filtered;
  // Keep the scoped field mounted through edits and refreshes. A private query belongs only to this visit.
  const disabled = editing || updating || loading || !!recovery;
  const placeholder = m.favorites_filter_note();
  const scopeLabel = m.sort_page();
  const label = [m.favorites_heading(), m.favorites_filter_loaded(), placeholder].join(' · ');
  const inHeader = useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        isCurrent: () => !disabled && (linkVisit?.() ?? true),
        list: {
          label,
          scopeLabel,
          placeholder,
          query: filters.text,
          maxLength: favoriteNoteLimit,
          spellCheck: false,
          disabled,
          onSubmit(text: string) {
            if (disabled || linkVisit?.() === false) return;
            setFilters((previous) => (previous.text === text ? previous : { ...previous, text }));
          },
        },
      }),
      [label, scopeLabel, placeholder, filters.text, disabled, linkVisit],
    ),
  );
  const identityFor = useMemo(() => savedIdentities(entries, locale, lastSavedId), [entries, locale, lastSavedId]);
  const visible = entries.filter(({ id, target, note }) => {
    if (editing && editor === id) return true;
    const kind = !target
      ? 'unavailable'
      : target.family !== 'thread' && target.family !== 'post'
        ? 'resource'
        : target.family === 'post'
          ? 'post'
          : 'discussion';
    if (filters.kind !== 'all' && filters.kind !== kind) return false;
    return (
      !needle ||
      fold(target?.title ?? '').includes(needle) ||
      fold(postAuthorName(target?.author) ?? '').includes(needle) ||
      fold(note ?? '').includes(needle)
    );
  });
  const error = failed ? (
    <p role="alert" className="text-sm text-destructive">
      {m.favorites_action_failed()}
    </p>
  ) : null;
  const [actions, setActions] = useState<string>();
  const selectionTrigger = useRef<HTMLButtonElement>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const progress = moves?.progress;
  const movable = (entry: FavoriteEntry) => canUpdate && sort === 'manual' && (fromCursor || entry !== entries[0]);
  const selectable = (entry: FavoriteEntry) => !!((linkVisit && entry.target) || (moves && movable(entry)));
  const canSelect = !editing && !progress && visible.some(selectable);
  const chosen = visible.filter((entry) => selected.includes(entry.id));
  const targets = chosen.flatMap(({ target }) => (target ? [target] : []));
  useLayoutEffect(() => {
    setSelecting(false);
    setSelected((previous) => (previous.length ? [] : previous));
  }, [linkVisit, moves?.visit, filters, sort, editing, updating, loading]);
  useLayoutEffect(() => {
    setActions(undefined);
  }, [filters, sort, selecting]);
  const textId = useId();
  const returning = useRef(returnEntry);
  const settledTurn = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    if (recovery || !loading || (!returning.current && !pageTurn)) return;
    const cancel = () => {
      returning.current = undefined;
      settledTurn.current = pageTurn;
    };
    const moved = (event: FocusEvent) => {
      if (event.target !== document.body && event.target !== document.getElementById('main-content')) cancel();
    };
    document.addEventListener('focusin', moved, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    document.addEventListener('wheel', cancel, true);
    return () => {
      document.removeEventListener('focusin', moved, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      document.removeEventListener('wheel', cancel, true);
    };
  }, [loading, recovery, pageTurn]);
  const row = useRef<HTMLLIElement>(null);
  const empty = useRef<HTMLParagraphElement>(null);
  const pager = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moving = useRef(false);
  const savedEntry = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!pageTurn || settledTurn.current === pageTurn || (loading && !recovery)) return;
    settledTurn.current = pageTurn;
    if (recovery || !linkVisit?.()) return;
    const active = document.activeElement;
    if (active && active !== document.body && !pager.current?.contains(active)) return;
    const target = row.current ?? empty.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [pageTurn, loading, recovery, linkVisit]);
  useEffect(() => {
    if (loading || updating || recovery) return;
    if (returning.current) {
      returning.current = undefined;
      const active = document.activeElement;
      if (!active || active === document.body || active.id === 'main-content') {
        const target =
          row.current?.querySelector<HTMLAnchorElement>('a[data-saved-source]') ?? row.current ?? heading.current;
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: 'center' });
      }
    }
    if (savedEntry.current) {
      const id = savedEntry.current;
      savedEntry.current = null;
      if (document.activeElement === document.body && !visible.some((entry) => entry.id === id))
        (document.getElementById(textId) ?? heading.current)?.focus();
    }
    if (!moving.current) return;
    moving.current = false;
    heading.current?.focus();
  }, [loading, updating, recovery, textId, visible]);
  const detached =
    editing && draft && !entries.some((entry) => entry.id === editor) ? (
      <section className="mx-auto max-w-3xl space-y-1.5 py-3 text-sm">
        <p role="status">{m.favorites_draft_detached()}</p>
        {draft.text !== null && (
          <Textarea
            aria-label={m.favorites_private_note()}
            data-favorite-editor=""
            readOnly
            value={draft.text}
            autoComplete="off"
          />
        )}
        <div className="flex flex-wrap gap-2">
          {!recovery && refresh && (
            <Button type="button" className={controlClass} disabled={loading || updating} onClick={refresh}>
              {m.status_retry()}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className={controlClass}
            disabled={updating}
            onClick={() => setDraft(null)}
          >
            {draft.text !== null ? m.favorites_draft_discard() : m.action_cancel()}
          </Button>
        </div>
      </section>
    ) : null;
  if (recovery)
    return (
      <>
        {detached}
        {recovery}
      </>
    );
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const copyLinks =
    linkVisit && !progress && !editing && !loading && !updating && targets.length > 0 ? (
      <SelectedFavoriteLinks
        key={JSON.stringify(selected)}
        targets={targets}
        total={chosen.length}
        current={linkVisit}
      />
    ) : null;
  const moveToTop =
    moves && (progress ? progress.phase === 'uncertain' : chosen.length > 0 && chosen.every(movable)) ? (
      <Button
        type="button"
        className="ui-control max-sm:px-2"
        variant={copyLinks ? 'outline' : 'default'}
        disabled={loading || editing}
        title={progress ? undefined : m.favorites_batch_move({ count: chosen.length })}
        onClick={() =>
          moves.submit(selected, () => {
            moving.current = true;
          })
        }
      >
        {progress ? m.favorites_batch_resume() : m.favorites_move_first()}
      </Button>
    ) : null;
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl space-y-4 pb-8 wrap-anywhere">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <PageHeading ref={heading} tabIndex={-1}>
          {m.favorites_heading()}
        </PageHeading>
        {!editing && (
          <a
            className="ui-control inline-flex items-center text-sm font-medium underline underline-offset-4"
            href={recordHref(getLocale(), { kind: 'favorites', audience: 'all' })}
          >
            {m.saved_manage_audience()}
          </a>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{m.favorites_links_private()}</p>
      {detached}
      {showControls ? (
        <fieldset disabled={disabled} className="min-w-0 space-y-2 text-sm">
          <legend className={inHeader ? 'sr-only' : 'font-medium'}>{m.favorites_filter_loaded()}</legend>
          <ListToolbar
            label={m.favorites_heading()}
            className="gap-1"
            fields={
              <>
                {!inHeader && (
                  <div className="min-w-0 grow basis-full sm:basis-44">
                    <label className="sr-only" htmlFor={textId}>
                      {m.favorites_filter_note()}
                    </label>
                    <Input
                      id={textId}
                      placeholder={m.favorites_filter_note()}
                      type="search"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={favoriteNoteLimit}
                      value={filters.text}
                      onChange={(event) => setFilters({ ...filters, text: event.currentTarget.value })}
                    />
                  </div>
                )}
                <FavoriteKindFilter
                  value={filters.kind}
                  disabled={disabled}
                  onChange={(kind) => {
                    if (disabled || linkVisit?.() === false) return;
                    setFilters((current) => (current.kind === kind ? current : { ...current, kind }));
                  }}
                />
              </>
            }
            sort={
              <SortMenu
                className="max-sm:gap-1 max-sm:px-1.5"
                label={m.favorites_sort()}
                value={sort === 'manual' ? 'manual' : 'date'}
                options={[
                  { value: 'manual', label: m.favorites_order_manual() },
                  { value: 'date', label: m.library_sort_created() },
                ]}
                onValueChange={(value) => onSort(value === 'manual' ? 'manual' : 'newest')}
                disabled={disabled}
                closeOnNavigation
                direction={
                  sort === 'manual'
                    ? undefined
                    : {
                        label: m.library_sort_direction(),
                        value: sort === 'newest' ? 'desc' : 'asc',
                        ascending: m.favorites_order_oldest(),
                        descending: m.favorites_order_newest(),
                        onValueChange: (direction) => onSort(direction === 'asc' ? 'oldest' : 'newest'),
                      }
                }
              />
            }
            actions={
              canSelect &&
              !chosen.length && (
                <ToolbarButton
                  ref={selectionTrigger}
                  disabled={disabled}
                  label={selecting ? m.action_cancel() : m.favorites_select()}
                  icon={selecting ? <X /> : <ListChecks />}
                  compact
                  onClick={() => {
                    setSelecting(!selecting);
                    setSelected([]);
                  }}
                />
              )
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-2 empty:hidden">
            {!inHeader && needle && (
              <Button
                type="button"
                variant="ghost"
                className={controlClass}
                onClick={() => {
                  setFilters({ ...filters, text: '' });
                  document.getElementById(textId)?.focus();
                }}
              >
                {m.header_search_clear()}
              </Button>
            )}
            {filtered && !loading && visible.length > 0 && (
              <p role="status" className="text-muted-foreground">
                {m.favorites_loaded_count({ shown: visible.length, total: entries.length })}
              </p>
            )}
          </div>
        </fieldset>
      ) : null}
      {!visible.some((entry) => entry.id === attempt) && error}
      <div aria-busy={loading || undefined}>
        {visible.length ? (
          <ul className="divide-y divide-border border-y border-border">
            {visible.map((entry, index) => (
              <FavoriteRow
                key={entry.id}
                entry={entry}
                identity={identityFor(entry)}
                placement={canAdd ? linkVisit : undefined}
                expanded={actions === entry.id}
                toggleActions={
                  !selecting && (canUpdate || canRemove || (canAdd && entry.target))
                    ? () => setActions(actions === entry.id ? undefined : entry.id)
                    : undefined
                }
                selection={
                  selecting && canSelect && selectable(entry)
                    ? {
                        checked: selected.includes(entry.id),
                        number: index + 1,
                        toggle: () =>
                          setSelected((ids) =>
                            ids.includes(entry.id) ? ids.filter((id) => id !== entry.id) : [...ids, entry.id],
                          ),
                      }
                    : undefined
                }
                rowRef={(returnEntry ? returnEntry === entry.id : index === 0) ? row : undefined}
                onVisit={(event) => onVisit?.(event, entry.id, filters)}
                draft={editor === entry.id ? (draft?.text ?? entry.note ?? '') : null}
                reloadRemoval={removalConflict === entry.id ? refresh : undefined}
                reloadNote={noteConflict?.id === entry.id && noteConflict.phase === 'reload' ? refresh : undefined}
                changed={
                  (noteConflict?.id === entry.id && noteConflict.phase === 'compare') ||
                  (draft?.id === entry.id && draft.text !== null && draft.base !== entry.note)
                }
                onEdit={(text) => {
                  setDraft((previous) => {
                    if (text === null) return null;
                    const saved = entry.note ?? '';
                    if (text === saved) return { id: entry.id, text: null, base: null };
                    const dirty = previous?.id === entry.id && previous.text !== null && previous.text !== saved;
                    return { id: entry.id, text, base: dirty ? previous.base : entry.note };
                  });
                }}
                day={
                  sort === 'manual'
                    ? null
                    : index === 0 || visible[index - 1]?.addedAt.slice(0, 10) !== entry.addedAt.slice(0, 10)
                      ? date.format(new Date(entry.addedAt))
                      : ''
                }
                manual={sort === 'manual'}
                busy={loading || updating || (editing && editor !== entry.id)}
                canUpdate={canUpdate}
                canMove={movable(entry)}
                canRemove={canRemove}
                error={entry.id === attempt ? error : null}
                onCommand={(command, done) => {
                  setAttempt(entry.id);
                  onCommand(command, () => {
                    if (command.kind === 'annotate') savedEntry.current = entry.id;
                    if (command.kind === 'remove' || command.kind === 'move') {
                      moving.current = true;
                      setActions(undefined);
                    }
                    done?.();
                  });
                }}
              />
            ))}
          </ul>
        ) : loading ? (
          <div role="status" className="space-y-3 border-t py-5">
            <span className="sr-only">{m.candidate_loading()}</span>
            <Skeleton aria-hidden="true" className="h-5 w-3/4 motion-reduce:animate-none" />
            <Skeleton aria-hidden="true" className="h-4 w-2/5 motion-reduce:animate-none" />
          </div>
        ) : filtered || fromCursor || onNext ? (
          <p
            ref={empty}
            tabIndex={-1}
            role="status"
            className="scroll-mt-20 border-t py-8 text-sm text-muted-foreground"
          >
            {filtered || onNext ? m.favorites_filter_none({ total: entries.length }) : m.favorites_page_empty()}
          </p>
        ) : (
          <p
            ref={empty}
            tabIndex={-1}
            role="status"
            className="flex scroll-mt-20 flex-wrap items-center gap-2 border-t py-8 text-sm text-muted-foreground"
          >
            <Bookmark className="size-4" aria-hidden="true" />
            {m.favorites_empty()}
            <a
              href={`/${getLocale()}/discussions`}
              className="ui-control inline-flex items-center font-medium text-primary underline-offset-4 hover:underline"
            >
              {m.board_directory_discussion()}
            </a>
          </p>
        )}
      </div>
      {(onPrevious || onNext || (fromCursor && onFirst)) && (
        <div ref={pager}>
          {currentPage !== null ? (
            <CataloguePageNavigation
              labels={{
                navigation: m.favorites_heading(),
                previous: m.favorites_previous(),
                next: m.favorites_next(),
                page: (page) => m.library_window_number({ page }),
              }}
              page={currentPage}
              pages={currentPage + Number(!!onNext)}
              disabled={disabled}
              onPageChange={(number) => number > currentPage ? onNext?.() : onPrevious?.(number)}
            />
          ) : (
            <PageNavigation aria-label={m.favorites_heading()} aria-busy={loading || undefined}>
              {onFirst && (
                <PageButton disabled={disabled} onClick={onFirst}>{m.footprint_first()}</PageButton>
              )}
              {onPrevious && (
                <PageButton direction="previous" disabled={disabled} onClick={() => onPrevious()}>
                  {m.favorites_previous()}
                </PageButton>
              )}
              <PagePosition>{m.subject_connections_current_page()}</PagePosition>
              {onNext && (
                <PageButton direction="next" disabled={disabled} onClick={onNext}>{m.favorites_next()}</PageButton>
              )}
            </PageNavigation>
          )}
        </div>
      )}
      {progress ? (
        <div className="sticky bottom-[var(--bottom-nav-height,0px)] z-10 flex flex-wrap items-center gap-2 border-t border-border bg-background py-2 text-sm">
          <p role={progress.phase === 'moving' ? 'status' : 'alert'}>
            {m.favorites_batch_progress({ count: progress.confirmed, total: progress.ids.length })}{' '}
            {progress.phase === 'uncertain' && m.favorites_batch_uncertain()}
            {progress.phase === 'stopped' && m.favorites_batch_stopped()}
          </p>
          {moveToTop}
          {progress.phase !== 'moving' && (
            <Button type="button" variant="ghost" className="ui-control max-sm:px-2" onClick={() => moves?.dismiss()}>
              {m.favorites_batch_finish()}
            </Button>
          )}
        </div>
      ) : chosen.length > 0 ? (
        <SelectionBar
          floating
          ariaLabel={m.favorites_heading()}
          count={chosen.length}
          label={(count) => m.library_collection_selection_count({ count })}
          primaryAction={copyLinks ?? moveToTop}
          actions={copyLinks && moveToTop}
          moreLabel={m.library_selection_more()}
          cancelLabel={m.action_cancel()}
          onCancel={() => {
            setSelected([]);
            setSelecting(false);
            window.requestAnimationFrame(() => selectionTrigger.current?.focus());
          }}
        />
      ) : null}
    </div>
  );
}

function FavoriteRow({
  placement,
  error,
  expanded,
  toggleActions,
  selection,
  rowRef,
  onVisit,
  draft,
  changed,
  reloadNote,
  reloadRemoval,
  onEdit,
  entry,
  identity,
  day,
  manual,
  busy,
  canUpdate,
  canMove,
  canRemove,
  onCommand,
}: {
  error: ReactNode;
  placement: (() => boolean) | undefined;
  expanded: boolean;
  toggleActions: (() => void) | undefined;
  selection: { checked: boolean; number: number; toggle: () => void } | undefined;
  rowRef: Ref<HTMLLIElement> | undefined;
  onVisit: (event: MouseEvent<HTMLAnchorElement>) => void;
  draft: string | null;
  changed: boolean;
  reloadRemoval: (() => void) | undefined;
  reloadNote: (() => void) | undefined;
  onEdit: (text: string | null) => void;
  entry: FavoriteEntry;
  identity: SavedIdentity;
  day: string | null;
  manual: boolean;
  busy: boolean;
  canUpdate: boolean;
  canMove: boolean;
  canRemove: boolean;
  onCommand: (command: FavoriteCommand, onSuccess?: () => void) => void;
}) {
  const dateFormat = new Intl.DateTimeFormat(
    getLocale(),
    manual ? { dateStyle: 'medium', timeZone: 'UTC' } : { timeStyle: 'short', timeZone: 'UTC' },
  );
  const [marked, setMarked] = useState<FavoriteEntry>();
  const removing = marked === entry && !reloadRemoval;
  const review = useRef<HTMLButtonElement>(null);
  const returningFromReview = useRef(false);
  const remove = useRef<HTMLButtonElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const open = canUpdate && draft !== null;
  const showing = open || (expanded && !!toggleActions);
  const removalId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const saved = useRef(false);
  const noteField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!busy && !open && saved.current) {
      saved.current = false;
      if (document.activeElement === document.body) edit.current?.focus();
    }
  }, [busy, open]);
  const noteId = useId();
  const note = draft?.trim() ? draft : null;
  const unchanged = draft === (entry.note ?? '') || note === entry.note;
  const reload = useRef<HTMLButtonElement>(null);
  const comparison = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || busy || document.activeElement !== document.body) return;
    if (reloadNote) reload.current?.focus();
    else if (changed) comparison.current?.focus();
  }, [reloadNote, changed, open, busy]);
  function saveNote() {
    if (busy || !open || unchanged || reloadNote) return;
    onCommand({ kind: 'annotate', id: entry.id, note, expectedNote: entry.note }, () => {
      saved.current = true;
      onEdit(null);
    });
  }
  // A changed note or a withdrawn source needs a fresh removal choice.
  useLayoutEffect(() => {
    setMarked(undefined);
  }, [canRemove, entry, showing, !!reloadRemoval]);
  useEffect(() => {
    if (busy || !showing || open) return;
    if (document.activeElement === document.body) {
      if (reloadRemoval) review.current?.focus();
      else if (returningFromReview.current) remove.current?.focus();
    }
    returningFromReview.current = false;
  }, [busy, showing, open, !!reloadRemoval]);
  const target = entry.target;
  const { label } = identity;
  const audience = audienceLabel(entry.audience);
  return (
    <li data-favorite-id={entry.id} ref={rowRef} tabIndex={-1} className="min-w-0 scroll-mt-20 space-y-1.5 py-3">
      {day && (
        <h2 className="pb-2 text-sm font-semibold">
          <time dateTime={entry.addedAt.slice(0, 10)}>{day}</time>
        </h2>
      )}
      <div className="flex min-w-0 items-start gap-2">
        <SavedItem
          target={target}
          identity={identity}
          onVisit={(event) => {
            if (!selection || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
              onVisit(event);
              return;
            }
            event.preventDefault();
            if (!busy) selection.toggle();
          }}
          detail={
            identity.saved || identity.post ? null : (
              <time className="tabular-nums" dateTime={entry.addedAt}>
                {dateFormat.format(new Date(entry.addedAt))}
                {!manual && ' UTC'}
              </time>
            )
          }
        >
          {entry.note === null ? null : (
            <p className="flex items-start gap-1.5 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
              <LockKeyhole className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>
                <span className={entry.audience === 'public' ? 'text-muted-foreground' : 'sr-only'}>
                  {m.favorites_private_note()} ·{' '}
                </span>
                <bdi>{entry.note}</bdi>
              </span>
            </p>
          )}
        </SavedItem>
        {toggleActions ? (
          <Button
            type="button"
            ref={trigger}
            className="ui-control min-w-11 max-w-[32%] flex-col gap-1 px-1 sm:flex-row-reverse sm:gap-2 sm:px-2"
            variant="ghost"
            disabled={busy}
            title={m.library_copy_more_actions()}
            aria-label={[m.library_copy_more_actions(), label, audience].join(' · ')}
            aria-expanded={showing}
            aria-haspopup="dialog"
            onClick={toggleActions}
          >
            <Ellipsis aria-hidden />
            <span className="font-normal text-muted-foreground">{audience}</span>
          </Button>
        ) : (
          <div className="inline-flex min-w-11 max-w-[32%] shrink-0 flex-col items-center gap-1 pt-1 text-sm text-muted-foreground sm:flex-row-reverse sm:gap-2">
            {selection && (
              <Checkbox
                className="border-muted-foreground/60 after:-inset-3.5"
                aria-label={`${m.favorites_batch_select({ number: selection.number })} ${label} · ${audience}`}
                checked={selection.checked}
                disabled={busy}
                onCheckedChange={selection.toggle}
              />
            )}
            {audience}
          </div>
        )}
      </div>
      {!showing && error}
      <Dialog
        open={showing}
        onOpenChange={(next) => {
          if (!next && !busy && !open && !removing) toggleActions?.();
        }}
      >
        <DialogContent finalFocus={trigger} className="gap-3 sm:max-w-xl">
          <DialogTitle>
            {m.library_copy_more_actions()} · <bdi>{label}</bdi>
          </DialogTitle>
          {!open && !removing && error}
          <div className="grid min-w-0 grid-cols-2 items-center gap-1 sm:flex sm:flex-wrap max-sm:[&>button]:justify-start max-sm:[&>button]:px-3">
            <LinkVisibility
              entry={entry}
              title={label}
              busy={busy || open || removing}
              onChange={canUpdate ? (audience) => onCommand({ kind: 'visibility', id: entry.id, audience }) : undefined}
            />
            {canUpdate ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ui-control-sm"
                ref={edit}
                aria-haspopup="dialog"
                aria-expanded={open}
                disabled={busy || !!reloadRemoval}
                onClick={() => {
                  setMarked(undefined);
                  onEdit(entry.note ?? '');
                }}
              >
                {entry.note === null ? m.favorites_add_note() : m.favorites_edit_note()}
              </Button>
            ) : null}
            {placement && target && (
              <AddToCollection
                target={collectionTargetIdentity(target)}
                source={label}
                current={placement}
                disabled={busy || open || removing}
              />
            )}
            {canMove ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy || removing || open}
                className="ui-control-sm"
                title={m.favorites_move_first()}
                onClick={() => onCommand({ kind: 'move', id: entry.id })}
              >
                {m.favorites_move_first()}
              </Button>
            ) : null}
            {canRemove && !reloadRemoval ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                className="ui-control-sm"
                title={m.favorites_remove()}
                ref={remove}
                aria-haspopup="dialog"
                aria-expanded={removing}
                onClick={() => setMarked(removing ? undefined : entry)}
              >
                {m.favorites_remove()}
              </Button>
            ) : null}
          </div>
          {reloadRemoval && canRemove && (
            <div className="flex flex-wrap items-center gap-2 ps-2 text-sm">
              <p role="alert" id={removalId}>
                {m.favorites_removal_conflict()}
              </p>
              <Button
                type="button"
                ref={review}
                variant="outline"
                size="sm"
                className="ui-control-sm"
                aria-describedby={removalId}
                disabled={busy}
                onClick={() => {
                  returningFromReview.current = true;
                  reloadRemoval();
                }}
              >
                {m.favorites_reload_note()}
              </Button>
            </div>
          )}
          <Dialog
            open={removing && canRemove}
            onOpenChange={(next) => {
              if (!next && !busy) setMarked(undefined);
            }}
          >
            <DialogContent finalFocus={remove} className="gap-3">
              <DialogTitle>
                {m.favorites_remove()} · <bdi>{label}</bdi>
              </DialogTitle>
              {error}
              {removing && canRemove && (
                <div className="flex flex-wrap items-center gap-2 ps-2 text-sm">
                  <p role="status" id={removalId}>
                    {!target && identity.saved && (
                      <span className="flex flex-wrap gap-x-2 font-medium">
                        <SaveDetails identity={identity} />
                      </span>
                    )}
                    {marked.note === null ? m.favorites_remove_only() : m.rw_personal_remove_note()}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="ui-control-sm"
                    disabled={busy}
                    onClick={() => {
                      setMarked(undefined);
                    }}
                  >
                    {m.rw_personal_undo()}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    aria-describedby={removalId}
                    className="ui-control-sm"
                    disabled={busy}
                    onClick={() => onCommand({ kind: 'remove', id: marked.id, expectedNote: marked.note })}
                  >
                    {m.rw_personal_confirm()}
                  </Button>
                </div>
              )}
            </DialogContent>
          </Dialog>
          <Dialog
            open={open}
            onOpenChange={(next) => {
              if (!next && !busy && draft === (entry.note ?? '')) onEdit(null);
            }}
          >
            <DialogContent
              showCloseButton={false}
              initialFocus={noteField}
              finalFocus={edit}
              className="gap-3 sm:max-w-xl"
            >
              <DialogTitle>
                {entry.note === null ? m.favorites_add_note() : m.favorites_edit_note()} · <bdi>{label}</bdi>
              </DialogTitle>
              {open && (
                <form
                  className="max-w-xl space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!changed && !reloadNote) saveNote();
                  }}
                >
                  <label htmlFor={noteId} className="text-sm font-medium">
                    {m.favorites_private_note()}
                  </label>
                  <Textarea
                    ref={noteField}
                    id={noteId}
                    data-favorite-editor=""
                    autoComplete="off"
                    value={draft}
                    disabled={busy}
                    readOnly={!!reloadNote}
                    maxLength={favoriteNoteLimit}
                    onChange={(event) => onEdit(event.currentTarget.value)}
                  />
                  {error}
                  {reloadNote ? (
                    <>
                      <p role="alert" className="text-sm">
                        {m.favorites_note_conflict()}
                      </p>
                      <Button
                        ref={reload}
                        key="reload"
                        type="button"
                        size="sm"
                        disabled={busy}
                        className="ui-control-sm"
                        onClick={reloadNote}
                      >
                        {m.favorites_reload_note()}
                      </Button>
                    </>
                  ) : changed ? (
                    <>
                      <div ref={comparison} tabIndex={-1} className="space-y-2 border-s-2 ps-3 text-sm">
                        <p role="alert">{m.favorites_note_changed()}</p>
                        <p className="font-medium">{m.favorites_current_note()}</p>
                        <p dir="auto" className="leading-relaxed wrap-anywhere whitespace-pre-wrap">
                          {entry.note?.trim() ? entry.note : m.favorites_note_cleared()}
                        </p>
                      </div>
                      <Button
                        key="replace"
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={busy || unchanged}
                        className="ui-control-sm"
                        onClick={saveNote}
                      >
                        {m.favorites_replace_note()}
                      </Button>
                    </>
                  ) : (
                    <>
                      <p className="text-sm text-muted-foreground">{m.favorites_finish_edit()}</p>
                      <Button type="submit" size="sm" disabled={busy || unchanged} className="ui-control-sm">
                        {m.favorites_save_note()}
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    className="ui-control-sm"
                    onClick={() => {
                      onEdit(null);
                    }}
                  >
                    {m.action_cancel()}
                  </Button>
                </form>
              )}
            </DialogContent>
          </Dialog>
        </DialogContent>
      </Dialog>
    </li>
  );
}
