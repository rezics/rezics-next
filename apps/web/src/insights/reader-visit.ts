import type { QueryClient } from '@tanstack/react-query';
import { privateReaderSessionSource } from '../moderation/private-reader-lifetime';
import { privateReaderFingerprint, privateReaderHeaders } from '../moderation/private-reader-origin';
import type { Scope } from './contract';
import type { Selection as Author } from './conversations/contract';
import type { Selection as Manager } from './participation/contract';

type Input = { scope: Scope; locale: string } | Author | Manager;

// The proof can narrow the prepared reader, never select an author or confer management.
export function insightReadKey(input: Input) {
  const { locale } = input;
  if ('realmId' in input) return JSON.stringify(['participation', locale, input.realmId, input.cursor]);
  if ('order' in input) return JSON.stringify(['creator-conversations', locale, input.kind, input.order, input.cursor]);
  const { scope } = input;
  if (scope.kind === 'inventory') {
    const page = scope.page;
    const known = page?.expected;
    return JSON.stringify([
      'insights',
      locale,
      scope.kind,
      page?.cursor,
      known?.viewer.accountId,
      known?.viewer.authnEpoch,
      known?.scope.kind,
      known?.scope.route,
      known?.scope.crossHome,
    ]);
  }
  return JSON.stringify([
    'insights',
    locale,
    scope.kind,
    scope.id,
    ...(scope.kind === 'version' ? [scope.revisionId, scope.cursor] : []),
  ]);
}

export async function insightHeaders(client: QueryClient, input: Input, signal: AbortSignal) {
  const source = privateReaderSessionSource(client);
  const generation = source.snapshot();
  const reader = source.read();
  if (reader?.state !== 'signed-in' || !reader.subject) throw new Error('Inactive insights visit');
  const csrfFingerprint = await privateReaderFingerprint(reader.csrfToken ?? null);
  const headers = await privateReaderHeaders({ subject: reader.subject, csrfFingerprint }, insightReadKey(input));
  signal.throwIfAborted();
  if (source.snapshot() !== generation) throw new Error('Insights reader changed');
  return headers;
}
