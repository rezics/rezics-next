import { randomUUID } from 'node:crypto';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { Pool } from 'pg';
import { createAccess, type AccessConfig } from '../../src/access/index.ts';
import { deriveAccess } from '../../src/access/derived-access.ts';
import { validResource } from '../../src/access/grant-command.ts';
import type { AuthenticationConfig } from '../../src/access/authenticate.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { accessCommandAuthorization, type Access, type Resource } from '../../src/request/access.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
export type RealAccessCheck = {
  persona: string;
  action: string;
  resource: { route: number; id: string };
};
export type RealAccessFixture<Persona extends string> = {
  auth: AuthenticationConfig;
  access(config: AccessConfig): Access;
  writeRate: ReturnType<typeof createWriteRateLimiter>;
  bearer(persona: Persona): string;
  bearerFor(persona: Persona, scopes: readonly string[]): Promise<string>;
  renew(persona: Persona): Promise<void>;
  refreshBearer(persona: Persona): Promise<string>;
  grant(resource: Resource, persona: Persona, action: string): Promise<void>;
  revoke(resource: Resource, persona: Persona, action: string): Promise<void>;
  checks: RealAccessCheck[];
  readChecks: RealAccessCheck[];
};
export async function createRealAccess<const Personas extends Readonly<Record<string, string>>>(
  admin: Pool,
  accounts: Personas,
  actions: readonly string[],
  options: {
    clock?: () => Date;
    credentialClock?: () => Date;
    clientId?: string;
    /** Personas whose account the production registration path already created (see identity-registration.ts).
     * Their rows are not inserted raw, so their handle claims emit discovery events. */
    registered?: readonly (keyof Personas & string)[];
  } = {},
): Promise<RealAccessFixture<keyof Personas & string>> {
  configureTestReceiptKeys(admin);
  type Persona = keyof Personas & string;
  const registered = new Set<string>(options.registered ?? []);
  const accountById = new Map(Object.entries(accounts).map(([persona, accountId]) => [accountId, persona]));
  const signing = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(signing.publicKey)), kid: 'semantic-real-access', alg: 'ES256' };
  const auth = {
    issuer: 'https://auth.example.test',
    audience: 'https://api.rezics.test',
    jwksUrl: 'https://auth.example.test/jwks',
    fetch: async () => Response.json({ keys: [jwk] }),
  };
  const bearers = new Map<Persona, string>();
  async function mintBearer(persona: Persona, scopes: readonly string[] = actions): Promise<string> {
    const accountId = accounts[persona];
    if (!accountId) throw new Error(`Unknown fixture persona ${persona}`);
    const issued = options.credentialClock?.() ?? new Date();
    if (!Number.isFinite(issued.getTime())) throw new Error('Invalid credential clock');
    const issuedAt = Math.floor(issued.getTime() / 1000);
    return new SignJWT({
      client_id: options.clientId ?? 'web',
      scope: scopes.join(' '),
      authn_epoch: 1,
      auth_time: issuedAt,
      amr: ['pwd'],
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'semantic-real-access', typ: 'at+jwt' })
      .setIssuer(auth.issuer)
      .setAudience(auth.audience)
      .setSubject(accountId)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + 5 * 60)
      .sign(signing.privateKey);
  }
  async function renew(persona: Persona): Promise<void> {
    bearers.set(persona, await mintBearer(persona));
  }
  for (const [persona, accountId] of Object.entries(accounts) as [Persona, string][]) {
    const route = routeOf(accountId);
    if (route === null) throw new Error(`Invalid account id for persona ${persona}`);
    if (!registered.has(persona))
      await admin.query(
        "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
        [route, accountId],
      );
    await renew(persona);
  }
  const checks: RealAccessCheck[] = [];
  const readChecks: RealAccessCheck[] = [];
  const access = (config: AccessConfig): Access => {
    const real = createAccess({ ...config, auth });
    // Batch reads resolve the native Access root, including through derived adapters.
    const prepare = real.prepareReadDecisions?.bind(real);
    if (prepare) {
      real.prepareReadDecisions = async (input) => {
        const prepared = await prepare(input);
        return Object.freeze({
          ...prepared,
          async decide(...args: Parameters<typeof prepared.decide>) {
            const result = await prepared.decide(...args);
            const request = args[1];
            if (request.action.endsWith(':read')) {
              for (const id of request.ids) {
                const route = routeOf(id);
                if (route !== null)
                  readChecks.push({
                    persona:
                      input.actor.kind === 'account'
                        ? (accountById.get(input.actor.accountId) ?? 'unknown')
                        : 'anonymous',
                    action: request.action,
                    resource: { route, id },
                  });
              }
            }
            return result;
          },
        });
      };
    }
    return deriveAccess(real, {
      async authenticate(reference, context) {
        configureTestReceiptKeys(context.pool);
        return real.authenticate(reference, context);
      },
      async authorize(client, actor, action, resource, evidence, time) {
        const check = {
          persona: actor.kind === 'account' ? (accountById.get(actor.accountId) ?? 'unknown') : 'anonymous',
          action,
          resource: { route: resource.route, id: resource.id },
        };
        if (action.endsWith(':read')) readChecks.push(check);
        else checks.push(check);
        return real.authorize(client, actor, action, resource, evidence, time);
      },
    });
  };
  async function grant(resource: Resource, persona: Persona, action: string): Promise<void> {
    if (!validResource(resource)) throw new TypeError('Fixture grant requires the resource ID home route');
    const accountId = accounts[persona];
    await admin.query(
      `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
VALUES ($1,$2,$3,$4,'(,)',$3) ON CONFLICT DO NOTHING`,
      [resource.route, resource.id, accountId, action],
    );
  }
  async function revoke(resource: Resource, persona: Persona, action: string): Promise<void> {
    if (!validResource(resource)) throw new TypeError('Fixture revoke requires the resource ID home route');
    await admin.query(
      `DELETE FROM access.resource_grant
WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action=$4`,
      [resource.route, resource.id, accounts[persona], action],
    );
  }
  return {
    auth,
    access,
    writeRate: createWriteRateLimiter({ secret: 'semantic-real-access-test-secret' }),
    bearer(persona) {
      const bearer = bearers.get(persona);
      if (!bearer) throw new Error(`No bearer token for persona ${persona}`);
      return bearer;
    },
    bearerFor: (persona, scopes) => mintBearer(persona, scopes),
    grant,
    revoke,
    renew,
    refreshBearer: (persona) => mintBearer(persona),
    checks,
    readChecks,
  };
}

/** Use the same verified subject creation authority as the internal communal identity writer. */
export async function subjectIdentityEditor<Persona extends string>(
  pool: Pool,
  real: RealAccessFixture<Persona>,
  persona: Persona,
  resource: Resource = { route: 0, id: GLOBAL_CONTEXT },
) {
  const access = real.access({ actions: new Map([['subject:create', { anonymous: false }]]) });
  const context = { pool, deadline: Date.now() + 60_000 };
  const actor = await access.authenticate(real.bearer(persona), context);
  if (actor.kind !== 'account') throw new Error('The identity editor fixture requires an account');
  const authorization = await accessCommandAuthorization(
    access,
    actor,
    'subject:create',
    resource,
    context,
    () => new Error('The identity editor fixture denied subject:create'),
  );
  return { actor, authorization, idempotencyKey: randomUUID(), deadline: context.deadline };
}
