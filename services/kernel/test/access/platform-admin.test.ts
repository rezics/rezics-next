import { expect, test } from 'bun:test';
import { exportJWK, generateKeyPair } from 'jose';
import {
  PLATFORM_ADMIN_PROFILE,
  freshPlatformAdmin,
  type AdminAccount,
  type AdminRequest,
} from '@rezics/auth-contract';
import { authenticator } from '../../../auth/test/support/passkey-authenticator.ts';
import { createPool } from '../../src/database/pool.ts';
import { cloneAuthDatabase } from '../support/auth-database.ts';
import governance from '../../src/access/platform-governance.json';

await import('reylo/register');
const { nativeFixture, issuer, cookies, password, actionDeclarations } =
  await import('./native-account-bindings-fixture.ts');
const { bootstrapGovernance, PLATFORM_RESOURCE } = await import('../../src/access/bootstrap-governance.ts');
const { readVaultGeneration } = await import('../../src/access/gates/vault-admission.ts');

test('the management profile expires at five minutes and rejects ordinary or enlarged sessions', () => {
  const proof = {
    ...PLATFORM_ADMIN_PROFILE,
    account_id: Bun.randomUUIDv7(),
    scope: [...PLATFORM_ADMIN_PROFILE.scope],
    amr: ['pop', 'otp', 'mfa'],
    authn_epoch: 1,
    auth_time: 100,
  };
  expect(freshPlatformAdmin(proof, 399)).toBe(true);
  expect(freshPlatformAdmin(proof, 400)).toBe(false);
  expect(freshPlatformAdmin(proof, 99)).toBe(false);
  expect(freshPlatformAdmin({ ...proof, amr: ['pwd', 'otp', 'mfa'] }, 101)).toBe(false);
  expect(freshPlatformAdmin({ ...proof, scope: [...proof.scope, 'client:manage'] }, 101)).toBe(false);
});

