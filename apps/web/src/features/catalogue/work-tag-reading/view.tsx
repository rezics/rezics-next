import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { WorkTagAssessment } from '../../pages/semantic-render-port';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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

function hasWeight(row: WorkTagAssertion) {
  return row.statement.qualifiers.some(({ property }) => SOURCE_TAG_WEIGHT_PROPERTIES.has(property.id));
}

function tagName(label: string, concept: string | undefined, association: string | undefined, locale: string) {
  const o = { locale: locale as never };
  return [
    label,
    concept && m.bd_names_concept({}, o) + ' ' + concept,
    association && m.subject_classification_association({}, o) + ' ' + association,
  ]
    .filter(Boolean)
    .join(' · ');
}

function TagDetails({
  row,
  variant,
  conceptHint,
  associationHint,
  controls,
  editing,
  related,
  definitions,
  locale,
  spoilerThreshold,
  returnToFor,
}: {
  row: WorkTagAssertion;
  conceptHint?: string | undefined;
  associationHint?: string | undefined;
  controls?: ReturnType<WorkTagAssessment['row']>;
  editing?: boolean;
  variant?: 'preview' | 'classification' | undefined;
  related: Related;
  definitions?: Pick<Release, 'types' | 'properties'> | undefined;
  locale: string;
  spoilerThreshold: number;
  returnToFor: (selection: WorkTagReturn) => string;
}) {
  const o = { locale: locale as never };
  const evidence = useId();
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

  const name = tagName(label.text, conceptHint, associationHint, locale);
  const descriptions = [row.hasSpoilerQualifier && evidence + '-spoiler', hasWeight(row) && evidence + '-weight']
    .filter(Boolean)
    .join(' ');
  const link = (
    <a
      data-tag-action="browse"
      aria-label={associationHint ? name : undefined}
      aria-describedby={variant !== 'preview' && descriptions ? descriptions : undefined}
      href={queryHref(concept.href, conceptQuery)}
      dir="auto"
      className={
        variant
          ? 'ui-touch-target inline-flex max-w-full flex-wrap items-center gap-x-2 font-semibold leading-5 wrap-anywhere text-destination hover:underline focus-visible:outline-2 focus-visible:outline-ring'
          : 'ui-touch-target inline-block min-h-7 max-w-full rounded-sm py-1 font-medium wrap-anywhere text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      }
    >
      <bdi lang={label.lang ?? undefined} className="min-w-0 wrap-anywhere">
        {label.text}
      </bdi>
      {conceptHint && (
        <span className="ms-1 inline-flex items-baseline gap-1 text-xs font-normal text-muted-foreground">
          {m.bd_names_concept({}, o)} <code dir="ltr">{conceptHint}</code>
        </span>
      )}
    </a>
  );
  if (variant === 'preview') return link;
  const reference = associationHint && (
    <span className="inline-flex flex-wrap items-baseline gap-1 text-xs">
      {m.subject_classification_association({}, o)} <code dir="ltr">{associationHint}</code>
    </span>
  );
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 py-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          {link}
          {reference &&
            (controls?.inspectHref ? (
              <a
                href={controls.inspectHref}
                aria-label={m.subject_classification_statement({}, o) + ' · ' + name}
                className="ui-touch-target inline-flex items-center text-destination underline underline-offset-4 focus-visible:outline-ring"
              >
                {reference}
              </a>
            ) : (
              <span className="text-muted-foreground">{reference}</span>
            ))}
        </div>
        {row.hasSpoilerQualifier && (
          <span id={evidence + '-spoiler'} className="text-xs font-medium wrap-anywhere">
            {m.subject_work_tag_spoiler_level({ level: row.spoilerLevel }, o)}
          </span>
        )}
        <SourceTagWeight statement={row.statement} locale={locale} tag={name} descriptionId={evidence + '-weight'} />
      </div>
      {editing && controls?.trigger}
      {editing && controls?.detail}
      {conceptHint && !controls?.detail && controls?.meaning}
    </>
  );
}

