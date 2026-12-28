import { useLayoutEffect, useRef, useState } from 'react';
import { PassageNavigation } from './passage-navigation.tsx';
import { rawBoundary, textSize } from './text-window.ts';

type Props = {
  label: string;
  fileName?: string;
  source: string | null;
  revealOnResize?: boolean;
  selection?: { from: number; to: number } | undefined;
};

export function WholeText({ label, fileName, source, selection, revealOnResize }: Props) {
  const count = Math.ceil((source?.length ?? 0) / textSize);
  const [page, setPage] = useState(() => {
    if (!selection || !source) return 0;
    const index = Math.min(count - 1, Math.floor(selection.from / textSize));
    // A break can move back one character to keep a pair together.
    const next = index + 1;
    return next < count && selection.from >= rawBoundary(source, next * textSize) ? next : index;
  });
  const mark = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const selected = mark.current;
    if (!selected) return;
    const pane = selected.parentElement!;
    const reveal = () => {
      pane.scrollTop = selected.offsetTop - pane.clientHeight / 3;
    };
    reveal();
    if (!revealOnResize) return;
    // A shorter window can hide the decision that was visible in review.
    const resize = new ResizeObserver(() => {
      const top = selected.offsetTop - pane.scrollTop;
      if (top < 0 || top + selected.offsetHeight > pane.clientHeight) reveal();
    });
    resize.observe(pane);
    return () => resize.disconnect();
  }, [page, revealOnResize]);

  function passage(text: string) {
    const from = rawBoundary(text, page * textSize);
    const to = rawBoundary(text, (page + 1) * textSize);
    // Chromium ignores a bare CR in preformatted text. Keep raw offsets
    // and the original file intact while displaying each break on this page.
    const display = text.slice(from, to).replace(/\r(?!\n)/g, '\n');
    if (!selection) return display;
    const start = Math.max(selection.from, from);
    const end = Math.min(selection.to, to);
    // Keep a deletion marker on just one page, including at the end of a file.
    const deletion = selection.from === selection.to && (start < to || to === text.length);
    if (start > end || (start === end && !deletion)) return display;
    return (
      <>
        {display.slice(0, start - from)}
        <mark className="bg-destination/15 text-foreground empty:border-s-2 empty:border-destination" ref={mark}>
          {display.slice(start - from, end - from)}
        </mark>
        {display.slice(end - from)}
      </>
    );
  }
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-1" aria-label={label}>
      <h3 className="font-semibold">
        {label}
        {fileName && <bdi title={fileName}>{fileName}</bdi>}
      </h3>
      {source === null ? (
        <p>Text unavailable</p>
      ) : source === '' ? (
        <p>Empty file</p>
      ) : (
        <pre
          key={page}
          tabIndex={0}
          aria-label={label}
          className="relative min-h-12 flex-1 overflow-auto overscroll-contain rounded-lg bg-muted/50 p-3 leading-6 wrap-anywhere whitespace-pre-wrap focus-visible:outline-ring"
        >
          {passage(source)}
        </pre>
      )}
      {count > 1 && (
        <PassageNavigation
          previous={'Previous page of ' + label}
          next={'Next page of ' + label}
          onPrevious={page > 0 ? () => setPage(page - 1) : undefined}
          onNext={page + 1 < count ? () => setPage(page + 1) : undefined}
        >
          Page {page + 1} of {count}
        </PassageNavigation>
      )}
    </section>
  );
}
