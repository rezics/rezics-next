import { catalogueWebUrl } from '@rezics/definitions/contract';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale, isLocale } from '../../paraglide/runtime.js';
import type { Related } from '../../subject/types';
import { CandidateValue } from '../pages/scalar-value';
import type { PageLink } from '../pages/shared';
import type { SourceFact, SourceField, SourcePart } from './source-fields';

type Reading = { related: Related; locale: string; link: PageLink };
type Use = {
  field: SourceField;
  fact: SourceFact;
  fieldIndex: number;
  factIndex: number;
  locators: SourcePart[];
  direct: boolean;
};
type Reference = { number: number; parts: SourcePart[]; uses: Use[] };
type Inspect = (use: Use, number: number, triggerId: string) => void;
type Props = Reading & {
  anchorPrefix?: string;
  index: ReturnType<typeof bibliographyIndex>;
  onInspect?: Inspect;
};
const locatorProperties = new Set(['schema:pagination', 'rezics:chapterLocator', 'rezics:timecode', 'wdt:P518']);
const bylineProperties = new Set(['schema:author', 'schema:publisher', 'schema:datePublished', 'schema:version']);

function citedWork(fact: SourceFact) {
  return (
    fact.snak.property.id === 'schema:citation' &&
    fact.snak.property.data_type === 'wikibase-item' &&
    fact.snak.value.type === 'value' &&
    typeof fact.snak.value.content === 'string'
  );
}

function identifiesSource({ snak }: SourcePart) {
  const { id, data_type } = snak.property;
  return (
    typeof snak.value.content === 'string' &&
    !!snak.value.content &&
    (id === 'schema:url' || id === 'schema:citation' || id === 'schema:sameAs' || data_type === 'external-id')
  );
}

/** Keep all disclosed source parts in order. Only a specific, complete record can share a bibliography row. */
export function bibliographyIndex(fields: SourceField[], preview = false) {
  const rows: Reference[] = [];
  const known = new Map<string, Reference>();
  const numbers = new Map<SourcePart[], number>();
  fields.forEach((field, fieldIndex) => {
    field.facts.forEach((fact, factIndex) => {
      function add(parts: SourcePart[], direct: boolean) {
        if (!parts.length) return;
        const common = parts.filter((part) => !locatorProperties.has(part.snak.property.id));
        const key =
          common.some(identifiesSource) && parts.every((part) => !part.partial && part.snak.value.type === 'value')
            ? JSON.stringify(common.map(({ snak }) => [snak.property.id, snak.property.data_type, snak.value.content]))
            : undefined;
        let row = key ? known.get(key) : undefined;
        if (!row) {
          if (preview && rows.length >= 5) return;
          row = { number: rows.length + 1, parts: key ? common : parts, uses: [] };
          rows.push(row);
          if (key) known.set(key, row);
        }
        const locators = key ? parts.filter((part) => locatorProperties.has(part.snak.property.id)) : [];
        row.uses.push({ field, fact, fieldIndex, factIndex, locators, direct });
        if (!direct) numbers.set(parts, row.number);
      }
      // A work this Subject cites is independent of the evidence that supports the relationship.
      if (citedWork(fact)) add([{ label: field.label, snak: fact.snak }, ...fact.qualifiers], true);
      for (const citation of fact.citations) add(citation, false);
    });
  });
  return { rows, numbers };
}

function Parts({ parts, reading }: { parts: SourcePart[]; reading: Reading }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
      {parts.map(({ label, snak }, index) => (
        <div key={index} className="min-w-0">
          {label.text && (
            <bdi lang={label.lang} className="me-1 text-muted-foreground">
              {label.text}
            </bdi>
          )}
          <bdi>
            <CandidateValue {...reading} snak={snak} />
          </bdi>
        </div>
      ))}
    </div>
  );
}

