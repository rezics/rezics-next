import type { MessagingPort } from './model';
import { playTogether, readMessaging, writeMessaging, type MessagingRead } from './rpc';

export function browserMessagingPort(subject: string, credential: string): MessagingPort {
  const headers = { 'X-CSRF-Token': credential };
  const read = (operation: MessagingRead, signal: AbortSignal) =>
    readMessaging({ data: { subject, operation }, headers, signal });
  const unavailable = { kind: 'unavailable' } as const;

  return {
    invitation: (input, signal) => playTogether({ data: { subject, input }, headers, signal }),
    async list(cursor, signal) {
      const value = await read({ kind: 'list', cursor }, signal);
      return value.kind === 'list' ? value.result : unavailable;
    },
    async conversation(conversationId, signal) {
      const value = await read({ kind: 'conversation', conversationId }, signal);
      return value.kind === 'conversation' ? value.result : unavailable;
    },
    async direct(accountId, signal) {
      const value = await read({ kind: 'direct', accountId }, signal);
      return value.kind === 'direct' ? value.result : unavailable;
    },
    async history(conversationId, before, signal) {
      const value = await read({ kind: 'history', conversationId, before }, signal);
      return value.kind === 'history' ? value.result : unavailable;
    },
    async recipient(target, signal) {
      const value = await read({ kind: 'recipient', target }, signal);
      return value.kind === 'recipient' ? value.result : unavailable;
    },
    command: (command, signal) => writeMessaging({ data: { subject, command }, headers, signal }),
  };
}