export function WorkTagReadingView({
  model,
  chooser,
  notice,
  navigation,
  cursor,
  summary,
  assessment,
  realmLabels,
  previewHref,
  classification,
  standalone,
  related,
  definitions,
  locale,
  spoilerThreshold,
  returnToFor,
  returnIntent,
}: {
  model: WorkTagProjection;
  chooser?: ReactNode;
  notice?: ReactNode;
  navigation?: ReactNode;
  cursor?: string | null | undefined;
  summary?: { model: WorkTagProjection; related: Related } | undefined;
  assessment?: WorkTagAssessment | undefined;
  realmLabels?: ReactNode;
  previewHref?: string | undefined;
  classification?: boolean | undefined;
  standalone?: boolean | undefined;
  related: Related;
  definitions?: Pick<Release, 'types' | 'properties'> | undefined;
  locale: string;
  spoilerThreshold: number;
  returnToFor: (selection: WorkTagReturn) => string;
  returnIntent?: { selection: WorkTagReturn | undefined; consume: () => void } | undefined;
}) {
  const [assessing, setAssessing] = useState(false);
  const heading = useId();
  const Heading = standalone ? 'h1' : 'h2';
  const headingStyle = standalone ? 'text-3xl font-semibold tracking-tight' : 'font-sans text-lg font-semibold';
  const root = useRef<HTMLElement>(null);
  const vote = useRef<HTMLButtonElement>(null);
  const selection = returnIntent?.selection;
  const selectedIndex =
    selection?.spoiler === spoilerThreshold
      ? model.rows.findIndex((row) => row.statement.id === selection.statement && row.property === selection.property)
      : -1;
  const [overviewPage, setPage] = useState(() =>
    selectedIndex < 0 ? 0 : Math.floor(selectedIndex / WORK_TAG_PAGE_SIZE),
  );
  const page = cursor === undefined ? overviewPage : 0;
  const moving = useRef(false);
  useLayoutEffect(() => {
    if (notice) {
      moving.current = true;
      return;
    }
    const arrived = moving.current && cursor !== undefined;
    moving.current = false;
    if (!returnIntent && !arrived) return;
    returnIntent?.consume();
    const target = !returnIntent
      ? root.current?.querySelector<HTMLElement>('[data-tag-action="browse"]')
      : selectedIndex < 0
        ? undefined
        : root.current?.querySelector<HTMLElement>(`[data-tag-index="${selectedIndex}"] [data-tag-action="browse"]`);
    if (document.activeElement === document.body || document.activeElement === root.current) {
      (target ?? root.current?.querySelector<HTMLElement>('h1,h2'))?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [returnIntent, notice, cursor]);
  const o = { locale: locale as never };
  // Compare only disclosed names. A repeated assertion and a distinct homonymous Concept are different choices.
  const { conceptPeers, statementPeers } = useMemo(() => {
    const labelled = definitions
      ? [{ model, related }, ...(summary ? [summary] : [])].flatMap((source) =>
          source.model.rows.flatMap((row) => {
            const label = conceptLabel(row.targetId, source.related, definitions, locale)?.text;
            return label ? [{ row, label }] : [];
          }),
        )
      : [];
    const conceptPeers = identityPeers(
      labelled,
      (item) => item.row.targetId,
      (item) => [item.label],
    );
    const statementPeers = identityPeers(
      labelled,
      (item) => item.row.statement.id,
      (item) => [item.row.property, item.row.targetId],
    );
    return { conceptPeers, statementPeers };
  }, [model, definitions, related, summary, locale]);
  function conceptHint(row: WorkTagAssertion) {
    const peers = conceptPeers.get(row.targetId);
    return peers && shortenIdentifier(row.targetId, peers);
  }
  function associationHint(row: WorkTagAssertion) {
    const peers = statementPeers.get(row.statement.id);
    return peers && shortenIdentifier(row.statement.id, peers);
  }
  if (previewHref) {
    if (!definitions || !model.disclosedCount) return null;
    const seen = new Set<string>();
    const tags: ReactNode[] = [];
    let complex = false;
    const limit = 6;
    let selectedBeyondPreview = false;
    for (const [index, row] of model.rows.entries()) {
      // Formats, platforms and engines already have their own facts. Keep them in full classification.
      if (
        ['wdt:P7937', 'schema:gamePlatform', 'wdt:P408'].includes(row.property) ||
        !conceptLabel(row.targetId, related, definitions, locale)
      )
        continue;
      if (seen.has(row.targetId)) {
        complex = true;
        continue;
      }
      if (row.hasSpoilerQualifier || hasWeight(row)) complex = true;
      if (index === selectedIndex && tags.length >= limit) selectedBeyondPreview = true;
      seen.add(row.targetId);
      tags.push(
        <li key={row.key} data-tag-index={index} className="min-w-0">
          <TagDetails
            variant="preview"
            conceptHint={conceptHint(row)}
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
  if (model.state === 'unsupported' && !standalone && !classification) return null;
  const id = classification ? 'book-classification' : 'work-tags';
  const title = classification ? m.subject_classification({}, o) : m.subject_tags({}, o);
  if (notice || model.state !== 'available') {
    const message =
      model.state !== 'empty'
        ? m.subject_work_tags_unavailable({}, o)
        : cursor !== undefined
          ? m.subject_work_tag_empty_page({}, o)
          : m.subject_work_tags_empty({}, o);
    return (
      <section
        ref={root}
        id={id}
        aria-labelledby={heading}
        data-slot="subject-concept-tags"
        className="min-w-0 scroll-mt-36 space-y-2"
      >
        <Heading id={heading} tabIndex={-1} className={realmLabels ? 'sr-only' : headingStyle}>
          {title}
        </Heading>
        <div className="flex flex-wrap items-center gap-3">
          {chooser}
          {realmLabels}
          {notice ?? (
            <p role="status" className="text-sm text-muted-foreground">
              {realmLabels && cursor === undefined && <>{m.books_discovery_catalogue({}, o)} · </>}
              {message}
            </p>
          )}
        </div>
        {navigation}
      </section>
    );
  }

  const start = page * WORK_TAG_PAGE_SIZE;
  const visible = model.rows.slice(start, start + WORK_TAG_PAGE_SIZE);
  const controls = new Map<string, ReturnType<WorkTagAssessment['row']>>();
  if (assessment && definitions) {
    for (const row of visible) {
      const label = conceptLabel(row.targetId, related, definitions, locale)?.text;
      if (!label) continue;
      const concept = conceptHint(row);
      const association = associationHint(row);
      if (!assessing && controls.size && !concept && !association) continue;
      const name = tagName(label, concept, association, locale);
      const item = assessment.row(
        row.statement,
        name,
        returnToFor({
          property: row.property,
          statement: row.statement.id,
          spoiler: spoilerThreshold === 1 || spoilerThreshold === 2 ? spoilerThreshold : 0,
        }),
        cursor !== undefined ? { related, cursor } : undefined,
      );
      if (item) controls.set(row.key, item);
    }
  }
  const editing = assessing && controls.size > 0;
  const move = (action: () => void) => (assessment ? assessment.move(action) : action());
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
      id={id}
      aria-labelledby={heading}
      data-slot="subject-concept-tags"
      className="min-w-0 scroll-mt-36 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Heading id={heading} tabIndex={-1} className={classification ? 'sr-only' : headingStyle}>
          {!classification && !chooser && lastPage > 0 && model.disclosedCount > 1
            ? m.subject_work_tags_available({ count: model.disclosedCount }, o)
            : title}
        </Heading>
        <div className="flex min-w-0 flex-wrap gap-2 empty:hidden">
          {chooser}
          {controls.size > 0 && (
            <Button
              variant={editing ? 'secondary' : 'outline'}
              size="sm"
              type="button"
              className="ui-control-sm"
              ref={vote}
              aria-pressed={editing}
              onClick={() => move(() => setAssessing(!editing))}
            >
              {m.subject_classification_assessment({}, o)}
            </Button>
          )}
          {realmLabels}
        </div>
      </div>
      {editing && (
        <p className="max-w-prose text-sm text-muted-foreground">{m.subject_classification_assessment_effect({}, o)}</p>
      )}
      <dl className={classification ? 'grid min-w-0 gap-6' : 'grid min-w-0 gap-4'}>
        {[...facets.entries()].map(([property, facet]) => (
          <div
            key={property}
            className={
              classification
                ? 'grid min-w-0 items-baseline gap-x-6 gap-y-1 sm:grid-cols-[11rem_minmax(0,1fr)]'
                : 'grid min-w-0 gap-1'
            }
          >
            <dt
              lang={facet.label.lang ?? undefined}
              dir="auto"
              className={
                standalone && facets.size === 1 && facet.label.text === m.subject_tags({}, o)
                  ? 'sr-only'
                  : classification
                    ? 'min-w-0 font-semibold wrap-anywhere first-letter:uppercase'
                    : 'min-w-0 text-sm font-semibold'
              }
            >
              {facet.label.text}
            </dt>
            <dd className="min-w-0">
              <ul
                aria-label={facet.label.text}
                className={
                  classification && !editing
                    ? 'flex min-w-0 flex-wrap items-center gap-x-5'
                    : 'min-w-0 divide-y divide-border/60 text-sm'
                }
              >
                {facet.rows.map(([index, row]) => {
                  const concept = conceptHint(row);
                  const association = associationHint(row);
                  const ownLine =
                    classification && !editing && (concept || association || hasWeight(row) || row.hasSpoilerQualifier);
                  return (
                    <li
                      key={row.key}
                      data-tag-index={index}
                      className={ownLine ? 'min-w-0 basis-full border-b border-border/60 last:border-b-0' : 'min-w-0'}
                    >
                      <TagDetails
                        variant={classification ? 'classification' : undefined}
                        conceptHint={concept}
                        associationHint={association}
                        controls={controls.get(row.key)}
                        editing={editing}
                        row={row}
                        related={related}
                        definitions={definitions}
                        locale={locale}
                        spoilerThreshold={spoilerThreshold}
                        returnToFor={returnToFor}
                      />
                    </li>
                  );
                })}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
      {editing && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={compactWrap}
          onClick={() =>
            move(() => {
              setAssessing(false);
              vote.current?.focus();
            })
          }
        >
          {m.subject_classification_assessment_done({}, o)}
        </Button>
      )}
      {navigation}
      {lastPage > 0 ? (
        <nav aria-label={m.subject_work_tag_navigation({}, o)} className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={compactWrap}
            disabled={page === 0}
            onClick={() => move(() => setPage((current) => Math.max(0, current - 1)))}
          >
            {m.subject_work_tag_previous({}, o)}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={compactWrap}
            disabled={page >= lastPage}
            onClick={() => move(() => setPage((current) => Math.min(lastPage, current + 1)))}
          >
            {m.subject_work_tag_next({}, o)}
          </Button>
        </nav>
      ) : null}
    </section>
  );
}
