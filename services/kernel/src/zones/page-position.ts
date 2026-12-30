import { memoizedValue } from '../memoized.ts';
import { Type, type Static } from 'typebox';
import { LIST_CURSOR_BOUNDS } from '../tokens/list-cursor.ts';

const nullableText = Type.Union([Type.String(), Type.Null()]);
const nameKey = Type.Tuple([nullableText, Type.String()]);
const key = Type.Union([
  Type.Tuple([Type.String()]),
  nameKey,
  Type.Tuple([Type.Number(), nullableText, Type.String()]),
]);
const candidate = Type.Object({ id: Type.String(), key, source: Type.Number() });
const pending = Type.Object({
  subject: Type.String(),
  source: Type.Number(),
  collection: Type.Optional(
    Type.Object({
      subjectId: Type.String(),
      basisDigest: Type.String(),
      aliasAfter: nullableText,
      sourceAfter: Type.Union([
        Type.TemplateLiteral([
          Type.Literal('1:'),
          Type.Union(([0, 1, 2, 3, 4, 5] as const).map((value) => Type.Literal(value))),
          Type.Literal(':'),
          Type.String(),
          Type.Literal(':'),
          Type.String(),
        ]),
        Type.Null(),
      ]),
    }),
  ),
  scope: Type.Optional(
    Type.Object({
      subject: Type.String(),
      basis: Type.String(),
      leafOrdinal: Type.Number(),
      phase: Type.Union([Type.Literal('compact'), Type.Literal('selection'), Type.Literal('witness')]),
      valueOrdinal: Type.Number(),
      after: nullableText,
    }),
  ),
  conjunct: Type.Optional(Type.Union([Type.Literal('source'), Type.Literal('zone')])),
  zoneSource: Type.Optional(Type.Number()),
});
// Only the private seek position and exact Content locators can cross preparation requests.
const reviewId = Type.String({ minLength: 36, maxLength: 36 });
function reviewWindow() {
  return memoizedValue(reviewWindow, () =>
    Type.Object({
      position: Type.String({ minLength: 1, maxLength: LIST_CURSOR_BOUNDS.default.maxTokenLength }),
      retained: Type.Array(
        Type.Object({ threadId: reviewId, workId: reviewId, publishedAt: Type.String({ minLength: 1, maxLength: 64 }) }),
        { maxItems: 12 },
      ),
    }),
  );
}
export type ZoneReviewWindow = Static<ReturnType<typeof reviewWindow>>;
export function ZonePagePositionSchema() {
  return memoizedValue(ZonePagePositionSchema, () => {
    const position = Type.Object({
      basis: Type.String(),
      // The classification owner validates its bounded witness locators against its current basis on every use.
      book: Type.Optional(Type.Unknown()),
      reviews: Type.Optional(reviewWindow()),
      after: Type.Union([key, Type.Null()]),
      editionAfter: Type.Optional(nameKey),
      rows: Type.Array(candidate),
      pending: Type.Optional(pending),
      discovery: Type.Optional(
        Type.Object({
          next: Type.Number(),
          rows: Type.Array(candidate),
          covered: Type.Union([key, Type.Null()]),
          exhausted: Type.Boolean(),
        }),
      ),
      exhausted: Type.Boolean(),
    });
    const locator = Type.Object({ generation: Type.String(), revision: Type.String() });
    return Type.Object({
      reads: Type.Record(Type.String(), position),
      predecessor: Type.Optional(locator),
      anchor: Type.Optional(locator),
      replay: Type.Optional(
        Type.Object({
          locator,
          key: Type.String(),
          position: Type.Object({
            basis: Type.String(),
            editionAfter: Type.Optional(nameKey),
            rows: Type.Array(Type.Object({ id: Type.String(), source: Type.Number() }), { maxItems: 100 }),
            exhausted: Type.Boolean(),
          }),
          next: nullableText,
        }),
      ),
    });
  });
}
