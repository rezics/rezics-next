import { expect } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { actionCatalogue, IDEMPOTENCY_HEADER } from '../../src/http/request.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { setupContent } from '../../src/content/setup.ts';
import { nativeFixture, cookies, password } from '../access/native-account-bindings-fixture.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { registerTestClient, testKernel, testRouteKey } from '../support/test-kernel.ts';

/** One ordinary Auth/Access/Realm world; no semantic projection runner is started. */
export async function realmBoardWorld() {
  const db = await openGrowthDatabase();
  db.pool.options.max = 1;
  const auth = await nativeFixture(db.pool);
  const kernel = testKernel({
    pool: db.pool,
    auth: { ...auth.host.service.verifier, fetch: (url, init) => auth.host.service.handler(new Request(url, init)) },
    writeRate: createWriteRateLimiter({
      secret: 'realm-board-reference-native-write-rate-secret',
      overrides: JSON.stringify({ 'new-account': { write: { maximum: 100000, seconds: 86400 } } }),
    }),
  });
  const scopes = [...new Set([...actionCatalogue(kernel).keys(), 'gate:any', 'gate:subject_identity'])].filter(
    (scope) => scope !== 'media:complete',
  );
  const clientId = 'board_reference_' + crypto.randomUUID();
  await registerTestClient(auth.host.service, { clientId, firstParty: true, scopes });
  async function person() {
    const name = 'board_' + crypto.randomUUID();
    const account = await auth.person(name);
    const signed = await auth.request('/signin', {
      email: `${name}@ordinary.test`,
      password,
      client_id: clientId,
      scope: scopes,
    });
    expect(signed.status).toBe(200);
    const token = await auth.request('/token', {}, cookies(signed));
    expect(token.status).toBe(200);
    return { accountId: account.accountId, bearer: ((await token.json()) as { access_token: string }).access_token };
  }
  const owner = await person();
  await bootstrapGovernance(db.pool, owner.accountId);
  await bootstrapRelease(db.pool, bundledRelease);
  await setupContent(db.pool);
  async function call(
    method: string,
    path: string,
    body?: unknown,
    options: { key?: string; bearer?: string; headers?: Record<string, string> } = {},
  ) {
    const response = await kernel.handle(
      new Request('http://kernel.test' + path, {
        method,
        headers: {
          authorization: 'Bearer ' + (options.bearer ?? owner.bearer),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(method === 'GET' ? {} : { [IDEMPOTENCY_HEADER]: JSON.stringify(options.key ?? crypto.randomUUID()) }),
          ...options.headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    const text = await response.text();
    return { response, value: text ? (JSON.parse(text) as Record<string, any>) : {}, text };
  }
  async function checked(method: string, path: string, body: unknown, status = 201, options = {}) {
    const result = await call(method, path, body, options);
    expect({
      status: result.response.status,
      ...(result.response.status === status ? {} : { path, body, value: result.value }),
    }).toEqual({ status });
    return result.value;
  }
  for (const action of [
    'subject:create',

    'realm:create',
    'context:adopt',
    'context:accept',
    'statement:propose',
    'moderation:hide',
    'subject:batch_write',
    'source_fence:takedown',
    'subject:merge',
    'gate:subject_identity',
  ]) {
    await checked('POST', '/v1/grants', {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: owner.accountId },
      actions: [action],
      valid: '(,)',
    });
  }
  async function subject(type: string, scheme?: string) {
    const result = await checked('POST', '/v1/subjects', {
      type,
      labels: { en: 'Fixed native board reference' },
      ...(scheme
        ? {
            statements: {
              'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: scheme } }],
            },
          }
        : {}),
    });
    return result.subject.id as string;
  }
  const schemeId = await subject('skos:ConceptScheme');
  const conceptId = await subject('skos:Concept', schemeId);
  const realm = (
    await checked('POST', '/v1/realms', {
      title: 'Native board Realm',
      summary: 'Native board Realm',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    })
  ).realm;
  db.pool.options.max = 1;
  async function board(id = conceptId, key = crypto.randomUUID(), bearer = owner.bearer) {
    return call(
      'POST',
      `/v1/realms/${realm.realmId}/audiences`,
      { conceptId: id, title: 'Native Concept board', visibility: 'published' },
      { key, bearer },
    );
  }
  return {
    person,
    db,
    kernel,
    owner,
    realm,
    schemeId,
    conceptId,
    call,
    checked,
    subject,
    board,
    routeKey: testRouteKey(),
    async close() {
      try {
        await auth.close();
      } finally {
        await db.close();
      }
    },
  };
}
