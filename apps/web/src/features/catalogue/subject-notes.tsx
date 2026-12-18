import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { isRecord, type Snak, type PageLink, type Related } from '../pages/shared';
import { CandidateValue } from '../pages/scalar-value';
import type { SourceField } from './source-fields';

function noteText(snak: Snak) {
  const value = snak.value.content;
  return snak.property.data_type === 'monolingualtext' && snak.value.type === 'value' &&
    isRecord(value) && typeof value.language === 'string' && typeof value.text === 'string' && value.text.trim()
    ? { lang: value.language, text: value.text }
    : undefined;
}

/** A note on an assertion retains that assertion's scope. A standalone editorial note has its own citations. */
export function SubjectNotes({
  fields, locale, onChoose, preview, children,
}: {
  fields: SourceField[];
  locale: string;
  onChoose?: (field: number, fact: number) => void;
  preview?: { related: Related; link: PageLink };
  children?: ReactNode;
}) {
  const o = { locale: locale as never };
  const notes = fields.flatMap((field, fieldIndex) => field.facts.flatMap((fact, factIndex) => {
    const standalone = field.property === 'rezics:editorialNote';
    const values = standalone ? [fact.snak] : fact.qualifiers
      .filter(({ snak }) => snak.property.id === 'rezics:note').map(({ snak }) => snak);
    return values.flatMap((snak) => {
      const note = noteText(snak);
      return note ? [{ field, fact, fieldIndex, factIndex, note, standalone }] : [];
    });
  }));
  if (!children && !notes.length) return null;
  return (
    <section className="min-w-0 space-y-2" data-slot="subject-notes">
      <h3 className="text-base font-medium">{m.sources_notes({}, o)}</h3>
      {children}
      {!!notes.length && (
        <ol className="list-[lower-alpha] space-y-2 ps-5 text-sm leading-relaxed marker:text-muted-foreground">
          {(preview ? notes.slice(0, 5) : notes).map(({ field, fact, fieldIndex, factIndex, note, standalone }, i) => (
            <li key={i} className="min-w-0 wrap-anywhere">
              {!standalone && (
                <span className="me-2 font-medium">
                  <bdi lang={field.label.lang}>{field.label.text || m.subject_value_unlabelled({}, o)}</bdi>
                  {preview && !fact.display && (
                    <> · <CandidateValue snak={fact.snak} {...preview} locale={locale} /></>
                  )}
                </span>
              )}
              <bdi lang={note.lang}>{note.text}</bdi>
              {onChoose && (
                <button type="button" className="ui-touch-target ms-2 text-sm underline underline-offset-4"
                  onClick={() => onChoose(fieldIndex, factIndex)}>
                  {m.sources_view_fact({}, o)}
                </button>
              )}
              {preview && standalone && fact.citations.length > 0 && (
                <details className="mt-1">
                  <NativeDisclosureSummary className="w-fit text-muted-foreground">
                    {m.sources_citations({}, o)} ({fact.citations.length})
                  </NativeDisclosureSummary>
                  <ol className="list-decimal space-y-1 ps-5">
                    {fact.citations.map((citation, index) => (
                      <li key={index}>
                        {citation.map(({ snak, label }, part) => (
                          <div key={part}>
                            {label.text && <bdi className="me-2 text-muted-foreground" lang={label.lang}>{label.text}</bdi>}
                            <CandidateValue snak={snak} {...preview} locale={locale} />
                          </div>
                        ))}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
