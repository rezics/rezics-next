import { IsDateTime } from 'typebox/format';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';
import type { SubjectFacetPage, SubjectFacetRequest } from './index.ts';

export const searchCursor = t.String({ minLength: 1, maxLength: 4864 });
const closed = { additionalProperties: false };
const option = t.Object({ value: t.String(), labels: t.Record(t.String(), t.String()) }, closed);
const facet = t.Object(
  { property: t.String(), values: t.Array(option, { maxItems: 20 }), next: t.Union([searchCursor, t.Null()]) },
  closed,
);
const page = t.Object({ facets: t.Array(facet, { minItems: 1, maxItems: 8 }), as_of: t.String() }, closed);

/** Only a count-free, ordered native page may establish choices or exhaustion for this query. */
export function isSubjectFacetPage(asked: SubjectFacetRequest['facets'], data: unknown): data is SubjectFacetPage {
  if (!Value.Check(page, data) || !IsDateTime(data.as_of) || data.facets.length !== asked.length) return false;
  for (const [index, { property, values, next }] of data.facets.entries()) {
    const request = asked[index]!;
    const size = request.size ?? 10;
    if (
      property !== request.property ||
      values.length > size ||
      new Set(values.map((entry) => entry.value)).size !== values.length ||
      (next !== null && (next === request.cursor || values.length !== size)) ||
      (request.cursor && !values.length)
    )
      return false;
  }
  return true;
}
