import { t } from 'elysia';
import { memoizedValue } from '../../memoized.ts';
import { LIST_CURSOR_BOUNDS } from '../../tokens/list-cursor.ts';
import { LANGUAGE } from '../hits.ts';
import { ABOUT_SEARCH_LIMIT, ABOUT_SEARCH_TEXT_LIMIT } from '../about-search.ts';

const closed = { additionalProperties: false } as const;
export function aboutSearchSchemas() {
  return memoizedValue(aboutSearchSchemas, () => {
    const cursor = t.String({ minLength: 1, maxLength: LIST_CURSOR_BOUNDS.search.maxTokenLength });
    const language = t.String({ minLength: 2, maxLength: 35, pattern: LANGUAGE.source });
    const id = t.String({ format: 'uuid' });
    const hit = t.Object(
      {
        subjectId: id,
        type: t.String(),
        title: t.String(),
        excerpt: t.String(),
        language,
        postId: t.Optional(id),
        revisionId: t.Optional(id),
        matchedBy: t.Union([
          t.Literal('about'),
          t.Literal('name'),
          t.Literal('alternativeFilter'),
          t.Literal('filter'),
        ]),
      },
      closed,
    );
    return {
      body: t.Object(
        {
          text: t.Optional(t.String({ maxLength: ABOUT_SEARCH_TEXT_LIMIT })),
          includeNames: t.Optional(t.Boolean()),
          filter: t.Optional(t.Any()),
          alternativeFilter: t.Optional(t.Any()),
          language: t.Optional(language),
          limit: t.Optional(t.Integer({ minimum: 1, maximum: ABOUT_SEARCH_LIMIT })),
          cursor: t.Optional(cursor),
        },
        closed,
      ),
      page: t.Object(
        {
          hits: t.Array(hit, { maxItems: ABOUT_SEARCH_LIMIT }),
          nextCursor: t.Union([cursor, t.Null()]),
        },
        closed,
      ),
    };
  });
}
