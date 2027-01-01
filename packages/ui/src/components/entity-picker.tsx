'use client';

import type { ComboboxRootActions } from '@base-ui/react/combobox';
import { XIcon } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { nextVisibleRead } from '../hooks/use-visible-read.tsx';
import { useRetryWait } from '../hooks/use-retry-wait.tsx';
import { identifierPreview, identityPeers, ShortIdentifier, shortenIdentifier } from './short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem, ComboboxList } from '@rezics/ui/shadcn/combobox';
import { Spinner } from '@rezics/ui/shadcn/spinner';
import { MetaLine } from './meta-line.tsx';
import { uiCopyLocale } from '../i18n/copy.ts';
import { cn } from '../utils.ts';
import { entityPickerMessages } from './entity-picker-messages.ts';
import { firstPickerPage as firstPage, pickerPages, type PickerPosition as Position } from './entity-picker-pages.tsx';
import { useLocale } from './locale.tsx';
import { Cover, sharedRatio, type CoverRatio, type CoverSummary } from './cover.tsx';

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** One search result: the subject's summary as the kernel returns it, with the site's own type label. */
export interface EntityPickerSubject {
  /** The original key of a disclosed subject. Compare namesakes using disclosed references. */
  id: string;
  title: string;
  /** Optional disclosed context. Leave peer comparison and the value placed in the input unchanged. */
  detail?: string;
  /** The subject's semantic types, which choose the cover frame and its placeholder. */
  types: readonly string[];
  /** The type in the reader's language, for example “Light novel”. */
  typeLabel: string;
  year?: number | null;
  cover: CoverSummary | null;
  /** Selection context for an editor that will remount this field or review the choice. */
  distinction?: EntityPickerDistinction;
}

type EntityPickerDistinction = {
  key: string;
  preview: ReturnType<typeof identifierPreview> | undefined;
};

/** A page can contain no visible matches and still have a continuation. */
export type EntityPickerPageSearch = (
  text: string,
  signal: AbortSignal,
  cursor?: string,
) => Promise<{ items: readonly EntityPickerSubject[]; next: string | null }>;

/** Either read can report resultsPending on an Error. An absolute retryAt in ms controls retry independently. */
export type EntityPickerSearch = {
  (text: string, signal: AbortSignal): Promise<readonly EntityPickerSubject[]>;
  page?: EntityPickerPageSearch;
  canSearchAll?: ((text: string) => boolean) | undefined;
};

/** Builds the address of one cover variant; the site owns the media route. */
type CoverSrc = ComponentProps<typeof Cover>['src'];

export interface EntityPickerProps {
  search: EntityPickerSearch | { page: EntityPickerPageSearch };
  /** Open a complete search on request while keeping the initial suggestions compact. */
  searchPage?: EntityPickerPageSearch | undefined;
  canSearchAll?: ((text: string) => boolean) | undefined;
  /** Pass null for a text directory where a cover cannot distinguish choices. */
  src: CoverSrc | null;
  /** The accessible name of the search box. */
  label: string;
  placeholder?: string;
  inputId?: string | undefined;
  /** Submit only committed subject IDs. Text in the search box is never a choice. */
  name?: string | undefined;
  required?: boolean | undefined;
  errorId?: string | undefined;
  /** Explain a locally rejected query when search resolves no items. Failed requests keep their retry action. */
  validationMessage?: string | undefined;
  /** Configures an optional query action. Omit its query until a suggestion is available. */
  suggestedSearch?: { query?: string | undefined; label: string };
  /** Keep suggestions in the form's normal flow when a popup would obscure nearby controls. */
  inlineResults?: boolean;
  /** Allows several subjects; each stays listed below the search box until removed. */
  multiple?: boolean;
  /** Keeps a single selection while searching for another. The caller supplies an explicit remove action. */
  preserveSelectionOnSearch?: boolean;
  value?: readonly EntityPickerSubject[];
  defaultValue?: readonly EntityPickerSubject[];
  onValueChange?: (value: EntityPickerSubject[]) => void;
  /** Milliseconds to wait after the last keystroke before searching. */
  debounce?: number;
  disabled?: boolean;
  className?: string;
}

type Phase = 'idle' | 'searching' | 'done' | 'failed';

