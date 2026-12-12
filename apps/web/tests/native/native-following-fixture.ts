import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { PLATFORM_RESOURCE } from '../../../../services/kernel/src/access/bootstrap-governance.ts';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/contract/global-context.ts';
import type { FollowListPage } from '../../src/library/follow-transport.ts';
import type { NativeWebStack } from './stack.ts';

export async function nativeFollowingJson<T>(
  stack: NativeWebStack,
  persona: string,
  path: string,
  options: { method?: string; body?: unknown; key?: string; headers?: Record<string, string> } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined) headers.set('content-type', 'application/json');
  if (options.key) headers.set('idempotency-key', JSON.stringify(options.key));
  const response = await stack.kernel(
    path,
    {
      method: options.method ?? 'GET',
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    },
    persona,
  );
  if (!response.ok)
    throw new Error(`${options.method ?? 'GET'} ${path.split('?')[0]} as ${persona} returned ${response.status}`);
  const text = await response.text();
  return (text ? JSON.parse(text) : {}) as T;
}

export function fixtureKey(): string {
  return crypto.randomUUID();
}

export async function createFollowingRealm(stack: NativeWebStack, title: string) {
  const { realm } = await nativeFollowingJson<{ realm: { realmId: string; headRevisionId: string; title: string } }>(
    stack,
    'bob',
    '/v1/realms',
    { method: 'POST', key: fixtureKey(), body: { title, visibility: 'public', contextId: GLOBAL_CONTEXT } },
  );
  return realm;
}

export async function createAddressedFollowingRealm(stack: NativeWebStack, title: string) {
  const realm = await createFollowingRealm(stack, title);
  const suffix = fixtureKey().slice(0, 8);
  const address = `reader-realm-${suffix}`;
  await nativeFollowingJson(stack, 'bob', `/v1/realms/${realm.realmId}/address`, {
    method: 'PUT',
    key: fixtureKey(),
    headers: { 'if-match': JSON.stringify(realm.headRevisionId) },
    body: { address },
  });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const result = await stack.kernel(`/v1/realmAddresses/${address}`);
    if (result.status === 200 && ((await result.json()) as { realmId: string }).realmId === realm.realmId)
      return { realm, address, suffix };
    if (result.status !== 404) throw new Error(`Unexpected Realm address result for ${address}: ${result.status}`);
    await Bun.sleep(350);
  }
  throw new Error('The public Realm address was not activated');
}

export type NativeFollowingFixture = {
  aliceAccountId: string;
  bobAccountId: string;
  subject: { id: string; title: string; href: string };
  collection: { id: string; title: string; revision: number };
  realm: { id: string; title: string; address: string };
  fillerSubjects: { id: string; title: string }[];
  releaseDigest: string;
};

/**
 * Builds only native resources through the running Worker. The stack owns the isolated database, so closing it removes
 * this fixture without touching another process or account.
 */
export async function createNativeFollowingFixture(stack: NativeWebStack): Promise<NativeFollowingFixture> {
  const [{ accountId: aliceAccountId }, { accountId: bobAccountId }, { accountId: editorAccountId }] =
    await Promise.all([stack.authPersona('alice'), stack.authPersona('bob'), stack.authPersona('editor')]);

  const active = await nativeFollowingJson<{ digest: string }>(stack, 'anonymous', '/v1/definitions/active');
  if (active.digest !== bundledDigest)
    throw new Error(`Native Following fixture expected bundled digest ${bundledDigest}, received ${active.digest}`);
  if (!bundledRelease.types['schema:Book']) throw new Error('The bundled release has no schema:Book definition');

  // The cursor scenario creates 99 Books and 101 Alice edges through production APIs; raise only fixture accounts'
  // native request tier so it can cross the real list boundary without exhausting the default write budget.
  for (const accountId of [aliceAccountId, editorAccountId]) {
    const rateTierKey = fixtureKey();
    await nativeFollowingJson(stack, 'governor', `/v1/accounts/${encodeURIComponent(accountId)}:setRateTier`, {
      method: 'POST',
      key: rateTierKey,
      body: { key: rateTierKey, tier: 'trusted' },
    });
  }

  await nativeFollowingJson(stack, 'governor', '/v1/platform/exposure/collections:open', {
    method: 'POST',
    key: fixtureKey(),
  });
  await nativeFollowingJson(stack, 'governor', '/v1/platform/exposure/personal_library:open', {
    method: 'POST',
    key: fixtureKey(),
  });

  await nativeFollowingJson(stack, 'governor', '/v1/grants', {
    method: 'POST',
    key: fixtureKey(),
    body: {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: bobAccountId },
      actions: ['realm:create'],
      valid: '(,)',
    },
  });
  const { realm, address } = await createAddressedFollowingRealm(stack, 'Following community');

  const collectionTitle = 'Alice follows this Collection';
  const createdCollection = await nativeFollowingJson<{
    collection: { id: string; revision: number };
  }>(stack, 'bob', '/v1/collections', {
    method: 'POST',
    key: fixtureKey(),
    body: { title: collectionTitle, description: 'A public fixture Collection.', visibility: 'public' },
  });

  const subjectTitle = 'Alice follows this subject';
  const createdSubject = await nativeFollowingJson<{ subject: { id: string; labels: Record<string, string> } }>(
    stack,
    'editor',
    '/v1/subjects',
    { method: 'POST', key: fixtureKey(), body: { type: 'schema:Book', labels: { en: subjectTitle } } },
  );
  const { subjectHref } = await import('../../src/subject/subject-href.ts');

  const fillerSubjects: { id: string; title: string }[] = [];
  for (let index = 0; index < 98; index++) {
    const title = `Following cursor subject ${String(index + 1).padStart(2, '0')}`;
    const result = await nativeFollowingJson<{ subject: { id: string } }>(stack, 'editor', '/v1/subjects', {
      method: 'POST',
      key: fixtureKey(),
      body: { type: 'schema:Book', labels: { en: title } },
    });
    fillerSubjects.push({ id: result.subject.id, title });
  }

  return {
    aliceAccountId,
    bobAccountId,
    subject: {
      id: createdSubject.subject.id,
      title: subjectTitle,
      href: subjectHref({ id: createdSubject.subject.id, label: subjectTitle }, 'en').href,
    },
    collection: {
      id: createdCollection.collection.id,
      title: collectionTitle,
      revision: createdCollection.collection.revision,
    },
    realm: { id: realm.realmId, title: realm.title, address },
    fillerSubjects,
    releaseDigest: active.digest,
  };
}

export type NativeFollowingPage = FollowListPage;

export async function readAllNativeFollows(stack: NativeWebStack, persona: string): Promise<NativeFollowingPage[]> {
  const pages: NativeFollowingPage[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ limit: '100', view: 'FULL' });
    if (cursor) query.set('cursor', cursor);
    const page = await nativeFollowingJson<NativeFollowingPage>(stack, persona, `/v1/follows?${query}`);
    pages.push(page);
    cursor = page.next;
    if (pages.length > 10) throw new Error('Native Following cursor did not terminate within ten pages');
  } while (cursor);
  return pages;
}
