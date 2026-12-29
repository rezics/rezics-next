import { FilterError, parseSubjectFilter, walkDiscoveryFilter } from '@rezics/filter';
import { Type as t, type Static } from 'typebox';
import type { KernelClient } from '../index.ts';
import { AgentError, closed, language, result } from './runtime.ts';
import { curie } from './subject-preview.ts';

export const searchInput = t.Object(
  {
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
            'Native Subject condition in place of typeId. Combine type, statement, saved or collection conditions with and/or/not. ' +
            'Example {"and":[{"type":{"in":["rezics:CreativeAsset"]}},{"statement":{"property":"schema:keywords","in":["<tag UUID>"]}}]}. ' +
            'Use in or range, with optional qualifiers on that statement. Use inverse:true for links from selected IDs.',
        },
      ),
    ),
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
    limit: t.Optional(t.Integer({ minimum: 1, maximum: 20 })),
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 4864 })),
  },
  closed,
);

type Search = Static<typeof searchInput>;

function invalid(message: string) {
  return new AgentError(message, { code: 'invalid_arguments', next: 'inspect_schema' });
}

function condition({ filter, typeId, text }: Search, requireLibrary?: () => void) {
  if (typeId && filter) throw invalid('Use typeId alone or put the Type inside filter.');
  if (!filter && !typeId) {
    if (!text) throw invalid('Supply text, typeId or filter.');
    return;
  }
  try {
    // Use the same closed, bounded grammar as Kernel. Never drop a rejected predicate and retry as text.
    const parsed = parseSubjectFilter(filter ?? { type: { in: [typeId] } });
    if (
      parsed.kind !== 'collection' &&
      Array.from(walkDiscoveryFilter(parsed.filter)).some((node) => 'owner' in node)
    ) {
      if (!requireLibrary) throw invalid('Owner conditions require the Library topic.');
      requireLibrary();
    }
    return parsed.filter;
  } catch (error) {
    if (error instanceof FilterError)
      throw invalid(
        'Invalid Subject filter (' + error.errors[0]!.code + '). Check the native condition and its limits.',
      );
    throw error;
  }
}

export async function search(client: KernelClient, input: Search, requireLibrary?: () => void) {
  const { text, language, cursor, properties, sort, spoilerThreshold, limit = 10 } = input;
  const filter = condition(input, requireLibrary);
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
