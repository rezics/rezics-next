import { createAuthService } from '@rezics/auth';
import { exportJWK, generateKeyPair } from 'jose';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { readAccount } from '../../../src/access/account-data.ts';
import type { AuthenticationConfig } from '../../../src/access/authenticate.ts';
import { createAccess, type AccessConfig } from '../../../src/access/index.ts';
import { routeOf } from '../../../src/route/route.ts';
import { cloneAuthDatabase } from '../../support/auth-database.ts';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import { trustedAccessPorts } from '../../support/trusted-access.ts';
import { assertSetupResponse } from './setup-response.ts';

/** These fixtures need accounts on specific routes and separate first-party clients. */
export async function openContentHttpAuth(
  admin: Pool,
  clients: Record<string, string[]>,
  issuer: string,
  audience = 'https://api.rezics.test',
) {
  const database = await cloneAuthDatabase('content_http');
  const pool = new Pool({ connectionString: database.url });
  const close = () =>
    closeDatabaseResources(
      () => pool.end(),
      () => database.close(),
    );
  try {
    const password = 'correct horse battery staple';
    const approvals = new Set<string>();
    const key = (await generateKeyPair('ES256', { extractable: true })).privateKey;
    const kid = 'content-http';
    const service = await createAuthService({
      database: pool,
      issuer,
      audience,
      secret: 'content-http-test-only-secret-at-least-32-bytes',
      signing: { activeKid: kid, privateKeys: [{ ...(await exportJWK(key)), kid, alg: 'ES256' }] },
      trustedAccess: trustedAccessPorts({
        async readAccount(id) {
          const account = await readAccount(admin, routeOf(id)!, id);
          return (
            account && {
              accountId: id,
              kind: account.kind,
              state: account.state,
              authnEpoch: Number(account.minimumAuthnEpoch),
              automated: false,
            }
          );
        },
        async authorizeProvisioning(reference) {
          if (!approvals.delete(reference)) throw new Error('No fixture provisioning approval');
          return { accountId: reference };
        },
      }),
    });
    for (const [clientId, scopes] of Object.entries(clients))
      await service.internal.registerClient({ clientId, firstParty: true, scopes });

    async function provision(id: string) {
      await admin.query(
        "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','pending',$2)",
        [routeOf(id), id],
      );
      approvals.add(id);
      await service.internal.provisionPassword({ authorization: id, email: `${id}@example.test`, password });
      await admin.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [routeOf(id), id]);
    }
    async function post(path: string, body: unknown, cookie?: string) {
      const request = new Request(`${issuer}/${path}`, {
        method: 'POST',
        headers: {
          origin: issuer,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(randomUUID()),
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      });
      return assertSetupResponse(await service.handler(request), request, 200);
    }
    async function issue(id: string, clientId = 'web', scope = clients[clientId]) {
      const signed = await post('signin', { email: `${id}@example.test`, password, client_id: clientId, scope });
      const cookie = signed.headers
        .getSetCookie()
        .map((value) => value.split(';')[0])
        .join('; ');
      const issued = await post('token', {}, cookie);
      return ((await issued.json()) as { access_token: string }).access_token;
    }
    async function accounts(ids: string[]) {
      const bearers = new Map<string, string>();
      for (const id of ids) {
        await provision(id);
        bearers.set(id, await issue(id));
      }
      return bearers;
    }
    const auth: AuthenticationConfig = {
      issuer,
      audience,
      jwksUrl: `${issuer}/.well-known/jwks.json`,
      fetch: (url, init) => service.handler(new Request(url, init)),
    };
    return {
      authentication: auth,
      access: (config: AccessConfig) => createAccess({ ...config, auth }),
      key,
      kid,
      issue,
      provision,
      accounts,
      close,
    };
  } catch (error) {
    try {
      await close();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Content Auth setup and cleanup failed', { cause: error });
    }
    throw error;
  }
}
