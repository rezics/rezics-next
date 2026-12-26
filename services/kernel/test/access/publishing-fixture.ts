import { expect } from 'bun:test';
import { PUBLISHER_SCOPES } from '@rezics/auth-contract';
import type { PublishingGrantInput } from '@rezics/access';
import { createAccess } from '../../src/access/index.ts';
import { createPublishingGrant } from '../../src/access/publishing-grants.ts';
import { readPublishingGrants } from '../../src/access/publishing-read.ts';
import { cookies, issuer, type nativeFixture, password } from './native-account-bindings-fixture.ts';

/** Existing lifecycle suites exercise their real principals. A separate client
 * supplies the two website scopes without broadening the management profile. */
export async function publishingFixture(f: Awaited<ReturnType<typeof nativeFixture>>) {
  const scope = ['publishing_grant:manage', 'publishing_grant:read'];
  const client = 'publishing-fixture';
  await f.host.service.internal.registerClient({
    clientId: client,
    firstParty: true,
    scopes: scope,
    mode: 'create-or-match',
  });
  const access = createAccess({
    actions: new Map(
      [...scope, ...PUBLISHER_SCOPES].map((action) => [
        action,
        { anonymous: false, ...(action.startsWith('publishing_grant:') ? { authority: 'own-account' as const } : {}) },
      ]),
    ),
    auth: {
      issuer,
      audience: 'https://ordinary.api.test',
      jwksUrl: issuer + '/.well-known/jwks.json',
      fetch: async () => f.request('/.well-known/jwks.json'),
    },
  });
  const dependencies = { pool: f.pool, access };
  const authenticate = async (headers: Headers) => {
    const response = await f.request('/token', {}, headers);
    expect(response.status).toBe(200);
    const { access_token } = (await response.json()) as { access_token: string };
    const boundary = { pool: f.pool, deadline: Date.now() + 10_000 };
    const actor = await access.authenticate(access_token, boundary);
    if (actor.kind !== 'account') throw new Error('Expected authenticated publisher');
    return { ...boundary, actor };
  };
  const as = async (account_id: string) => {
    const login = await f.request('/signin', { account_id, password, client_id: client, scope });
    expect(login.status).toBe(200);
    return authenticate(cookies(login));
  };
  return {
    as,
    authenticate,
    dependencies,
    async issue(accountId: string, grant: Pick<PublishingGrantInput, 'recipient' | 'pairing' | 'expectedOperatorId'>) {
      const created = await createPublishingGrant(dependencies, await as(accountId), {
        accountId,
        key: crypto.randomUUID(),
        grant: {
          ...grant,
          placeId: '00000000-0000-8000-8000-000000000000',
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          actions: ['post:create'],
        },
      });
      return { accountId, grantId: created.value.requestedBy.split(':').at(-1)! };
    },
    read: async (accountId: string, grant: { accountId: string; grantId: string }) =>
      (await readPublishingGrants(access, await as(accountId), grant)).grants[0]!,
  };
}
