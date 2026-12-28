import { sourceFact, type SourceField } from './source-fields';
import { coverSource } from '../../media/summary';
import {
  selectedSynopsisMatchesCurrent,
  selectedSynopsisQuery,
  selectedSynopsisResponse,
} from './selected-synopsis-source';
import { synopsisVisit } from '../pages/subject-summary-reading/visit';
import { actionState, type ConceptViewerActions } from './source-concept-explorer';
import type { KernelClient, SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT, pageDocumentReferences, pickLanguage } from '@rezics/composition';
import { encyclopediaProperty } from './encyclopedia-sections';
import {
  bestRank,
  fieldLabel,
  isRecord,
  pageText,
  spoilerLevel,
  webUrl,
  type Sources,
  type Stmt,
} from '../pages/shared';
import { originalLanguage } from '../../subject/language';
import { defaultReader } from '../../subject/reader';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { relationHasTargetSlot } from '@rezics/definitions/contract';
import type { Related } from '../../subject/read-contract';

export { synopsisVisit };

export type SourceDefinitions = {
  digest?: string;
  types: Record<string, { bases?: readonly string[]; labels?: Record<string, string>; properties?: readonly string[] }>;
  properties: Record<
    string,
    { labels?: Record<string, string>; relation?: { group?: string; inverse?: string }; targets?: readonly string[] }
  >;
};
export type { SourcePart, SourceFact, SourceField } from './source-fields';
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
export type SourcesFailure = { kind: 'denied' | 'missing' | 'invalid' | 'conflict' | 'unsupported' | 'unavailable' };
export type SourcesResult = SourcesFailure | { kind: 'ready'; page: SourcesPageData };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Shared display admission before any current statement enters Sources or Changes. */
export function publicSourceStatements(
  subject: SubjectRead['subject'],
  property: string,
  statements: Stmt[],
  locale: string,
  original: ReturnType<typeof originalLanguage>,
  exactMatch = false,
) {
  let selected: (Stmt & { rezics?: { release: string; revision: number } })[];
  if (encyclopediaProperty(property)) {
    // Match Details even for tied translations or a gated higher rank.
    const candidate = pageDocumentReferences(subject, [property], locale)[0]?.candidate;
    if (!candidate) return [];
    selected = statements.filter((row) => row.id === candidate);
  } else {
    selected = bestRank(statements).filter((statement) => spoilerLevel(statement) <= defaultReader.spoilerLevel);
    const languages = selected.flatMap(({ property, value }) =>
      property.data_type === 'document' &&
      value.type === 'value' &&
      isRecord(value.content) &&
      typeof value.content.language === 'string'
        ? [value.content.language]
        : [],
    );
    const language = exactMatch ? undefined : pickLanguage(languages, locale, original);
    selected = selected.filter(
      ({ property, value }) =>
        exactMatch ||
        property.data_type !== 'document' ||
        !isRecord(value.content) ||
        value.content.language === language,
    );
  }
  return selected;
}

/** Only the current native subject read is input. Definition labels never confer disclosure or authority. */
export function explainSubjectSources(
  read: Pick<SubjectRead, 'subject' | 'related'> & {
    summary?: SubjectRead['summary'] | undefined;
    account?: SubjectRead['account'];
    selectedSynopsis?: SubjectRead['selectedSynopsis'];
  },
  locale: string,
  definitions?: SourceDefinitions,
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
  const actions = actionState({ ...read, account: read.account ?? null });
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
      const shown = sourceFact(statement, related, labelFor);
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
      !relationHasTargetSlot(property, relation);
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
          ...(record.licence
            ? {
                licence: {
                  id: record.licence.id,
                  ...(record.licence.url && webUrl(record.licence.url) ? { url: record.licence.url } : {}),
                },
              }
            : {}),
        })),
    },
  };
}

function failure(status: number): SourcesFailure {
  return {
    kind:
      status === 404
        ? 'missing'
        : status === 401 || status === 403
          ? 'denied'
          : status === 400 || status === 422
            ? 'invalid'
            : status === 409
              ? 'conflict'
              : 'unavailable',
  };
}

/** The generated client retains Kernel session tokens. No bearer, candidate overlay or history is requested. */
export async function readSubjectSources(
  client: KernelClient,
  id: string,
  locale: string,
  definitions?: SourceDefinitions | Promise<SourceDefinitions | undefined>,
  includeViewerActions = false,
  returnTo?: string,
): Promise<SourcesResult> {
  if (!uuid.test(id)) return { kind: 'missing' };
  const visit = synopsisVisit(returnTo, id, locale);
  if (visit.kind === 'invalid') return { kind: 'invalid' };
  const selection = visit.kind === 'selected' ? visit.selection : undefined;
  if (selection && (!selection.subjectRelease || selection.realm || selection.context !== PAGE_GLOBAL_CONTEXT))
    return { kind: 'unsupported' };
  const selectedSynopsis = selection ? selectedSynopsisQuery(selection) : undefined;
  if (selection && !selectedSynopsis) return { kind: 'invalid' };
  try {
    const query = { language: locale, includeViewerActions, ...(selectedSynopsis ? { selectedSynopsis } : {}) };
    let current = await client.subjects({ id }).get({ query, fetch: { redirect: 'manual', cache: 'no-store' } });
    let expected = id;
    if (current.status === 308 && selection) return { kind: 'conflict' };
    if (current.status === 308) {
      const body = current.data ?? current.error?.value;
      const moved = body && 'redirect' in body ? body.redirect : undefined;
      if (!moved || moved.from !== id || !uuid.test(moved.to) || moved.to === id) return { kind: 'unavailable' };
      expected = moved.to;
      current = await client
        .subjects({ id: expected })
        .get({ query, fetch: { redirect: 'manual', cache: 'no-store' } });
    }
    if (current.status !== 200 || !current.data) return failure(current.status);
    if (current.data.subject.id !== expected) return { kind: 'unavailable' };
    if (selection) {
      const exact: unknown = current.data.selectedSynopsis;
      if (!selectedSynopsisResponse(exact, selection)) return { kind: 'unavailable' };
      if (
        exact.kind === 'matched' &&
        (exact.fact.id !== selection.candidateId ||
          exact.context !== selection.context ||
          exact.release !== selection.subjectRelease ||
          !selectedSynopsisMatchesCurrent(current.data, selection, exact))
      )
        return { kind: 'unavailable' };
    }
    const page = explainSubjectSources(current.data, locale, await definitions);
    if (selection && new TextEncoder().encode(JSON.stringify({ returnTo, page })).byteLength > 262144)
      return { kind: 'unavailable' };
    if (includeViewerActions && page.viewer) page.viewer.state = 'signed-in';
    return { kind: 'ready', page };
  } catch {
    return { kind: 'unavailable' };
  }
}
