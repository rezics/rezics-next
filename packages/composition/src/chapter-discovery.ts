// SPDX-License-Identifier: Apache-2.0
import * as T from 'typebox/type';
import type { Static } from 'typebox';

const closed = { additionalProperties: false };
const id = T.String({ format: 'uuid' });
const ids = T.Array(id, { minItems: 1, maxItems: 12, uniqueItems: true });
const language = T.String({ minLength: 1, maxLength: 64, pattern: '^[A-Za-z]{1,8}(-[A-Za-z0-9]{1,8})*$' });
const text = T.String({ minLength: 1, maxLength: 128 });
const cursor = T.String({ minLength: 1, maxLength: 8192 });
const next = T.Union([cursor, T.Null()]);
const size = T.Integer({ minimum: 1, maximum: 20 });
const scope = T.Union([
  T.Object({ kind: T.Literal('catalogue') }, closed),
  T.Object({ kind: T.Literal('volumes') }, closed),
  T.Object({ kind: T.Literal('hosted'), catalogueId: id, revisionId: id, sourceRevisionId: id }, closed),
]);
const property = T.Union([
  T.Literal('rezics:chapterKind'),
  T.Literal('schema:character'),
  T.Literal('schema:keywords'),
]);
const keyword = T.Object({ statement: T.Object({ property: T.Literal('schema:keywords'), in: ids }, closed) }, closed);
const keywords = T.Array(keyword, { minItems: 1, maxItems: 8 });
const through = T.Object(
  {
    subject: id,
    statement: id,
    position: T.String({ minLength: 1, maxLength: 1500, pattern: '^[+-]?[0-9]+([.][0-9]+)?$' }),
  },
  closed,
);
const body = {
  occurrenceId: id,
  targetRevisionId: id,
  targetSha256: T.String({ pattern: '^[0-9a-f]{64}$' }),
  language: T.Optional(language),
};
const exactReading = T.Union([
  T.Object({ ...body, targetPostId: id }, closed),
  T.Object({ ...body, targetDocumentId: id }, closed),
]);
const selection = {
  context: id,
  scope,
  languages: T.Array(language, { minItems: 1, maxItems: 8 }),
  spoilerThreshold: T.Union([T.Literal(0), T.Literal(1), T.Literal(2)]),
  placementKinds: T.Optional(ids),
  characters: T.Optional(T.Object({ match: T.Union([T.Literal('any'), T.Literal('all')]), ids }, closed)),
  filter: T.Optional(T.Union([keyword, T.Object({ and: keywords }, closed), T.Object({ or: keywords }, closed)])),
  text: T.Optional(text),
};
export const ChapterQuerySchema = T.Object(
  {
    ...selection,
    limit: T.Optional(size),
    cursor: T.Optional(cursor),
    through: T.Optional(through),
    exactReading: T.Optional(exactReading),
  },
  closed,
);
export const ChapterFacetQuerySchema = T.Object(
  {
    ...selection,
    facets: T.Array(
      T.Object(
        {
          property,
          size: T.Optional(size),
          cursor: T.Optional(cursor),
          text: T.Optional(text),
        },
        closed,
      ),
      { minItems: 1, maxItems: 3 },
    ),
  },
  closed,
);
const label = T.Object({ value: T.String(), language: T.String() }, closed);
const value = T.Object({ id, label }, closed);
const placement = T.Object({ holder: id, statement: id, position: T.Optional(T.String()) }, closed);
const volume = T.Object({ id, label, statement: id, position: T.Optional(T.String()) }, closed);
const appearance = T.Object({ character: id, holder: id, statement: id, cited: T.Boolean() }, closed);
const row = T.Object(
  {
    placement,
    chapter: value,
    volume: T.Optional(volume),
    hostedHref: T.Optional(T.String()),
    matched: T.Object(
      {
        placementKind: T.Optional(id),
        characters: T.Array(id),
        tags: T.Array(id),
        appearances: T.Optional(T.Array(appearance, { maxItems: 12 })),
      },
      closed,
    ),
  },
  closed,
);
export const ChapterSearchPageSchema = T.Object(
  {
    items: T.Array(row, { maxItems: 20 }),
    labels: T.Array(value),
    next,
    basis: T.Literal('recordedFacts'),
  },
  closed,
);
export const ChapterFacetPageSchema = T.Object(
  {
    facets: T.Array(T.Object({ property, items: T.Array(value, { maxItems: 20 }), next }, closed), { maxItems: 3 }),
  },
  closed,
);
export const ChapterPreparingSchema = T.Object({ preparing: T.Literal(true), next: cursor }, closed);

export type ChapterQuery = Static<typeof ChapterQuerySchema>;
export type ChapterFacetQuery = Static<typeof ChapterFacetQuerySchema>;
export type ChapterSearchPage = Static<typeof ChapterSearchPageSchema>;
export type ChapterFacetPage = Static<typeof ChapterFacetPageSchema>;
export type ChapterPreparing = Static<typeof ChapterPreparingSchema>;
export type ExactChapterReading = Static<typeof exactReading>;

/** The hosted scope pins the catalogue and publication. The UI locale and
 * the reader's preferred languages have no bearing on the selected body. */
export function sameChapterReading(a: ExactChapterReading, b: ExactChapterReading) {
  return (
    a.occurrenceId === b.occurrenceId &&
    a.targetRevisionId === b.targetRevisionId &&
    a.targetSha256 === b.targetSha256 &&
    a.language === b.language &&
    ('targetPostId' in a
      ? 'targetPostId' in b && a.targetPostId === b.targetPostId
      : 'targetDocumentId' in b && a.targetDocumentId === b.targetDocumentId)
  );
}

/** Pass no placement only for a standalone Chapter. An implicit match needs
 * unique membership in the reading's scope. A malformed qualifier never
 * falls through to that rule. */
export function chapterPlacementMatch(
  qualifiers: readonly {
    property: { id: string; data_type: string };
    value: { type: string; content?: unknown };
  }[],
  placement: { statement: string; unique: boolean } | undefined,
) {
  const selected = qualifiers.filter(({ property }) => property.id === 'rezics:chapterPlacement');
  if (!selected.length) return !placement || placement.unique ? 'implicit' : undefined;
  const [part] = selected;
  if (
    placement &&
    selected.length === 1 &&
    part?.property.data_type === 'string' &&
    part.value.type === 'value' &&
    part.value.content === placement.statement
  )
    return 'explicit';
}
