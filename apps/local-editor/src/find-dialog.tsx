import type { EditorView } from '@codemirror/view';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Toggle } from '@rezics/ui/shadcn/toggle';
import { PassageNavigation } from './passage-navigation.tsx';
import { PassageSearch, queryLimit } from './passage-search.ts';
import { useManuscriptList } from './manuscript-list.ts';

const pageSize = 20;

function Passage({ search, from }: { search: PassageSearch; from: number }) {
  const { doc, query } = search;
  const line = doc.lineAt(from);
  const to = from + query.length;
  const before = doc.sliceString(Math.max(line.from, from - 48), from);
  const after = doc.sliceString(to, Math.min(to + 64, line.to));
  return (
    <>
      <span className="text-xs text-muted-foreground tabular-nums">
        Line {line.number} · Col {from - line.from + 1}
      </span>
      <bdi>
        {from - before.length > line.from && '…'}
        {before.replace(/^[\uDC00-\uDFFF]/, '')}
        <mark className="bg-destination/20 font-bold text-foreground">{doc.sliceString(from, to)}</mark>
        {after.replace(/[\uD800-\uDBFF]$/, '')}
        {to + after.length < line.to && '…'}
      </bdi>
    </>
  );
}

export function FindDialog({
  view,
  onCancel,
  onJump,
}: {
  view: EditorView;
  onCancel: () => void;
  onJump: (from: number, to: number) => void;
}) {
  const { doc, selection } = view.state;
  const { from, to } = selection.main;
  const [query, setQuery] = useState(() => {
    const selected = to - from <= queryLimit ? doc.sliceString(from, to) : '';
    return selected.includes('\n') ? '' : selected;
  });
  const [matchCase, setMatchCase] = useState(false);
  const [result, setResult] = useState<PassageSearch | null>();
  const [active, setActive] = useState(0);
  const [retry, setRetry] = useState(0);
  const ready = result?.doc === doc && result.query === query ? result : undefined;
  const total = ready?.total ?? 0;
  const start = Math.floor(active / pageSize) * pageSize;
  const offsets = useMemo(() => ready?.page(start, pageSize) ?? [], [ready, start]);
  const { search, list, move, navigate } = useManuscriptList({
    active,
    total,
    pageSize,
    results: offsets,
    choose: setActive,
    onEnter: () => jump(offsets[active - start]!),
  });

  const jumping = useRef(false);

  useEffect(() => {
    if (!query || query.length > queryLimit) return;
    let index: PassageSearch | undefined;
    function scan() {
      try {
        index ??= new PassageSearch(doc, query, matchCase);
        if (!index.scan(from)) {
          timer = setTimeout(scan, 0);
          return;
        }
        setActive(index.first ?? 0);
        setResult(index);
      } catch {
        setResult(null);
      }
    }
    let timer = setTimeout(scan, doc.length > 256_000 ? 120 : 0);
    return () => clearTimeout(timer);
  }, [doc, from, query, matchCase, retry]);

  function jump(offset: number) {
    if (view.state.doc !== ready?.doc || view.composing || view.state.readOnly) return;
    jumping.current = true;
    onJump(offset, offset + query.length);
  }

  function status() {
    if (!query) return 'Search the whole Markdown source, including unsaved edits.';
    if (query.length > queryLimit) return 'Search for up to 256 characters at a time.';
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
    return (
      <>
        Match {active + 1} of {total} · Enter to open in Source
      </>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        className="top-[max(0.5rem,calc(50dvh-18rem))] flex translate-y-0 max-h-[min(36rem,calc(100dvh-1rem))] max-w-[calc(100%-1rem)] flex-col gap-3 p-4 sm:max-w-[min(48rem,calc(100%-2rem))] sm:p-6"
        showCloseButton={false}
        initialFocus={search}
        finalFocus={() => !jumping.current}
        onKeyDown={navigate}
      >
        <DialogTitle className="font-semibold">Find in manuscript</DialogTitle>
        <div className="flex items-center gap-2">
          <Input
            ref={search}
            type="search"
            aria-label="Find in manuscript"
            placeholder="Find words in your draft"
            value={query}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              setResult(undefined);
              setQuery(event.target.value);
            }}
          />
          <Toggle
            className="ui-touch-target shrink-0 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            variant="outline"
            pressed={matchCase}
            onPressedChange={(pressed) => {
              setResult(undefined);
              setMatchCase(pressed);
              search.current?.focus();
            }}
          >
            Match case
          </Toggle>
        </div>
        <p role="status" className="text-sm text-muted-foreground tabular-nums">
          {status()}
        </p>
        <ol
          className="min-h-16 overflow-auto overscroll-contain border-y py-1 empty:hidden"
          ref={list}
          start={start + 1}
          aria-label="Matches"
        >
          {ready &&
            offsets.map((offset, index) => (
              <li key={offset}>
                <Button
                  variant="ghost"
                  className="ui-control grid w-full grid-cols-1 items-baseline gap-1 rounded-lg p-2 text-start font-normal ring-inset aria-current:bg-muted min-[34rem]:grid-cols-[8rem_minmax(0,1fr)]"
                  tabIndex={active === start + index ? 0 : -1}
                  aria-current={active === start + index || undefined}
                  onClick={() => jump(offset)}
                >
                  <Passage search={ready} from={offset} />
                </Button>
              </li>
            ))}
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
          <Button className="ui-control" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button className="ui-control" disabled={!total} onClick={() => jump(offsets[active - start]!)}>
            Go to Source
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
