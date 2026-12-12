import type { Snak } from '../../pages/shared';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { pageText } from '../../pages/shared';
import { m } from '../../../paraglide/messages.js';
import type { RelationDefinition } from '../../../subject/read-contract';
import { useWorkReading, type WorkReadingLink } from '../work-reading-port';
import { mangaRelatedLabels, type MangaReaderRow } from './model';
import { mangaCorrectionAddress } from './navigation';

export type MangaPropertyLabels = Record<string, { labels?: Record<string, string> }>;
const action = cn(
  buttonVariants({ variant: 'link' }),
  'h-auto min-h-7 max-w-full justify-start whitespace-normal py-1 text-start [overflow-wrap:anywhere]',
  'underline',
);

/** A selection reads this occurrence's assertion. The target's ordinary facts are never substituted. */
export function MangaOccurrenceEvidence({
  row,
  locale,
  definitions,
  propertyLabels,
  link: Link,
  subjectTitle,
}: {
  row: MangaReaderRow;
  locale: string;
  definitions: Record<string, RelationDefinition>;
  propertyLabels?: MangaPropertyLabels | undefined;
  link: WorkReadingLink;
  subjectTitle: ReturnType<typeof pageText>;
}) {
  const reading = useWorkReading();
  const o = { locale: locale as never };
  const assertion = row.assertion;
  const holder = row.holder;
  if (!assertion || !holder)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {m.manga_reader_inspection_unavailable({}, o)}
      </p>
    );
  const related = mangaRelatedLabels(row.related);
  // The assertion points to the current Subject on inverse rows and the disclosed part on forward rows.
  const target = assertion.value.type === 'value' ? assertion.value.content : undefined;
  let targetLabels = related;
  if (typeof target === 'string' && !Object.hasOwn(related, target)) {
    const name = row.direction === 'inverse' ? subjectTitle.text : row.label;
    const language = row.direction === 'inverse' ? subjectTitle.lang : row.labelLanguage;
    if (name) targetLabels = { [target]: { labels: { [language || locale]: name } } };
  }
  const field = (id: string) => {
    const label = pageText(propertyLabels?.[id]?.labels, locale);
    return {
      text: label.text || definitions[id]?.forwardLabel || definitions[id]?.label || m.subject_value_unlabelled({}, o),
      lang: label.lang,
    };
  };
  const value = (part: Snak) => reading.renderValue({ snak: part, related, locale, link: Link });
  const relation = field(row.property);
  return (
    <div className="min-w-0 space-y-4 rounded-lg bg-muted/30 p-3 sm:p-4" data-slot="manga-occurrence-evidence">
      <h4 className="font-semibold">{m.manga_reader_inspection_title({}, o)}</h4>
      <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="font-medium [overflow-wrap:anywhere]">{m.manga_reader_holder({}, o)}</dt>
          <dd lang={holder.language} className="min-w-0 [overflow-wrap:anywhere]">
            {holder.label || m.subject_value_unlabelled({}, o)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-medium [overflow-wrap:anywhere]" lang={relation.lang}>
            {relation.text}
          </dt>
          <dd className="min-w-0 [overflow-wrap:anywhere]">
            {reading.renderValue({ snak: assertion, related: targetLabels, locale, link: Link })}
          </dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">
        {row.direction === 'forward' ? m.manga_reader_forward({}, o) : m.manga_reader_inverse({}, o)}
      </p>
      {assertion.qualifiers.length > 0 && (
        <section className="min-w-0 space-y-2" aria-label={m.manga_reader_qualifiers({}, o)}>
          <h5 className="text-sm font-semibold [overflow-wrap:anywhere]">{m.manga_reader_qualifiers({}, o)}</h5>
          <dl className="min-w-0 space-y-3 text-sm">
            {assertion.qualifiers.map((part, index) => {
              const label = field(part.property.id);
              return (
                <div key={index} className="min-w-0">
                  <dt className="font-medium [overflow-wrap:anywhere]" lang={label.lang}>
                    {label.text}
                  </dt>
                  <dd className="min-w-0 [overflow-wrap:anywhere]">{value(part)}</dd>
                </div>
              );
            })}
          </dl>
        </section>
      )}
      {assertion.references.length > 0 && (
        <section className="min-w-0 space-y-2" aria-label={m.sources_citations({}, o)}>
          <h5 className="text-sm font-semibold [overflow-wrap:anywhere]">{m.sources_citations({}, o)}</h5>
          <ol className="min-w-0 divide-y divide-border">
            {assertion.references.map((reference, index) => (
              <li key={index} data-reference={reference.hash} className="min-w-0 py-3">
                <h6 className="text-sm font-medium [overflow-wrap:anywhere]">
                  {m.manga_reader_reference_group({ number: index + 1 }, o)}
                </h6>
                {reference.parts.length ? (
                  <dl className="min-w-0 space-y-2 text-sm">
                    {reference.parts.map((part, partIndex) => {
                      const label = field(part.property.id);
                      return (
                        <div key={partIndex} className="min-w-0">
                          <dt className="font-medium [overflow-wrap:anywhere]" lang={label.lang}>
                            {label.text}
                          </dt>
                          <dd className="min-w-0 [overflow-wrap:anywhere]">{value(part)}</dd>
                        </div>
                      );
                    })}
                  </dl>
                ) : (
                  <p className="text-sm">{m.value_reference_unavailable({}, o)}</p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="min-w-0 space-y-2 border-t border-border pt-4">
        <Link href={mangaCorrectionAddress(holder, locale)} className={`${action} max-w-full [overflow-wrap:anywhere]`}>
          {m.correction_title({}, o)}
        </Link>
      </div>
    </div>
  );
}
