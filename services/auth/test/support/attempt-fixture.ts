import { trackQueries } from './query-drain.ts';
import { trustedAccessPorts } from './trusted-access.ts';
import { expect, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import { betterAuth } from 'better-auth';
import { betterAuthOptions } from '../../src/better-auth.ts';
import { nativeAttemptRequest, withAuthTransport } from '../../src/rate-limit.ts';
import { testDatabase } from '../../scripts/database.ts';
import { runPlacedTests } from '../../scripts/placed-tests.ts';
import {
  createAuthService,
  createRecoveryEstablishmentVerifier,
  type AccessAccount,
  type AuthService,
  type AuthServiceOptions,
} from '../../src/index.ts';

// Better Auth reads production defaults during module initialization. Give each
// suite a fresh module graph and its own placed database, loading only that file.
export function productionAttempts(name: string, file: string) {
  test(
    name,
    async () => {
      const child = await runPlacedTests([process.execPath, 'test', file], {
        cwd: import.meta.dir + '/../..',
        env: { ...process.env, NODE_ENV: 'production', AUTH_ATTEMPT_TEST_CHILD: '1' },
      });
      if (child.output) console.info(child.output);
      expect(child.code).toBe(0);
    },
    120000,
  );
}

export async function attemptFixture() {
  const db = testDatabase();
  const pool = new Pool({ connectionString: db.url });
  const drain = trackQueries(pool);
  const account: AccessAccount = {
    accountId: 'attempt-person',
    kind: 'actor',
    state: 'pending',
    authnEpoch: 1,
    automated: false,
  };
  const key = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(key.privateKey)), kid: 'attempt-signer', alg: 'ES256' };
  const deliveries: string[] = [];
  const options: AuthServiceOptions = {
    database: pool,
    issuer: 'https://attempt.auth.test',
    audience: 'https://attempt.api.test',
    secret: 'attempt-only-persistent-secret-with-at-least-32-bytes',
    signing: { activeKid: jwk.kid, privateKeys: [jwk] },
    trustedAccess: trustedAccessPorts({
      async readFencedAccount(id) {
        return (await this.readAccount(id)) ?? (await this.readRecoveryAccount!(id));
      },
      async readAccount(id) {
        return id === account.accountId ? account : null;
      },
      async readRecoveryAccount(id) {
        return id === account.accountId ? account : null;
      },
      async authorizeProvisioning() {
        return { accountId: account.accountId };
      },
      async authorizeRecovery({ accountId, proofEpoch }) {
        if (accountId !== account.accountId || proofEpoch !== account.authnEpoch) throw new Error('Stale recovery');
        account.authnEpoch++;
        return { receiptId: `recovery-${account.authnEpoch}`, accountId, minimumAuthnEpoch: account.authnEpoch };
      },
      async completeRecovery(reference) {
        const evidence = await createRecoveryEstablishmentVerifier({ database: pool }).resolve(reference);
        expect(evidence?.accountId).toBe(account.accountId);
        expect(evidence?.authnEpoch).toBe(account.authnEpoch);
      },
    }),
    recoveryDelivery: {
      async deliver({ token }) {
        deliveries.push(token);
      },
    },
  };
  const first = await createAuthService(options);
  await first.internal.provisionPassword({
    authorization: 'approved',
    email: 'attempt@example.test',
    password: 'correct horse battery staple',
  });
  account.state = 'active';
  await first.internal.registerClient({ clientId: 'attempt-web', firstParty: true, scopes: ['read'] });
  const secondPool = new Pool({ connectionString: db.url });
  const second = await createAuthService({ ...options, database: secondPool });
  let peer = '192.0.2.1';
  const native = betterAuth(betterAuthOptions(pool, options.issuer, options.secret));
  function request(target: AuthService, path: string, body: unknown, headers: Record<string, string> = {}) {
    return withAuthTransport(peer, () =>
      target.handler(
        new Request(`${options.issuer}${path}`, {
          method: 'POST',
          headers: { origin: options.issuer, 'content-type': 'application/json', ...headers },
          body: JSON.stringify(body),
        }),
      ),
    );
  }
  return {
    pool,
    options,
    first,
    second,
    account,
    deliveries,
    drain,
    mailKey() {
      return createHmac('sha256', options.secret)
        .update(JSON.stringify(['auth-recovery-mail-v1', account.accountId]))
        .digest('hex');
    },
    request,
    get peer() {
      return peer;
    },
    setPeer(value: string) {
      peer = value;
    },
    counterKey(path: string) {
      return createHmac('sha256', options.secret)
        .update(JSON.stringify([options.issuer, `${peer}|${path}`]))
        .digest('hex');
    },
    native(path: string, body: unknown, headers: Record<string, string> = {}) {
      return withAuthTransport(peer, () => {
        const request = new Request(options.issuer, {
          method: 'POST',
          headers: { origin: options.issuer, 'content-type': 'application/json', ...headers },
        });
        return native.handler(
          new Request(nativeAttemptRequest(request, options.issuer, path), { body: JSON.stringify(body) }),
        );
      });
    },
    signin(target: AuthService, password = 'correct horse battery staple') {
      return request(target, '/signin', {
        email: 'attempt@example.test',
        password,
        client_id: 'attempt-web',
        scope: ['read'],
      });
    },
    async effects() {
      const tables = [
        'account',
        'session',
        'verification',
        'auth_recovery',
        'auth_effect_receipt',
        'auth_key_assertion',
      ];
      return Promise.all(
        tables.map(
          async (table) =>
            (
              await pool.query(
                `SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]') AS rows FROM ${table} t`,
              )
            ).rows,
        ),
      );
    },
    async close() {
      await secondPool.end();
      await pool.end();
      db.close();
    },
  };
}
