import { BOOK_TAG_LIMIT } from '@rezics/filter';
import { t } from 'elysia';
import { ListFactSchema } from '../../semantic/contract/summaries.ts';

/** Optional direct keyword items have their own budget beside the four ordinary properties. */
export const BookTagsSchema = t.Array(ListFactSchema.anyOf[0], { minItems: 1, maxItems: BOOK_TAG_LIMIT });
