import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import type { BanPrecedenceDriver, Principal } from '../../../../specs/ban-precedence-driver.ts';
import { createDelegationCommands } from '../../src/access/delegation-commands.ts';
import type { PublicGrantSubject } from '../../src/access/grant-subject.ts';
import { LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createPool } from '../../src/database/pool.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { createCurrentConsentReader } from '../../../auth/src/current-consent.ts';
import { startConsentServer } from '../community/membership-fixture.ts';
import { startKernelWorker, stopKernelWorker } from '../community/support/realm-worker.ts';
import { replayDiscussionEvents } from '../content/support/discussion-place-seed.ts';
import { grantResource, provisionNativeDiscussionPlace } from '../content/support/native-board-host.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { createPersonas, type Persona } from '../support/personas.ts';
import { testReceiptKeysEnv } from '../support/receipt-keys.ts';
import { registerTestClient, testKernel, testRouteKey, testTokens } from '../support/test-kernel.ts';
import { cookies, nativeFixture, password } from './native-account-bindings-fixture.ts';

async function checked(response: Response, operation: string): Promise<Response> {
  if (!response.ok) throw new Error(`${operation}: ${response.status} ${await response.clone().text()}`);
  return response;
}
async function json<T>(response: Response, operation: string): Promise<T> {
  return (await checked(response, operation)).json() as Promise<T>;
}
const principal = (person: Persona): Principal => ({ accountId: person.accountId, credential: person.bearer });

