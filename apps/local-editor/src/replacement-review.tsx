import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { PassageNavigation } from './passage-navigation.tsx';
import { pageSize } from './passage-search.ts';
import type { Proposal } from './replace-pass.ts';

export function ReplacementReview({
  proposal,
  stale,
  onEdit,
  onApply,
}: {
  proposal: Proposal;
  stale: boolean;
  onEdit: () => void;
  onApply: () => void;
}) {
  const [start, setStart] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const { changes, search, after, skipped } = proposal;
  const end = Math.min(start + pageSize, changes.length);

  useLayoutEffect(() => {
    if (list.current) {
      list.current.scrollTop = 0;
      list.current.focus();
    }
  }, [start]);

  return (
    <>
      <DialogTitle className="font-semibold">Review replacements</DialogTitle>
      <p role="status" className="text-muted-foreground">
        {changes.length} {changes.length === 1 ? 'change' : 'changes'} · One draft edit. The file stays unchanged.
        {skipped > 0 && ' Skipped ' + skipped + ' with the same spelling.'}
      </p>
      <ol
        ref={list}
        className="min-h-16 overflow-auto overscroll-contain border-y py-1 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        aria-label="Selected matches"
        tabIndex={0}
        start={start + 1}
      >
        {changes.slice(start, end).map(({ from, mapped }) => {
          const original = search.passage(from);
          const result = after.passage(mapped);
          return (
            <li
              key={from}
              className="grid grid-cols-1 items-baseline gap-1 p-2 min-[34rem]:grid-cols-[8rem_minmax(0,1fr)]"
            >
              <span className="text-xs text-muted-foreground tabular-nums">
                Line {original.line} · Col {original.column}
              </span>
              <div className="grid gap-1 wrap-anywhere whitespace-pre-wrap">
                <bdi className="text-muted-foreground">
                  <span className="sr-only">Before </span>
                  {original.before}
                  <del>{original.text}</del>
                  {original.after}
                </bdi>
                <bdi>
                  <span className="sr-only">After </span>
                  {result.before}
                  <ins className="bg-destination/20 font-bold text-foreground no-underline">{result.text}</ins>
                  {result.after}
                </bdi>
              </div>
            </li>
          );
        })}
      </ol>
      {stale && <p role="alert">The draft changed. Close Find and choose again.</p>}
      <DialogFooter className="flex-row flex-wrap items-center justify-end">
        {changes.length > pageSize && (
          <div className="me-auto basis-full min-[34rem]:basis-auto">
            <PassageNavigation
              previous="Previous changes"
              next="Next changes"
              onPrevious={start ? () => setStart(start - pageSize) : undefined}
              onNext={end < changes.length ? () => setStart(end) : undefined}
            >
              {start + 1}–{end} of {changes.length}
            </PassageNavigation>
          </div>
        )}
        <Button className="ui-control" variant="outline" onClick={onEdit}>
          Edit selection
        </Button>
        <Button className="ui-control" disabled={stale} onClick={onApply}>
          Apply to Draft
        </Button>
      </DialogFooter>
    </>
  );
}
