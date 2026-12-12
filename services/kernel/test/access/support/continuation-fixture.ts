import { randomBytes, randomUUID } from 'node:crypto';
import {
  createAuthHost,
  createBarrierProofVerifier,
  createNativeWorkflowProofPorts,
  createProvisioningEvidenceVerifier,
} from '@rezics/auth';
import { exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import { cloneAuthDatabase } from '../../support/auth-database.ts';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import { createAccess } from '../../../src/access/index.ts';
import { createKernel } from '../../../src/http/kernel.ts';
import { createWriteRateLimiter } from '../../../src/access/write-rate.ts';
import { createNativeAccountBindings } from '../../../src/access/native-account-bindings.ts';
import { COMMITTED_CONTINUATION_ACTIONS } from '../../../src/access/committed-continuations.ts';
import { LIFECYCLE_ACTIONS } from '../../../src/access/lifecycle.ts';
import { createWorkflowApprovals, WORKFLOW_APPROVAL_ACTIONS } from '../../../src/access/workflow-approvals.ts';
import { actionDeclarations, cookies } from '../native-account-bindings-fixture.ts';

export const required = <T>(value: T | null | undefined, description: string): T => {
  if (value == null) throw new Error(description);
  return value;
};

/** Each suite owns its host, database, callers and keys. Only the Auth host restarts during cleanup recovery. */
export async function continuationFixture(openKernel: (url: string) => Pool, clock = () => new Date()) {
  const password = 'continuation-password';
  const scopes = [
    'account:manage',
    'account:read',
    'account:update',
    'account:delete',
    'account:renew_cleanup',
    'account:suspend',
    ...WORKFLOW_APPROVAL_ACTIONS.keys(),
  ].sort();
  const source = new URL(process.env.DATABASE_URL ?? '');
  if (!source.protocol) throw new Error('DATABASE_URL must name a migrated isolated kernel database');
  const suffix = randomUUID().replaceAll('-', '');
  const kernelUrl = source.href;
  const issuer = `https://continuation-${suffix}.auth.test`;
  const audience = 'https://continuation.api.test';
  const loginClient = 'continuation-login';
  const appClient = 'continuation-app';
  const routeKey = randomBytes(32);
  const referenceKeys = { current: 1, keys: new Map([[1, randomBytes(32)]]) };
  const stagingKey = randomBytes(32);
  const secret = randomBytes(48).toString('base64url');
  const actions = new Map([...LIFECYCLE_ACTIONS, ...COMMITTED_CONTINUATION_ACTIONS, ...actionDeclarations(scopes)]);
  const kernel = openKernel(kernelUrl);
  const facts = new Pool({ connectionString: kernelUrl });
  let database: Awaited<ReturnType<typeof cloneAuthDatabase>> | undefined;
  let authPool: Pool | undefined;
  /** Proofs outlive host.stop(), which ends only the pool handed to the Auth host. */
  let proofsPool: Pool | undefined;
  let host: Awaited<ReturnType<typeof createAuthHost>> | undefined;
  let bindings: ReturnType<typeof createNativeAccountBindings> | undefined;
  let approvals: ReturnType<typeof createWorkflowApprovals> | undefined;
  const executorId = `continuation-${suffix}`;
  const callers = new Map<string, Headers>();

  const readyHost = () => required(host, 'Auth host is stopped');
  const workflows = () => readyHost().workflows;
  const authService = () => readyHost().service;
  const readyBindings = () => required(bindings, 'Account bindings are not ready');
  const readyApprovals = () => required(approvals, 'Workflow approvals are not ready');
  function post(path: string, body: unknown, caller?: string) {
    const cookie = caller === undefined ? '' : callers.get(caller)?.get('cookie');
    if (caller !== undefined && !cookie) throw new Error('Missing caller cookie');
    return readyHost().handler(
      new Request(`${issuer}${path}`, {
        method: 'POST',
        headers: {
          origin: issuer,
          'content-type': 'application/json',
          cookie: cookie ?? '',
        },
        body: JSON.stringify(body),
      }),
    );
  }
  async function request(path: string, body: unknown, caller?: string) {
    const response = await post(path, body, caller);
    if (!response.ok) throw new Error(`${path} failed: ${response.status} ${await response.text()}`);
    return response;
  }
  async function login(email: string, clientId = appClient) {
    const response = await request('/signin', { email, password, client_id: clientId, scope: scopes });
    const handle = randomUUID();
    callers.set(handle, cookies(response));
    return handle;
  }
  async function bearer(caller: string) {
    const response = await request('/token', {}, caller);
    return (await response.json()).access_token as string;
  }
  async function person() {
    const id = randomUUID().replaceAll('-', '');
    const email = `${id}@example.test`;
    const handle = `human_${id}`;
    const registered = await workflows().register({ key: id, handle, email, password });
    const session = await login(email, loginClient);
    await request('/consent', { client_id: appClient, scope: scopes }, session);
    const caller = await login(email);
    return { accountId: registered.accountId, email, handle, caller };
  }
  async function link(operatorId: string, subjectId: string) {
    const reserved = await readyBindings().operators.reserveResponsibility({
      operatorAccountId: operatorId,
      subjectAccountId: subjectId,
      key: randomUUID(),
    });
    await readyBindings().operators.recordOperatorRelation({
      ...reserved.value,
      expectedOperatorAccountId: null,
      expectedVersion: '0',
      key: randomUUID(),
    });
    return reserved.value;
  }
  const pair = await generateKeyPair('ES256', { extractable: true });
  const signingKey = { ...(await exportJWK(pair.privateKey)), kid: 'continuation-host' };
  const access = createAccess({
    actions,
    auth: {
      issuer,
      audience,
      jwksUrl: `${issuer}/.well-known/jwks.json`,
      fetch: async () => authService().handler(new Request(`${issuer}/.well-known/jwks.json`)),
    },
  });
  const kernelHttp = createKernel({
    pool: kernel,
    routeKey,
    tokens: referenceKeys,
    access: () => access,
    writeRate: createWriteRateLimiter({ secret }),
  });

  async function startHost() {
    const authUrl = required(database, 'Auth database is not ready').url;
    authPool = new Pool({ connectionString: authUrl });
    proofsPool ??= new Pool({ connectionString: authUrl });
    if (!bindings) {
      const proofs = createNativeWorkflowProofPorts({ database: proofsPool });
      bindings = createNativeAccountBindings({
        pool: kernel,
        access,
        actions,
        routeKey,
        clock,
        referenceKeys,
        auth: () => authService(),
        proofs: {
          workflow: proofs,
          provisioning: createProvisioningEvidenceVerifier({ database: proofsPool }),
          barriers: createBarrierProofVerifier({ database: proofsPool }),
        },
      });
      approvals = createWorkflowApprovals({
        pool: kernel,
        access,
        actions,
        referenceKeys,
        creationBinding: (input: {
          registrationId: string;
          operationKey: string;
          accountId?: string;
          reservationId?: string;
        }) => proofs.creationBinding(input),
      });
    }
    host = await createAuthHost({
      database: authPool,
      systemDatabasePool: authPool,
      issuer,
      audience,
      secret,
      signing: { activeKid: signingKey.kid, privateKeys: [signingKey] },
      siteActions: actions,
      trustedAccess: bindings.trustedAccess,
      access: bindings.workflowPorts,
      stagingKey,
      maintenanceSchedule: '0 0 1 1 *',
      executorId,
    });
    await host.start();
  }
  async function start() {
    database = await cloneAuthDatabase('continuation');
    await startHost();
    await authService().internal.registerClient({ clientId: loginClient, firstParty: true, scopes });
    await authService().internal.registerClient({ clientId: appClient, firstParty: false, scopes });
  }
  async function restart() {
    await readyHost().stop();
    host = undefined;
    await startHost();
  }
  async function close() {
    await closeDatabaseResources(
      () => host?.stop(),
      () => proofsPool?.end(),
      async () => {
        if (authPool && !authPool.ending && !authPool.ended) await authPool.end();
      },
      () => kernel.end(),
      () => facts.end(),
      () => database?.close(),
    );
  }

  return {
    start,
    restart,
    close,
    get authPool() {
      return required(authPool, 'Auth pool is not ready');
    },
    kernel,
    facts,
    kernelUrl,
    kernelHttp,
    access,
    issuer,
    audience,
    routeKey,
    referenceKeys,
    workflows,
    readyBindings,
    readyApprovals,
    link,
    bearer,
    person,
    post,
  };
}
