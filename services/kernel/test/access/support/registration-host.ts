import { expect } from 'bun:test';
import { createAuthHost } from '@rezics/auth';
import { Pool } from 'pg';
import { decodeJwt, exportJWK, generateKeyPair } from 'jose';
import { createAuthBindings } from '../../../src/access/auth-bindings.ts';
import { readAssignment } from '../../../src/access/delegation-commands.ts';
import { createRegistrationProofBindings } from '../../../src/access/registration-proof.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { cloneAuthDatabase } from '../../support/auth-database.ts';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import { createRegistrationPorts } from '../../support/registration-ports.ts';
import { cookies } from '../native-account-bindings-fixture.ts';

export type RegisteredPerson = { accountId: string; email: string; bearer: string; scopes: readonly string[] };

/** Each caller owns a separate Auth database and signs in through its registered first-party client. */
export function registrationHost(
  scenario: string,
  keyBase: number,
  { domain = scenario, origin = scenario }: { domain?: string; origin?: string } = {},
) {
  const issuer = `https://${origin}.auth.test`;
  const audience = `https://${origin}.api.test`;
  const clientId = `${scenario}-client`;
  const password = 'native registration fixture password';
  const routeKey = new Uint8Array(32).fill(keyBase);
  const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(keyBase + 1)]]) };

  const jwksUrl = `${issuer}/.well-known/jwks.json`;
  const auth = {
    issuer,
    audience,
    jwksUrl,
    fetch: async () => host.service.handler(new Request(jwksUrl)),
  };
  let pool: Pool;
  let scopes: readonly string[];
  let authDatabase: Awaited<ReturnType<typeof cloneAuthDatabase>>;
  let authPool: Pool;
  let host: Awaited<ReturnType<typeof createAuthHost>>;

  async function start(kernelPool: Pool, clientScopes: string[]) {
    pool = kernelPool;
    scopes = clientScopes;
    authDatabase = await cloneAuthDatabase(scenario.replaceAll('-', '_'));
    authPool = new Pool({ connectionString: authDatabase.url });
    const signingKey = {
      ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
      kid: scenario,
    };
    // Register through native human ports without adding unmounted operator actions.
    const registration = createRegistrationProofBindings({ pool, referenceKeys: tokens });
    const { ports, internal: lifecycle } = createRegistrationPorts({
      pool,
      authPool,
      routeKey,
      referenceKeys: tokens,
    });
    host = await createAuthHost({
      database: authPool,
      systemDatabasePool: authPool,
      issuer,
      audience,
      secret: `${scenario}-auth-persistent-secret-32bytes`,
      signing: { activeKid: signingKey.kid, privateKeys: [signingKey] },
      trustedAccess: {
        ...createAuthBindings({
          pool,
          ...registration,
          verifyPendingIdentity: registration.verifyNativePendingIdentity,
        }),
        readAssignment: (reference, actorId) => readAssignment(pool, reference, actorId),
      },
      access: ports,
      stagingKey: new Uint8Array(32).fill(keyBase + 2),
      maintenanceSchedule: '0 0 1 1 *',
      executorId: `${scenario}-executor`,
    });
    await host.service.internal.registerClient({ clientId, firstParty: true, scopes: clientScopes });
    await host.start();
    return lifecycle;
  }

  async function close() {
    await closeDatabaseResources(
      () => host?.stop(),
      async () => {
        if (authPool && !authPool.ending && !authPool.ended) await authPool.end();
      },
      () => authDatabase?.close(),
    );
  }

  async function tokenFrom(cookie: string, requestedBy?: string) {
    return host.service.handler(
      new Request(`${issuer}/token`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json', cookie },
        body: JSON.stringify(requestedBy === undefined ? {} : { requested_by: requestedBy }),
      }),
    );
  }

  async function establish(email: string, scope = scopes, requestedBy?: string) {
    const signed = await host.service.handler(
      new Request(`${issuer}/signin`, {
        method: 'POST',
        headers: { origin: issuer, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password, client_id: clientId, scope }),
      }),
    );
    const cookie = cookies(signed).get('cookie') ?? '';
    if (signed.status !== 200) return { status: signed.status, cookie, bearer: '' };
    if (!cookie) throw new Error('Auth sign-in did not return a session cookie');
    const response = await tokenFrom(cookie, requestedBy);
    expect(response.status).toBe(200);
    const bearer = ((await response.json()) as { access_token: string }).access_token;
    if (requestedBy) expect(decodeJwt(bearer).requested_by).toBe(requestedBy);
    return { status: signed.status, cookie, bearer };
  }

  async function issue(email: string, scope = scopes, requestedBy?: string) {
    const session = await establish(email, scope, requestedBy);
    expect(session.status).toBe(200);
    return session.bearer;
  }

  async function person(name: string, scope = scopes): Promise<RegisteredPerson> {
    const email = `${name}@${domain}.test`;
    const result = await host.workflows.register({ key: name, handle: name, email, password });
    return { accountId: result.accountId, email, bearer: await issue(email, scope), scopes: scope };
  }

  // A real assignment is the fixture input. Auth resolves it again before issuing the delegated bearer.
  async function delegatedBearer(actor: RegisteredPerson, principalId: string) {
    const route = routeOf(principalId);
    if (route === null) throw new Error('Expected a routeable principal');
    const requestId = newId(route);
    await pool.query(
      `INSERT INTO access.principal_assignment
         (route, principal_id, creator_principal_id, request_id, assigned_actor_id, valid, transaction_id)
       VALUES ($1, $2, $2, $3, $4, '(,)', $5)`,
      [route, principalId, requestId, actor.accountId, Bun.randomUUIDv7()],
    );
    return issue(actor.email, actor.scopes, `urn:rezics:request:${principalId}:${requestId}`);
  }

  async function registerClient(input: Parameters<typeof host.service.internal.registerClient>[0]) {
    await host.service.internal.registerClient(input);
    return { password, send: (request: Request) => host.service.handler(request) };
  }

  return { auth, routeKey, tokens, start, close, establish, tokenFrom, issue, person, delegatedBearer, registerClient };
}
