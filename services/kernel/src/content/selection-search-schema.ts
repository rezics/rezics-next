import { t } from 'elysia';
import type { Static } from 'typebox';
import { LIST_CURSOR_BOUNDS } from '../tokens/list-cursor.ts';
import { PublicDiscussionClassificationsQuery } from './classification-schemas.ts';

const closed = { additionalProperties: false } as const;
const cursor = t.String({ minLength: 1, maxLength: LIST_CURSOR_BOUNDS.search.maxTokenLength });
const id = t.String({ format: 'uuid' });
export const selectionSearchFields = {
  phrase: t.String({ minLength: 1, maxLength: 256 }),
  includeOpenings: t.Optional(t.Boolean()),
  cursor: t.Optional(cursor),
};

const { cursor: directoryCursor, fieldsOnly, ...selection } = PublicDiscussionClassificationsQuery.properties;
export const ManagedDiscussionSearch = t.Object(
  { ...selectionSearchFields, selection: t.Object(selection, closed) },
  closed,
);

const match = {
  threadId: id,
  excerpt: t.String({ minLength: 1, maxLength: 640 }),
};

export const SelectionSearchResponse = t.Object(
  {
    matches: t.Array(
      t.Union([
        t.Object({ ...match, kind: t.Literal('title'), title: t.String({ minLength: 1, maxLength: 1024 }) }, closed),
        t.Object(
          {
            ...match,
            kind: t.Union([t.Literal('opening'), t.Literal('reply')]),
            title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
            postId: id,
            revisionId: id,
          },
          closed,
        ),
      ]),
      { maxItems: 12 },
    ),
    coverage: t.Union([t.Literal('current'), t.Literal('incomplete')]),
    nextCursor: t.Union([cursor, t.Null()]),
  },
  closed,
);

export type SelectionSearchPage = Static<typeof SelectionSearchResponse>;
export type ManagedSearchInput = Static<typeof ManagedDiscussionSearch>;
