import { Popover, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { LocalPopoverContent } from '@rezics/ui/local-popover-content';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SelectionBar } from '@rezics/ui/selection-bar';
import { ListToolbar, ToolbarButton } from '@rezics/ui/toolbar';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ArrowRight, Bookmark, Expand, HardDrive, Folders, RefreshCw, Search, SlidersHorizontal } from 'lucide-react';
import { Check } from '../controls';
import type { ClipCursor, ClipFilters, Entry, SavedClip } from './saved';
import { setLimit } from './selection';
import { SetList, SetReview, unchanged, type Selection } from './sets';
import { FindCopies } from './find-copies';
import { SavedSelections } from './saved-selections';
import { HighlightReview } from './highlight-review';
import { pickedHighlight, type PickedHighlight } from './reading-note';
import { Backups } from './backups';
import { progress } from './position';
import { ReadingAction, ReadingFilters, ReadingNotice, readingChange, type ReadingChange } from './inbox';
import { inbox, stateNames } from './inbox-labels';
import { PassageInput } from './reader';
import { useCapture } from './services';
import { clipDates, clipTime } from './clip-time';

const labels = { selection: 'Passage', article: 'Article', citation: 'Citation', template: 'Template' };
const kinds = [
  { value: '', label: 'All types' },
  ...Object.entries(labels).map(([value, label]) => ({ value, label })),
];

export function ClipSummary({
  item,
  date = clipDates([item])[0]!,
  later = false,
}: {
  item: Entry;
  date?: ReturnType<typeof clipDates>[number];
  later?: boolean;
}) {
  return (
    <span className="clip-summary min-w-0">
      <strong dir="auto">{item.title.trim() || 'Untitled clip'}</strong>
      {item.address && (
        <small dir="ltr" className="clip-address">
          {item.address}
        </small>
      )}
      {item.originalTitle && <small dir="auto">Originally “{item.originalTitle}”</small>}
      <small>
        {item.site} · {labels[item.mode]} · {later && item.reading && `${inbox.queued} `}
        <time dateTime={date.at} title={clipTime(date.at)}>
          {date.when}
        </time>
        {date.reference && <bdi className="ms-1 font-mono">{date.reference}</bdi>}
        {item.reading && (
          <span className="clip-later">
            {' · '}
            {!later && !item.address && 'Read later · '}
            {stateNames[progress(item.reading)]}
            {item.resume && ' · ' + item.resume}
          </span>
        )}
      </small>
      {item.hasDraft && <small>Highlight draft</small>}
      {item.passage && (
        <span className="clip-excerpt" dir="auto">
          “{item.passage}”
        </span>
      )}
      {item.highlight && (
        <>
          <small className="clip-later">{item.highlight.label}</small>
          {item.highlight.note && (
            <span className="clip-line-note" dir="auto">
              {item.highlight.note}
            </span>
          )}
        </>
      )}
      {!!item.highlightCount && (
        <small>
          {item.highlightCount} {item.highlightCount === 1 ? 'highlight' : 'highlights'}
        </small>
      )}
      {item.subjectHint && <small>Subject · {item.subjectHint}</small>}
      {item.tags && <small>{item.tags}</small>}
      {item.matchedNote && <small>Match in private annotation</small>}
    </span>
  );
}

type Props = {
  active: boolean;
  editing: boolean;
  open: (item: SavedClip, later: boolean, start?: number) => void;
  openReviewClip: (item: SavedClip) => void;
  returnId?: string;
  receipt?: ReadingChange;
  setReceipt: (change?: ReadingChange) => void;
  webOrigin: string;
  libraryOnly?: boolean;
};

