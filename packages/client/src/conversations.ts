import type { Conversation } from '@rezics/document/conversation';
import type { ClientKernel } from './kernel/http/kernel.ts';

// Keep every method, status and optional parameter from the mounted route. The generic JSON
// document body has passed parseConversation in Content before a successful response.
type Transcript<T> = T extends { conversation: unknown } ? Omit<T, 'conversation'> & { conversation: Conversation } : T;
type Refine<T> = T extends { body: infer Body; response: infer Result extends { 200: unknown } }
  ? Omit<T, 'body' | 'response'> & {
      body: Transcript<Body>;
      response: Omit<Result, 200> & { 200: Transcript<Result[200]> };
    }
  : { [K in keyof T]: Refine<T[K]> };

type Routes = ClientKernel['~Routes']['v1'];
export type ConversationRoutes = Refine<Routes['conversations']>;
export type ConversationAccounts<Mounted extends { ':accountId': { conversations: unknown } }> = Omit<
  Mounted,
  ':accountId'
> & {
  ':accountId': Omit<Mounted[':accountId'], 'conversations'> & {
    conversations: Refine<Mounted[':accountId']['conversations']>;
  };
};
