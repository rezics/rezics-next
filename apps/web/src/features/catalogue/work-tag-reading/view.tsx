import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { Release } from '@rezics/definitions';
import type { Related } from '../../../subject/read-contract';
import { catalogueEntries } from '../catalogue-entry';
import { SubjectListPreview } from '../../pages/subject-list-preview';
import { SOURCE_TAG_WEIGHT_PROPERTIES, SourceTagWeight } from '../source-tag-weight';
import { m } from '../../../paraglide/messages.js';
import type { WorkTagReturn } from '../../pages/subject-visit-navigation';
import { conceptLabel, WORK_TAG_PAGE_SIZE, type WorkTagAssertion, type WorkTagProjection } from './model';

const compactWrap = 'ui-control-sm justify-start text-start';

function queryHref(path: string, params: URLSearchParams): string {
  const query = params.toString();
  return query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path;
}

function TagDetails({
  row,
  compact,
  related,
  definitions,
  locale,
  spoilerThreshold,
  returnToFor,
}: {
  row: WorkTagAssertion;
  compact?: boolean;
  related: Related;
  definitions?: Pick<Release, 'types' | 'properties'> | undefined;
  locale: string;
  spoilerThreshold: number;
  returnToFor: (selection: WorkTagReturn) => string;
}) {
  const o = { locale: locale as never };
  const label = definitions ? conceptLabel(row.targetId, related, definitions, locale) : undefined;
  if (!label) {
    return (
      <p data-state="unavailable" role="status" className="text-sm text-muted-foreground">
        {m.subject_work_tag_unavailable({}, o)}
      </p>
    );
  }

  const concept = catalogueEntries.concepts({ id: row.targetId, label: label.text, locale });
  const conceptQuery = new URLSearchParams({
    role: row.property,
    returnTo: returnToFor({
      property: row.property,
      statement: row.statement.id,
      spoiler: spoilerThreshold === 1 || spoilerThreshold === 2 ? spoilerThreshold : 0,
    }),
  });
  if (row.spoilerQualifiers.length) {
    const qualifiers = JSON.stringify(row.spoilerQualifiers);
    conceptQuery.set('tagQualifiers', qualifiers);
  }
  if (spoilerThreshold === 1 || spoilerThreshold === 2) {
    conceptQuery.set('spoiler', String(spoilerThreshold));
  }

  const link = (
    <a
      data-tag-action="browse"
      href={queryHref(concept.href, conceptQuery)}
      lang={label.lang ?? undefined}
      dir="auto"
      className={
        compact
          ? 'inline-block max-w-full border-b-2 border-brand/45 font-semibold leading-5 wrap-anywhere hover:border-brand'
          : 'inline-block min-h-7 max-w-full rounded-sm py-1 font-medium wrap-anywhere text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      }
    >
      {label.text}
    </a>
  );
  if (compact) return link;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-1">
      {link}
      <SourceTagWeight statement={row.statement} locale={locale} />
      {row.hasSpoilerQualifier && (
        <span className="text-xs text-muted-foreground">
          {m.subject_work_tag_spoiler_level({ level: row.spoilerLevel }, o)}
        </span>
      )}
    </div>
  );
}

