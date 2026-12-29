import { FilterError, parseFilter, parseSubjectFilter, walkDiscoveryFilter, type SubjectFilter } from '@rezics/filter';
import { Type as t, type Static } from 'typebox';
import type { KernelClient } from '../index.ts';
import { isSubjectFacetPage, searchCursor } from '../subject-facets.ts';
import { AgentError, closed, language, result } from './runtime.ts';
import { curie } from './subject-preview.ts';

const selection = {
  text: t.Optional(t.String({ pattern: '\\S', maxLength: 512 })),
  language: t.Optional(language),
  typeId: t.Optional(curie),
  filter: t.Optional(
    t.Object(
      {},
      {
        additionalProperties: true,
        minProperties: 1,
        maxProperties: 1,
        description:
          'Native Subject condition in place of typeId. Combine type, statement or saved with and/or/not. A collection must be required by every match. ' +
          'Example {"and":[{"type":{"in":["rezics:CreativeAsset"]}},{"statement":{"property":"schema:keywords","in":["<tag UUID>"]}}]}. ' +
          'Use in or range, with optional qualifiers on that statement. Use inverse:true for links from selected IDs.',
      },
    ),
  ),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 20 })),
  cursor: t.Optional(searchCursor),
};

export const facetInput = t.Object({ ...selection, propertyId: t.Union([t.Literal('type'), curie]) }, closed);

export const searchInput = t.Object(
  {
    ...selection,
    properties: t.Optional(
      t.Array(curie, {
        minItems: 1,
        maxItems: 4,
        uniqueItems: true,
        description:
          'Preview up to four fields marked cardFact by subject_describe. Use subject_inspect for other fields.',
      }),
    ),
    spoilerThreshold: t.Optional(t.Integer({ minimum: 0, maximum: 2 })),
    sort: t.Optional(
      t.Union([
        t.Literal('relevance'),
        t.Literal('name'),
        t.Literal('id'),
        t.Literal('collections'),
        t.Literal('rating'),
      ]),
    ),
  },
  closed,
);

type Search = Static<typeof searchInput>;

function invalid(message: string) {
  return new AgentError(message, { code: 'invalid_arguments', next: 'inspect_schema' });
}

function condition({ filter, typeId }: Search, requireLibrary?: () => void) {
  if (typeId && filter) throw invalid('Use typeId alone or put the Type inside filter.');
  if (!filter && !typeId) return;
  try {
    // Use the same closed, bounded grammar as Kernel. Never drop a rejected predicate and retry as text.
    const parsed = parseSubjectFilter(filter ?? { type: { in: [typeId] } });
    if (
      parsed.kind !== 'collection' &&
      Array.from(walkDiscoveryFilter(parsed.filter)).some((node) => 'owner' in node)
    ) {
      if (!requireLibrary) throw invalid('Private owner conditions are unavailable for this read.');
      requireLibrary();
    }
    return parsed;
  } catch (error) {
    if (error instanceof FilterError)
      throw invalid(
        'Invalid Subject filter (' + error.errors[0]!.code + '). Check the native condition and its limits.',
      );
    throw error;
  }
}

// Facets carry one required scope separately. An OR or negated Realm has no equivalent scoped request.
function facetCondition(parsed?: SubjectFilter) {
  if (!parsed) return {};
  if (parsed.kind === 'catalogue') return { filter: parsed.filter };
  if (parsed.kind === 'collection') {
    const { collectionId, residual } = parsed;
    return {
      scope: { kind: parsed.kind, id: collectionId } as const,
      ...(residual && { filter: residual, conditions: residual }),
    };
  }
  const clauses = 'and' in parsed.filter ? parsed.filter.and : [parsed.filter];
  const realms = clauses.filter((node) => 'realm' in node);
  const rest = clauses.filter((node) => !('realm' in node));
  if (realms.length !== 1) throw invalid('Use one required Realm at the top level for facet discovery.');
  const scope = { kind: parsed.kind, id: realms[0]!.realm.id } as const;
  if (!rest.length) return { scope };
  try {
    const filter = parseFilter(rest.length === 1 ? rest[0] : { and: rest });
    return { scope, filter, conditions: filter };
  } catch (error) {
    if (error instanceof FilterError) throw invalid('This Realm condition cannot be expressed as a facet request.');
    throw error;
  }
}

export async function facets(client: KernelClient, input: Static<typeof facetInput>) {
  const { propertyId, text, language = 'en', limit = 10, cursor } = input;
  const requested = [{ property: propertyId, size: limit, ...(cursor && { cursor }) }];
  const response = await client.subjects.$facets.post({
    ...facetCondition(condition(input)),
    ...(text && { text }),
    languages: [language],
    facets: requested,
  });
  const page = result(response);
  if (response.status !== 200 || !isSubjectFacetPage(requested, page))
    throw new AgentError('Invalid facet page. Restart the same query from the first page.', {
      code: 'invalid_facet_response',
      next: 'restart_selection',
    });
  const { values, next } = page.facets[0]!;
  return { propertyId, values, asOf: page.as_of, nextCursor: next };
}

export async function search(client: KernelClient, input: Search, requireLibrary?: () => void) {
  const { text, language, cursor, properties, sort, spoilerThreshold, limit = 10 } = input;
  const filter = condition(input, requireLibrary)?.filter;
  if (!text && !filter) throw invalid('Supply text, typeId or filter.');
  const response = await client.subjects.$search.post({
    ...(text && { text }),
    descriptions: true,
    emptyRecovery: false,
    limit,
    languages: [language ?? 'en'],
    ...(filter && { filter }),
    ...(properties && { properties }),
    ...(sort && { sort }),
    ...(spoilerThreshold !== undefined && { spoilerThreshold }),
    ...(cursor && { cursor }),
  });
  const page = searchResult(response);
  if (!('subjects' in page)) throw new AgentError('Subject search unavailable. Retry the same query.');
  return {
    items: page.subjects.map(({ id, type, labels, descriptions, facts }) => ({
      id,
      type,
      labels,
      descriptions,
      facts,
    })),
    asOf: page.as_of,
    freshness: page.freshness,
    nextCursor: page.next,
  };
}

// Expose only the known card slot index. Native error pointers may contain untrusted field names.
function searchResult<T>(response: { status: number; data: T | null }) {
  try {
    return result(response);
  } catch (error) {
    if (!(error instanceof AgentError) || error.cause?.kind !== 'problem') throw error;
    const { problem } = error.cause;
    if (problem.code !== 'unsupported_query') throw error;
    const index = /^\/properties\/([0-3])$/.exec(problem.errors?.[0]?.pointer ?? '')?.[1];
    if (!index) throw error;
    throw new AgentError(
      'Unsupported card property at properties[' +
        index +
        ']. Request cardFact fields from subject_describe or read the field through subject_inspect.',
      { ...error.toJSON(), next: 'inspect_schema' },
      { cause: error.cause },
    );
  }
}
