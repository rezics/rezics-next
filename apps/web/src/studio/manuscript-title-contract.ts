import * as v from 'valibot';
import { hostedId, hostedKey, hostedOwnerViewer, type HostedOwnerViewer } from './hosted-contract';
import { manuscriptInput } from './manuscript-contract';

const recipient = v.nullable(
  v.variant('kind', [
    v.strictObject({ kind: v.literal('account'), id: hostedId }),
    v.strictObject({ kind: v.literal('organization'), id: hostedId, role: v.picklist(['owner', 'member']) }),
  ]),
);
export const titleTag = v.pipe(v.string(), v.regex(/^"[\x21\x23-\x7e]{1,2048}"$/));
const book = { catalogueId: hostedId };
const title = manuscriptInput.entries.title;
export const titleRead = v.strictObject({ ...book, title });
export const titleEditorRead = v.strictObject({ ...book, title: v.union([title, v.literal('')]), recipient });
export const titleReceipt = v.strictObject({ ...book, revisionId: hostedId });
export const titleEditorReceipt = v.strictObject(book);

const selection = { ...book, expectedViewer: hostedOwnerViewer, etag: titleTag };
const write = { ...selection, key: hostedKey };
export const titleRequest = v.variant('op', [
  v.strictObject({ op: v.literal('open'), ...book, accountId: hostedId, manage: v.boolean() }),
  v.strictObject({
    op: v.literal('lookup'),
    ...selection,
    query: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  }),
  v.strictObject({ op: v.literal('assign'), ...write, recipient }),
  v.strictObject({ op: v.literal('rename'), ...write, title }),
]);

export type TitleRecipient = v.InferOutput<typeof recipient>;
export type TitleCandidate = {
  id: string;
  kind: 'actor' | 'organization';
  displayName: string | null;
  handle: string | null;
};
export type TitleRead = {
  state: 'ready';
  viewer: HostedOwnerViewer;
  etag: string;
  title: string;
  recipient: TitleRecipient;
  identity?: TitleCandidate;
};
export type TitleRequest = v.InferOutput<typeof titleRequest>;
export type TitleCommand = Extract<TitleRequest, { op: 'assign' | 'rename' }>;
export type TitleReply =
  | TitleRead
  | { state: 'found'; candidate: TitleCandidate }
  | { state: 'denied' | 'missing' | 'stale' | 'unavailable' | 'uncertain' | 'saved' };
export type TitleTransport = {
  send(data: TitleRequest, signal: AbortSignal, csrfToken: string): Promise<TitleReply>;
};
