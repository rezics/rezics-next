import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../../../services/kernel/src/route/route.ts';
import { threadHref } from '../../src/threads/thread-href.ts';
import type { PublicationFixture } from '../../../../specs/web-publication-driver';

const globalContext = '00000000-0000-8000-8000-000000000000';

type Kernel = (path: string, init?: RequestInit, persona?: string) => Promise<Response>;
type Locales = readonly string[];
type SitemapKind = keyof PublicationFixture['sitemap'];
type Inventory = PublicationFixture['sitemap'][SitemapKind];
type VerifiedPublication = { subjectUrl: string; profileUrl: string };
type Topic = { id: string; label: string };
type ContentInventory = Omit<Inventory, 'eligible'> & { eligible: (Inventory['eligible'][number] & { id: string })[] };

export type CommunityPublicationInventory = {
  sitemap: Pick<PublicationFixture['sitemap'], 'collection' | 'realm'> & { thread: ContentInventory };
  nativeIds: Record<'collection' | 'realm' | 'thread', string[]>;
  bannedRead: string;
  privateCollection: string;
  topics: Topic[];
  verified?: VerifiedPublication;
};

function jsonHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set('content-type', 'application/json');
  return headers;
}

async function readJson<T>(response: Response, operation: string): Promise<T> {
  const body = await response.text();
  if (!response.ok) throw new Error(`${operation} returned ${response.status}: ${body}`);
  return (body ? JSON.parse(body) : undefined) as T;
}

async function writeJson<T>(kernel: Kernel, path: string, body: unknown, persona?: string): Promise<T> {
  const headers = jsonHeaders({ 'idempotency-key': JSON.stringify(crypto.randomUUID()) });
  return readJson<T>(
    await kernel(path, { method: 'POST', headers, body: JSON.stringify(body) }, persona),
    `POST ${path}`,
  );
}

async function putJson<T>(kernel: Kernel, path: string, body: unknown, extraHeaders?: HeadersInit): Promise<T> {
  const headers = jsonHeaders(extraHeaders);
  headers.set('idempotency-key', JSON.stringify(crypto.randomUUID()));
  return readJson<T>(await kernel(path, { method: 'PUT', headers, body: JSON.stringify(body) }), `PUT ${path}`);
}

function localeUrls(origin: string, path: string, locales: Locales): Inventory['eligible'] {
  return locales.map((locale) => ({
    url: new URL(`/${encodeURIComponent(locale)}${path}`, origin).href,
    lastmod: null,
  }));
}

function localePaths(origin: string, path: string, locales: Locales): string[] {
  return locales.map((locale) => new URL(`/${encodeURIComponent(locale)}${path}`, origin).href);
}

