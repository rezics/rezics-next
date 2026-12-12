import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { bundledDigest } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../../../services/kernel/src/route/route.ts';
import { trustAccount } from './publish-attachment-reply-fixture.ts';
import type { NativeWebStack } from './stack.ts';

export type NativeRealmFixture = {
  address: string;
  realmId: string;
  realmTitle: string;
};

type PublishedRealm = NativeRealmFixture & {
  threadId: string;
  threadTitle: string;
  subjectId: string;
  subjectTitle: string;
};

export type NativeRealmsSpacesFixture = {
  aliceId: string;
  publicRealm: PublishedRealm;
  protectedRealm: PublishedRealm;
  emptyRealm: NativeRealmFixture;
  addUnrelatedSubjects(count: number): Promise<void>;
};

type JsonResponse = { response: Response; body: Record<string, any> };

function commandHeaders(headers: Record<string, string> = {}): Record<string, string> {
  return { ...headers, 'idempotency-key': JSON.stringify(crypto.randomUUID()) };
}

async function call(
  stack: NativeWebStack,
  actor: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<JsonResponse> {
  const requestHeaders = method === 'GET' ? headers : commandHeaders(headers);
  if (body !== undefined) requestHeaders['content-type'] = 'application/json';
  const requestBody = body === undefined ? undefined : JSON.stringify(body);
  for (let attempt = 0; ; attempt++) {
    const response = await stack.kernel(
      path,
      {
        method,
        headers: requestHeaders,
        ...(requestBody === undefined ? {} : { body: requestBody }),
      },
      actor,
    );
    if (!response.ok && attempt < 3) {
      const problem = (await response
        .clone()
        .json()
        .catch(() => null)) as { retryable?: unknown; effect_status?: unknown; request_id?: unknown } | null;
      if (problem?.retryable === true && problem.effect_status === 'not_applied') {
        console.info(
          `native-community-fixture-retry: route=${path} status=${response.status} request_id=${String(problem.request_id)} retry=${attempt + 1}`,
        );
        await response.body?.cancel();
        await Bun.sleep(1000 * 2 ** attempt);
        continue;
      }
    }
    const text = await response.text();
    let parsed: Record<string, any> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, any>) : {};
    } catch {
      parsed = { raw: text };
    }
    return { response, body: parsed };
  }
}

async function requireStatus(
  stack: NativeWebStack,
  actor: string,
  method: string,
  path: string,
  body: unknown,
  expected: number,
  headers: Record<string, string> = {},
): Promise<JsonResponse> {
  const result = await call(stack, actor, method, path, body, headers);
  if (result.response.status !== expected)
    throw new Error(
      `Native fixture ${method} ${path} expected ${expected}, received ${result.response.status}: ${JSON.stringify(result.body)}`,
    );
  return result;
}

async function createRealm(
  stack: NativeWebStack,
  owner: string,
  realmTitle: string,
  visibility: 'public' | 'protected',
): Promise<NativeRealmFixture> {
  const created = await requireStatus(
    stack,
    owner,
    'POST',
    '/v1/realms',
    { title: realmTitle, visibility, contextId: PAGE_GLOBAL_CONTEXT },
    201,
  );
  const realmId = created.body.realm?.realmId as string | undefined;
  const etag = created.response.headers.get('etag');
  if (!realmId || !etag) throw new Error('Native Realm creation did not return its identity and ETag');

  const address = `native-${crypto.randomUUID().slice(0, 12)}`;
  const claimed = await requireStatus(
    stack,
    owner,
    'PUT',
    `/v1/realms/${realmId}/address`,
    { address },
    200,
    { 'if-match': etag },
  );
  if (claimed.body.realm?.realmId !== realmId || claimed.body.realm.address !== address)
    throw new Error('The Realm address claim did not identify the requested Realm');
  // The owner can resolve both public and protected addresses once the claim is active.
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const resolved = await call(stack, owner, 'GET', `/v1/realmAddresses/${address}`);
    if (resolved.response.status === 200 && resolved.body.realmId === realmId)
      return { address, realmId, realmTitle };
    if (resolved.response.status !== 404)
      throw new Error(`Unexpected Realm address result for ${address}: ${resolved.response.status}`);
    await Bun.sleep(100);
  }
  throw new Error(`Realm address ${address} was not activated`);
}

