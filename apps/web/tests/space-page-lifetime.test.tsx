import { afterEach, expect, mock, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { isNotFound, isRedirect } from '@tanstack/react-router';
import type { Located, ReaderOrigin, RealmPageData } from '../src/community/realm-page-model';
import * as start from '../.storybook/react-start';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const id = '0192f3a0-6c1e-7b2a-9d4e-000000000201';
const address = 'garden & sea';
const session = { state: 'signed-in' as const, subject: 'reader', csrfToken: 'original-token' };
const reader = { kind: 'signed-in' as const, subject: session.subject };
const publicReader = { kind: 'anonymous' as const };
type NamedPage = RealmPageData & { readerOrigin?: ReaderOrigin };
type LocatedPage = Located & { readerOrigin?: ReaderOrigin };

function namedPage(origin: ReaderOrigin, title = 'Garden by the sea', realmId = id): NamedPage {
  return {
    realm: {
      id: realmId,
      address,
      title,
      visibility: 'public',
      boards: [],
      published: [],
      viewer: null,
      credentialMode: origin.kind === 'anonymous' ? 'anonymous' : 'session',
    },
    readerOrigin: origin,
  };
}

let named: () => Promise<NamedPage>;
let locate: () => Promise<LocatedPage>;
const visits: { address?: string; realmId?: string; credentialMode: string }[] = [];
const actions = await import('../src/community/realm-actions');
mock.module('../src/community/realm-actions', () => ({
  ...actions,
  readRealmPage({ data }: { data: { address: string; credentialMode: string } }) {
    visits.push(data);
    return named();
  },
  locateRealmPage({ data }: { data: { realmId: string; credentialMode: string } }) {
    visits.push(data);
    return locate();
  },
}));

const { Route } = await import('../src/routes/realms/$id');
const { readNamedRealm, readRealmById } = await import('../src/community/realm-management/route-read');
const { addressedRealmQuery, realmPageQuery } = await import('../src/community/realm-queries');
const {
  bindHydratedRealmPage,
  ObsoleteRealmPageReadError,
  realmPageAdmissionIsCurrent,
  releaseRealmPageSessionSource,
} = await import('../src/community/realm-page-lifetime');
const { getLocale, overwriteGetLocale } = await import('../src/paraglide/runtime.js');
const { sessionQuery } = await import('../src/session/query');
const clients: QueryClient[] = [];
const originalLocale = getLocale;

function visit(credentialMode: 'anonymous' | 'session' = 'session', token = session.csrfToken) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  if (credentialMode === 'session') client.setQueryData(sessionQuery.queryKey, { ...session, csrfToken: token });
  const controller = new AbortController();
  return { client, credentialMode, controller, signal: controller.signal };
}

type Visit = ReturnType<typeof visit>;

function publicRoute({ client, controller, credentialMode }: Visit) {
  const loader = Route.options.loader as unknown as (args: unknown) => Promise<unknown>;
  return loader({
    params: { id },
    context: { queryClient: client, credentialMode },
    abortController: controller,
    location: { publicHref: `/ja/realms/${id}?view=publications#book`, searchStr: '?view=publications' },
  });
}

function onCommit(client: QueryClient, action: () => void) {
  return client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success' || event.action.manual) return;
    if (['realm-address', 'realm-page'].includes(String(event.query.queryKey[0]))) action();
  });
}

afterEach(() => {
  for (const client of clients.splice(0)) {
    releaseRealmPageSessionSource(client);
    client.clear();
  }
  visits.length = 0;
  overwriteGetLocale(originalLocale);
});

test('a transferred private Realm keeps the exact route, locale and credential that admitted its page', async () => {
  named = async () => namedPage(reader);
  const server = visit();
  const original = await readNamedRealm(server, address);
  const wire = JSON.stringify(original);
  expect(wire).not.toContain(session.csrfToken);
  const target = { kind: 'address' as const, address };
  const expected = { target, locale: getLocale(), credentialMode: server.credentialMode };
  function hydrate(current: Visit, route = expected) {
    const { page, admission } = JSON.parse(wire) as typeof original;
    return bindHydratedRealmPage(page, admission, current.client, route);
  }
  expect(hydrate(visit())).toBe(true);
  expect(hydrate(visit('session', 'rotated-token'))).toBe(false);
  expect(hydrate(visit(), { ...expected, target: { ...target, address: 'elsewhere' } })).toBe(false);
  expect(hydrate(visit(), { ...expected, locale: expected.locale === 'ja' ? 'en' : 'ja' })).toBe(false);
  expect(visits).toEqual([{ address, credentialMode: 'session' }]);
});

test('the initial browser session can adopt a public page once, then replacement retires it', async () => {
  named = async () => namedPage(publicReader);
  const request = visit('anonymous');
  const { admission } = await readNamedRealm(request, address);
  const shared = addressedRealmQuery(address, getLocale(), 'anonymous');
  const personal = addressedRealmQuery(address, getLocale(), 'session');
  expect(shared.staleTime).toBe(60_000);
  expect(personal).toMatchObject({ staleTime: 0, enabled: false });
  expect(request.client.getQueryData(shared.queryKey)).toBeDefined();
  expect(request.client.getQueryData(personal.queryKey)).toBeUndefined();
  request.client.setQueryData(sessionQuery.queryKey, session);
  expect(realmPageAdmissionIsCurrent(admission, request.client)).toBe(true);
  request.client.setQueryData(sessionQuery.queryKey, { ...session });
  expect(realmPageAdmissionIsCurrent(admission, request.client)).toBe(false);
});

