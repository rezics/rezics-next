import { expect, mock, test } from 'bun:test';
import { QueryClient, dehydrate, hydrate } from '@tanstack/react-query';
import { captureMyRealmsCaller, myRealmsCallerForVisit } from '../src/community/my-realms-lifetime';
import { myRealmsQuery } from '../src/community/realm-membership-queries';
import type { MyRealmsPage } from '../src/community/realm-page-model';
import { getLocale } from '../src/paraglide/runtime.js';

let read: () => Promise<MyRealmsPage>;
mock.module('../src/community/my-realms-actions', () => ({ readMyRealmsPage: () => read() }));

const session = { state: 'signed-in', subject: 'member', csrfToken: 'first-token' };
const input = () => ({ locale: getLocale(), credentialMode: 'session' as const });

function clientFor(csrfToken: string) {
  const client = new QueryClient();
  client.setQueryData(['session'], { ...session, csrfToken });
  return client;
}

function page(csrfFingerprint: string, next: string): MyRealmsPage {
  return {
    signedIn: true,
    realms: [],
    next,
    readerOrigin: { kind: 'session', subject: session.subject, csrfFingerprint },
  };
}

test('an independently hydrated My Realms page belongs only to its original reader credential', async () => {
  const server = clientFor(session.csrfToken);
  const owner = await captureMyRealmsCaller(server, input());
  read = async () => page(owner.visit.session.csrfFingerprint, 'next');
  const result = await server.fetchQuery(myRealmsQuery(undefined, owner));
  const visit = owner.acceptLoaderResult(result);
  const transfer = JSON.stringify({
    visit,
    result,
    queries: dehydrate(server, { shouldDehydrateQuery: (query) => query.queryKey[0] === 'my-realms' }),
  });
  expect(transfer).not.toContain(session.csrfToken);
  for (const token of [session.csrfToken, 'rotated-token']) {
    const client = clientFor(token);
    const wire = JSON.parse(transfer);
    hydrate(client, wire.queries);
    const caller = myRealmsCallerForVisit(client, wire.visit);
    const disconnect = caller.connect();
    try {
      expect(caller.acceptsLoaderData(wire.visit, wire.result)).toBe(false);
      await new Promise<void>((resolve) => {
        const stop = caller.subscribe(() => {
          if (!caller.adoptionPending()) {
            stop();
            resolve();
          }
        });
        caller.verifyHydration();
      });
      expect(caller.acceptsLoaderData(wire.visit, wire.result)).toBe(token === session.csrfToken);
    } finally {
      disconnect();
      client.clear();
    }
  }
  server.clear();
});

test('late private reads cannot replace or evict a newer My Realms window at the same address', async () => {
  const client = clientFor(session.csrfToken);
  const previous = await captureMyRealmsCaller(client, input());
  const started = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<MyRealmsPage>();
  read = () => {
    started.resolve();
    return pending.promise;
  };
  const obsolete = client.fetchQuery(myRealmsQuery(undefined, previous)).then(
    () => 'accepted',
    () => 'retired',
  );
  await started.promise;
  client.setQueryData(['session'], { ...session, csrfToken: 'new-token' });
  const current = await captureMyRealmsCaller(client, input());
  read = async () => page(current.visit.session.csrfFingerprint, 'new-window');
  const query = myRealmsQuery(undefined, current);
  const accepted = await client.fetchQuery(query);
  current.acceptLoaderResult(accepted);
  pending.resolve(page(previous.visit.session.csrfFingerprint, 'old-window'));
  expect(await obsolete).toBe('retired');
  expect(client.getQueryData(query.queryKey)).toEqual(accepted);
  expect(current.acceptsQueryData(accepted)).toBe(true);
  client.clear();
});
