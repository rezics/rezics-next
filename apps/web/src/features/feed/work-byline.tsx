import type { ReactNode } from 'react';

/** Use the supplied names for the locale's conjunctions. Each source keeps its own links and return data. */
export function WorkByline({
  authors,
  locale,
}: {
  authors: readonly { text: string; content: ReactNode }[];
  locale: string;
}) {
  const parts = new Intl.ListFormat(locale, { type: 'conjunction', style: 'narrow' }).formatToParts(
    authors.map(({ text }) => text),
  );
  let next = 0;
  return (
    <span data-feed-work-authors>
      {parts.map((part) => (part.type === 'literal' ? part.value : authors[next++]!.content))}
    </span>
  );
}