/** Each factory owns its migrated kernel clone, native Auth and kernel worker. */
export async function createBanPrecedenceDriver(): Promise<BanPrecedenceDriver> {
  const isolated = await openIsolatedDatabase();
  const cleanup: Array<() => Promise<void>> = [() => isolated.close()];
  let closing: Promise<void> | undefined;
  const close = () => (closing ??= closeDatabaseResources(...cleanup.reverse()));
  try {
    const database = createPool(isolated.url);
    cleanup.push(() => database.end());
    const native = await nativeFixture(database);
    cleanup.push(() => native.close());
    const service = native.host.service;
    const client = await createWorkClient(isolated.url, database);
    cleanup.push(() => client.close());
    const kernel = testKernel({
      pool: database,
      workClient: client,
      requestDeadlineMs: 120_000,
      auth: { ...service.verifier, fetch: (url, init) => service.handler(new Request(url, init)) },
      writeRate: createWriteRateLimiter({
        secret: 'ban-precedence-native-write-rate-secret',
        overrides: JSON.stringify({
          'new-account': { write: { maximum: 100000, seconds: 86400 } },
        }),
      }),
    });
    function transport(credential: string | null, path: string, init?: RequestInit) {
      const headers = new Headers(init?.headers);
      if (credential !== null) headers.set('authorization', `Bearer ${credential}`);
      return kernel.handle(new Request(`https://kernel.test${path}`, { ...init, headers }));
    }
    function command(credential: string, method: string, path: string, body?: unknown) {
      return transport(credential, path, {
        method,
        headers: {
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    }
    await bootstrapRelease(database, bundledRelease);
    const people = await createPersonas(kernel, { version: 1, pool: database, auth: native });
    const owner = people.staff.bearer;
    // The organization's native owner is the banned member in every grant variant.
    const member = principal(people.orgOwner);
    const reader = principal(people.bob);
    const outsider = principal(people.alice);
    async function delegate() {
      const scopes = [...new Set([...actionCatalogue(kernel).keys(), ...LIFECYCLE_ACTIONS.keys()])]
        .filter((scope) => scope !== 'media:complete')
        .sort();
      const clientId = `ban_precedence_${crypto.randomUUID()}`;
      await registerTestClient(service, { clientId, firstParty: true, scopes });
      const login = await checked(
        await native.request('/signin', {
          account_id: people.operator.accountId,
          password,
          client_id: clientId,
          scope: scopes,
        }),
        'Operator sign-in',
      );
      const openingKey = crypto.randomUUID();
      const operatorToken = await json<{ access_token: string }>(
        await native.request('/token', {}, cookies(login)),
        'Operator token',
      );
      const opening = {
        kind: 'opening' as const,
        operatorAccountId: people.operator.accountId,
        subjectAccountId: people.software.accountId,
        authorization: 'request',
      };
      const approval = await native
        .approval()
        .approve(
          operatorToken.access_token,
          { operationKey: openingKey, operation: opening },
          { pool: database, deadline: Date.now() + 30_000 },
        );
      const opened = await checked(
        await native.host.workflows.openOperatorSession({
          ...opening,
          key: openingKey,
          authorization: approval.reference,
          headers: cookies(login),
        }),
        'Automated actor session',
      );
      const delegationContext = { pool: database, deadline: Date.now() + 30_000 };
      const assignment = await createDelegationCommands({
        pool: database,
        access: native.access,
        action: 'account:manage',
      }).create(
        { ...delegationContext, actor: await native.access.authenticate(member.credential, delegationContext) },
        {
          principalId: member.accountId,
          assignedActorId: people.software.accountId,
          requestId: newId(routeOf(member.accountId)!),
          valid: '(,)',
          key: crypto.randomUUID(),
        },
      );
      const issued = await json<{ access_token: string }>(
        await native.request('/token', { requested_by: assignment.value.requestedBy }, cookies(opened)),
        'Delegated token',
      );
      return { accountId: people.software.accountId, credential: issued.access_token };
    }

    const temporary = resolve(import.meta.dir, '../../../../.temp');
    await mkdir(temporary, { recursive: true });
    const consentReader = createCurrentConsentReader({ database: native.authPool });
    const consent = await startConsentServer(
      async (input) => (await consentReader.readCurrentConsent(input))?.scopes ?? null,
      temporary,
    );
    cleanup.push(() => consent.close());
    const workerEnv = {
      DATABASE_URL: isolated.url,
      KERNEL_ROUTE_KEY: Buffer.from(testRouteKey()).toString('base64url'),
      KERNEL_SESSION_KEYS: `1:${Buffer.from(testTokens().keys.get(1)!).toString('base64url')}`,
      ...testReceiptKeysEnv(),
      KERNEL_EXECUTOR_ID: `ban-precedence-${crypto.randomUUID()}`,
      KERNEL_WORKER_POOL_SIZE: '6',
      AUTH_ISSUER: service.verifier.issuer,
      AUTH_AUDIENCE: service.verifier.audience,
      AUTH_JWKS_URL: service.verifier.jwksUrl,
      STRIPE_SECRET_KEY: 'sk_test_ban_precedence',
      STRIPE_MANAGED_PAYMENTS: 'false',
      CHECKOUT_SUCCESS_URL: 'https://web.example.test/success',
      CHECKOUT_CANCEL_URL: 'https://web.example.test/cancel',
      OPENSEARCH_URL: '',
      ...consent.env,
    };
    const grant = (realmId: string, subject: PublicGrantSubject) =>
      command(owner, 'POST', '/v1/grants', {
        resource: grantResource(realmId),
        subject,
        actions: ['realm:read'],
        valid: '(,)',
      });
    const account = ({ accountId }: Pick<Principal, 'accountId'>) => ({ kind: 'account' as const, id: accountId });
    return {
      async fixture(visibility) {
        const place = await provisionNativeDiscussionPlace(kernel, database, people.staff, {
          label: 'Ban precedence',
          realmVisibility: visibility,
          origin: 'https://kernel.test',
        });
        await checked(await grant(place.realmId, account(reader)), 'Independent reader grant');
        return {
          ...place,
          visibility,
          owner: principal(people.staff),
          member,
          organizationId: people.organization.accountId,
          reader,
          outsider,
        };
      },
      delegate,
      grantRead(fixture, kind) {
        if (kind === 'organization')
          return grant(fixture.realmId, { kind: 'organization', id: fixture.organizationId, role: 'owner' });
        return grant(fixture.realmId, account(kind === 'delegation' ? people.software : fixture.member));
      },
      async contribute({ realmId, visibility }) {
        const path = `/v1/realms/${realmId}`;
        const worker = await startKernelWorker(workerEnv);
        cleanup.push(() => stopKernelWorker(worker));
        try {
          const accepted =
            visibility === 'public'
              ? await command(member.credential, 'POST', `${path}/membership`)
              : await command(owner, 'POST', `${path}/members`, { accountId: member.accountId });
          const { workflowId } = await json<{ workflowId: string }>(accepted, 'Realm membership');
          await client.retrieveWorkflow(workflowId).getResult();
        } finally {
          // No worker can remove the membership between ban commit and the next read.
          await stopKernelWorker(worker);
          cleanup.pop();
        }
        const text = `Past contribution ${crypto.randomUUID()}`;
        const { thread } = await json<{ thread: { id: string; firstPost: { id: string } } }>(
          await command(member.credential, 'POST', '/v1/threads', {
            placeId: realmId,
            title: 'Ban precedence discussion',
            body: fromPlainText(text),
            licence: 'MIT',
            subjectIds: [],
            visibility: 'published',
          }),
          'Create member contribution',
        );
        await replayDiscussionEvents(database, routeOf(thread.id)!, thread.id);
        return { threadId: thread.id, postId: thread.firstPost.id, text };
      },
      ban: (fixture, reason) =>
        command(owner, 'PUT', `/v1/realms/${fixture.realmId}/bans/${fixture.member.accountId}`, { reason }),
      lift: (fixture) => command(owner, 'DELETE', `/v1/realms/${fixture.realmId}/bans/${fixture.member.accountId}`),
      request: (credential, path) => transport(credential, path),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