interface Results {
  phase: Phase;
  retryAt?: number;
  resultsPending?: boolean;
  /** The text the results answer, trimmed. */
  query: string;
  items: readonly EntityPickerSubject[];
  page?: Position;
  next?: string | null;
  multiple: boolean;
  /** Single-select results belong to the selected label as well as the query. */
  selectionKey: string;
}

interface SearchInvocation {
  query: string;
  multiple: boolean;
  selectionKey: string;
  timer?: ReturnType<typeof setTimeout>;
  request?: AbortController;
}

function selectionKey(items: readonly EntityPickerSubject[]): string {
  return JSON.stringify(items.map(({ id, title, typeLabel, year }) => [id, title, typeLabel, year])) ?? '[]';
}

/** The small cover of a result, using the shared compact placeholder when the subject has no image. */
function ResultCover({ subject, src, ratio }: { subject: EntityPickerSubject; src: CoverSrc; ratio: CoverRatio }) {
  return (
    <span data-slot="entity-picker-cover" className="shrink-0">
      <Cover
        subject={{ id: subject.id, title: subject.title, types: subject.types }}
        cover={subject.cover}
        size="xs"
        src={src}
        ratio={ratio}
        decorative
      />
    </span>
  );
}

export function entityPickerPeers(items: readonly EntityPickerSubject[]) {
  return identityPeers(
    items,
    (item) => item.id,
    (item) => [item.title, item.typeLabel, item.year],
  );
}

/** Carry only the selected row's visible distinction into the next step, never the other results. */
export function entityPickerDistinctions(items: readonly EntityPickerSubject[], peers = entityPickerPeers(items)) {
  const namesakes = identityPeers(
    items,
    (item) => item.id,
    (item) => [item.title],
  );
  const result = new Map<string, EntityPickerDistinction>();
  for (const item of items) {
    if (!namesakes.has(item.id)) continue;
    const matches = peers.get(item.id);
    result.set(item.id, { key: selectionKey([item]), preview: matches && identifierPreview(item.id, matches) });
  }
  return result;
}

export function entityPickerDistinction(item?: EntityPickerSubject | null) {
  return item?.distinction && item.distinction.key === selectionKey([item]) ? item.distinction : undefined;
}

/** A namesake may be on another page. Preserve the exact ID shown on the chosen row. */
export function entityPickerPageDistinction(item: EntityPickerSubject): EntityPickerDistinction {
  return { key: selectionKey([item]), preview: { value: item.id, text: item.id } };
}

function resultFacts(subject: EntityPickerSubject) {
  return [subject.typeLabel, subject.year == null ? '' : String(subject.year)];
}

function ResultText({
  subject,
  peers,
  selected = false,
  exact = false,
}: {
  subject: EntityPickerSubject;
  peers?: readonly string[] | undefined;
  selected?: boolean;
  exact?: boolean;
}) {
  const details = resultFacts(subject);
  const t = entityPickerMessages[uiCopyLocale(useLocale().locale)];
  return (
    <span className="grid min-w-0 flex-1 gap-0.5 text-start">
      <span className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{subject.title}</span>
      {subject.detail && <bdi className="line-clamp-2 text-sm wrap-anywhere">{subject.detail}</bdi>}
      {details.some(Boolean) || peers || exact ? (
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
          {details.some(Boolean) && <MetaLine className="min-w-0 truncate" items={details} />}
          {(peers || exact) &&
            (selected ? (
              <ShortIdentifier value={subject.id} peers={peers} full={exact} labels={t.reference} />
            ) : (
              <code dir="ltr" className="min-w-0 text-foreground wrap-anywhere">
                {exact ? subject.id : shortenIdentifier(subject.id, peers)}
              </code>
            ))}
        </span>
      ) : null}
    </span>
  );
}

/**
 * A subject picker that searches as the person types.
 *
 * shadcn's `combobox` filters a list it already holds; this one asks the site's search for each text, waits for a
 * pause in typing, aborts the search a newer keystroke makes stale, and shows each subject with its cover, type and
 * year. Results keep their original values while the picker distinguishes namesakes.
 */