export function Saved({
  open,
  active,
  editing,
  openReviewClip,
  returnId,
  receipt,
  setReceipt,
  webOrigin,
  libraryOnly,
}: Props) {
  const { listClips, getClip, updateClip } = useCapture();
  const [writing, setWriting] = useState(false);
  const [anchor, setAnchor] = useState<{ id: string; index: number }>();
  const warning = useRef<HTMLParagraphElement>(null);
  const empty = useRef<HTMLParagraphElement>(null);
  const [picks, pick] = useState<PickedHighlight[]>([]);
  const [note, compose] = useState(false);
  const [kept, showSelections] = useState(false);
  const [origin, setOrigin] = useState('');
  const selectionsButton = useRef<HTMLButtonElement>(null);
  const [selection, change] = useState<Selection>({ ids: [] });
  const [resume, resumeAt] = useState<string>();
  const [finding, find] = useState(false);
  const findButton = useRef<HTMLButtonElement>(null);
  const [backup, showBackup] = useState(false);
  const backupButton = useRef<HTMLButtonElement>(null);
  const [review, reviewing] = useState(false);
  const [sets, browse] = useState(false);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<ClipFilters>({});
  const shelf = useRef<HTMLDivElement>(null);
  // Follow the rail's container query without remounting the paged set list.
  const [compact, setCompact] = useState(false);
  const rail = useCallback((host: HTMLDivElement | null) => {
    if (!host) return;
    const update = () => {
      const visible = host.getClientRects().length > 0;
      setCompact(!visible);
      if (visible) browse(false);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  const [version, refresh] = useState(0);
  const [history, page] = useState<ClipCursor[]>([]);
  const [result, setResult] = useState<Awaited<ReturnType<typeof listClips>>>();
  const [outside, markOutside] = useState(false);
  const [error, fail] = useState('');
  const [loading, wait] = useState(true);
  const [opening, select] = useState<Entry>();
  const [returnStart, setReturnStart] = useState<number>();
  const search = useRef<HTMLInputElement>(null);
  const target = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const focus = useRef<'return' | 'triage' | 'page' | 'review' | undefined>(returnId ? 'return' : undefined);
  const { ids, set } = selection;
  const selected = new Set(ids);
  const highlights = !!filters.highlights;
  const later = !!filters.later;
  const filtered = !!(filters.mode || filters.annotated || filters.tag?.trim());
  const canClear = (later || highlights) && (query || filtered || filters.progress || filters.singlePart);
  const entries = result?.entries ?? [];
  const dates = clipDates(entries, later);
  // If the action moved this copy out of the filter, continue at the gap it left.
  const currentIndex = entries.findIndex((entry) => entry.id === anchor?.id);
  const slot = currentIndex >= 0 ? currentIndex : Math.min(anchor?.index ?? 0, Math.max(0, entries.length - 1));
  const picked = new Set(picks.map((mark) => mark.key));
  const count = highlights ? picks.length : ids.length;
  const visible = entries.filter((item) =>
    item.highlight ? picked.has(pickedHighlight(item).key) : selected.has(item.id),
  ).length;
  const hidden = count - visible;
  const combined = ids.length + entries.length - visible;

  useEffect(() => {
    if (!active || finding || review || backup || editing || note || kept) {
      if (!active) reviewing(false);
      select(undefined);
      if (!finding && !review && !backup && !note && !kept) focus.current = 'return';
      setResult(undefined);
      wait(true);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    fail('');
    wait(true);
    const timer = setTimeout(
      () => {
        void listClips(query, history.at(-1), filters, signal)
          .then((next) => {
            if (signal.aborted) return;
            setResult(next);
          })
          .catch((error) => {
            if (!signal.aborted) fail(error.message);
          })
          .finally(() => {
            if (!signal.aborted) wait(false);
          });
      },
      (query || filters.tag) && !focus.current ? 150 : 0,
    );
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [active, finding, editing, listClips, query, filters, history, version, returnId, review, backup, note, kept]);

  useLayoutEffect(() => {
    if (!focus.current || loading || !active || editing || !result) return;
    // A reader can tab to Clear or Saved selections before the results arrive.
    if (focus.current === 'review' && highlights && document.activeElement !== document.body) {
      focus.current = undefined;
      return;
    }
    const returning = focus.current === 'return' && later && !!anchor && anchor.id === returnId;
    const triage = focus.current === 'triage' || returning;
    const buttons = results.current?.querySelectorAll<HTMLButtonElement>('button.entry');
    const next = triage ? (buttons?.[slot] ?? empty.current) : undefined;
    markOutside(!triage && focus.current === 'return' && !!returnId && !target.current);
    const row =
      (focus.current === 'page'
        ? buttons?.[0]
        : focus.current === 'review'
          ? reviewButton.current
          : focus.current === 'triage'
            ? next
            : (target.current ?? next)) ?? search.current;
    row?.focus();
    row?.scrollIntoView({ block: focus.current === 'page' ? 'start' : triage ? 'center' : 'nearest' });
    focus.current = undefined;
  }, [active, editing, loading, result, returnId, highlights, later, slot, anchor]);

  useLayoutEffect(() => {
    if (error && !writing) warning.current?.focus();
  }, [error, writing]);

  function clearReadingAction() {
    setAnchor(undefined);
    setReceipt(undefined);
  }

  async function updatePlace(item: Entry | ReadingChange, index: number, reading: SavedClip['reading'], undo = false) {
    setWriting(true);
    fail('');
    try {
      const current = await getClip(item.id);
      if (current.revision !== item.revision) throw Error(inbox.changed);
      const next = await updateClip({ ...current, reading });
      if ('duplicate' in next) throw Error(inbox.changed);
      setAnchor({ id: item.id, index });
      setReceipt(undo ? undefined : readingChange(next, current.reading));
      wait(true);
      focus.current = 'triage';
      refresh((v) => v + 1);
    } catch (error) {
      fail(error instanceof Error ? error.message : inbox.changed);
    } finally {
      setWriting(false);
    }
  }

  const notice = receipt && (
    <ReadingNotice
      change={receipt}
      disabled={!!opening || loading || !!error}
      undo={() => void updatePlace(receipt, slot, receipt.before, true)}
    />
  );

  function turn(next: ClipCursor[]) {
    clearReadingAction();
    markOutside(false);
    focus.current = 'page';
    page(next);
    wait(true);
  }

  function filter(next: ClipFilters, text = query) {
    clearReadingAction();
    select(undefined);
    markOutside(false);
    focus.current = undefined;
    if (next.highlights !== filters.highlights) setResult(undefined);
    setQuery(text);
    setFilters(next.later ? next : { ...next, progress: undefined, singlePart: undefined });
    page([]);
    wait(true);
  }

  useEffect(() => {
    if (!opening || !active) return;
    let current = true;
    void getClip(opening.id).then(
      (value) => {
        if (!current) return;
        select(undefined);
        if (later && !value.reading) {
          fail('This clip left Read later. Refresh or find it in All clips.');
          return;
        }
        if (later && opening.revision !== value.revision) {
          fail(inbox.changed);
          return;
        }
        if (opening.highlight && opening.highlight.revision !== value.revision) {
          fail('This clip changed. Refresh to see its current highlights.');
          return;
        }
        setReturnStart(opening.highlight?.start);
        open(value, later, opening.highlight?.start);
        window.scrollTo({ top: 0 });
      },
      (error) => {
        if (!current) return;
        select(undefined);
        fail(error.message);
      },
    );
    return () => {
      current = false;
    };
  }, [active, opening, getClip, open, later]);

  function choose(next: string[]) {
    change({ ids: next, set: next.length ? set : undefined });
  }

  function start(next: Selection) {
    select(undefined);
    resumeAt(undefined);
    change(next);
    browse(false);
    focus.current = undefined;
    reviewing(true);
    window.scrollTo({ top: 0 });
  }

  function emptyMessage() {
    if (history.length) return highlights ? 'No more highlights.' : 'No more saved clips.';
    if (query.trim() || filtered) {
      if (highlights) return 'No matching highlights. Try another phrase, note or source.';
      if (later) return 'No clips in Read later match. Try another search or clear filters.';
      return 'No saved clips match. Try another title, source, passage or tag.';
    }
    if (highlights) return 'No highlights yet. Open a saved copy and choose Highlight.';
    if (later && filters.progress === 'To read' && !filters.singlePart) return inbox.empty;
    if (later && (filters.progress || filters.singlePart))
      return 'No clips in Read later match. Try another search or clear filters.';
    if (later) return 'Read later is empty. Open a saved passage or article and choose Add to Read later.';
    return libraryOnly
      ? 'Highlight text on a page, open Connect in the side panel and choose New clip. Refresh here after saving.'
      : 'Choose New clip to save a passage, article or citation here.';
  }

  if (!active || editing) return null;
  if (kept)
    return (
      <SavedSelections
        count={picks.length}
        open={(name, restored) => {
          pick(restored);
          setOrigin(name);
          showSelections(false);
          compose(true);
          window.scrollTo(0, 0);
        }}
        back={() => {
          showSelections(false);
          requestAnimationFrame(() => selectionsButton.current?.focus());
        }}
      />
    );
  if (note)
    return (
      <HighlightReview
        origin={origin}
        picks={picks}
        change={pick}
        webOrigin={webOrigin}
        back={() => {
          setOrigin('');
          focus.current = 'review';
          compose(false);
        }}
      />
    );
  if (backup)
    return (
      <Backups
        openSet={
          !ids.length || unchanged(selection)
            ? (set) => {
                showBackup(false);
                filter({}, '');
                start({ set, ids: set.ids });
              }
            : undefined
        }
        back={(restored) => {
          showBackup(false);
          if (restored) filter({}, '');
          requestAnimationFrame(() => backupButton.current?.focus());
        }}
      />
    );
  if (review)
    return (
      <SetReview
        selection={selection}
        change={change}
        webOrigin={webOrigin}
        open={(clip) => {
          resumeAt(clip.id);
          openReviewClip(clip);
        }}
        returnId={resume}
        back={() => {
          focus.current = 'review';
          reviewing(false);
        }}
      />
    );

  const library = (
    <section inert={writing} hidden={finding} className="stack clip-library">
      <div className="row justify-between">
        <h1>Clip library</h1>
        <div className="row clip-files">
          <Button
            ref={backupButton}
            className="ui-control-sm clip-backups"
            size="sm"
            variant="outline"
            aria-label="Backups"
            title="Backups"
            onClick={() => {
              select(undefined);
              showBackup(true);
            }}
          >
            <HardDrive aria-hidden />
            <span>Backups</span>
          </Button>
          {later && (
            <PassageInput
              open={(item) => {
                select(undefined);
                open(item, true);
                window.scrollTo(0, 0);
              }}
            />
          )}
          {!libraryOnly && (
            <a
              href="./index.html?clips"
              target="_blank"
              rel="noreferrer noopener"
              className="clip-expand"
              aria-label="Open in tab"
              title="Open in tab"
            >
              <Expand aria-hidden /> <span>Open in tab</span>
            </a>
          )}
          <Button
            size="icon-sm"
            className="ui-touch-target"
            variant="ghost"
            aria-label="Refresh saved clips"
            onClick={() => refresh(version + 1)}
          >
            <RefreshCw />
          </Button>
        </div>
      </div>
      <div ref={shelf} className="clip-shelf">
        <div className="stack">
          <div className="row clip-views" role="group" aria-label="Clip view">
            <Button
              className="ui-control-sm"
              size="sm"
              variant="ghost"
              aria-pressed={!later && !highlights}
              onClick={() => filter({ ...filters, later: false, highlights: false })}
            >
              All clips
            </Button>
            <Button
              className="ui-control-sm"
              size="sm"
              variant="ghost"
              aria-pressed={later}
              onClick={() =>
                filter({ ...filters, later: true, highlights: false, progress: later ? filters.progress : 'To read' })
              }
            >
              Read later
            </Button>
            <Button
              className="ui-control-sm"
              size="sm"
              variant="ghost"
              aria-pressed={highlights}
              onClick={() => filter({ ...filters, later: false, highlights: true })}
            >
              Highlights
            </Button>
            <Button
              ref={findButton}
              size="sm"
              variant="outline"
              className="ui-control-sm"
              onClick={() => {
                select(undefined);
                find(true);
                window.scrollTo(0, 0);
              }}
            >
              Find text
            </Button>
          </div>
          <ListToolbar
            label="Find saved clips"
            className="clip-tools"
            filters={
              <>
                <div className="search">
                  <Search size={16} aria-hidden />
                  <Input
                    ref={search}
                    type="search"
                    aria-label={highlights ? 'Search highlights and notes' : 'Search saved clips'}
                    placeholder={highlights ? 'Highlights or notes' : 'Words, title or tag'}
                    maxLength={4096}
                    value={query}
                    onChange={(e) => filter(filters, e.currentTarget.value)}
                  />
                </div>
                <Popover>
                  <PopoverTrigger
                    render={
                      <ToolbarButton label="Filters" icon={<SlidersHorizontal />} compact aria-pressed={filtered} />
                    }
                  />
                  <LocalPopoverContent container={shelf} className="w-80" align="end" aria-label="Filters">
                    <div className="clip-filters">
                      <ChoiceField
                        aria-label="Clip type"
                        value={filters.mode ?? ''}
                        items={kinds}
                        onValueChange={(value) =>
                          filter({ ...filters, mode: (value || undefined) as ClipFilters['mode'] })
                        }
                      />
                      <Input
                        aria-label="Exact tag"
                        placeholder="Exact tag"
                        maxLength={256}
                        value={filters.tag ?? ''}
                        onChange={(e) => filter({ ...filters, tag: e.currentTarget.value })}
                      />
                      <Check checked={!!filters.annotated} set={(annotated) => filter({ ...filters, annotated })}>
                        Has annotation
                      </Check>
                      {filtered && (
                        <Button
                          className="ui-control-sm"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            filter({ later, highlights, progress: filters.progress, singlePart: filters.singlePart })
                          }
                        >
                          Clear filters
                        </Button>
                      )}
                    </div>
                  </LocalPopoverContent>
                </Popover>
              </>
            }
            actions={
              <PopoverTrigger
                render={
                  <ToolbarButton
                    className="clip-set-toggle"
                    label="Sets"
                    icon={<Folders />}
                    aria-label="Research sets"
                    title="Research sets"
                  />
                }
              />
            }
          />
          {later && <ReadingFilters filters={filters} change={filter} />}
          {filtered && (
            <div className="row justify-between">
              <small>
                {[filters.mode && labels[filters.mode], filters.tag?.trim(), filters.annotated && 'Has annotation']
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              <Button
                className="ui-control-sm"
                variant="ghost"
                size="sm"
                onClick={() =>
                  filter({ later, highlights, progress: filters.progress, singlePart: filters.singlePart })
                }
              >
                Clear filters
              </Button>
            </div>
          )}
        </div>
        <div className="clip-sets-rail" ref={rail}>
          <SetList
            popup={compact ? shelf : undefined}
            replace={!!ids.length && !unchanged(selection)}
            select={(set) => start({ set, ids: set.ids })}
            removed={(deleted) => {
              if (set?.key === deleted.key) change({ ids });
            }}
          />
        </div>
        <div className="stack clip-results">
          {highlights && (
            <div className="row justify-between">
              <small>Check up to {setLimit} highlights for a reading note.</small>
              <Button
                ref={selectionsButton}
                className="ui-control-sm"
                size="sm"
                variant="outline"
                onClick={() => showSelections(true)}
              >
                <Bookmark aria-hidden /> Saved selections
              </Button>
            </div>
          )}
          {!!count && (
            <SelectionBar
              ariaLabel={highlights ? 'Selected highlights' : 'Selected clips'}
              count={count}
              label={(count) => (
                <>
                  <strong>{count} selected</strong>
                  {!!hidden && !loading && (
                    <small>
                      {hidden} {highlights ? 'elsewhere' : 'selected elsewhere'}
                    </small>
                  )}
                </>
              )}
              statusMessage={
                highlights
                  ? count === setLimit && <small>Limit reached. Remove a highlight to choose another.</small>
                  : (set || ids.length === setLimit) && (
                      <>
                        {set && (
                          <strong dir="auto">
                            {set.name}
                            {!unchanged(selection) && ' · Unsaved changes'}
                          </strong>
                        )}
                        {ids.length === setLimit && <small>Selection full. Remove a clip to add another.</small>}
                      </>
                    )
              }
              bottomOffset="auto"
              actions={null}
              moreLabel="More actions"
              primaryAction={
                <Button
                  size="sm"
                  className="ui-control-sm"
                  ref={reviewButton}
                  onClick={() => {
                    if (!highlights) return start(selection);
                    select(undefined);
                    compose(true);
                    window.scrollTo(0, 0);
                  }}
                >
                  {highlights ? 'Reading note' : 'Review'} <ArrowRight aria-hidden />
                </Button>
              }
              cancelLabel="Clear"
              onCancel={() => {
                if (highlights) pick([]);
                else choose([]);
                search.current?.focus();
              }}
            />
          )}
          {outside && !loading && !!entries.length && !error && (
            <div className="row">
              <p role="status">
                {highlights
                  ? 'That highlight is outside the current results.'
                  : 'That clip is outside the current results.'}
              </p>
              {(history.length > 0 || filtered || query || later || highlights) && (
                <Button
                  className="ui-control-sm"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    filter({}, '');
                    focus.current = 'return';
                  }}
                >
                  Show all clips
                </Button>
              )}
            </div>
          )}
          {error && (
            <div className="row">
              <p role="alert" ref={warning} tabIndex={-1}>
                {error}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="ui-control-sm"
                onClick={() => {
                  clearReadingAction();
                  refresh(version + 1);
                }}
              >
                Refresh
              </Button>
            </div>
          )}
          {loading && (
            <p role="status" className={result ? 'sr-only' : undefined}>
              Loading clips…
            </p>
          )}
          {result && !loading && !error && !entries.length && (
            <div className="stack">
              {notice}
              <p ref={empty} tabIndex={-1} role="status">
                {emptyMessage()}
              </p>
              {(query || filtered || later || highlights) && (
                <Button
                  className="ui-control-sm"
                  variant="outline"
                  size="sm"
                  onClick={() => filter(canClear ? { later, highlights } : {}, '')}
                >
                  {canClear ? 'Clear search and filters' : 'Show all clips'}
                </Button>
              )}
            </div>
          )}
          {result && !!entries.length && (
            <div>
              {!highlights && (
                <div className="row justify-between clip-page">
                  <Check
                    checked={visible === entries.length}
                    disabled={loading || !!error || combined > setLimit}
                    set={(all) =>
                      choose(
                        all
                          ? [...new Set([...ids, ...entries.map((entry) => entry.id)])]
                          : ids.filter((id) => !entries.some((entry) => entry.id === id)),
                      )
                    }
                  >
                    Select page
                  </Check>
                  <small>{combined > setLimit ? 'Up to ' + setLimit + ' per set' : 'On this device'}</small>
                </div>
              )}
              <div ref={results} aria-busy={loading}>
                {entries.map((item, index) => {
                  const mark = item.highlight && pickedHighlight(item);
                  const checked = mark ? picked.has(mark.key) : selected.has(item.id);
                  return (
                    <Fragment key={item.id + '/' + item.highlight?.start}>
                      {slot === index && notice}
                      <div className="listing clip-row" data-selected={checked}>
                        {mark ? (
                          <Check
                            checked={checked}
                            disabled={loading || !!error || (!checked && picks.length >= setLimit)}
                            set={(on) => pick(on ? [...picks, mark] : picks.filter((p) => p.key !== mark.key))}
                          >
                            <span className="sr-only">
                              Select highlight · {item.title} · {item.host} · {new Date(item.captured).toLocaleString()}{' '}
                              · {mark.label} · {mark.exact}
                            </span>
                          </Check>
                        ) : (
                          <Check
                            checked={selected.has(item.id)}
                            disabled={loading || !!error || (!selected.has(item.id) && ids.length >= setLimit)}
                            set={(add) => choose(add ? [...ids, item.id] : ids.filter((id) => id !== item.id))}
                          >
                            <span className="sr-only">
                              Select {item.title} · {item.host} · {labels[item.mode]} ·{' '}
                              {new Date(item.captured).toLocaleString()} · {item.passage}
                            </span>
                          </Check>
                        )}
                        <Button
                          variant="ghost"
                          className="entry"
                          ref={
                            returnId === item.id && (!highlights || returnStart === item.highlight?.start)
                              ? target
                              : undefined
                          }
                          disabled={!!opening || loading}
                          onClick={() => {
                            clearReadingAction();
                            if (later) setAnchor({ id: item.id, index });
                            select(item);
                          }}
                        >
                          <ClipSummary item={item} date={dates[index]} later={later} />
                          {!later && !item.canQueue && <ArrowRight aria-hidden />}
                        </Button>
                        {(later || item.canQueue) && (
                          <ReadingAction
                            item={item}
                            context={[item.site, dates[index]?.when, dates[index]?.reference]
                              .filter(Boolean)
                              .join(' · ')}
                            disabled={!!opening || loading || !!error}
                            change={(reading) => void updatePlace(item, index, reading)}
                          />
                        )}
                      </div>
                    </Fragment>
                  );
                })}
              </div>
            </div>
          )}
          {(!!history.length || result?.next) && (
            <div className="row justify-between">
              <Button
                className="ui-control-sm"
                variant="outline"
                size="sm"
                disabled={!history.length || loading}
                onClick={() => turn(history.slice(0, -1))}
              >
                Previous
              </Button>
              <span>Page {history.length + 1}</span>
              <Button
                className="ui-control-sm"
                variant="outline"
                size="sm"
                disabled={!result?.next || loading}
                onClick={() => turn([...history, result!.next!])}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
  return (
    <>
      {finding && (
        <FindCopies
          initial={query}
          back={() => {
            find(false);
            requestAnimationFrame(() => findButton.current?.focus());
          }}
        />
      )}
      <Popover open={sets} onOpenChange={browse}>
        {library}
      </Popover>
    </>
  );
}