test('verified governor manages direct grants and lifecycle through Account, losing access with the role', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const pair = await generateKeyPair('ES256', { extractable: true });
  const f = await nativeFixture(pool, undefined, {
    database: await cloneAuthDatabase('platform_admin'),
    privateKey: { ...(await exportJWK(pair.privateKey)), kid: 'admin-test' },
    actions: actionDeclarations(PLATFORM_ADMIN_PROFILE.scope),
  });
  try {
    const governor = await f.person('platform_governor');
    const viewerId = governor.accountId;
    const { accountId } = await f.person('platform_member');
    const path = '/platform-admin';
    const session = { operation: 'session' } as const;
    expect((await f.request(path, session)).status).toBe(401);
    expect((await f.request(path, session, governor.headers)).status).toBe(401);
    expect((await f.request('/signin', { ...PLATFORM_ADMIN_PROFILE, account_id: viewerId, password })).status).toBe(
      401,
    );

    const key = authenticator();
    const registration = await f.request('/passkeys/register/options', {}, governor.headers);
    const ceremony = new Headers({
      cookie: `${governor.headers.get('cookie')}; ${cookies(registration).get('cookie')}`,
    });
    const enrollment = await f.request(
      '/passkeys/register',
      {
        name: 'Platform',
        response: key.registration(await registration.json(), true, issuer),
      },
      ceremony,
    );
    expect(enrollment.status).toBe(201);
    const challenge = await f.request('/signin/passkey/options', {});
    const verified = await f.request(
      '/signin/passkey',
      {
        ...PLATFORM_ADMIN_PROFILE,
        response: key.assertion(await challenge.json(), true, issuer),
      },
      cookies(challenge),
    );
    expect(verified.status).toBe(200);
    const headers = cookies(verified);
    const admin = (body: AdminRequest) => f.request(path, body, headers);
    expect((await f.request('/token', {}, headers)).status).toBe(401);
    expect((await admin(session)).status).toBe(403);
    await bootstrapGovernance(pool, viewerId);
    expect(await (await f.request('/account-identity', { activity: true }, headers)).json()).toMatchObject({
      governor: true,
    });
    expect((await admin(session)).status).toBe(200);
    expect(
      (
        await f.host.handler(
          new Request(issuer + path, {
            method: 'POST',
            headers: {
              cookie: headers.get('cookie')!,
              origin: 'https://foreign.test',
              'content-type': 'application/json',
            },
            body: JSON.stringify(session),
          }),
        )
      ).status,
    ).toBe(403);

    const lookup = async (identity: string) => {
      const response = await admin({ operation: 'lookup', identity, viewerId });
      expect(response.status).toBe(200);
      return ((await response.json()) as { account: AdminAccount }).account;
    };
    const review = async (identity: string) => {
      const account = await lookup(identity);
      return { accountId: account.accountId, revision: account.revision, viewerId, key: crypto.randomUUID() };
    };
    const reason = 'private case reference';
    expect((await admin({ ...(await review(viewerId)), operation: 'suspend', reason })).status).toBe(403);
    expect(
      (await admin({ ...(await review(viewerId)), operation: 'grant', product: 'account_authenticator' })).status,
    ).toBe(200);
    expect(
      (await admin({ ...(await review(viewerId)), operation: 'revoke', product: 'account_authenticator' })).status,
    ).toBe(400);
    // An independently granted product changes the revision even when the requested gate is still closed.
    const before = await review(accountId);
    const change = async (operation: 'grant' | 'revoke', product: keyof AdminAccount['grants'], target = accountId) =>
      expect((await admin({ ...(await review(target)), operation, product })).status).toBe(200);
    await change('grant', 'realm_discussion_classification');
    expect((await admin({ ...before, operation: 'grant', product: 'realm_book_labels' })).status).toBe(409);
    expect((await lookup(accountId)).grants).toMatchObject({
      realm_discussion_classification: true,
      realm_book_labels: false,
    });
    await change('grant', 'realm_book_labels');
    await change('revoke', 'realm_discussion_classification');
    expect((await lookup(accountId)).grants).toMatchObject({
      realm_discussion_classification: false,
      realm_book_labels: true,
    });
    await change('revoke', 'realm_book_labels');

    // The existing governor session can enroll a text reader and withdraw execution alone.
    await change('grant', 'interactive_post_read');
    await change('grant', 'interactive_post_run');
    await change('revoke', 'interactive_post_run');
    expect((await lookup(accountId)).grants).toMatchObject({
      interactive_post_read: true,
      interactive_post_run: false,
      interactive_post_author: false,
      interactive_post_review: false,
    });
    await change('revoke', 'interactive_post_read');

    // This installation has no hosted provider. A governor can still retire just the agent grant.
    await change('grant', 'economy');
    expect((await lookup(accountId)).grants).toMatchObject({ economy: true, platform_agent: false });
    await change('grant', 'platform_agent');
    const staleRemoval = await review(accountId);
    await change('revoke', 'platform_agent');
    await change('grant', 'platform_agent');
    expect((await admin({ ...staleRemoval, operation: 'revoke', product: 'platform_agent' })).status).toBe(409);
    // My account uses the same reviewed gate administration, including for products outside the profile's scopes.
    await change('grant', 'economy', viewerId);
    await change('grant', 'platform_agent', viewerId);
    await change('revoke', 'platform_agent', viewerId);
    expect((await lookup(viewerId)).grants).toMatchObject({ economy: true, platform_agent: false });
    await change('revoke', 'economy', viewerId);
    expect((await lookup(viewerId)).grants.economy).toBe(false);
    expect((await lookup(accountId)).grants).toMatchObject({ economy: true, platform_agent: true });
    await change('revoke', 'platform_agent');
    expect((await lookup(accountId)).grants).toMatchObject({ economy: true, platform_agent: false });
    await change('revoke', 'economy');

    const initial = await review('@Platform_member');
    expect(initial.accountId).toBe(accountId);
    expect((await admin({ ...initial, operation: 'grant', product: 'vault' })).status).toBe(200);
    const vault = () => readVaultGeneration(pool, accountId, Date.now() + 3000);
    const previous = await vault();
    expect(previous).toBeString();
    expect((await admin({ ...initial, operation: 'suspend', reason })).status).toBe(409);
    expect((await admin({ ...(await review(accountId)), operation: 'suspend', reason })).status).toBe(200);
    expect(await vault()).toBeNull();
    expect((await admin({ ...(await review(accountId)), operation: 'reinstate', reason })).status).toBe(200);
    expect(await vault()).toBeString();
    expect(await vault()).not.toBe(previous);
    expect((await admin({ ...(await review(accountId)), operation: 'revoke', product: 'vault' })).status).toBe(200);
    expect(await vault()).toBeNull();
    const audit = { operation: 'audit', targetId: accountId, viewerId, cursor: null } as const;
    const activity = await admin(audit);
    expect(activity.headers.get('cache-control')).toContain('no-store');
    const log = await activity.json();
    expect(JSON.stringify(log)).not.toContain(reason);
    for (const action of [
      'access.grant.create',
      'access.account.suspend',
      'access.account.reinstate',
      'access.grant.revoke',
    ])
      expect(log.items).toContainEqual(expect.objectContaining({ action, actorId: viewerId, targetId: accountId }));

    // Same verified session, no remaining role. Revocation uses the ordinary native authority.
    const pending = await review(accountId);
    const clientId = 'admin-test-grantor';
    await f.host.service.internal.registerClient({ clientId, firstParty: true, scopes: governance.actions });
    const signIn = await f.request('/signin', {
      account_id: viewerId,
      client_id: clientId,
      scope: governance.actions,
      password,
    });
    const token = await (await f.request('/token', {}, cookies(signIn))).json();
    const context = { pool, deadline: Date.now() + 10_000 };
    const actor = await f.access.authenticate(token.access_token, context);
    await f.bindings.grants.revokeRole(
      { ...context, actor },
      {
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account', id: viewerId },
        role: governance.role,
        valid: '(,)',
        key: crypto.randomUUID(),
      },
    );
    expect((await admin(audit)).status).toBe(403);
    expect((await admin({ ...pending, operation: 'grant', product: 'vault' })).status).toBe(403);
    expect(await vault()).toBeNull();
  } finally {
    try {
      await f.close();
    } finally {
      await pool.end();
    }
  }
}, 300_000);