export function EntityPicker({
  search,
  searchPage,
  canSearchAll,
  src,
  label,
  placeholder,
  inputId,
  name,
  required,
  errorId,
  validationMessage,
  suggestedSearch,
  inlineResults = false,
  multiple = false,
  preserveSelectionOnSearch = false,
  value: controlled,
  defaultValue,
  onValueChange,
  debounce = 250,
  disabled,
  className,
}: EntityPickerProps) {
  const t = entityPickerMessages[uiCopyLocale(useLocale().locale)];
  const [inner, setInner] = useState<readonly EntityPickerSubject[]>(defaultValue ?? []);
  const selected = controlled ?? inner;
  const selectedKey = selectionKey(selected);
  const selectedTitle = selected[0]?.title ?? '';
  const detailId = useId();
  const statusId = useId();
  const [choice, setChoice] = useState<EntityPickerDistinction | null>(null);
  const isDisabled = !!disabled;
  const [open, setOpen] = useState(false);
  const popup = useRef<ComboboxRootActions>(null);
  const [text, setText] = useState(() => (multiple ? '' : (selected[0]?.title ?? '')));
  const [results, setResults] = useState<Results>({
    phase: 'idle',
    query: '',
    items: [],
    multiple,
    selectionKey: multiple ? '' : selectedKey,
  });
  const pending = useRef<SearchInvocation | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const preserveClosingDraft = useRef(false);
  const replacing = useRef<string | null>(null);
  const boundary = useRef({ multiple, disabled: isDisabled, selectionKey: selectedKey });
  const loadPage = searchPage ?? search.page;
  const searchRef = useRef({ search, loadPage });
  searchRef.current = { search, loadPage };

  const cancel = useCallback(() => {
    const invocation = pending.current;
    pending.current = null;
    if (!invocation) return;
    if (invocation.timer !== undefined) clearTimeout(invocation.timer);
    invocation.request?.abort();
  }, []);
  useIsomorphicLayoutEffect(() => cancel, [cancel]);

  // Keep controlled label changes visible without treating fresh but equivalent parent objects as changes.
  // Editing a committed title clears the single choice. The query that triggered that local
  // change still belongs to this field when the parent acknowledges the empty selection.
  const clearedByEdit = !multiple && !selected.length && replacing.current === boundary.current.selectionKey;
  const textBoundaryChanged =
    boundary.current.multiple !== multiple ||
    (!multiple && boundary.current.selectionKey !== selectedKey && !clearedByEdit);
  const inputText = textBoundaryChanged ? (multiple ? '' : (selected[0]?.title ?? '')) : text;

  useIsomorphicLayoutEffect(() => {
    const previous = boundary.current;
    const modeChanged = previous.multiple !== multiple;
    const selectionChanged = previous.selectionKey !== selectedKey;
    const disabledChanged = previous.disabled !== isDisabled;
    const singleSelectionChanged = selectionChanged && (!multiple || !previous.multiple) && !clearedByEdit;
    if (clearedByEdit) {
      if (pending.current) pending.current.selectionKey = selectedKey;
      setResults((current) => ({ ...current, selectionKey: selectedKey }));
      setChoice(null);
    }
    if (selectionChanged || modeChanged) replacing.current = null;

    // Disabling/re-enabling and single selection changes retire any query that belonged to the old workflow.
    // Re-enabling keeps the person's draft; they can continue typing to admit a fresh query.
    if (modeChanged || disabledChanged || singleSelectionChanged) {
      cancel();
      setResults({
        phase: 'idle',
        query: '',
        items: [],
        multiple,
        selectionKey: multiple ? '' : selectedKey,
      });
    }
    if (modeChanged || (!multiple && singleSelectionChanged)) {
      preserveClosingDraft.current = false;
      setText(multiple ? '' : selectedTitle);
      setChoice((current) => (!modeChanged && current?.key === selectedKey ? current : null));
    }
    if (disabledChanged && isDisabled && open) {
      preserveClosingDraft.current = true;
      popup.current?.close();
    }

    boundary.current = { multiple, disabled: isDisabled, selectionKey: selectedKey };
  }, [cancel, clearedByEdit, isDisabled, multiple, open, selectedKey, selectedTitle]);

  const run = (typed: string, wait: number, page = typeof search === 'function' ? undefined : firstPage) => {
    cancel();
    const query = typed.trim();
    if (!query || isDisabled) {
      setResults({
        phase: 'idle',
        query: '',
        items: [],
        multiple,
        selectionKey: multiple ? '' : selectedKey,
      });
      return;
    }
    const invocation: SearchInvocation = {
      query,
      multiple,
      selectionKey: multiple ? '' : selectedKey,
    };
    pending.current = invocation;
    // Earlier results stay visible but unselectable until these arrive, so the list does not jump on every key.
    setResults((current) => ({
      phase: 'searching',
      query,
      items: current.items,
      ...(page && { page }),
      multiple,
      selectionKey: multiple ? '' : selectedKey,
    }));
    invocation.timer = setTimeout(() => {
      // Abort is advisory. Identity also retires work when a provider ignores its signal or resolves after unmount.
      if (pending.current !== invocation || isDisabled) return;
      const request = new AbortController();
      invocation.request = request;
      const complete = (
        phase: 'done' | 'failed',
        items: readonly EntityPickerSubject[],
        next?: string | null,
        error?: unknown,
      ) => {
        if (pending.current !== invocation || request.signal.aborted) return;
        pending.current = null;
        if (listRef.current) listRef.current.scrollTop = 0;
        const retryAt = error instanceof Error && 'retryAt' in error ? error.retryAt : undefined;
        setResults({
          phase,
          query,
          items,
          ...(page && { page, next: next ?? null }),
          ...(typeof retryAt === 'number' && Number.isFinite(new Date(retryAt).getTime()) && { retryAt }),
          ...(error instanceof Error &&
            'resultsPending' in error &&
            error.resultsPending === true && {
              resultsPending: true,
            }),
          multiple: invocation.multiple,
          selectionKey: invocation.selectionKey,
        });
      };
      const read = async () => {
        const { search, loadPage } = searchRef.current;
        if (!page && typeof search === 'function') return complete('done', await search(query, request.signal));
        if (!page || !loadPage) throw new Error('Missing search provider.');
        const seen = new Set(page.cursors);
        for (let reads = 1; ; reads++) {
          const { items, next } = await loadPage(query, request.signal, page.cursors.at(-1));
          if (pending.current !== invocation || request.signal.aborted) return;
          if (next !== null && (!next || seen.has(next))) throw new Error('Invalid continuation.');
          if (items.length || next === null || reads === 4) return complete('done', items, next);
          seen.add(next);
          await nextVisibleRead(request.signal);
          if (pending.current !== invocation) return;
          // Retry the position that failed. Back still points to the previous visible choices.
          page = { number: page.number, cursors: [...page.cursors.slice(0, -1), next] };
        }
      };
      void read().catch((error: unknown) => complete('failed', [], undefined, error));
    }, wait);
  };

  const change = (next: readonly EntityPickerSubject[]) => {
    if (isDisabled) return;
    const value = multiple ? [...next] : next.slice(0, 1);
    if (controlled === undefined) setInner(value);
    onValueChange?.(value);
  };

  const currentResults: Results =
    !isDisabled &&
    results.multiple === multiple &&
    results.query === inputText.trim() &&
    (multiple || results.selectionKey === selectedKey)
      ? results
      : {
          phase: 'idle' as const,
          query: '',
          items: [] as readonly EntityPickerSubject[],
          multiple,
          selectionKey: multiple ? '' : selectedKey,
        };
  // Base UI restores a selected label when an empty input's item collection changes. Keep an active single-select
  // draft separate from that selected value so clearing or editing the query stays a real input state.
  const singleValue = inputText === selectedTitle ? (selected[0] ?? null) : null;
  const displaySelection = preserveSelectionOnSearch ? selected[0] : singleValue;
  const selectedChoice =
    !multiple && displaySelection
      ? (entityPickerDistinction(displaySelection) ?? (choice?.key === selectedKey ? choice : null))
      : null;
  const resultPeers = entityPickerPeers(currentResults.items);
  const selectedPeers = entityPickerPeers(selected);

  // Rows in one list share a frame ratio so the covers align.
  const resultRatio = sharedRatio(currentResults.items);
  const selectedRatio = sharedRatio(selected);
  const busy = currentResults.phase === 'searching';
  const retryWaiting = useRetryWait(currentResults.phase === 'failed' ? currentResults.retryAt : undefined);
  const { page, next } = currentResults;
  const paged = !!page && (page.number > 1 || !!next);
  const exact = paged || !!page?.cursors.length;
  const suggestions = typeof search === 'function';
  const showAll =
    suggestions &&
    !page &&
    !!loadPage &&
    !!currentResults.query &&
    ((canSearchAll ?? search.canSearchAll)?.(currentResults.query) ?? true);
  const invalid = currentResults.phase === 'done' && !currentResults.items.length && !paged && !!validationMessage;
  const resultsPending = currentResults.phase === 'failed' && currentResults.resultsPending;
  const status =
    currentResults.phase === 'idle'
      ? t.hint
      : currentResults.phase === 'failed'
        ? resultsPending
          ? t.notReady
          : t.failed
        : busy
          ? t.searching
          : currentResults.items.length === 0
            ? paged
              ? t.emptyPage
              : validationMessage || (showAll ? t.noSuggestions : t.empty.replace('{query}', currentResults.query))
            : null;
  const suggestedQuery = suggestedSearch?.query?.trim();
  const Results = inlineResults ? 'div' : ComboboxContent;
  const expanded = currentResults.phase !== 'idle';
  const { previous: previousPage, following: nextPage } = pickerPages(page, next);
  useIsomorphicLayoutEffect(() => {
    const input = inputRef.current;
    if (
      inlineResults &&
      expanded &&
      (page || showAll) &&
      !busy &&
      input &&
      input === input.ownerDocument.activeElement
    ) {
      listRef.current?.parentElement?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }, [inlineResults, expanded, page, showAll, busy]);
  function move(position?: Position) {
    if (busy || isDisabled || !expanded) return;
    inputRef.current?.focus();
    run(currentResults.query, 0, position);
  }

  return (
    <div
      data-slot="entity-picker"
      className={cn('grid min-w-0 gap-3', className)}
      onKeyDownCapture={
        inlineResults && expanded
          ? (event) => {
              // An inline combobox lets Escape reach an enclosing dialog. Dismiss the results first.
              if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.stopPropagation();
              preserveClosingDraft.current = true;
              cancel();
              setResults({ phase: 'idle', query: '', items: [], multiple, selectionKey: multiple ? '' : selectedKey });
              inputRef.current?.focus();
            }
          : undefined
      }
    >
      <Combobox
        items={currentResults.items}
        name={name}
        required={required}
        filter={null}
        multiple={multiple}
        disabled={isDisabled}
        actionsRef={popup}
        {...(inlineResults ? { inline: expanded, open: expanded } : suggestedSearch && { open: open && !isDisabled })}
        onOpenChange={(next, details) => {
          if (next) preserveClosingDraft.current = false;
          if (!next && details.reason === 'escape-key' && pending.current) {
            cancel();
            setResults({ phase: 'idle', query: '', items: [], multiple, selectionKey: multiple ? '' : selectedKey });
          }
          if (!inlineResults) setOpen(next);
        }}
        value={multiple ? selected : singleValue}
        onValueChange={(next: EntityPickerSubject | EntityPickerSubject[] | null, details) => {
          if (isDisabled) return;
          if (preserveSelectionOnSearch && !multiple && next === null) {
            details.cancel();
            return;
          }
          const value = next === null ? [] : Array.isArray(next) ? [...next] : [next];
          const selectedIds = new Set(selected.map((subject) => subject.id));
          const additions = value.filter((subject) => !selectedIds.has(subject.id));
          const eligibleSubjects =
            currentResults.phase === 'done' ? new Set(currentResults.items) : new Set<EntityPickerSubject>();

          // Only a current, completed result may add a selection; removals and an explicit clear remain available.
          if (additions.some((subject) => !eligibleSubjects.has(subject))) return;
          if (!multiple && value[0] && !selectedIds.has(value[0].id) && !eligibleSubjects.has(value[0])) return;
          if (exact) {
            for (const [index, item] of value.entries()) {
              if (eligibleSubjects.has(item)) {
                value[index] = { ...item, distinction: entityPickerPageDistinction(item) };
              }
            }
          }
          if (!multiple && value[0]) {
            setChoice(
              entityPickerDistinction(value[0]) ??
                entityPickerDistinctions(currentResults.items, resultPeers).get(value[0].id) ??
                null,
            );
          }
          replacing.current = null;
          change(value);
        }}
        inputValue={inputText}
        onInputValueChange={(typed, details) => {
          if (details.reason === 'input-change' && !isDisabled) preserveClosingDraft.current = false;
          // An exit animation can finish after the parent has already re-enabled the picker.
          if (isDisabled || preserveClosingDraft.current) {
            details.cancel();
            return;
          }
          // Choosing an item writes its title into the box (or clears the box); neither is a new search.
          if (details.reason === 'item-press' || details.isItemPress) {
            if (!multiple) {
              cancel();
              setText(typed);
              setResults({ phase: 'idle', query: '', items: [], multiple, selectionKey: selectedKey });
            }
            return;
          }
          // Base UI emits a clear itself when the user empties the field. A direct replacement
          // (typing over a selection, paste or IME commit) need never pass through an empty input.
          if (
            details.reason === 'input-change' &&
            typed &&
            !multiple &&
            !preserveSelectionOnSearch &&
            selected.length &&
            typed !== selectedTitle &&
            replacing.current !== selectedKey
          ) {
            replacing.current = selectedKey;
            change([]);
          }
          // A caller can keep an explicit selection while looking for another item, or decline a
          // change. On dismissal reflect the actual selection instead of leaving a blank input.
          if (!multiple && selected.length && details.reason === 'input-clear' && !typed && !singleValue) {
            cancel();
            replacing.current = null;
            setText(selectedTitle);
            setResults({ phase: 'idle', query: '', items: [], multiple, selectionKey: selectedKey });
            return;
          }
          setText(typed);
          if (details.reason === 'input-change' || details.reason === 'input-clear') {
            run(typed, debounce);
          } else if (typed !== inputText) {
            cancel();
            setResults({
              phase: 'idle',
              query: '',
              items: [],
              multiple,
              selectionKey: multiple ? '' : selectedKey,
            });
          }
        }}
        itemToStringLabel={(subject: EntityPickerSubject) => subject.title}
        itemToStringValue={(subject: EntityPickerSubject) => subject.id}
        isItemEqualToValue={(a: EntityPickerSubject, b: EntityPickerSubject) => a.id === b.id}
      >
        <ComboboxInput
          ref={inputRef}
          id={inputId}
          aria-label={label}
          aria-invalid={!!errorId || invalid || undefined}
          aria-describedby={
            [selectedChoice && detailId, errorId, invalid && statusId].filter(Boolean).join(' ') || undefined
          }
          placeholder={placeholder}
          disabled={isDisabled}
          showTrigger={false}
          className="ui-touch-target w-full"
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.currentTarget.getAttribute('aria-expanded') !== 'true') return;
            const target = event.key === 'PageDown' ? nextPage : event.key === 'PageUp' ? previousPage : undefined;
            if (target) {
              event.preventDefault();
              move(target);
            }
            // The popup is portaled past the picker's other controls.
            const control = controlsRef.current?.querySelector<HTMLButtonElement>('button:enabled');
            if (event.key === 'Tab' && !event.shiftKey && control) {
              event.preventDefault();
              control.focus();
            }
          }}
        />
        <Results
          aria-busy={busy}
          className={cn(
            'flex min-w-0 flex-col',
            inlineResults && 'scroll-mb-[calc(var(--bottom-nav-height,0px)+0.75rem)]',
            inlineResults && !expanded && 'hidden',
          )}
        >
          {/* Results scroll, and a scrolling region needs a keyboard stop for assistive technology that does not follow the input. */}
          <ComboboxList
            ref={listRef}
            aria-label={label}
            className={cn('min-h-0', inlineResults && 'max-h-[min(13rem,30dvh)] rounded-xl border data-empty:border-0')}
            tabIndex={currentResults.items.length > 0 ? 0 : -1}
          >
            {(subject: EntityPickerSubject) => (
              <ComboboxItem
                key={subject.id}
                value={subject}
                disabled={busy || isDisabled}
                className="min-w-0 items-start gap-3 py-2"
              >
                {src && <ResultCover subject={subject} src={src} ratio={resultRatio} />}
                <ResultText subject={subject} peers={resultPeers.get(subject.id)} exact={exact} />
              </ComboboxItem>
            )}
          </ComboboxList>
          <div
            ref={controlsRef}
            onKeyDown={(event) => {
              if (
                event.key === 'Tab' &&
                event.shiftKey &&
                event.target === controlsRef.current?.querySelector('button:enabled')
              ) {
                event.preventDefault();
                inputRef.current?.focus();
              }
            }}
            className={cn(
              'flex shrink-0 flex-wrap items-center justify-center gap-2 px-2 text-center text-sm text-muted-foreground [overflow-wrap:anywhere]',
              (status || busy || paged || showAll || (page && suggestions)) && 'py-2',
            )}
          >
            {busy ? <Spinner role="presentation" aria-hidden="true" aria-label={undefined} /> : null}
            <span id={statusId} role="status" className={cn('min-w-0', resultsPending && 'basis-full')}>
              {status}
              {page && paged && !busy && <span className="block">{t.page.replace('{page}', String(page.number))}</span>}
            </span>
            {currentResults.phase === 'failed' && !isDisabled ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ui-control-sm"
                disabled={retryWaiting}
                onClick={() => {
                  if (!retryWaiting) move(page);
                }}
              >
                {t.retry}
              </Button>
            ) : null}
            {showAll && !busy && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ui-control-sm"
                onClick={() => move(firstPage)}
              >
                {t.all}
              </Button>
            )}
            {page && !busy && (
              <>
                {suggestions && page.number === 1 && (
                  <Button type="button" variant="ghost" size="sm" className="ui-control-sm" onClick={() => move()}>
                    {t.suggestions}
                  </Button>
                )}
                {previousPage && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ui-control-sm"
                    onClick={() => move(previousPage)}
                  >
                    {previousPage.number === 1 && page.number > 2 ? t.first : t.previous}
                  </Button>
                )}
                {currentResults.phase === 'failed' && previousPage && previousPage.number > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ui-control-sm"
                    onClick={() => move(firstPage)}
                  >
                    {t.first}
                  </Button>
                )}
                {nextPage && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ui-control-sm"
                    onClick={() => move(nextPage)}
                  >
                    {t.next}
                  </Button>
                )}
              </>
            )}
          </div>
        </Results>
      </Combobox>
      {selectedChoice && displaySelection && (
        <div id={detailId} className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
          <MetaLine items={resultFacts(displaySelection)} />
          {selectedChoice.preview && (
            <ShortIdentifier value={displaySelection.id} preview={selectedChoice.preview} labels={t.reference} />
          )}
        </div>
      )}
      {suggestedSearch && suggestedQuery && !selected.length && suggestedQuery !== inputText.trim() && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-control-sm justify-self-start"
          disabled={isDisabled}
          tabIndex={open ? -1 : undefined}
          onClick={() => {
            preserveClosingDraft.current = false;
            inputRef.current?.focus();
            setText(suggestedQuery);
            run(suggestedQuery, 0);
            if (!inlineResults) setOpen(true);
          }}
        >
          {suggestedSearch.label}
        </Button>
      )}
      {multiple ? (
        // Keep selection changes in a live region that stays available while Base UI scopes access to the popup.
        <div aria-live="polite" className={selected.length === 0 ? 'sr-only' : undefined}>
          {selected.length > 0 ? (
            <ul aria-label={t.selected} className="min-w-0 divide-y divide-border">
              {selected.map((subject) => (
                <li key={subject.id} className="flex min-w-0 items-start gap-3 py-2">
                  {src && <ResultCover subject={subject} src={src} ratio={selectedRatio} />}
                  <ResultText
                    subject={subject}
                    peers={selectedPeers.get(subject.id)}
                    selected
                    exact={entityPickerDistinction(subject)?.preview?.text === subject.id}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="ui-touch-target"
                    disabled={isDisabled}
                    aria-label={t.remove.replace(
                      '{title}',
                      selectedPeers.has(subject.id)
                        ? subject.title + ' · ' + shortenIdentifier(subject.id, selectedPeers.get(subject.id))
                        : subject.title,
                    )}
                    onClick={() => change(selected.filter((entry) => entry.id !== subject.id))}
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
