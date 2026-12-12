import { createAuthHost, type AuthService } from '@rezics/auth';
import { bundledRelease } from '@rezics/definitions/bundled';
import { exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import { createAuthBindings } from '../../../src/access/auth-bindings.ts';
import { bootstrapGovernance } from '../../../src/access/bootstrap-governance.ts';
import { createAccess } from '../../../src/access/index.ts';
import { createRegistrationProofBindings } from '../../../src/access/registration-proof.ts';
import { createWriteRateLimiter } from '../../../src/access/write-rate.ts';
import { createPool } from '../../../src/database/pool.ts';
import { createKernel } from '../../../src/http/kernel.ts';
import { actionCatalogue } from '../../../src/http/request.ts';
import { bootstrapRelease } from '../../../src/semantic/definitions.ts';
import { cloneAuthDatabase } from '../../support/auth-database.ts';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';
import { createRegistrationPorts } from '../../support/registration-ports.ts';
import { realmTokens } from './realm-http.ts';

type Options = {
  name: string;
  domain: string;
  key: number;
  connectionTimeoutMillis?: number;
};

// HTTP suites exercise the registration workflow, including the native pending account proof.
export async function openRealmHost({ name, domain, key, connectionTimeoutMillis }: Options) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const admin = new Pool({ connectionString: url });
  const pool = createPool(url, connectionTimeoutMillis ? { connectionTimeoutMillis } : {});
  pool.options.max = 1;
  let database: Awaited<ReturnType<typeof cloneAuthDatabase>> | undefined;
  let authPool: Pool | undefined;
  let host: Awaited<ReturnType<typeof createAuthHost>> | undefined;
  const close = () =>
    closeDatabaseResources(
      () => (host ? host.stop() : authPool?.end()),
      () => database?.close(),
      () => pool.end(),
      () => admin.end(),
    );
  try {
    database = await cloneAuthDatabase(name.replaceAll('-', '_'));
    authPool = new Pool({ connectionString: database.url });
    const issuer = `https://${name}.auth.test`;
    const audience = `https://${name}.api.test`;
    const clientId = `${name}-client`;
    const password = `${name} registration password with enough entropy`;
    const routeKey = new Uint8Array(32).fill(key);
    const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(key + 1)]]) };
    const signingKey = {
      ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
      kid: name,
    };
    let service: AuthService;
    const kernel = createKernel({
      pool,
      routeKey,
      tokens,
      receiptKeys: testReceiptKeys(),
      access: (config) =>
        createAccess({
          ...config,
          auth: {
            issuer,
            audience,
            jwksUrl: `${issuer}/.well-known/jwks.json`,
            fetch: async (input, init) => service.handler(new Request(input, init)),
          },
        }),
      writeRate: createWriteRateLimiter({
        secret: `${name}-private-write-rate-secret-32bytes`,
        overrides: JSON.stringify({
          anonymous: { write: { maximum: 100000, seconds: 86400 } },
          'new-account': { write: { maximum: 100000, seconds: 86400 } },
        }),
      }),
    });
    const scopes = [...actionCatalogue(kernel).keys()].filter((scope) => scope !== 'media:complete');
    const registration = createRegistrationProofBindings({ pool, referenceKeys: tokens });
    const { ports } = createRegistrationPorts({ pool, authPool, routeKey, referenceKeys: tokens });
    const active = await createAuthHost({
      database: authPool,
      systemDatabasePool: authPool,
      issuer,
      audience,
      secret: `${name}-auth-persistent-secret-32bytes`,
      signing: { activeKid: signingKey.kid, privateKeys: [signingKey] },
      trustedAccess: createAuthBindings({
        pool,
        ...registration,
        verifyPendingIdentity: registration.verifyNativePendingIdentity,
      }),
      access: ports,
      stagingKey: new Uint8Array(32).fill(key + 2),
      maintenanceSchedule: '0 0 1 1 *',
      executorId: `${name}-executor`,
    });
    host = active;
    service = active.service;
    await service.internal.registerClient({ clientId, firstParty: true, scopes });
    await active.start();
    const issue = realmTokens(() => service, issuer, clientId, password);
    return {
      kernel,
      admin,
      pool,
      close,
      async person(handle: string) {
        const email = `${handle}@${domain}.test`;
        const { accountId } = await active.workflows.register({ key: handle, handle, email, password });
        return { accountId, bearer: await issue(email, scopes) };
      },
      async bootstrap(accountId: string) {
        await bootstrapGovernance(pool, accountId);
        await bootstrapRelease(pool, bundledRelease);
      },
    };
  } catch (error) {
    try {
      await close();
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], 'Realm host setup and cleanup failed', { cause: error });
    }
    throw error;
  }
}

export type RealmHost = Awaited<ReturnType<typeof openRealmHost>>;
export type Person = Awaited<ReturnType<RealmHost['person']>>;
