import type { SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { relationHasTargetSlot } from '@rezics/definitions/contract';
import { coverSource } from '../../media/summary';
import { originalLanguage } from '../../subject/language';
import type { Related } from '../../subject/read-contract';
import { defaultReader } from '../../subject/reader-settings';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { fieldLabel, pageText, spoilerLevel, type Stmt } from '../pages/reading-values';
import { webUrl, type Sources } from '../pages/shared';
import type { actionState, ConceptViewerActions } from './source-concept-explorer';
import { sourceFact, type SourceField } from './source-fields';
import { isWatchDestination, watchDestinations } from './watch-evidence';
import { publicSourceStatements } from './source-statements';

export type SourceDefinitions = {
  digest?: string;
  types: Record<string, { bases?: readonly string[]; labels?: Record<string, string>; properties?: readonly string[] }>;
  properties: Record<
    string,
    { labels?: Record<string, string>; relation?: { group?: string; inverse?: string }; targets?: readonly string[] }
  >;
};
export type SourcesPageData = {
  selectedSynopsis?: 'matched' | 'changed' | 'missing' | 'unsupported' | 'unavailable';
  realm?: string | undefined;
  context?: import('@rezics/composition').SelectedContext | undefined;
  viewer?: { state: 'public' | 'signed-in' | 'signed-out'; actions: ConceptViewerActions };
  id: string;
  title: ReturnType<typeof pageText>;
  typeLabel: ReturnType<typeof pageText>;
  href: string;
  sourcesHref: string;
  citedByHref?: string;
  fields: SourceField[];
  related: Related;
  sources: Sources;
};

export type SourceRead = Pick<SubjectRead, 'subject' | 'related'> & {
  summary?: SubjectRead['summary'] | undefined;
  account?: SubjectRead['account'];
  selectedSynopsis?: SubjectRead['selectedSynopsis'];
};

/** Explain one native reading. Only the page reader supplies viewer advice for editorial links. */
export function explainSourcePage(
  read: SourceRead,
  locale: string,
  definitions?: SourceDefinitions,
  viewerActions?: typeof actionState,
): SourcesPageData {
  const exact = read.selectedSynopsis;
  const admittedExact = exact?.kind === 'matched' && spoilerLevel(exact.fact) <= defaultReader.spoilerLevel;
  const subject = exact
    ? {
        ...read.subject,
        statements: exact.kind === 'matched' ? { 'schema:abstract': [exact.fact] } : {},
        sourceRecords: [],
      }
    : read.subject;
  const actions: ConceptViewerActions = viewerActions?.({ ...read, account: read.account ?? null }) ?? {
    state: 'unavailable',
  };
  const original = originalLanguage(read.subject);
  const title = pageText(subject.labels, locale, original);
  const identity = { id: subject.id, label: title.text };
  // This inverse stream contains explicit work citations, never links inferred from evidence URLs.
  const citation = definitions?.properties['schema:citation'];
  const citedBy =
    !exact &&
    subject.context === PAGE_GLOBAL_CONTEXT &&
    definitions?.digest === subject.release &&
    citation?.relation?.inverse === 'rezics:citedBy' &&
    citation.targets?.some(
      (target) => target === subject.type || definitions?.types[subject.type]?.bases?.includes(target),
    );
  const exactIds = admittedExact
    ? new Set(
        [
          exact.fact,
          ...exact.fact.qualifiers,
          ...exact.fact.references.flatMap((reference) => reference.parts),
        ].flatMap((snak) => [
          snak.property.id,
          ...(snak.property.data_type === 'wikibase-item' &&
          snak.value.type === 'value' &&
          typeof snak.value.content === 'string'
            ? [snak.value.content]
            : []),
        ]),
      )
    : new Set<string>();
  const related: Related = exact
    ? Object.fromEntries(
        Object.entries(read.related)
          .filter(([id]) => exactIds.has(id))
          .map(([id, entry]) => [id, { labels: entry.labels }]),
      )
    : (read.related as Related);
  const labelFor = (id: string) =>
    fieldLabel(
      pageText(
        (Object.hasOwn(related, id) ? related[id]?.labels : undefined) ?? definitions?.properties[id]?.labels,
        locale,
      ),
      locale,
    );
  const watches = watchDestinations(read.subject.statements['rezics:watchUrl']);
  const fields: SourceField[] = [];
  for (const [property, statements] of Object.entries(subject.statements)) {
    const selected = publicSourceStatements(
      subject,
      property,
      statements as Stmt[],
      locale,
      original,
      exact?.kind === 'matched',
    );
    const facts = selected.flatMap((statement) => {
      const shown = sourceFact(statement, related, labelFor, false, watches);
      if (
        !exact &&
        subject.context === PAGE_GLOBAL_CONTEXT &&
        shown[0] &&
        !shown[0].display &&
        statement.rezics &&
        statement.property.id === property
      ) {
        shown[0].selection = {
          kind: 'fact',
          subjectId: subject.id,
          property,
          statementId: statement.id,
          revision: statement.rezics.revision,
          release: statement.rezics.release,
        };
      }
      return shown;
    });
    if (!facts.length) continue;
    const relation = definitions?.properties[property]?.relation;
    // Reuse the existing descriptive-slot candidate picker. Edge slots need a separate target address.
    const comparable =
      definitions?.types[subject.type]?.properties?.includes(property) &&
      definitions.properties[property] &&
      !relationHasTargetSlot(property, relation, subject.type);
    const allowed =
      actions.state === 'available' &&
      actions.actions.some(
        (entry) => entry.action === 'statement:propose' && entry.operations.includes('subject.propose'),
      );
    const returnTo = `${subjectViewHref(identity, locale, 'sources')}#subject-sources-heading`;
    if (
      allowed &&
      comparable &&
      !relation &&
      !['schema:name', 'schema:description', 'schema:alternateName'].includes(property) &&
      ['string', 'external-id', 'url', 'monolingualtext', 'time', 'quantity'].includes(
        selected[0]?.property.data_type ?? '',
      )
    )
      for (const fact of facts) {
        const query = new URLSearchParams({ property, statement: fact.statement!, returnTo: 'sources' });
        fact.correctionHref = `${subjectHref(identity, locale).href}/edit?${query}`;
      }
    fields.push({
      property,
      label: labelFor(property),
      facts,
      ...(comparable && allowed
        ? {
            compareHref: `${subjectViewHref(identity, locale, 'details')}?${new URLSearchParams({ candidateField: property, via: returnTo, ...(facts.length === 1 && facts[0]?.correctionHref && facts[0].statement ? { sourceStatement: facts[0].statement } : {}) })}#candidate-review`,
          }
        : {}),
    });
  }
  return {
    ...(exact && (exact.kind !== 'matched' || admittedExact) ? { selectedSynopsis: exact.kind } : {}),
    ...(!exact && subject.context === PAGE_GLOBAL_CONTEXT
      ? { context: { id: subject.context, population: { kind: 'global' as const } } }
      : {}),
    viewer: { state: 'public', actions },
    id: subject.id,
    title,
    typeLabel: pageText(definitions?.types[subject.type]?.labels, locale),
    href: subjectHref(identity, locale).href,
    sourcesHref: subjectViewHref(identity, locale, 'sources'),
    ...(citedBy ? { citedByHref: subjectViewHref(identity, locale, 'relations', '?property=schema%3Acitation') } : {}),
    fields,
    related,
    sources: {
      credit: exact ? null : coverSource(read.summary?.cover),
      // Native selected support owns this list. Citations above remain per field;
      // a record in this list grants neither field support nor prose/cover rights.
      records: subject.sourceRecords
        .filter((record) => record.name.trim() && webUrl(record.url))
        .map((record) => ({
          ...record,
          ...(isWatchDestination(watches, record.url) ? { watchDestination: true } : {}),
          ...(record.licence
            ? {
                licence: {
                  id: record.licence.id,
                  ...(record.licence.url &&
                  webUrl(record.licence.url) &&
                  !isWatchDestination(watches, record.licence.url)
                    ? { url: record.licence.url }
                    : {}),
                },
              }
            : {}),
        })),
    },
  };
}
