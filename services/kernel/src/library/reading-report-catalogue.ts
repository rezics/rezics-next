import { canonicalLanguageKey } from '@rezics/definitions/language';
import { canonicalQuantityDecimal, readNativeCalendarDate, readNativeSpoilerLevel } from '@rezics/filter';
import type { Pool } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from '../request/access-check.ts';
import type { Access, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { Item, ItemStatement } from '../semantic/contract/item-values.ts';
import {
  SubjectProjectionPreparingError,
  SubjectRedirectError,
  SubjectSourceDisclosureChangedError,
} from '../semantic/contract/subject-errors.ts';
import { currentRelationFacts, currentRelationKey, readGlobalRelationPreviews } from '../semantic/current-relations.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import {
  readAuthorizedSubjectIdentity,
  relatedReadEligibility,
  subjectReadEligibility,
} from '../semantic/eligibility.ts';
import {
  type BookLifecycle,
  readBookLifecycle,
  isPointQuantity,
  resolveBookPublicationScheme,
  subjectOriginalLanguage,
  type SubjectSummary,
} from '../semantic/index.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { loadRelatedIdentities } from '../semantic/related-subject-read.ts';
import { withPublicStatementReader } from '../semantic/statement-disclosure.ts';
import { readSubject } from '../semantic/subject.ts';
import {
  canBatchSummaryDecisions,
  prepareSummaryDecisions,
  readSubjectSummaryObservation,
  summaryAuthorization,
} from '../semantic/summaries.ts';

type Term = { id: string; label: string };
export type BookDimensions = {
  book: Term | null;
  edition: Term | null;
  editionYear: number | null;
  country: Term[];
  genre: Term[];
  tag: Term[];
  author: Term[];
  translator: Term[];
  language: string[];
  originalLanguage: string | null;
  publishedYear: number | null;
  publication: BookLifecycle['status'] | 'serialized' | 'reopened';
  pages: string | null;
  words: string | null;
  characters: string | null;
};
type Dependencies = { pool: Pool; access: Access; actor: Actor; routeKey: Uint8Array; deadline: number };
const limit = 12;
const unknown = (): BookDimensions => ({
  book: null,
  edition: null,
  editionYear: null,
  country: [],
  genre: [],
  tag: [],
  author: [],
  translator: [],
  language: [],
  originalLanguage: null,
  publishedYear: null,
  publication: null,
  pages: null,
  words: null,
  characters: null,
});

function caption(summary: SubjectSummary): Term | null {
  const label = summary.label?.value.trim();
  return label ? { id: summary.id, label: [...label].slice(0, 96).join('') } : null;
}

function selected(subject: Item, property: string) {
  if (subject.resolution[property]) return [];
  const rows = subject.statements[property] ?? [];
  if (rows.length > limit) return [];
  const rank = rows.some((row) => row.rank === 'preferred') ? 'preferred' : 'normal';
  return rows.filter((row) => row.rank === rank && row.property.id === property);
}

function publishedYear(subject: Item) {
  const rows = selected(subject, 'schema:datePublished');
  const row = rows[0];
  if (rows.length !== 1 || row?.property.data_type !== 'time' || row.qualifiers.length || row.value.type !== 'value')
    return null;
  const year = readNativeCalendarDate(row.value.content)?.year;
  return year && year > 0 && year <= 9999 ? year : null;
}

function originalLanguage(subject: Item) {
  const titles = selected(subject, 'schema:name');
  const languages = selected(subject, 'schema:inLanguage');
  if (
    (subject.statements['schema:name']?.length ?? 0) > limit ||
    (subject.statements['schema:inLanguage']?.length ?? 0) > limit
  )
    return null;
  return subjectOriginalLanguage({ 'schema:name': titles, 'schema:inLanguage': languages }) ?? null;
}

// A preferred count cannot disambiguate another live assertion. The property
// supplies the meaning of the dimensionless unit, independently for each holder.
function length(subject: Item, property: 'schema:numberOfPages' | 'schema:wordCount' | 'rezics:characterCount') {
  const all = subject.statements[property] ?? [];
  if (subject.resolution[property] !== undefined || all.length > limit) return null;
  const rows = all.filter((row) => row.rank !== 'deprecated');
  const row = rows[0];
  if (
    rows.length !== 1 ||
    row?.property.id !== property ||
    row.property.data_type !== 'quantity' ||
    row.qualifiers.length ||
    row.value.type !== 'value'
  )
    return null;
  const value = row.value.content;
  if (!value || typeof value !== 'object' || !('unit' in value) || value.unit !== '1' || !('amount' in value))
    return null;
  const count = canonicalQuantityDecimal(value.amount);
  if (!count || !/^\d{1,32}$/.test(count) || (property === 'schema:numberOfPages' && count === '0')) return null;
  if (property === 'schema:numberOfPages')
    return isPointQuantity(count, value as Record<string, unknown>) ? count : null;
  // The released exact word and character quantities do not admit bounds.
  if ('lowerBound' in value || 'upperBound' in value) return null;
  return count;
}

