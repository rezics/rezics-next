import * as v from 'valibot';
import type { PrivateReaderOrigin } from '../../moderation/private-reader-origin';
import { locales } from '../../paraglide/runtime.js';

export const conversationCursor = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(4096),
  v.check((cursor) => !!cursor.trim() && !/\p{Cc}/u.test(cursor)),
);
export const conversationKind = v.picklist(['discussion', 'review']);
export const conversationOrder = v.picklist(['newest', 'oldest']);
export const conversationInput = v.strictObject({
  locale: v.picklist(locales),
  kind: conversationKind,
  order: conversationOrder,
  cursor: v.nullable(conversationCursor),
});

export type Selection = v.InferOutput<typeof conversationInput>;
export type ConversationKind = Selection['kind'];
export type Activity =
  | {
      state: 'current';
      cohort: 'public';
      count: { kind: 'exact' | 'lower-bound'; value: number };
      lastActivityAt: string | null;
    }
  | { state: 'withheld' };
export type Conversation = { id: string; title: string | null; publishedAt?: string; activity: Activity };
export type Observation = {
  kind: 'ready';
  selection: Selection;
  observedAt: string;
  items: Conversation[];
  next: string | null;
};
export type Failure = { kind: 'denied' | 'closed' | 'unavailable' | 'expired' };
export type Result = Observation | Failure;
export type ConversationRead = { readerOrigin: PrivateReaderOrigin | null; result: Result };
