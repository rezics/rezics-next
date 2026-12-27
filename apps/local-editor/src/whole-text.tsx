import { useState } from 'react';
import { PassageNavigation } from './passage-navigation.tsx';
import { rawBoundary, textSize } from './text-window.ts';

export function WholeText({ label, source }: { label: string; source: string | null }) {
  const [page, setPage] = useState(0);
  const count = Math.ceil((source?.length ?? 0) / textSize);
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
          className="min-h-12 flex-1 overflow-auto overscroll-contain rounded-lg bg-muted/50 p-3 leading-6 wrap-anywhere whitespace-pre-wrap focus-visible:outline-ring"
        >
          {source.slice(rawBoundary(source, page * textSize), rawBoundary(source, (page + 1) * textSize))}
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