function languages(subject: Item) {
  const rows = selected(subject, 'schema:inLanguage');
  const codes = new Set<string>();
  for (const { property, qualifiers, value } of rows) {
    if (property.data_type !== 'string' || qualifiers.length || value.type !== 'value') return [];
    const code = canonicalLanguageKey(value.content);
    if (!code) return [];
    codes.add(code);
  }
  return [...codes];
}

function target(row: ItemStatement) {
  if (row.property.data_type !== 'wikibase-item' || row.value.type !== 'value') return;
  const id = row.value.content;
  if (typeof id !== 'string' || routeOf(id) === null) return;
  for (const { property, value } of row.qualifiers) {
    if (
      property.id === 'rezics:spoilerLevel' &&
      (value.type !== 'value' || readNativeSpoilerLevel(value.content) !== '0')
    )
      return;
  }
  return id;
}

function unavailable(error: unknown): null {
  if (error instanceof SubjectRedirectError) return null;
  if (error instanceof SubjectProjectionPreparingError || error instanceof SubjectSourceDisclosureChangedError)
    throw new ProblemError('semantic_not_ready');
  throw error;
}

/** Read outside the Library checkout. Detail owns disclosure and Link freshness. A separate
 * raw lookahead for each Global relation proves whether its twelve displayed slots suffice. */