function ReferenceRow({
  reference: { parts, uses, number },
  reading,
  onInspect,
  anchor,
}: {
  anchor: string | undefined;
  reference: Reference;
  reading: Reading;
  onInspect: Inspect | undefined;
}) {
  const { locale } = reading;
  const o = { locale: isLocale(locale) ? locale : getLocale() };
  const prefix = useId();
  const [open, setOpen] = useState(false);
  const work = parts.find((part) => part.snak.property.id === 'schema:citation' && part.snak.value.type === 'value');
  const title =
    work ?? parts.find((part) => part.snak.property.id === 'schema:name' && part.snak.value.type === 'value');
  const address = parts.find((part) => part.snak.property.id === 'schema:url' && part.snak.value.type === 'value');
  const url = catalogueWebUrl(address?.snak.value.content);
  const lead = title ?? (url ? undefined : parts[0]);
  const extra = parts.filter((part) => part !== lead && (!url || part !== address));
  const byline = extra.filter((part) => bylineProperties.has(part.snak.property.id));
  const details = extra.filter((part) => !bylineProperties.has(part.snak.property.id));
  const labels = [...new Set(uses.map(({ field }) => field.label))];
  return (
    <li
      id={anchor}
      tabIndex={anchor ? -1 : undefined}
      className="min-w-0 scroll-mt-32 py-1 marker:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        {lead && (
          <bdi className="min-w-0 font-medium">
            {!title && lead.label.text && (
              <bdi lang={lead.label.lang} className="me-1 text-muted-foreground">
                {lead.label.text}
              </bdi>
            )}
            <CandidateValue {...reading} snak={lead.snak} />
          </bdi>
        )}
        {byline.map((part, index) => (
          <bdi key={index} className="min-w-0 text-muted-foreground">
            <CandidateValue {...reading} snak={part.snak} />
          </bdi>
        ))}
        {url && (
          <a
            className="ui-touch-target min-w-0 text-primary underline underline-offset-4"
            href={url.href}
            rel="noopener noreferrer nofollow"
            dir="ltr"
          >
            {lead ? url.host : url.host + (url.pathname === '/' ? '' : url.pathname) + url.search + url.hash}
            <ExternalLink aria-hidden="true" className="ms-1 inline size-3 align-baseline" />
          </a>
        )}
      </div>
      <details className="min-w-0" onToggle={(event) => setOpen(event.currentTarget.open)}>
        <NativeDisclosureSummary className="min-h-9 cursor-pointer content-center py-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          {m.sources_used_for({}, o)}
          {labels.slice(0, 3).map(({ text, lang }, index) => (
            <span key={index}>
              {' · '}
              <bdi lang={lang}>{text || m.subject_value_unlabelled({}, o)}</bdi>
            </span>
          ))}
          {labels.length > 3 && ' …'}
        </NativeDisclosureSummary>
        {open && (
          <div className="min-w-0 space-y-2 border-s-2 border-border ps-3">
            {!!details.length && <Parts parts={details} reading={reading} />}
            <ul className="min-w-0 divide-y divide-border">
              {uses.map((use, index) => (
                <li key={index} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 py-1">
                  <div id={`${prefix}-use-${index}`} className="min-w-0 grow basis-52">
                    {use.direct ? (
                      <span className="font-medium">{m.sources_cited_work({}, o)}</span>
                    ) : (
                      <>
                        <bdi lang={use.field.label.lang} className="me-2 font-medium">
                          {use.field.label.text || m.subject_value_unlabelled({}, o)}
                        </bdi>
                        <bdi>
                          {use.fact.display === 'document' ? (
                            m.sources_authored({}, o)
                          ) : use.fact.display === 'media' ? (
                            m.sources_media({}, o)
                          ) : (
                            <CandidateValue {...reading} snak={use.fact.snak} />
                          )}
                        </bdi>
                      </>
                    )}
                    {!!use.locators.length && <Parts parts={use.locators} reading={reading} />}
                  </div>
                  {use.fact.readingAnchor && !onInspect && (
                    <a
                      href={`#${use.fact.readingAnchor}`}
                      aria-describedby={`${prefix}-use-${index}`}
                      className="ui-touch-target text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {m.sources_view_fact({}, o)}
                    </a>
                  )}
                  {onInspect && (
                    <Button
                      type="button"
                      variant="link"
                      id={`${prefix}-trigger-${index}`}
                      aria-describedby={`${prefix}-use-${index}`}
                      className="ui-control scroll-mt-32 px-0"
                      onClick={(event) => onInspect(use, number, event.currentTarget.id)}
                    >
                      {m.sources_view_fact({}, o)}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </details>
    </li>
  );
}

/** A bounded preview walks the same selected facts to retain later uses of the first five sources. */
export function SubjectBibliography({ anchorPrefix, onInspect, index: { rows }, ...reading }: Props) {
  if (!rows.length) return null;
  return (
    <ol
      data-slot="subject-bibliography"
      className="min-w-0 list-decimal space-y-1 ps-5 text-sm leading-relaxed wrap-anywhere [&_a]:max-w-full [&_a]:focus-visible:outline-2 [&_a]:focus-visible:outline-ring"
    >
      {rows.map((reference) => (
        <ReferenceRow
          key={reference.number}
          anchor={anchorPrefix && anchorPrefix + reference.number}
          reference={reference}
          reading={reading}
          onInspect={onInspect}
        />
      ))}
    </ol>
  );
}
