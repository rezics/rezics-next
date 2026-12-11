// SPDX-License-Identifier: Apache-2.0
import Type from 'typebox';
import { typeListFilter } from './filter.ts';
import {
  type CompositionDocument,
  type CompositionNode,
  type CompositionViolation,
  platformRegistry,
} from './registry.ts';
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

// Visit declared slots only, once structural validation has bounded the document.
function feedBindings(document: CompositionDocument) {
  const lists = new Map<string, CompositionNode>();
  const feeds: { source: string; pointer: string }[] = [];
  const slots = new Map(platformRegistry.components.map((component) => [component.type, component.slots]));
  function visit(nodes: CompositionNode[], path: string, inTabs: boolean) {
    nodes.forEach(({ type, props }, index) => {
      const pointer = `${path}/${index}/props`;
      if (type === 'BookFeed') feeds.push({ source: props.source as string, pointer: pointer + '/source' });
      if (
        type === 'TypeList' &&
        !inTabs &&
        Array.isArray(props.types) &&
        props.types.length === 1 &&
        props.types[0] === 'schema:Book' &&
        props.geo === undefined
      ) {
        lists.set(props.id, { type, props });
      }
      for (const key of slots.get(type) ?? []) {
        visit(props[key] as CompositionNode[], `${pointer}/${key}`, inTabs || type === 'BookTabs');
      }
    });
  }
  visit(document.content, '/content', false);
  return { lists, feeds };
}

export function validateBookFeedSources(document: CompositionDocument): CompositionViolation[] {
  const { lists, feeds } = feedBindings(document);
  return feeds.filter(({ source }) => !lists.has(source)).map(({ pointer }) => ({ pointer, code: 'invalid' }));
}

/** Resolve against the selected document so the feed inherits the reader's refinements too. */
export function bookFeedFilter(document: CompositionDocument, read: BookFeedRead) {
  const list = feedBindings(document).lists.get(read.source);
  if (!list) throw new TypeError('Invalid BookFeed source');
  return typeListFilter(['schema:Book'], list.props.filter);
}