export async function readBookDimensions(
  deps: Dependencies,
  subjectId: string,
  expectedWork?: string,
): Promise<BookDimensions> {
  const { pool, actor, access, routeKey, deadline } = deps;
  const route = routeOf(subjectId);
  if (route === null) return unknown();
  const prepare = (id: string, batch?: readonly string[]) => {
    const resource = { id, route: routeOf(id)! };
    const eligibility = batch ? relatedReadEligibility(resource, batch) : subjectReadEligibility(resource);
    return accessCheck(access, actor, 'subject:read', { ...resource, eligibility }, { pool, deadline });
  };
  return withPublicStatementReader(async () => {
    const batch = canBatchSummaryDecisions(deps) ? () => prepareSummaryDecisions(deps) : undefined;
    const detail = await readSubject(pool, subjectId, await prepare(subjectId), GLOBAL_CONTEXT, routeKey, {
      deadline,
      prepareAuthorize: prepare,
      authorize: summaryAuthorization(prepare, batch),
      ...(batch && { prepareSummaryBatch: batch }),
    }).catch(unavailable);
    if (!detail || detail.subject.id !== subjectId) return unknown();
    const { subject, component } = detail;
    const edition = subject.type === 'bf:Instance';
    if (!edition && subject.type !== 'schema:Book') return unknown();
    const properties = ['schema:author', 'schema:genre', 'schema:keywords'];
    if (edition) {
      properties.push('schema:translator');
      if (expectedWork) properties.push('schema:exampleOfWork');
    } else properties.push('schema:countryOfOrigin');
    const scheme = edition ? undefined : resolveBookPublicationScheme(process.env);
    const ids = new Set<string>();
    if (scheme && selected(subject, 'wdt:P7937').some((row) => target(row) === scheme.serialized)) {
      properties.push('wdt:P7937', 'schema:creativeWorkStatus');
      ids.add(scheme.scheme);
    }
    for (const property of properties) {
      for (const row of selected(subject, property)) {
        const id = target(row);
        if (id) ids.add(id);
      }
    }
    // A related redirect can be readable through Detail. Do not attribute that
    // original's classification or credit to a different, surviving identity.
    const direct = ids.size
      ? await withReadTransaction(
          pool,
          async (client) => {
            const targets = await loadRelatedIdentities(client, [...ids]);
            return [...targets].flatMap(([id, row]) => (row.visibility === 'visible' && !row.redirect ? [id] : []));
          },
          deadline,
        )
      : [];
    const observation = await readSubjectSummaryObservation(deps, [subjectId, ...direct], {
      displayFallback: true,
      exactSubjectCurrentness: true,
    });
    const root = observation.summaries.get(subjectId);
    if (root?.id !== subjectId || root.type !== subject.type) throw new ProblemError('semantic_not_ready');
    const book = caption(root);
    const lifecycle =
      scheme && observation.summaries.get(scheme.scheme)?.type === 'skos:ConceptScheme'
        ? await readBookLifecycle(deps, subjectId, scheme).catch(unavailable)
        : null;
    if (
      lifecycle &&
      (lifecycle.work !== subject.id ||
        lifecycle.context !== subject.context ||
        lifecycle.revision !== subject.revision ||
        lifecycle.release !== subject.release)
    )
      throw new ProblemError('semantic_not_ready');
    const check = await prepare(subjectId);
    const result = await withReadTransaction(
      pool,
      async (client) => {
        const holder = await readAuthorizedSubjectIdentity(pool, client, route, subjectId, check);
        if (
          !holder ||
          holder.redirect ||
          holder.epoch !== component.epoch ||
          holder.revision !== subject.revision ||
          BigInt(holder.position) !== component.position
        )
          throw new ProblemError('semantic_not_ready');
        const previews = await readGlobalRelationPreviews(client, {
          route,
          subject_id: subjectId,
          properties,
          page_limit: limit + 1,
          prove_native: true,
        });
        const candidates = previews.map(({ property, statement, slot, target, value, external }) => ({
          subject: subjectId,
          property,
          candidate: statement,
          slot,
          target,
          value,
          external,
          context: GLOBAL_CONTEXT,
          requireRelation: true,
        }));
        const live = await currentRelationFacts(client, routeKey, candidates, { previews });
        const verified = (property: string) => {
          const rows = candidates.filter((candidate) => candidate.property === property);
          if (rows.length > limit) return [];
          const matches: { row: ItemStatement; summary: SubjectSummary }[] = [];
          const statements = selected(subject, property);
          if (statements.some((row) => !rows.some((candidate) => candidate.candidate === row.id))) return [];
          for (const candidate of rows) {
            const row = statements.find((item) => item.id === candidate.candidate);
            if (!row || !candidate.target || target(row) !== candidate.target) continue;
            const fact = live.get(currentRelationKey(candidate));
            if (!fact || fact.fact_revision !== row.rezics.revision || fact.fact_release !== row.rezics.release)
              throw new ProblemError('semantic_not_ready');
            const summary = observation.summaries.get(candidate.target);
            if (summary?.id !== candidate.target) continue;
            if (
              property === 'schema:author' || property === 'schema:translator'
                ? !summary.types.some((type) => type === 'schema:Person' || type === 'schema:Organization')
                : property === 'schema:exampleOfWork'
                  ? summary.type !== 'schema:Book'
                  : property === 'schema:countryOfOrigin'
                    ? summary.type !== 'schema:Country'
                    : summary.type !== 'skos:Concept'
            )
              continue;
            matches.push({ row, summary });
          }
          return matches;
        };
        const terms = (property: string) => {
          const values = new Map<string, Term>();
          for (const { summary } of verified(property)) {
            const term = caption(summary);
            if (term) values.set(term.id, term);
          }
          return [...values.values()];
        };
        const publication = (): BookDimensions['publication'] => {
          if (
            !lifecycle?.serialization ||
            candidates.filter(({ property }) => property === 'schema:creativeWorkStatus').length > limit ||
            !verified('wdt:P7937').some(({ row }) => row.id === lifecycle.serialization?.id)
          )
            return null;
          if (!lifecycle.statusStatement) return 'serialized';
          if (!verified('schema:creativeWorkStatus').some(({ row }) => row.id === lifecycle.statusStatement?.id))
            return null;
          return lifecycle.reopened ? 'reopened' : lifecycle.status;
        };
        // Copy/work disclosure can follow identity mappings. A report grouping also
        // requires the single original Global statement on this very edition.
        const directWork = () => {
          const property = 'schema:exampleOfWork';
          if (!expectedWork || candidates.filter((row) => row.property === property).length !== 1) return null;
          const matches = verified(property);
          const link = matches[0];
          if (
            matches.length !== 1 ||
            !link ||
            link.summary.id !== expectedWork ||
            link.row.qualifiers.some((q) => q.property.id !== 'rezics:spoilerLevel')
          )
            return null;
          return caption(link.summary);
        };
        const year = publishedYear(subject);
        return {
          book: edition ? directWork() : book,
          edition: edition ? book : null,
          editionYear: edition ? year : null,
          country: edition ? [] : terms('schema:countryOfOrigin'),
          genre: terms('schema:genre'),
          tag: terms('schema:keywords'),
          author: terms('schema:author'),
          translator: edition ? terms('schema:translator') : [],
          language: languages(subject),
          originalLanguage: edition ? null : originalLanguage(subject),
          publishedYear: year,
          publication: publication(),
          pages: edition ? length(subject, 'schema:numberOfPages') : null,
          words: length(subject, 'schema:wordCount'),
          characters: length(subject, 'rezics:characterCount'),
        };
      },
      deadline,
    );
    if (!(await observation.current())) throw new ProblemError('semantic_not_ready');
    return result;
  });
}
