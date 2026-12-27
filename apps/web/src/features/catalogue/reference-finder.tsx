import { isPostPlacement } from '@rezics/definitions/about-post';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupButton } from '@rezics/ui/shadcn/input-group';
import { Search, X } from 'lucide-react';
import { useMemo, useRef, useState, type ComponentProps } from 'react';
import { flushSync } from 'react-dom';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { LANGUAGE_PROPERTY, languageName } from '../../subject/language';
import { quantityText } from '../../subject/quantity-presentation';
import { readingDateText, timePresentation } from '../../subject/time-presentation';
import { isRecord, pageText, type Related, type Snak } from '../pages/shared';
import { focusEvidence } from './source-field-index';
import type { SourcePart } from './source-fields';
import { SubjectBibliography } from './subject-bibliography';

type Props = ComponentProps<typeof SubjectBibliography> & { locale: Locale; visit: object | undefined };
type Reference = Props['index']['rows'][number];
const pageSize = 10;

// Index only disclosed reading text. A related id, hidden excerpt or raw value object isn't search text.
function valueText({ property, value }: Snak, related: Related, locale: Locale) {
  if (value.type !== 'value') return '';
  const content = value.content;
  switch (property.data_type) {
    case 'wikibase-item':
      return typeof content === 'string' && Object.hasOwn(related, content)
        ? pageText(related[content]?.labels, locale).text
        : '';
    case 'monolingualtext':
      return !isPostPlacement(property.id) &&
        isRecord(content) &&
        typeof content.language === 'string' &&
        typeof content.text === 'string'
        ? content.text
        : '';
    case 'time': {
      const date = timePresentation(content, locale);
      return date.state === 'supported' ? readingDateText(date, locale) : date.text;
    }
    case 'quantity':
      return quantityText(property.id, content, related, locale, true) ?? '';
    case 'string':
    case 'url':
    case 'external-id':
      if (typeof content !== 'string') return '';
      return property.id === LANGUAGE_PROPERTY ? (languageName(content, locale) ?? '') : content;
    default:
      return '';
  }
}

function normalize(text: string, locale: Locale) {
  return text.normalize('NFKC').toLocaleLowerCase(locale);
}

function referenceText(rows: Reference[], related: Related, locale: Locale) {
  const text = (snak: Snak) => valueText(snak, related, locale);
  const parts = (list: SourcePart[]) => list.map(({ snak, label }) => label.text + ' ' + text(snak)).join(' ');
  return rows.map((row) => ({
    row,
    source: normalize(parts(row.parts), locale),
    uses: row.uses.map((use) => ({
      use,
      text: normalize(
        [
          use.citationIndex === undefined ? m.sources_cited_work({}, { locale }) : use.field.label.text,
          use.citationIndex === undefined || use.fact.display ? '' : text(use.fact.snak),
          parts(use.locators),
        ].join(' '),
        locale,
      ),
    })),
  }));
}

// Each term must match the source or the same occurrence. Never combine two different pages.
function findUses(entries: ReturnType<typeof referenceText>, terms: string[], offset: number) {
  let total = 0;
  const rows: Reference[] = [];
  for (const { row, source, uses } of entries) {
    const remaining = terms.filter((term) => !source.includes(term));
    const matches: Reference['uses'] = [];
    for (const { use, text } of uses) {
      if (!remaining.every((term) => text.includes(term))) continue;
      if (total >= offset && total < offset + pageSize) matches.push(use);
      total++;
    }
    if (matches.length) rows.push({ ...row, uses: matches });
  }
  return { rows, total };
}

export function ReferenceFinder({ visit, ...props }: Props) {
  const { index, related, locale } = props;
  const o = { locale };
  const search = useRef<HTMLInputElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const [filter, setFilter] = useState({ visit, query: '', page: 1 });
  const { query, page } = filter.visit === visit ? filter : { query: '', page: 1 };
  const offset = (page - 1) * pageSize;
  const active = !!query.trim();
  const entries = useMemo(
    () => (active ? referenceText(index.rows, related, locale) : []),
    [active, index, related, locale],
  );
  const result = active ? findUses(entries, normalize(query.trim(), locale).split(/\s+/u), offset) : undefined;
  if (!visit || (index.rows.length === 1 && index.rows[0]!.uses.length === 1))
    return <SubjectBibliography {...props} />;
  const number = new Intl.NumberFormat(locale).format;
  const total = result?.total ?? 0;
  const end = Math.min(offset + pageSize, total);
  const pages = Math.ceil(total / pageSize);
  const pager = pages > 1 && (
    <CataloguePageNavigation
      page={page}
      pages={pages}
      onPageChange={(target) => {
        flushSync(() => setFilter({ visit, query, page: target }));
        if (status.current) focusEvidence(status.current);
      }}
      labels={{
        navigation: m.sources_find({}, o),
        previous: m.av_previous_page({}, o),
        next: m.av_next_page({}, o),
        page: (number) => m.library_import_numbered_page({ number }, o),
      }}
    />
  );
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        <InputGroup className="min-w-0 grow basis-64 @lg/reader:max-w-md">
          <InputGroupInput
            ref={search}
            type="search"
            dir="auto"
            autoComplete="off"
            maxLength={160}
            aria-label={m.sources_find({}, o)}
            className="min-w-0 scroll-mt-32 max-md:h-11 pointer-coarse:h-11 [&::-webkit-search-cancel-button]:hidden"
            placeholder={m.sources_find_hint({}, o)}
            value={query}
            onChange={(event) => setFilter({ visit, query: event.currentTarget.value, page: 1 })}
          />
          <InputGroupAddon>
            <Search aria-hidden="true" />
          </InputGroupAddon>
          {query && (
            <InputGroupButton
              size="icon-sm"
              className="ui-touch-target shrink-0"
              aria-label={m.header_search_clear({}, o)}
              onClick={() => {
                setFilter({ visit, query: '', page: 1 });
                search.current?.focus();
              }}
            >
              <X aria-hidden="true" />
            </InputGroupButton>
          )}
        </InputGroup>
        <p
          ref={status}
          role="status"
          tabIndex={active ? -1 : undefined}
          className="scroll-mt-32 text-sm text-muted-foreground empty:hidden focus-visible:outline-2 focus-visible:outline-ring"
        >
          {result &&
            (result.total
              ? m.sources_find_matches(
                  {
                    range: end === offset + 1 ? number(end) : number(offset + 1) + '–' + number(end),
                    total: number(total),
                  },
                  o,
                )
              : m.search_no_results({}, o))}
        </p>
      </div>
      {pager}
      <SubjectBibliography {...props} index={result ? { ...index, rows: result.rows } : index} matching={active} />
      {end - offset > 4 && pager}
    </>
  );
}
