import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Toggle } from '@rezics/ui/shadcn/toggle';
import { CheckSquare, Square, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LocalSession } from './local-session.ts';
import { useManuscriptList } from './manuscript-list.ts';
import type { Section } from '@rezics/document/markdown-outline';
import { PassageNavigation } from './passage-navigation.tsx';
import { opening, placement, prepareProof, sectionContext, sectionTitle, toggleSection } from './proof-selection.ts';
import { WholeText } from './whole-text.tsx';

const pageSize = 40;

function useSections(source: string) {
  const [sections, setSections] = useState<Section[] | null>();
  useEffect(() => {
    if (sections !== undefined) return;
    let worker: Worker | undefined;
    try {
      worker = new Worker(new URL('./outline.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Section[]>) => setSections(data);
      worker.onerror = worker.onmessageerror = () => setSections(null);
      worker.postMessage({ source, proof: true });
    } catch {
      setSections(null);
    }
    return () => worker?.terminate();
  }, [source, sections]);
  return { sections, retry: () => setSections(undefined) };
}

function range(item: Section) {
  return item.line === item.lastLine ? 'Line ' + item.line : 'Lines ' + item.line + '–' + item.lastLine;
}

function ChapterChoice({
  item,
  selected,
  source,
  active,
  onToggle,
}: {
  item: Section;
  selected: Section[];
  source: string;
  active: boolean;
  onToggle: () => void;
}) {
  const { checked, overlap } = placement(selected, item);
  return (
    <Button
      variant="ghost"
      className="ui-control grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0 rounded-lg p-2 text-start font-normal ring-inset aria-current:bg-muted aria-pressed:bg-muted/60"
      aria-pressed={checked}
      aria-current={active || undefined}
      aria-disabled={!!overlap}
      tabIndex={active ? 0 : -1}
      onClick={onToggle}
    >
      {checked ? (
        <CheckSquare aria-hidden className="row-span-2" />
      ) : (
        <Square aria-hidden className="row-span-2 text-muted-foreground" />
      )}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="text-xs text-muted-foreground tabular-nums">
          H{item.level} · #{item.number}
        </span>
        <bdi className="min-w-0 flex-1 truncate font-semibold">{sectionTitle(item) || 'Untitled heading'}</bdi>
        <span className="text-xs text-muted-foreground tabular-nums">{range(item)}</span>
      </span>
      <span className="min-w-0 truncate text-xs text-muted-foreground">
        {item.parent && (
          <>
            <bdi>{sectionContext(item)}</bdi> ·{' '}
          </>
        )}
        {overlap ? (
          'Overlaps selection at line ' + overlap.line
        ) : item.descendants ? (
          'Includes ' + item.descendants + (item.descendants === 1 ? ' subheading' : ' subheadings')
        ) : (
          <bdi>{opening(source, item)}</bdi>
        )}
      </span>
    </Button>
  );
}

function ChapterOrder({
  selected,
  current,
  read,
}: {
  selected: Section[];
  current: number;
  read: (index: number) => void;
}) {
  const start = Math.floor(current / pageSize) * pageSize;
  const { list, navigate } = useManuscriptList({
    active: current,
    total: selected.length,
    pageSize,
    results: selected,
    choose: read,
    onEnter: () => read(current),
  });
  return (
    <ol
      ref={list}
      onKeyDown={navigate}
      aria-label="Proof order"
      start={start + 1}
      className="hidden w-56 overflow-auto overscroll-contain border-e pe-2 min-[48rem]:block"
    >
      {selected.slice(start, start + pageSize).map((item, index) => (
        <li key={item.from}>
          <Button
            variant="ghost"
            className="ui-control grid w-full grid-cols-1 gap-0.5 rounded-lg p-2 text-start font-normal ring-inset aria-[current=step]:bg-muted"
            aria-current={current === start + index ? 'step' : undefined}
            tabIndex={current === start + index ? 0 : -1}
            onClick={() => read(start + index)}
          >
            <span className="truncate font-semibold">
              {start + index + 1}. <bdi>{sectionTitle(item) || 'Untitled heading'}</bdi>
            </span>
            {item.parent && <bdi className="truncate text-xs text-muted-foreground">{sectionContext(item)}</bdi>}
            <span className="text-xs text-muted-foreground tabular-nums">
              H{item.level} · #{item.number} · {range(item)}
            </span>
          </Button>
        </li>
      ))}
    </ol>
  );
}

function errorMessage(reason: unknown) {
  switch (reason) {
    case 'destination-exists':
      return 'That name is taken. Choose a new file for the proof.';
    case 'too-large':
      return 'This proof exceeds 16 MB. Choose fewer chapters.';
    case 'unsupported-extension':
      return 'Use a new .md or .markdown file.';
    case 'proof-unverified':
      return 'The file was written but could not be verified. Check it before sharing.';
    default:
      return 'Couldn’t save the proof. Check write permission or choose another folder.';
  }
}

export function ProofDialog({ session, onClose }: { session: LocalSession; onClose: () => void }) {
  const [source] = useState(() => session.source);
  const { sections, retry } = useSections(source);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Section[]>([]);
  const [onlySelected, setOnlySelected] = useState(false);
  const [position, choose] = useState(0);
  const [review, setReview] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const [error, setError] = useState('');
  const stale = source !== session.source;
  const reviewing = review !== null;
  const current = reviewing ? selected[review] : undefined;
  const proof = useMemo(() => (reviewing ? prepareProof(source, selected) : null), [source, selected, reviewing]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return !sections || !needle
      ? (sections ?? [])
      : sections.filter((item) => item.title.toLowerCase().includes(needle));
  }, [sections, query]);
  const matches = onlySelected ? selected : filtered;
  const active = Math.min(position, matches.length - 1);
  const start = Math.floor(Math.max(0, active) / pageSize) * pageSize;
  const end = Math.min(start + pageSize, matches.length);
  const { search, list, move, navigate } = useManuscriptList({
    active,
    total: matches.length,
    pageSize,
    results: reviewing ? selected : matches,
    choose,
    onEnter: () => toggle(matches[active]!, active),
  });
  const reading = useRef<HTMLDivElement>(null);

  // Keep keyboard navigation in the dialog if its focused row or text page was replaced.
  useLayoutEffect(() => {
    if (document.activeElement !== document.body) return;
    if (reviewing) reading.current?.querySelector('pre')?.focus({ preventScroll: true });
    else search.current?.focus();
  }, [review, onlySelected, selected, saved, saving]);

  function toggle(item: Section, index: number) {
    const changed = toggleSection(selected, item);
    if (!changed.length) setOnlySelected(false);
    choose(index);
    setSelected(changed);
  }

  async function save() {
    if (saving || !proof || session.pending || session.source !== source) return;
    setSaving(true);
    setError('');
    try {
      setSaved(await session.saveProof(proof));
    } catch (reason) {
      setUnverified(reason === 'proof-unverified');
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="proof-dialog flex h-[min(42rem,calc(100dvh-1rem))] max-w-[calc(100%-1rem)] flex-col gap-2 overflow-auto p-4 sm:max-w-[min(56rem,calc(100%-2rem))] sm:gap-3 sm:p-6"
        initialFocus={search}
        onKeyDownCapture={(event) => {
          // Let the IME own confirmation and cancellation of a candidate.
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) event.stopPropagation();
        }}
        onKeyDown={(event) => {
          if (!reviewing) return navigate(event);
          if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
          if (event.key === 'ArrowRight') setReview(Math.min(selected.length - 1, review + 1));
          else if (event.key === 'ArrowLeft') setReview(Math.max(0, review - 1));
          else return;
          event.preventDefault();
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <DialogTitle className="min-w-0 truncate font-semibold">
            {reviewing ? 'Review proof' : 'Choose chapters'} · <bdi>{session.name}</bdi>
          </DialogTitle>
          <Button
            variant="ghost"
            size="icon-sm"
            className="ui-touch-target"
            aria-label="Close proof"
            title="Close (Esc)"
            disabled={saving}
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        </div>
        {stale ? (
          <p role="alert">The draft changed. Close this proof and choose the chapters again.</p>
        ) : reviewing && current && proof ? (
          <>
            <div className="flex items-center justify-between gap-1 border-y py-1">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  <span className="text-xs text-muted-foreground">
                    H{current.level} · #{current.number}
                  </span>{' '}
                  <bdi>{sectionTitle(current) || 'Untitled heading'}</bdi>
                </p>
                <p className="flex items-baseline gap-2 text-xs text-muted-foreground tabular-nums">
                  {current.parent && <bdi className="truncate">{sectionContext(current)}</bdi>}
                  <span className="shrink-0">{range(current)}</span>
                </p>
              </div>
              <div className="w-44 max-[30rem]:w-32">
                <PassageNavigation
                  previous="Previous chapter"
                  next="Next chapter"
                  arrowKeys
                  onPrevious={review ? () => setReview(review - 1) : undefined}
                  onNext={review + 1 < selected.length ? () => setReview(review + 1) : undefined}
                >
                  <span className="max-[30rem]:sr-only">Chapter </span>
                  {review + 1} of {selected.length}
                </PassageNavigation>
              </div>
            </div>
            <div className="flex min-h-24 flex-1 gap-3" ref={reading}>
              {selected.length > 1 && <ChapterOrder selected={selected} current={review} read={setReview} />}
              <WholeText key={current.from} label="Markdown in this chapter" source={proof.parts[review]!} />
            </div>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            {saved || unverified ? (
              <DialogFooter className="flex-row flex-wrap items-center justify-end">
                {saved && (
                  <p role="status" className="me-auto min-w-0 wrap-anywhere">
                    Saved and verified{' '}
                    <strong>
                      <bdi>{saved}</bdi>
                    </strong>
                    . Your draft is still open.
                  </p>
                )}
                <Button className="ui-control" onClick={onClose}>
                  Done
                </Button>
              </DialogFooter>
            ) : (
              <DialogFooter className="flex-row flex-wrap items-center justify-between gap-1">
                <span className="me-auto text-xs text-muted-foreground max-sm:hidden">
                  Only the selected text goes into the new file.
                </span>
                <Button
                  className="ui-control"
                  variant="outline"
                  disabled={saving}
                  onClick={() => {
                    setReview(null);
                    setError('');
                  }}
                >
                  Edit selection
                </Button>
                <Button className="ui-control" disabled={saving} onClick={save}>
                  {saving ? 'Saving…' : 'Save proof…'}
                </Button>
              </DialogFooter>
            )}
          </>
        ) : (
          <>
            <p className="text-muted-foreground">Includes subheadings and unsaved edits, in manuscript order.</p>
            <div className="flex items-center gap-2">
              <Input
                ref={search}
                type="search"
                aria-label="Find a chapter"
                placeholder="Find a heading"
                className="min-w-0 flex-1"
                value={onlySelected ? '' : query}
                onChange={(event) => {
                  setOnlySelected(false);
                  setQuery(event.target.value);
                  choose(0);
                }}
              />
              <Toggle
                className="ui-touch-target shrink-0 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                variant="outline"
                pressed={onlySelected}
                disabled={!selected.length}
                onPressedChange={(value) => {
                  setOnlySelected(value);
                  choose(0);
                }}
              >
                Selected ({selected.length})
              </Toggle>
            </div>
            {matches.length ? (
              <ol
                ref={list}
                aria-label={onlySelected ? 'Proof order' : 'Chapters'}
                start={start + 1}
                className="min-h-20 flex-1 overflow-auto overscroll-contain border-y py-1"
              >
                {matches.slice(start, end).map((item, index) => (
                  <li key={item.from}>
                    <ChapterChoice
                      source={source}
                      item={item}
                      selected={selected}
                      active={active === start + index}
                      onToggle={() => toggle(item, start + index)}
                    />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="flex-1 py-3 text-muted-foreground" role="status">
                {sections === undefined ? (
                  'Reading the outline…'
                ) : sections === null ? (
                  <>
                    Couldn’t read headings.{' '}
                    <Button variant="link" onClick={retry}>
                      Retry
                    </Button>
                  </>
                ) : sections.length ? (
                  'No matching headings.'
                ) : (
                  'Add a Markdown heading such as ## Chapter in Source to start a proof.'
                )}
              </p>
            )}
            <DialogFooter className="flex-row flex-wrap items-center justify-end">
              <div className="me-auto">
                {matches.length > pageSize ? (
                  <PassageNavigation
                    previous="Previous chapters"
                    next="Next chapters"
                    onPrevious={start ? () => move(start - pageSize) : undefined}
                    onNext={end < matches.length ? () => move(end) : undefined}
                  >
                    {start + 1}–{end} of {matches.length}
                  </PassageNavigation>
                ) : (
                  <span role="status" className="text-xs text-muted-foreground">
                    {matches.length} {matches.length === 1 ? 'heading' : 'headings'}
                  </span>
                )}
              </div>
              <Button className="ui-control max-[30rem]:hidden" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button className="ui-control" disabled={!selected.length} onClick={() => setReview(0)}>
                Review proof
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
