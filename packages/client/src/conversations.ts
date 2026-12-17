import type {
  Conversation,
  ConversationDraft,
  ConversationReceipt,
  ConversationSelection,
  ConversationSummary,
  PublishedConversation,
} from '@rezics/document/conversation';
import type { ClientKernel } from './kernel/http/kernel.ts';

type Routes = ClientKernel['~Routes']['v1'];
type Read = Routes['accounts'][':accountId']['knowledge']['notebooks'][':notebookId']['get'];
type Command = Routes['knowledge']['documents'][':id']['revisions']['$revise']['post'];
type Method<Params, Result, Body = unknown, Query = unknown, Base extends Read | Command = Read> = Omit<
  Base,
  'body' | 'query' | 'params' | 'response'
> & {
  body: Body;
  query: Query;
  params: Params;
  response: Omit<Base['response'], 200> & { 200: Result };
};

type Account = { accountId: string };
type Id = { id: string };
type Draft = Account & Id;
type Save = { conversation: Conversation };
type Page = { items: ConversationSummary[]; nextCursor: string | null };
type Cursor = { cursor?: string };
type PreviewInput = { expectedRevisionId: string; selection: ConversationSelection };
type Preview = { conversation: Conversation; previewSha256: string };
type Publish = PreviewInput & {
  previewSha256: string;
  expectedPublicationId: string | null;
  permissionConfirmed: true;
};

type Authoring = {
  get: Method<Account, Page, unknown, Cursor>;
  post: Method<Account, ConversationDraft, Save, unknown, Command>;
  ':id': {
    get: Method<Draft, ConversationDraft>;
    put: Method<Draft, ConversationDraft, Save & { expectedRevisionId: string }, unknown, Command>;
    preview: { post: Method<Draft, Preview, PreviewInput> };
    publish: { post: Method<Draft, ConversationReceipt, Publish, unknown, Command> };
    withdraw: { post: Method<Draft, ConversationReceipt, { expectedPublicationId: string }, unknown, Command> };
    discard: { post: Method<Draft, ConversationReceipt, { expectedRevisionId: string }, unknown, Command> };
  };
};

type SubjectQuery = Cursor & { role?: 'generatedBy' | 'about' | 'participant' | 'application' };

// Content validates DocumentSnapshot beyond its wire schema. Refine just these endpoints
// so every caller receives the same portable body and participant kinds as parseConversation.
export type ConversationAccounts<Mounted extends { ':accountId': unknown }> = Omit<Mounted, ':accountId'> & {
  ':accountId': Omit<Mounted[':accountId'], 'conversations'> & { conversations: Authoring };
};
export type ConversationSubjects<Mounted> = Mounted extends { ':id': { conversations: unknown } }
  ? Mounted
  : Mounted & { ':id': { conversations: { get: Method<Id, Page, unknown, SubjectQuery> } } };
export type ConversationRoutes = {
  ':id': { get: Method<Id, PublishedConversation, unknown, { revisionId?: string }> };
};
