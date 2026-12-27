import * as v from 'valibot';
import { hostedBindLanguage, hostedId, hostedKey, hostedOwnerViewer, type HostedOwnerViewer } from './hosted-contract';
import { manuscriptInput } from './manuscript-contract';

const recipient = v.nullable(
  v.variant('kind', [
    v.strictObject({ kind: v.literal('account'), id: hostedId }),
    v.strictObject({ kind: v.literal('organization'), id: hostedId, role: v.picklist(['owner', 'member']) }),
  ]),
);
export const handoffTag = v.pipe(v.string(), v.regex(/^"[\x21\x23-\x7e]{1,2048}"$/));
const book = { catalogueId: hostedId };
const title = manuscriptInput.entries.title;
export const titleRead = v.strictObject({ ...book, title });
export const titleEditorRead = v.strictObject({ ...book, title: v.union([title, v.literal('')]), recipient });
export const editReceipt = v.strictObject({ ...book, revisionId: hostedId });
export const assignmentReceipt = v.strictObject(book);

const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const page = v.union([v.strictObject({ cursor }), v.strictObject({ focus: hostedId })]);
const occurrence = v.strictObject({
  occurrenceId: hostedId,
  ordinal: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
  title: hostedBindLanguage.entries.title,
  canSwapNext: v.boolean(),
});
const order = {
  ...book,
  revisionId: hostedId,
  items: v.pipe(
    v.array(occurrence),
    v.maxLength(20),
    v.check((items) => new Set(items.map((row) => row.occurrenceId)).size === items.length),
    // Gaps are allowed. A swap always names consecutive positions on this very page.
    v.check((items) =>
      items.every((row, index) => {
        if (!row.canSwapNext && !items[index - 1]?.canSwapNext) return false;
        const next = items[index + 1];
        return next
          ? row.canSwapNext
            ? next.ordinal === row.ordinal + 1
            : next.ordinal > row.ordinal
          : !row.canSwapNext;
      }),
    ),
  ),
  nextCursor: v.nullable(cursor),
};
export const orderRead = v.strictObject(order);
export const orderEditorRead = v.strictObject({ ...order, recipient });

const scope = v.picklist(['title', 'order']);
const selection = { ...book, expectedViewer: hostedOwnerViewer, etag: handoffTag };
const write = { ...selection, key: hostedKey };
export const handoffRequest = v.pipe(
  v.variant('op', [
    v.strictObject({
      op: v.literal('open'),
      ...book,
      accountId: hostedId,
      manage: v.boolean(),
      scope,
      page: v.exactOptional(page),
    }),
    v.strictObject({
      op: v.literal('lookup'),
      ...selection,
      scope,
      query: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
    }),
    v.strictObject({ op: v.literal('assign'), ...write, scope, recipient }),
    v.strictObject({ op: v.literal('rename'), ...write, title }),
    v.strictObject({ op: v.literal('swap'), ...write, firstOccurrenceId: hostedId, secondOccurrenceId: hostedId }),
  ]),
  v.check((data) => data.op !== 'open' || !data.page || data.scope === 'order'),
  v.check((data) => data.op !== 'swap' || data.firstOccurrenceId !== data.secondOccurrenceId),
);

export type HandoffScope = v.InferOutput<typeof scope>;
export type OrderPage = v.InferOutput<typeof page>;
export type OrderRow = v.InferOutput<typeof occurrence>;
export type HandoffRecipient = v.InferOutput<typeof recipient>;
export type HandoffCandidate = {
  id: string;
  kind: 'actor' | 'organization';
  displayName: string | null;
  handle: string | null;
};
export type HandoffRead = {
  state: 'ready';
  viewer: HostedOwnerViewer;
  etag: string;
  recipient: HandoffRecipient;
  identity?: HandoffCandidate;
} & (
  | { scope: 'title'; title: string }
  | { scope: 'order'; revisionId: string; items: OrderRow[]; nextCursor: string | null }
);
export type HandoffRequest = v.InferOutput<typeof handoffRequest>;
export type HandoffCommand = Extract<HandoffRequest, { op: 'assign' | 'rename' | 'swap' }>;
export type HandoffReply =
  | HandoffRead
  | { state: 'found'; candidate: HandoffCandidate }
  | { state: 'saved'; revisionId?: string }
  | { state: 'denied' | 'missing' | 'stale' | 'unavailable' | 'uncertain' };
export type HandoffTransport = {
  send(data: HandoffRequest, signal: AbortSignal, csrfToken: string): Promise<HandoffReply>;
};