test('missing or foreign provenance cannot enter a private route or silently retry under another reader', async () => {
  for (const origin of [undefined, { ...reader, subject: 'other' }, publicReader]) {
    const request = visit();
    named = async () => {
      const result = namedPage(reader);
      if (origin) result.readerOrigin = origin;
      else delete result.readerOrigin;
      return result;
    };
    await expect(readNamedRealm(request, address)).rejects.toBeInstanceOf(ObsoleteRealmPageReadError);
    expect(request.client.getQueryData(addressedRealmQuery(address, getLocale(), 'session').queryKey)).toBeUndefined();
  }
  const failure = new Error('failed read');
  const before = visits.length;
  named = async () => {
    throw failure;
  };
  await expect(readNamedRealm(visit(), address)).rejects.toBe(failure);
  expect(visits.length - before).toBe(1);
});

test('a pending private response cannot publish after a credential change and return to the original reader', async () => {
  const request = visit();
  const started = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<NamedPage>();
  named = () => {
    started.resolve();
    return pending.promise;
  };
  const query = addressedRealmQuery(address, getLocale(), 'session');
  const attempt = request.client.fetchQuery(query);
  await started.promise;
  request.client.setQueryData(sessionQuery.queryKey, { ...session, csrfToken: 'temporary' });
  request.client.setQueryData(sessionQuery.queryKey, session);
  pending.resolve(namedPage(reader));
  await expect(attempt).rejects.toBeInstanceOf(ObsoleteRealmPageReadError);
  expect(request.client.getQueryData(query.queryKey)).toBeUndefined();
});

test('a retired commit permits one fresh attempt and repeated retirement stops recovery', async () => {
  named = async () => namedPage(reader, `Window ${visits.length}`);
  const first = visit();
  const stop = onCommit(first.client, () => {
    stop();
    first.client.setQueryData(sessionQuery.queryKey, { ...session });
  });
  const accepted = await readNamedRealm(first, address);
  expect(accepted.page.realm.title).toBe('Window 2');
  expect(visits).toHaveLength(2);

  const second = visit();
  const detach = onCommit(second.client, () => second.client.setQueryData(sessionQuery.queryKey, { ...session }));
  await expect(readNamedRealm(second, address)).rejects.toBeInstanceOf(ObsoleteRealmPageReadError);
  detach();
  expect(visits).toHaveLength(4);
});

test('a recreated Query keeps its successor when an older read completes', async () => {
  named = async () => namedPage(reader);
  const request = visit();
  const query = addressedRealmQuery(address, getLocale(), 'session');
  const successor = { page: namedPage(reader, 'Successor') };
  const stop = onCommit(request.client, () => {
    stop();
    request.client.removeQueries({ queryKey: query.queryKey, exact: true });
    request.client.setQueryData([...query.queryKey], successor);
  });
  await expect(readNamedRealm(request, address)).rejects.toThrow();
  expect(request.client.getQueryData(query.queryKey)).toEqual(successor);
  expect(visits).toHaveLength(1);
});

test('a public ID route preserves the locale, query, fragment and private cache policy of a named redirect', async () => {
  overwriteGetLocale(() => 'ja');
  locate = async () => ({ kind: 'redirect', address, readerOrigin: reader });
  const request = visit();
  const redirect = await publicRoute(request).catch((error) => error);
  if (!isRedirect(redirect)) throw new Error('Expected a named Realm redirect');
  expect(redirect.status).toBe(307);
  expect(redirect.options).toMatchObject({
    href: '/ja/realms/by-address/garden%20%26%20sea?view=publications#book',
    statusCode: 307,
    headers: { 'Cache-Control': 'private, no-store' },
  });
  expect(visits).toEqual([{ realmId: id, credentialMode: 'session' }]);

  const cancelled = visit();
  const stop = onCommit(cancelled.client, () => cancelled.controller.abort());
  await expect(publicRoute(cancelled)).rejects.toBeInstanceOf(ObsoleteRealmPageReadError);
  stop();
  expect(visits).toHaveLength(2);
});

test('management follows a named address only if it still belongs to the requested Realm', async () => {
  locate = async () => ({ kind: 'redirect', address, readerOrigin: reader });
  named = async () => namedPage(reader, 'Another Realm', 'different-id');
  const result = await readRealmById(visit(), id).catch((error) => error);
  expect(isNotFound(result)).toBe(true);
  expect(visits).toEqual([
    { realmId: id, credentialMode: 'session' },
    { address, credentialMode: 'session' },
  ]);
  locate = async () => ({ kind: 'page', page: namedPage(reader), readerOrigin: reader });
  const request = visit();
  const home = await readRealmById(request, id);
  expect(home.page.realm.id).toBe(id);
  expect(request.client.getQueryData(realmPageQuery(id, getLocale(), 'session').queryKey)).toBeDefined();
});
