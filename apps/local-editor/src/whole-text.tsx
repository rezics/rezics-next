import { useLayoutEffect, useRef, useState } from 'react';
import { PassageNavigation } from './passage-navigation.tsx';
import { rawBoundary, textSize } from './text-window.ts';

type Props = {
  label: string;
  source: string | null;
  selection?: { from: number; to: number } | undefined;
};

export function WholeText({ label, source, selection }: Props) {
  const count = Math.ceil((source?.length ?? 0) / textSize);
  const [page, setPage] = useState(() =>
    selection ? Math.max(0, Math.min(count - 1, Math.floor(selection.from / textSize))) : 0,
  );
  const mark = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const selected = mark.current;
    if (!selected) return;
    const pane = selected.parentElement!;
    pane.scrollTop = selected.offsetTop - pane.clientHeight / 3;
  }, [page]);

  function passage(text: string) {
    const from = rawBoundary(text, page * textSize);
    const to = rawBoundary(text, (page + 1) * textSize);
    if (!selection || selection.to < from || selection.from > to) return text.slice(from, to);
    const start = Math.max(selection.from, from);
    const end = Math.min(selection.to, to);
    return (
      <>
        {text.slice(from, start)}
        <mark className="bg-destination/15 text-foreground empty:border-s-2 empty:border-destination" ref={mark}>
          {text.slice(start, end)}
        </mark>
        {text.slice(end, to)}
      </>
    );
  }
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-1" aria-label={label}>
      <h3 className="font-semibold">{label}</h3>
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
