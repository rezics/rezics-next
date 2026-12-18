import { createContext, useContext } from 'react';
import { m } from '../../paraglide/messages.js';
import { bibliographyIndex } from '../catalogue/subject-bibliography';
import { noteLetter, subjectNotes } from '../catalogue/subject-notes';
import type { SourceFact, SourceField } from '../catalogue/source-fields';

/** Number only entries that have a target in this reading's shared footer. */
export function detailSources(id: string, fields: SourceField[], footnotes: boolean) {
  const notes = subjectNotes(fields).slice(0, 5);
  const letters = new Map<SourceFact, string[]>();
  notes.forEach(({ fact, standalone }, index) => {
    if (!standalone) letters.set(fact, [...(letters.get(fact) ?? []), noteLetter(index)]);
  });
  return {
    id,
    bibliography: bibliographyIndex(fields, true),
    notes,
    letters,
    notePrefix: `${id}-note-`,
    footnotes,
  };
}

export type DetailSources = ReturnType<typeof detailSources>;
export const DetailSourcesContext = createContext<DetailSources | undefined>(undefined);

/** A document citation applies to the whole passage. Scalar facts only mark explicit explanatory notes. */
export function DetailMarkers({ fact, locale }: { fact: SourceFact; locale: string }) {
  const reading = useContext(DetailSourcesContext);
  if (!reading) return null;
  const o = { locale: locale as never };
  const notes = reading.letters.get(fact) ?? [];
  const references =
    fact.display === 'document'
      ? [
          ...new Set(
            fact.citations
              .map((citation) => reading.bibliography.numbers.get(citation))
              .filter((number) => number !== undefined),
          ),
        ]
      : [];
  if (!notes.length && !references.length) return null;
  const marker = (target: string, label: string, text: string | number) => (
    <a
      key={target}
      href={`#${target}`}
      aria-label={`${label} ${text}`}
      className="ms-1 text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    >
      [{text}]
    </a>
  );
  return (
    <sup lang={locale} className="font-normal">
      {notes.map((letter) => marker(reading.notePrefix + letter, m.sources_notes({}, o), letter))}
      {references.map((number) => marker(`${reading.id}-reference-${number}`, m.sources_references({}, o), number))}
    </sup>
  );
}
