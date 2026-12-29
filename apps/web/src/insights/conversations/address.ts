import { notFound } from '@tanstack/react-router';
import * as v from 'valibot';
import { conversationCursor, conversationKind, conversationOrder, type Selection } from './contract';

export function conversationSearch({
  kind,
  cursor,
  order,
}: Record<string, unknown>): { kind?: Selection['kind']; order?: Selection['order']; cursor?: string } {
  if (kind !== undefined && !v.is(conversationKind, kind)) throw notFound();
  if (order !== undefined && !v.is(conversationOrder, order)) throw notFound();
  if (cursor !== undefined && !v.is(conversationCursor, cursor)) throw notFound();
  return { ...(order ? { order } : {}), ...(kind ? { kind } : {}), ...(cursor ? { cursor } : {}) };
}
