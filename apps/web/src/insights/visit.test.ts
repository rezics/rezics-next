import { expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { privateReaderFingerprint } from '../moderation/private-reader-origin';
import { observeInsights, sameInsightsSource } from './visit';
import type { Response, Scope, Version } from './contract';

const account = '01934567-80ac-7e78-9161-000000000111';
const book = '01934567-80ac-7e78-9161-000000000222';
const revision = '01934567-80ac-7e78-9161-000000000333';
const scope: Scope = { kind: 'version', id: book, revisionId: revision, cursor: null };
const session = { state: 'signed-in', subject: account, csrfToken: null };

async function fixture() {
  const client = new QueryClient();
  client.setQueryData(['session'], session);
  const readerOrigin = { subject: account, csrfFingerprint: await privateReaderFingerprint(null) };
  const result: Version = {
    kind: 'version',
    id: book,
    title: 'Winter Crossing',
    createdAt: '2026-11-01T09:30:00Z',
    revisionId: revision,
    withdrawn: true,
    items: [],
    next: null,
  };
  const read = (response: Response) =>
    observeInsights(client, scope, async () => response, new AbortController().signal);
  return { client, readerOrigin, result, read };
}

test('private results require the prepared origin, exact book and revision without a command token', async () => {
  const { read, result, readerOrigin } = await fixture();
  expect(await read({ readerOrigin, result })).toEqual(result);
  expect(await read({ readerOrigin: null, result })).toEqual({ kind: 'denied' });
  expect(await read({ readerOrigin: { ...readerOrigin, subject: book }, result })).toEqual({ kind: 'denied' });
  expect(await read({ readerOrigin, result: { ...result, id: account } })).toEqual({ kind: 'unavailable' });
  expect(await read({ readerOrigin, result: { ...result, revisionId: account } })).toEqual({ kind: 'unavailable' });
});

test('even same-account replacement permanently retires an in-flight observation', async () => {
  const { client, result, readerOrigin } = await fixture();
  const deferred = Promise.withResolvers<Response>();
  const response = observeInsights(client, scope, () => deferred.promise, new AbortController().signal);
  client.setQueryData(['session'], { ...session });
  deferred.resolve({ readerOrigin, result });
  expect(await response).toEqual({ kind: 'denied' });
});

test('a discarded route cannot recover a late opaque page', async () => {
  const { client, result, readerOrigin } = await fixture();
  const controller = new AbortController();
  const response = observeInsights(client, scope, async () => ({ readerOrigin, result }), controller.signal);
  controller.abort();
  await expect(response).rejects.toThrow();
});

test('period navigation keeps the visit while a different book, version or Realm retires it', () => {
  const studio = { pathname: '/insights/studio', searchStr: '?catalogueId=' + book };
  const longer = { ...studio, searchStr: '?days=28&catalogueId=' + book };
  const realm = { pathname: '/insights/realms/' + account, searchStr: '?days=7' };
  expect(sameInsightsSource(studio, longer)).toBe(true);
  expect(sameInsightsSource(longer, studio)).toBe(true);
  expect(sameInsightsSource(realm, { ...realm, searchStr: '?days=28' })).toBe(true);
  expect(sameInsightsSource(realm, { ...realm, pathname: '/insights/realms/' + book })).toBe(false);
  expect(sameInsightsSource(studio, { ...studio, searchStr: '?catalogueId=' + account })).toBe(false);
  expect(sameInsightsSource(studio, { ...studio, searchStr: studio.searchStr + '&revisionId=' + revision })).toBe(
    false,
  );
  expect(sameInsightsSource(studio, realm)).toBe(false);
  expect(sameInsightsSource(undefined, studio)).toBe(false);
});