async function publishInRealm(
  stack: NativeWebStack,
  owner: string,
  realm: NativeRealmFixture,
): Promise<PublishedRealm> {
  const label = realm.realmTitle.slice(0, 160).trimEnd();
  const subjectTitle = `${label} published guide`;
  const subjectRead = await requireStatus(
    stack,
    owner,
    'POST',
    '/v1/subjects',
    { type: 'schema:Book', labels: { en: subjectTitle } },
    201,
  );
  const subjectId = subjectRead.body.subject?.id as string | undefined;
  if (!subjectId) throw new Error('Native subject creation did not return its native ID');
  await requireStatus(stack, owner, 'POST', `/v1/realms/${realm.realmId}/publications`, { subjectId }, 201);

  const threadTitle = `${label} welcome thread`;
  const threadRead = await requireStatus(
    stack,
    owner,
    'POST',
    '/v1/threads',
    {
      placeId: realm.realmId,
      kind: 'discussion',
      title: threadTitle,
      body: fromPlainText('A native thread for the Realm page navigation receipt.'),
      licence: 'MIT',
      visibility: 'published',
    },
    201,
  );
  const threadId = threadRead.body.thread?.id as string | undefined;
  if (!threadId) throw new Error('Native thread creation did not return its native ID');

  return { ...realm, subjectId, subjectTitle, threadId, threadTitle };
}

export async function createNativeRealmsSpacesFixture(stack: NativeWebStack): Promise<NativeRealmsSpacesFixture> {
  const active = await call(stack, 'anonymous', 'GET', '/v1/definitions/active');
  if (active.response.status !== 200 || active.body.digest !== bundledDigest)
    throw new Error(
      `Native stack must serve the activated bundled definition ${bundledDigest}; received ${active.response.status} ${String(active.body.digest)}`,
    );

  const persona = 'native-community-owner';
  const [owner, alice, bob] = await Promise.all([
    stack.authPersona(persona),
    stack.authPersona('alice'),
    stack.authPersona('bob'),
  ]);
  if (new Set([owner.accountId, alice.accountId, bob.accountId]).size !== 3)
    throw new Error('The Realm owner, invited member and outsider need distinct accounts');
  const creationGrant = {
    resource: { route: 0, id: PAGE_GLOBAL_CONTEXT },
    subject: { kind: 'account', id: owner.accountId },
    actions: ['realm:create', 'subject:create'],
    valid: '(,)',
  };
  await requireStatus(stack, 'governor', 'POST', '/v1/grants', creationGrant, 201);

  const longSegment = 'A long community name for patient readers, careful notes, and shared discoveries';
  const longRealmTitle = Array.from({ length: 3 }, () => longSegment).join(' · ');
  await trustAccount(stack, owner.accountId);
  const publicRealm = await publishInRealm(
    stack,
    persona,
    await createRealm(stack, persona, longRealmTitle, 'public'),
  );
  const protectedRealm = await publishInRealm(
    stack,
    persona,
    await createRealm(stack, persona, 'Invitation-only Realm', 'protected'),
  );
  const emptyRealm = await createRealm(stack, persona, 'Quiet Realm', 'public');

  return {
    aliceId: alice.accountId,
    publicRealm,
    protectedRealm,
    emptyRealm,
    async addUnrelatedSubjects(count) {
      if (!Number.isInteger(count) || count < 0 || count > 63)
        throw new RangeError('Unrelated subject count must be between 0 and 63');
      for (let index = 0; index < count; index++) {
        const result = await call(stack, persona, 'POST', '/v1/subjects', {
          type: 'schema:Book',
          labels: { en: `Unrelated catalogue entry ${index + 1}` },
        });
        if (result.response.status !== 201 || !result.body.subject?.id)
          throw new Error(
            `Native fixture POST /v1/subjects expected 201, received ${result.response.status}: ${JSON.stringify(result.body)}`,
          );
      }
    },
  };
}

export async function requestNativeCommunity(
  stack: NativeWebStack,
  actor: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; data: Record<string, any> }> {
  const result = await call(stack, actor, method, path, body, headers);
  return { status: result.response.status, data: result.body };
}

export async function waitForRealmMembership(
  stack: NativeWebStack,
  realmId: string,
  persona: string,
  expected: 'member' | 'none' | 'banned',
  timeoutMs = 30_000,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutMs;
  let last: { status: number; body: Record<string, unknown> } | undefined;
  while (Date.now() < deadline) {
    const result = await call(stack, persona, 'GET', `/v1/realms/${realmId}/members/me`);
    last = { status: result.response.status, body: result.body };
    if (expected === 'member' && result.response.status === 200 && result.body.state === 'member') return result.body;
    if (expected !== 'member' && (result.response.status === 404 || result.body.state === expected)) return result.body;
    await Bun.sleep(100);
  }
  throw new Error(
    `Native ${persona} membership did not reach ${expected} for Realm ${realmId} within ${timeoutMs}ms: ${JSON.stringify(last)}`,
  );
}

export function nativeRouteOf(id: string): number {
  const route = routeOf(id);
  if (route === null) throw new Error(`Native Realm identity has no route: ${id}`);
  return route;
}
