import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { isRecord, type Snak, type PageLink, type Related } from '../pages/shared';
import { CandidateValue } from '../pages/scalar-value';
import type { SourceField, SourcePart } from './source-fields';

function noteText(snak: Snak) {
  const value = snak.value.content;
  return snak.property.data_type === 'monolingualtext' &&
    snak.value.type === 'value' &&
    isRecord(value) &&
    typeof value.language === 'string' &&
    typeof value.text === 'string' &&
    value.text.trim()
    ? { lang: value.language, text: value.text }
    : undefined;
}

export function subjectNotes(fields: SourceField[]) {
  return fields.flatMap((field, fieldIndex) =>
    field.facts.flatMap((fact, factIndex) => {
      const standalone = field.property === 'rezics:editorialNote';
      const values = standalone
        ? [fact.snak]
        : fact.qualifiers.filter(({ snak }) => snak.property.id === 'rezics:note').map(({ snak }) => snak);
      return values.flatMap((snak) => {
        const note = noteText(snak);
        return note ? [{ field, fact, fieldIndex, factIndex, note, standalone }] : [];
      });
    }),
  );
}

export function noteLetter(index: number) {
  return String.fromCharCode(97 + index);
}

/** A note on an assertion retains that assertion's scope. A standalone editorial note has its own citations. */
export function SubjectNotes({
  fields,
  locale,
  onChoose,
  preview,
  related,
  link,
  children,
}: {
  fields: SourceField[];
  locale: string;
  onChoose?: (field: number, fact: number) => void;
  preview?: {
    anchorPrefix: string;
    numbers: ReadonlyMap<SourcePart[], number>;
    notes?: ReturnType<typeof subjectNotes> | undefined;
    notePrefix?: string | undefined;
  };
  related: Related;
  link: PageLink;
  children?: ReactNode;
}) {
  const o = { locale: locale as never };
  const Heading = preview ? 'h3' : 'h2';
  const notes = preview?.notes ?? subjectNotes(fields);
  if (!children && !notes.length) return null;
  return (
    <section className="min-w-0 space-y-2 [&:not(:has(li))]:hidden" data-slot="subject-notes">
      <Heading className="text-base font-medium">{m.sources_notes({}, o)}</Heading>
      {children}
      {!!notes.length && (
        <ol className="list-[lower-alpha] space-y-2 ps-5 text-sm leading-relaxed marker:text-muted-foreground">
          {(preview ? notes.slice(0, 5) : notes).map(({ field, fact, fieldIndex, factIndex, note, standalone }, i) => (
            <li
              key={i}
              id={preview?.notePrefix && preview.notePrefix + noteLetter(i)}
              tabIndex={preview?.notePrefix ? -1 : undefined}
              className="min-w-0 scroll-mt-32 wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
            >
              {!standalone && (
                <span className="me-2 font-medium">
                  <bdi lang={field.label.lang}>{field.label.text || m.subject_value_unlabelled({}, o)}</bdi>
                  {!fact.display && (
                    <>
                      {' '}
                      · <CandidateValue snak={fact.snak} related={related} link={link} locale={locale} />
                    </>
                  )}
                </span>
              )}
              <bdi lang={note.lang}>{note.text}</bdi>
              {fact.readingAnchor && (
                <a
                  href={`#${fact.readingAnchor}`}
                  className="ui-touch-target ms-2 text-sm text-primary underline-offset-4 hover:underline"
                >
                  {m.sources_back_to_text({}, o)}
                </a>
              )}
              {onChoose && (
                <button
                  type="button"
                  className="ui-touch-target ms-2 text-sm underline underline-offset-4"
                  onClick={() => onChoose(fieldIndex, factIndex)}
                >
                  {m.sources_view_fact({}, o)}
                </button>
              )}
              {preview &&
                standalone &&
                [...new Set(fact.citations.map((parts) => preview.numbers.get(parts)))].map(
                  (number) =>
                    number && (
                      <a
                        key={number}
                        href={`#${preview.anchorPrefix}${number}`}
                        className="ui-touch-target ms-1 text-sm text-primary underline-offset-4 hover:underline"
                        aria-label={`${m.sources_references({}, o)} ${number}`}
                      >
                        [{number}]
                      </a>
                    ),
                )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
