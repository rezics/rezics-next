// SPDX-License-Identifier: Apache-2.0
import * as Type from './schema-builders.ts';
import type { CompositionNode } from './registry.ts';
import { localizedText, plainText } from './strings.ts';

const orders = [
  'new',
  'newSerials',
  'recentlyCompleted',
  'topRatedCompleted',
  'updated',
  'latestChapters',
  'recentReviews',
] as const;

export type BookFeedRead = {
  kind: 'bookFeed';
  source: string;
  order: (typeof orders)[number];
  limit: number;
};

export type BookFeedProps = Omit<BookFeedRead, 'kind'> & { id: string; title: string | Record<string, string> };

/** A preview references a configured list. It cannot supply an independent query or a scope. */
export const bookFeedComponent = {
  type: 'BookFeed',
  props: Type.Object(
    {
      title: localizedText({ maxLength: 120 }),
      source: plainText({ maxLength: 64 }),
      order: Type.Union(orders.map((order) => Type.Literal(order))),
      limit: Type.Integer({ minimum: 1, maximum: 12 }),
    },
    { additionalProperties: false },
  ),
  read: (props: CompositionNode['props']): BookFeedRead => ({
    kind: 'bookFeed',
    source: props.source as string,
    order: props.order as BookFeedRead['order'],
    limit: props.limit as number,
  }),
};