export async function openPublicationVerification(kernel: Kernel): Promise<void> {
  const response = await kernel(
    '/v1/platform/exposure/agent_verification:open',
    { method: 'POST', headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
    'governor',
  );
  if (!response.ok && response.status !== 409)
    throw new Error(`Could not open agent_verification exposure: ${response.status} ${await response.text()}`);
  await response.body?.cancel();
}

type Realm = { realmId: string; headRevisionId: string };

async function createRealm(kernel: Kernel, title: string, visibility: 'public' | 'protected', address?: string) {
  const { realm } = await writeJson<{ realm: Realm }>(kernel, '/v1/realms', {
    title,
    summary: `${title} discussion.`,
    visibility,
    contextId: globalContext,
  });
  if (!realm?.realmId || !realm.headRevisionId) throw new Error(`Realm create omitted identity for ${title}`);
  if (!address) return realm;
  const claimed = await putJson<{ realm: Realm & { address: string } }>(
    kernel,
    `/v1/realms/${realm.realmId}/address`,
    { address },
    { 'if-match': JSON.stringify(realm.headRevisionId) },
  );
  if (claimed.realm.realmId !== realm.realmId || claimed.realm.address !== address)
    throw new Error(`Realm address claim failed for ${title}`);
  return claimed.realm;
}

async function banReader(kernel: Kernel, realmId: string, accountId: string, sentinel: string) {
  const path = `/v1/realms/${realmId}`;
  await writeJson(kernel, '/v1/grants', {
    resource: { route: routeOf(realmId), id: realmId },
    subject: { kind: 'account', id: accountId },
    actions: ['realm:read'],
    valid: '(,)',
  });
  const before = await readJson<{ realm: { title: string } }>(await kernel(path, {}, 'alice'), 'Granted Realm read');
  if (before.realm.title !== sentinel) throw new Error('The independent Realm grant did not disclose the fixture');
  await putJson(kernel, `${path}/bans/${accountId}`, { reason: 'Publication fixture ban' });
  const after = await kernel(path, {}, 'alice');
  if (after.status !== 404 || (await after.text()).includes(sentinel))
    throw new Error(`Banned Realm read did not conceal the fixture: ${after.status}`);
}

async function removeRealm(kernel: Kernel, { realmId, headRevisionId }: Realm) {
  const path = `/v1/realms/${realmId}`;
  const lifecycle = await readJson<{ container: { version: string } }>(
    await kernel(`${path}/lifecycle`),
    'Read Realm lifecycle',
  );
  await readJson(
    await kernel(`${path}/removal`, {
      method: 'POST',
      headers: jsonHeaders({
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
        'if-match': JSON.stringify(headRevisionId),
      }),
      body: JSON.stringify({ expectedVersion: lifecycle.container.version, reason: 'Publication fixture exclusion' }),
    }),
    'Remove Realm',
  );
}

async function createThread(
  kernel: Kernel,
  placeId: string,
  title: string,
  visibility: 'published' | 'draft',
  subjectId?: string,
): Promise<{ id: string; title: string | null }> {
  const created = await writeJson<{ thread: { id: string; title: string | null } }>(kernel, '/v1/threads', {
    placeId,
    kind: 'discussion',
    ...(subjectId ? { subjectId } : {}),
    title,
    body: fromPlainText(`${title} opening post`),
    licence: 'MIT',
    visibility,
  });
  if (!created.thread?.id || created.thread.title !== title) throw new Error(`Thread create failed for ${title}`);
  return created.thread;
}

async function createCollection(
  kernel: Kernel,
  title: string,
  visibility: 'public' | 'unlisted' | 'private',
): Promise<{ id: string; revision: number }> {
  const created = await writeJson<{ collection: { id: string; revision: number } }>(kernel, '/v1/collections', {
    title,
    visibility,
  });
  if (!created.collection?.id || !created.collection.revision)
    throw new Error(`Collection create omitted identity for ${title}`);
  return created.collection;
}

async function deleteCollection(kernel: Kernel, collection: { id: string; revision: number }) {
  const response = await kernel(`/v1/collections/${collection.id}?revision=${collection.revision}`, {
    method: 'DELETE',
    headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
  });
  if (!response.ok && response.status !== 204)
    throw new Error(`Could not delete collection ${collection.id}: ${response.status} ${await response.text()}`);
  await response.body?.cancel();
}

export async function provisionVerifiedPublication(
  kernel: Kernel,
  actor: (persona: string) => Promise<{ accountId: string }>,
  origin: string,
  handleHint: string,
  subjectPath: (id: string, label: string, locale?: string) => string,
): Promise<VerifiedPublication> {
  await openPublicationVerification(kernel);
  const persona = handleHint;
  const { accountId } = await actor(persona);
  const grant = await kernel(
    '/v1/grants',
    {
      method: 'POST',
      headers: jsonHeaders({ 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
      body: JSON.stringify({
        resource: { route: 0, id: globalContext },
        subject: { kind: 'account', id: accountId },
        actions: ['subject:create'],
        valid: '(,)',
      }),
    },
    'governor',
  );
  if (!grant.ok && grant.status !== 409)
    throw new Error(`Could not grant subject:create to ${accountId}: ${grant.status} ${await grant.text()}`);
  await grant.body?.cancel();
  const created = await writeJson<{ subject: { id: string } }>(
    kernel,
    '/v1/subjects',
    {
      type: 'schema:Person',
      labels: { en: 'Lantern Verified' },
      descriptions: { en: 'Verified catalogue person for publication.' },
    },
    persona,
  );
  if (!created.subject?.id) throw new Error('Verified person subject create omitted its identity');
  const requested = await writeJson<{ verificationRequest: { id: string } }>(
    kernel,
    `/v1/accounts/${accountId}:requestVerification`,
    {
      subject: created.subject.id,
      statement: 'This catalogue identity belongs to this agent.',
      links: [{ label: 'Evidence', url: 'https://example.test/lantern-verified' }],
    },
    persona,
  );
  await writeJson(kernel, `/v1/verification-requests/${requested.verificationRequest.id}:approve`, {}, 'governor');
  const deadline = Date.now() + 30_000;
  let handle: string | null = null;
  while (Date.now() < deadline) {
    const listed = await readJson<{ accounts: { id: string; handle: string | null; verified?: boolean }[] }>(
      await kernel(`/v1/accounts?agent=${encodeURIComponent(created.subject.id)}`, undefined, 'anonymous'),
      'GET /v1/accounts',
    );
    const account = listed.accounts.find((entry) => entry.id === accountId);
    if (account?.verified === true && account.handle) {
      handle = account.handle;
      break;
    }
    await Bun.sleep(250);
  }
  if (!handle) throw new Error(`Verified publication account ${accountId} did not publish a current handle`);
  return {
    subjectUrl: new URL(subjectPath(created.subject.id, 'Lantern Verified'), origin).href,
    profileUrl: new URL(`/en/@${encodeURIComponent(handle)}`, origin).href,
  };
}

export async function provisionCommunityPublication(input: {
  kernel: Kernel;
  publicOrigin: string;
  locales: Locales;
  eligiblePerKind: number;
  aliceId: string;
  sentinel: string;
  provisionVerified?: () => Promise<VerifiedPublication>;
}): Promise<CommunityPublicationInventory> {
  const { kernel, publicOrigin, locales, eligiblePerKind } = input;

  const collectionIds: string[] = [];
  const collectionEligible: Inventory['eligible'] = [];
  const collectionExcluded: string[] = [];
  for (let index = 1; index <= eligiblePerKind; index++) {
    const collection = await createCollection(kernel, `Public lantern collection ${index}`, 'public');
    collectionIds.push(collection.id);
    collectionEligible.push(...localeUrls(publicOrigin, `/collections/${encodeURIComponent(collection.id)}`, locales));
  }
  const unlisted = await createCollection(kernel, 'Unlisted lantern collection', 'unlisted');
  const privateCollection = await createCollection(kernel, 'Private lantern collection', 'private');
  const takenCollection = await createCollection(kernel, 'Taken-down lantern collection', 'public');
  collectionExcluded.push(
    ...localePaths(publicOrigin, `/collections/${encodeURIComponent(unlisted.id)}`, locales),
    ...localePaths(publicOrigin, `/collections/${encodeURIComponent(privateCollection.id)}`, locales),
    ...localePaths(publicOrigin, `/collections/${encodeURIComponent(takenCollection.id)}`, locales),
  );
  await deleteCollection(kernel, takenCollection);

  const realmIds: string[] = [];
  const realmEligible: Inventory['eligible'] = [];
  const realmExcluded: string[] = [];
  for (let index = 1; index <= eligiblePerKind; index++) {
    const address = index === 1 ? 'lanternclub' : undefined;
    const realm = await createRealm(kernel, `Public lantern realm ${index}`, 'public', address);
    realmIds.push(realm.realmId);
    const idPath = `/realms/${realm.realmId}`;
    const path = address ? `/realms/by-address/${address}` : idPath;
    realmEligible.push(...localeUrls(publicOrigin, path, locales));
    if (address) realmExcluded.push(...localePaths(publicOrigin, idPath, locales));
  }
  const protectedRealm = await createRealm(kernel, input.sentinel, 'protected', 'privateclub');
  const removedRealm = await createRealm(kernel, 'Taken-down lantern realm', 'public', 'removedclub');
  realmExcluded.push(
    ...localePaths(publicOrigin, `/realms/${protectedRealm.realmId}`, locales),
    ...localePaths(publicOrigin, '/realms/by-address/privateclub', locales),
    ...localePaths(publicOrigin, `/realms/${removedRealm.realmId}`, locales),
    ...localePaths(publicOrigin, '/realms/by-address/removedclub', locales),
  );

  const threadIds: string[] = [];
  const threadEligible: ContentInventory['eligible'] = [];
  for (const [index, placeId] of realmIds.entries()) {
    const thread = await createThread(kernel, placeId, `Public lantern thread ${index + 1}`, 'published');
    threadIds.push(thread.id);
    threadEligible.push(
      ...localeUrls(publicOrigin, threadHref(thread), locales).map((entry) => ({ ...entry, id: thread.id })),
    );
  }

  // Withdrawing a discussion or its Realm must not withdraw the independent catalogue Subject.
  const topics: Topic[] = [];
  async function topic(label: string) {
    const { subject } = await writeJson<{ subject: { id: string } }>(kernel, '/v1/subjects', {
      type: 'skos:Concept',
      labels: { en: label },
      statements: {
        'schema:url': [
          {
            property: { id: 'schema:url' },
            value: { type: 'value', content: `https://example.test/lantern/topic-${topics.length}` },
          },
        ],
      },
    });
    topics.push({ id: subject.id, label });
    return subject.id;
  }
  const protectedThread = await createThread(
    kernel,
    protectedRealm.realmId,
    'Protected lantern thread',
    'published',
    await topic('Protected discussion topic'),
  );
  const removedThread = await createThread(
    kernel,
    removedRealm.realmId,
    'Thread in a removed Realm',
    'published',
    await topic('Removed discussion topic'),
  );
  const draftThread = await createThread(kernel, realmIds[0]!, 'Draft lantern thread', 'draft');
  const takenThread = await createThread(kernel, realmIds[0]!, 'Taken-down lantern thread', 'published');
  await writeJson(
    kernel,
    `/v1/threads/${takenThread.id}:takeDown`,
    { reason: 'Publication fixture exclusion' },
    'governor',
  );
  await removeRealm(kernel, removedRealm);
  await banReader(kernel, protectedRealm.realmId, input.aliceId, input.sentinel);
  const threadExcluded = [draftThread, protectedThread, removedThread, takenThread].flatMap((thread) =>
    localePaths(publicOrigin, threadHref(thread), locales),
  );

  const verified = await input.provisionVerified?.();
  return {
    topics,
    bannedRead: new URL('/en/realms/by-address/privateclub', publicOrigin).href,
    privateCollection: new URL(`/en/collections/${privateCollection.id}`, publicOrigin).href,
    sitemap: {
      collection: { eligible: collectionEligible, excluded: collectionExcluded },
      realm: { eligible: realmEligible, excluded: realmExcluded },
      thread: { eligible: threadEligible, excluded: threadExcluded },
    },
    nativeIds: { collection: collectionIds, realm: realmIds, thread: threadIds },
    ...(verified ? { verified } : {}),
  };
}
