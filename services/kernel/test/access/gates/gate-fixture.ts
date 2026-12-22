import { expect } from 'bun:test';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../../src/access/bootstrap-governance.ts';
import { createAccess } from '../../../src/access/index.ts';
import { createPool } from '../../../src/database/pool.ts';
import { createKernel, type KernelDependencies } from '../../../src/http/kernel.ts';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';
import { registrationHost } from '../support/registration-host.ts';

export function gateFixture(
  scenario: string,
  keyBase: number,
  {
    domain = 'gate',
    origin = scenario,
    beforeRequest,
  }: {
    domain?: string;
    origin?: string;
    beforeRequest?: () => void;
  } = {},
) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const pool = createPool(url);
  const registration = registrationHost(scenario, keyBase, { domain, origin });
  let access: ReturnType<typeof createAccess>;
  let kernel: ReturnType<typeof createKernel>;

  async function start(
    scopes: string[],
    { clock, modules = [], gates = [] }: Pick<KernelDependencies, 'clock' | 'modules'> & { gates?: readonly string[] },
  ) {
    kernel = createKernel({
      pool,
      routeKey: registration.routeKey,
      tokens: registration.tokens,
      receiptKeys: testReceiptKeys(),
      ...(clock ? { clock } : {}),
      modules,
      writeRate: {
        async spend() {
          return { allowed: true as const };
        },
      },
      access(config) {
        const actions = new Map(config.actions);
        for (const action of gates) actions.set(action, { anonymous: false });
        return createAccess({ actions, auth: registration.auth });
      },
      onAccessReady(resolved) {
        access = resolved;
      },
    });
    await registration.start(pool, scopes);
    return { kernel, access };
  }

  async function bootstrap(accountId: string) {
    const result = await bootstrapGovernance(pool, accountId);
    expect(result).toMatchObject({ accountId, role: 'platform.governance', resource: PLATFORM_RESOURCE });
  }

  async function close() {
    await closeDatabaseResources(registration.close, () => pool.end());
  }

  async function get(path: string, bearer?: string): Promise<{ response: Response; body: Record<string, unknown> }> {
    beforeRequest?.();
    const response = await kernel.handle(
      new Request(`http://kernel.test${path}`, {
        ...(bearer ? { headers: { authorization: `Bearer ${bearer}` } } : {}),
      }),
    );
    const body = (await response.json()) as Record<string, unknown>;
    return { response, body };
  }

  async function post(
    path: string,
    bearer: string,
    body?: unknown,
  ): Promise<{ response: Response; body: Record<string, unknown> }> {
    beforeRequest?.();
    const headers: Record<string, string> = {
      authorization: `Bearer ${bearer}`,
      'idempotency-key': JSON.stringify(Bun.randomUUIDv7()),
    };
    const init: RequestInit = { method: 'POST', headers };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const response = await kernel.handle(new Request(`http://kernel.test${path}`, init));
    const result = (await response.json()) as Record<string, unknown>;
    return { response, body: result };
  }

  async function grant(bearer: string, accountId: string, action: string): Promise<void> {
    const result = await post('/v1/grants', bearer, {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: accountId },
      actions: [action],
      valid: '(,)',
    });
    expect(result.response.status, JSON.stringify(result.body)).toBe(201);
  }

  const { auth, person, issue, delegatedBearer, registerClient } = registration;
  return { pool, start, close, bootstrap, person, issue, delegatedBearer, get, post, grant, auth, registerClient };
}
