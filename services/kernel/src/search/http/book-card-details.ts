import { BOOK_TAG_LIMIT } from '@rezics/filter';
import { t } from 'elysia';
import { memoizedValue } from '../../memoized.ts';
import { ListFactSchema } from '../../semantic/contract/summaries.ts';

/** Optional direct keyword items have their own budget beside the four ordinary properties. */
export function BookTagsSchema() {
  return memoizedValue(BookTagsSchema, () =>
    t.Array(ListFactSchema.anyOf[0], { minItems: 1, maxItems: BOOK_TAG_LIMIT }),
  );
}

/** At most one directly disclosed, unqualified credit or format per property. */
export function EditionDetailsSchema() {
  return memoizedValue(EditionDetailsSchema, () =>
    t.Object(
      {
        'schema:translator': t.Optional(ListFactSchema.anyOf[0]),
        'schema:publisher': t.Optional(ListFactSchema.anyOf[0]),
        'wdt:P437': t.Optional(ListFactSchema.anyOf[0]),
      },
      { additionalProperties: false, minProperties: 1 },
    ),
  );
}
