import type { Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { CheckSquare, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Toggle } from '@rezics/ui/shadcn/toggle';
import { PassageNavigation } from './passage-navigation.tsx';
import { PassageSearch, queryLimit, pageSize } from './passage-search.ts';
import { useManuscriptList } from './manuscript-list.ts';
import { ReplacementReview } from './replacement-review.tsx';
import { choiceLimit, literal, proposeReplacement, type Proposal } from './replace-pass.ts';

function Passage({ search, from, insert }: { search: PassageSearch; from: number; insert?: string }) {
  const { line, column, before, text, after } = search.passage(from);
  return (
    <>
      <span className="text-xs text-muted-foreground tabular-nums">
        Line {line} · Col {column}
      </span>
      <bdi className="min-w-0 wrap-anywhere whitespace-pre-wrap">
        {before}
        {insert && insert !== text ? (
          <>
            <del className="text-muted-foreground">{text}</del>{' '}
            <ins className="bg-destination/20 font-bold text-foreground no-underline">{insert}</ins>
          </>
        ) : (
          <mark className="bg-destination/20 font-bold text-foreground">{text}</mark>
        )}
        {after}
      </bdi>
    </>
  );
}

export function FindDialog({
  view,
  onCancel,
  onJump,
  onReplace,
  onFinish,
}: {
  view: EditorView;
  onCancel: () => void;
  onJump: (from: number, to: number) => void;
  onReplace: (transaction: Transaction, remember: boolean) => void;
  onFinish: () => void;
}) {
  const [{ doc, caret, edited }, setDraft] = useState(() => ({
    doc: view.state.doc,
    caret: view.state.selection.main.from,
    edited: false,
  }));
  const [query, setQuery] = useState(() => {
    const { from, to } = view.state.selection.main;
    const selected = to - from <= queryLimit ? doc.sliceString(from, to) : '';
    return literal(selected) ? selected : '';
  });
  const [matchCase, setMatchCase] = useState(false);
  const [result, setResult] = useState<{ index: PassageSearch; matchCase: boolean } | null>();
  const [active, setActive] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const [retry, setRetry] = useState(0);
  const [replacing, setReplacing] = useState(false);
  const [insert, setInsert] = useState('');
  const [chosen, setChosen] = useState<Set<number>>(() => new Set());
  const [review, setReview] = useState<Proposal>();
  const [error, setError] = useState('');
  const [composing, setComposing] = useState(false);
  const jumping = useRef(false);
  const stale = view.state.doc !== doc;
  const ready =
    !stale && result?.index.doc === doc && result.index.query === query && result.matchCase === matchCase
      ? result.index
      : undefined;
  const total = ready?.total ?? 0;
  const start = Math.floor(active / pageSize) * pageSize;
  const offsets = useMemo(() => (review ? [] : (ready?.page(start, pageSize) ?? [])), [ready, start, review]);
  const current = offsets[active - start];
  const { search, list, move, navigate } = useManuscriptList({
    active,
    total,
    pageSize,
    results: offsets,
    choose: (position) => {
      setAtEnd(false);
      setError('');
      setActive(position);
    },
    onEnter: () => choose(active),
  });

  useEffect(() => {
    if (!query || !literal(query) || stale) return;
    let index: PassageSearch | undefined;
    function scan() {
      try {
        index ??= new PassageSearch(doc, query, matchCase);
        if (!index.scan(caret)) {
          timer = setTimeout(scan, 0);
          return;
        }
        // Mirabel still contains Mira. Never silently start replacing
        // inside earlier edits when advancing past the final occurrence.
        setAtEnd(edited && index.total > 0 && index.first === undefined);
        setActive(index.first ?? 0);
        setResult({ index, matchCase });
      } catch {
        setResult(null);
      }
    }
    let timer = setTimeout(scan, doc.length > 256_000 ? 120 : 0);
    return () => clearTimeout(timer);
  }, [doc, caret, query, matchCase, retry, stale, edited]);

  function reset() {
    setResult(undefined);
    setError('');
    setChosen(new Set());
  }

  function close() {
    if (!edited) return onCancel();
    jumping.current = true;
    onFinish();
  }

  function choose(position: number) {
    const offset = offsets[position - start];
    if (offset === undefined || view.state.doc !== ready?.doc || composing || view.composing || view.state.readOnly)
      return;
    if (!replacing) {
      jumping.current = true;
      onJump(offset, offset + query.length);
      return;
    }
    setAtEnd(false);
    setActive(position);
    setError('');
    const next = new Set(chosen);
    if (!next.delete(offset)) {
      if (next.size >= choiceLimit) return setError('Review up to 1,000 matches at once.');
      next.add(offset);
    }
    setChosen(next);
  }

  function replace(scope: 'next' | 'selected') {
    if (!ready || composing || view.compositionStarted || current === undefined || view.state.doc !== doc) return;
    if (scope === 'next' && atEnd) {
      setAtEnd(false);
      move(0);
      return;
    }
    const positions = scope === 'next' ? [current] : [...chosen].sort((a, b) => a - b);
    const proposal = proposeReplacement(view.state, ready, positions, insert);
    if (typeof proposal === 'string') return setError(proposal);
    if (scope === 'selected') return setReview(proposal);
    const { transaction } = proposal;
    onReplace(transaction, !edited);
    reset();
    setDraft({ doc: transaction.newDoc, caret: transaction.newSelection.main.to, edited: true });
  }

  function apply(proposal: Proposal) {
    if (composing || view.compositionStarted || view.state.readOnly || view.state !== proposal.transaction.startState)
      return;
    onReplace(proposal.transaction, !edited);
    jumping.current = true;
    onFinish();
  }

  function status() {
    if (stale) return 'The draft changed. Reopen Find to search again.';
    if (error) return error;
    if (replacing && !literal(insert)) return 'Use one line of up to 256 characters for the replacement.';
    if (!query) return 'Search the whole Markdown source, including unsaved edits.';
    if (!literal(query)) return 'Search for one line of up to 256 characters.';
    if (result === null)
      return (
        <>
          Couldn’t search this draft.{' '}
          <Button
            variant="link"
            size="sm"
            type="button"
            onClick={() => {
              setResult(undefined);
              setRetry(retry + 1);
            }}
          >
            Retry
          </Button>
        </>
      );
    if (!ready) return 'Searching…';
    if (!total) return 'No matches in this draft.';
    if (!replacing) return 'Match ' + (active + 1) + ' of ' + total + ' · Enter to open in Source';
    if (chosen.size) return chosen.size + ' of ' + total + ' selected';
    if (atEnd) return 'End of draft. Earlier matches remain.';
    if (insert && current !== undefined) {
      const { line, column } = ready.passage(current);
      const count = total > choiceLimit ? 'Choose up to 1,000' : active + 1 + ' of ' + total;
      return count + ' · Line ' + line + ' · Col ' + column;
    }
    return (
      <>
        Match {active + 1} of {total} · {total > choiceLimit ? 'Choose up to 1,000' : 'Select to review'}
      </>
    );
  }

  const canReplace = !!total && !!insert && literal(insert) && !composing;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="find-dialog top-[max(0.5rem,calc(50dvh-18rem))] flex translate-y-0 max-h-[min(36rem,calc(100dvh-1rem))] max-w-[calc(100%-1rem)] flex-col gap-2 overflow-auto p-4 sm:max-w-[min(48rem,calc(100%-2rem))] sm:p-6"
        showCloseButton={false}
        initialFocus={search}
        finalFocus={() => !jumping.current}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
        onKeyDownCapture={(event) => {
          if (composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) event.stopPropagation();
        }}
        onPaste={(event) => {
          if (/[\r\n]/.test(event.clipboardData.getData('text/plain'))) {
            event.preventDefault();
            setError('Paste one line at a time.');
          }
        }}
        onKeyDown={review ? undefined : navigate}
      >
        {review ? (
          <ReplacementReview
            proposal={review}
            stale={view.state !== review.transaction.startState}
            onEdit={() => setReview(undefined)}
            onApply={() => apply(review)}
          />
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <DialogTitle className="font-semibold">
                {replacing ? 'Replace in draft' : 'Find in manuscript'}
              </DialogTitle>
              <Toggle
                className="ui-touch-target aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                pressed={replacing}
                onPressedChange={(value) => {
                  setReplacing(value);
                  setError('');
                  if (!value) search.current?.focus();
                }}
              >
                Replace
              </Toggle>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Input
                ref={search}
                type="search"
                aria-label="Find in manuscript"
                placeholder="Find words in your draft"
                value={query}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => {
                  reset();
                  setQuery(event.target.value);
                }}
              />
              <Toggle
                className="ui-touch-target shrink-0 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                variant="outline"
                pressed={matchCase}
                onPressedChange={(pressed) => {
                  reset();
                  setMatchCase(pressed);
                  search.current?.focus();
                }}
              >
                Match case
              </Toggle>
              {replacing && (
                <>
                  <Input
                    autoFocus
                    aria-label="Replace with"
                    placeholder="Replace with"
                    value={insert}
                    onChange={(event) => {
                      setError('');
                      setInsert(event.target.value);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowDown' || event.key === 'Enter') {
                        event.preventDefault();
                        move(active);
                      }
                    }}
                  />
                  <Button
                    className="ui-control aria-disabled:pointer-events-none aria-disabled:opacity-50"
                    variant="outline"
                    disabled={!canReplace || !!chosen.size}
                    focusableWhenDisabled
                    onClick={() => replace('next')}
                  >
                    {atEnd && !chosen.size ? 'From start' : 'Replace next'}
                  </Button>
                </>
              )}
            </div>
            <div className="flex items-center justify-between gap-1">
              <p role="status" className="text-sm text-muted-foreground tabular-nums">
                {status()}
              </p>
              {replacing && ready && total > 0 && (chosen.size > 0 || total <= choiceLimit) && (
                <Button
                  className="ui-control-sm shrink-0"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setError('');
                    setChosen(new Set(chosen.size ? [] : ready.page(0, total)));
                  }}
                >
                  {chosen.size ? 'Clear' : 'Select all'}
                </Button>
              )}
            </div>
            <ol
              className="min-h-16 overflow-auto overscroll-contain border-y py-1 empty:hidden"
              ref={list}
              start={start + 1}
              aria-label="Matches"
            >
              {ready &&
                offsets.map((offset, index) => {
                  const position = start + index;
                  const checked = chosen.has(offset);
                  const Icon = checked ? CheckSquare : Square;
                  return (
                    <li key={offset}>
                      <Button
                        variant="ghost"
                        className="ui-control w-full justify-start gap-2 rounded-lg p-2 text-start font-normal ring-inset aria-current:bg-muted aria-pressed:bg-muted/60"
                        tabIndex={active === position ? 0 : -1}
                        aria-current={active === position || undefined}
                        aria-pressed={replacing ? checked : undefined}
                        onClick={() => choose(position)}
                      >
                        {replacing && <Icon aria-hidden />}
                        <span className="grid min-w-0 flex-1 grid-cols-1 items-baseline gap-1 min-[34rem]:grid-cols-[8rem_minmax(0,1fr)]">
                          <Passage
                            search={ready}
                            from={offset}
                            insert={
                              replacing &&
                              (checked || (!atEnd && !chosen.size && active === position)) &&
                              literal(insert)
                                ? insert
                                : undefined
                            }
                          />
                        </span>
                      </Button>
                    </li>
                  );
                })}
            </ol>
            <DialogFooter className="flex-row flex-wrap items-center justify-end">
              {total > pageSize && (
                <div className="me-auto basis-full min-[34rem]:basis-auto">
                  <PassageNavigation
                    previous="Previous matches"
                    next="Next matches"
                    onPrevious={start ? () => move(start - pageSize) : undefined}
                    onNext={start + pageSize < total ? () => move(start + pageSize) : undefined}
                  >
                    {start + 1}–{start + offsets.length} of {total}
                  </PassageNavigation>
                </div>
              )}
              <Button className="ui-control" variant="outline" onClick={close}>
                {edited ? 'Done' : 'Cancel'}
              </Button>
              {replacing ? (
                <Button
                  className="ui-control"
                  disabled={!canReplace || !chosen.size}
                  onClick={() => replace('selected')}
                >
                  Review selected
                </Button>
              ) : (
                <Button className="ui-control" disabled={!total} onClick={() => choose(active)}>
                  Go to Source
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