export function WorkTagReadingView({
  model,
  previewHref,
  standalone,
  related,
  definitions,
  locale,
  spoilerThreshold,
  returnToFor,
  returnIntent,
}: {
  model: WorkTagProjection;
  previewHref?: string | undefined;
  standalone?: boolean | undefined;
  related: Related;
  definitions?: Pick<Release, 'types' | 'properties'> | undefined;
  locale: string;
  spoilerThreshold: number;
  returnToFor: (selection: WorkTagReturn) => string;
  returnIntent?: { selection: WorkTagReturn | undefined; consume: () => void } | undefined;
}) {
  const heading = useId();
  const Heading = standalone ? 'h1' : 'h2';
  const headingStyle = standalone ? 'text-3xl font-semibold tracking-tight' : 'font-sans text-lg font-semibold';
  const root = useRef<HTMLElement>(null);
  const selection = returnIntent?.selection;
  const selectedIndex =
    selection?.spoiler === spoilerThreshold
      ? model.rows.findIndex((row) => row.statement.id === selection.statement && row.property === selection.property)
      : -1;
  const [page, setPage] = useState(() => (selectedIndex < 0 ? 0 : Math.floor(selectedIndex / WORK_TAG_PAGE_SIZE)));
  useLayoutEffect(() => {
    if (!returnIntent) return;
    returnIntent.consume();
    const target =
      selectedIndex < 0
        ? undefined
        : root.current?.querySelector<HTMLElement>(`[data-tag-index="${selectedIndex}"] [data-tag-action="browse"]`);
    if (document.activeElement === document.body || document.activeElement === root.current) {
      (target ?? root.current?.querySelector<HTMLElement>('h1,h2'))?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [returnIntent]);
  const o = { locale: locale as never };
  if (previewHref) {
    if (!definitions || !model.disclosedCount) return null;
    const seen = new Set<string>();
    const tags = [];
    let complex = false;
    const limit = 6;
    let selectedBeyondPreview = false;
    for (const [index, row] of model.rows.entries()) {
      if (row.property === 'wdt:P7937' || !conceptLabel(row.targetId, related, definitions, locale)) continue;
      if (seen.has(row.targetId)) {
        complex = true;
        continue;
      }
      if (
        row.hasSpoilerQualifier ||
        row.statement.qualifiers.some(({ property }) => SOURCE_TAG_WEIGHT_PROPERTIES.has(property.id))
      )
        complex = true;
      if (index === selectedIndex && tags.length >= limit) selectedBeyondPreview = true;
      seen.add(row.targetId);
      tags.push(
        <li key={row.key} data-tag-index={index} className="min-w-0">
          <TagDetails
            compact
            row={row}
            related={related}
            definitions={definitions}
            locale={locale}
            spoilerThreshold={spoilerThreshold}
            returnToFor={returnToFor}
          />
        </li>,
      );
      if (tags.length > WORK_TAG_PAGE_SIZE) {
        complex = true;
        break;
      }
    }
    if (!tags.length) return null;
    return (
      <section
        ref={root}
        id="work-tags"
        data-slot="book-tags"
        aria-labelledby={heading}
        className="flex min-w-0 scroll-mt-36 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm leading-7"
      >
        <h2 id={heading} tabIndex={-1} className="text-muted-foreground">
          {m.subject_tags({}, o)}
        </h2>
        <SubjectListPreview
          locale={locale}
          label={m.subject_tags({}, o)}
          count={tags.length}
          limit={limit}
          fullHref={complex ? previewHref : undefined}
          initiallyExpanded={selectedBeyondPreview}
        >
          {(visible) => <ul className="contents">{tags.slice(0, visible)}</ul>}
        </SubjectListPreview>
      </section>
    );
  }
  if (model.state === 'unsupported' && !standalone) return null;
  if (model.state !== 'available') {
    const message = model.state === 'empty' ? m.subject_work_tags_empty({}, o) : m.subject_work_tags_unavailable({}, o);
    return (
      <section
        ref={root}
        id="work-tags"
        aria-labelledby={heading}
        data-slot="subject-concept-tags"
        className="min-w-0 space-y-2"
      >
        <Heading id={heading} tabIndex={-1} className={headingStyle}>
          {m.subject_tags({}, o)}
        </Heading>
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      </section>
    );
  }

  const start = page * WORK_TAG_PAGE_SIZE;
  const visible = model.rows.slice(start, start + WORK_TAG_PAGE_SIZE);
  const facets = new Map<string, { label: WorkTagAssertion['facetLabel']; rows: Array<[number, WorkTagAssertion]> }>();
  for (const [offset, row] of visible.entries()) {
    const facet = facets.get(row.property);
    const entry: [number, WorkTagAssertion] = [start + offset, row];
    if (facet) facet.rows.push(entry);
    else facets.set(row.property, { label: row.facetLabel, rows: [entry] });
  }

  const lastPage = Math.max(0, Math.ceil(model.rows.length / WORK_TAG_PAGE_SIZE) - 1);
  return (
    <section
      ref={root}
      id="work-tags"
      aria-labelledby={heading}
      data-slot="subject-concept-tags"
      className="min-w-0 scroll-mt-36 space-y-3"
    >
      <Heading id={heading} tabIndex={-1} className={headingStyle}>
        {lastPage > 0 && model.disclosedCount > 1
          ? m.subject_work_tags_available({ count: model.disclosedCount }, o)
          : m.subject_tags({}, o)}
      </Heading>
      <dl className="grid min-w-0 gap-4">
        {[...facets.entries()].map(([property, facet]) => (
          <div key={property} className="grid min-w-0 gap-1">
            <dt
              lang={facet.label.lang ?? undefined}
              dir="auto"
              className={
                standalone && facets.size === 1 && facet.label.text === m.subject_tags({}, o)
                  ? 'sr-only'
                  : 'min-w-0 text-sm font-semibold'
              }
            >
              {facet.label.text}
            </dt>
            <dd>
              <ul aria-label={facet.label.text} className="min-w-0 divide-y divide-border/60 text-sm">
                {facet.rows.map(([index, row]) => (
                  <li key={row.key} data-tag-index={index} className="min-w-0">
                    <TagDetails
                      row={row}
                      related={related}
                      definitions={definitions}
                      locale={locale}
                      spoilerThreshold={spoilerThreshold}
                      returnToFor={returnToFor}
                    />
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
      {lastPage > 0 ? (
        <nav aria-label={m.subject_work_tag_navigation({}, o)} className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={compactWrap}
            disabled={page === 0}
            onClick={() => setPage((current) => Math.max(0, current - 1))}
          >
            {m.subject_work_tag_previous({}, o)}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={compactWrap}
            disabled={page >= lastPage}
            onClick={() => setPage((current) => Math.min(lastPage, current + 1))}
          >
            {m.subject_work_tag_next({}, o)}
          </Button>
        </nav>
      ) : null}
    </section>
  );
}
