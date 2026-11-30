import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { createRealAccess } from './real-access.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import { createAccess } from '../../src/access/index.ts';
import { withPageSubjectPreparations } from '../../src/access/global-read-preparation.ts';
import { withCompiledPermissionChecks } from '../../src/access/permission.ts';
import { accessCheck } from '../../src/request/access.ts';
import { readLabeledSubjectReference, readSubjectReference } from '../../src/semantic/references.ts';
import { subjectReadEligibility } from '../../src/semantic/eligibility.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { GLOBAL_CONTEXT, bootstrapRelease } from '../../src/semantic/definitions.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');

const pool = createPool(databaseUrl);
configureTestReceiptKeys(pool);
const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(23)]]) };
const routeKey = new Uint8Array(32).fill(29);
const accounts = {
  writer: '019a1b2c-3d4e-7f00-8a00-5ab1ec700071',
};
const realAccess = await createRealAccess(admin, accounts, ['subject:create']);

const realKernel = createKernel({ pool, routeKey });
const accessKernel = createKernel({
  pool,
  routeKey,
  access: realAccess.access,
  tokens,
  writeRate: realAccess.writeRate,
});

afterAll(async () => {
  await pool.end();
  await admin.end();
});
beforeAll(async () => {
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'writer', 'subject:create');
  await bootstrapRelease(pool, bundledRelease);
});

async function call(kernel: typeof realKernel, method: string, path: string, body?: unknown) {
  const response = await kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: {
              authorization: `Bearer ${realAccess.bearer('writer')}`,
              'content-type': 'application/json',
              'idempotency-key': `"${randomUUID()}"`,
            },
            body: JSON.stringify(body),
          }),
    }),
  );
  return { response, body: (await response.json()) as Record<string, any> };
}

function withoutRequestId(body: Record<string, any>) {
  const { request_id: _requestId, ...rest } = body;
  return rest;
}

test("anonymous subject and Context reads pass accounts' real public floor", async () => {
  const created = await call(accessKernel, 'POST', '/v1/subjects', {
    type: 'schema:Person',
    labels: { en: 'Eligibility evidence' },
  });
  expect(created.response.status).toBe(201);
  const subjectId = created.body.subject.id as string;
  const home = partitionOf(routeOf(subjectId)!);
  const relay = linkProjection(pool);
  for (;;) {
    const batch = await relay.run(home);
    if (batch.status !== 'read') throw new Error(`Fixture link projection ${batch.status}`);
    if (batch.envelopes === 0) break;
  }

  for (const path of [`/v1/subjects/${subjectId}`, `/v1/contexts/${GLOBAL_CONTEXT}`]) {
    const expected = await call(accessKernel, 'GET', path);
    const actual = await call(realKernel, 'GET', path);
    expect(expected.response.status).toBe(200);
    expect(actual.response.status).toBe(200);
    expect(withoutRequestId(actual.body)).toEqual(withoutRequestId(expected.body));
  }
});

test('an unknown subject and an unknown Context stay the same 404 under the real floor', async () => {
  const subjectId = newId(0x0042);
  const contextId = newId(0x0043);
  for (const path of [`/v1/subjects/${subjectId}`, `/v1/contexts/${contextId}`]) {
    const expected = await call(accessKernel, 'GET', path);
    const actual = await call(realKernel, 'GET', path);
    expect(expected.response.status).toBe(404);
    expect(actual.response.status).toBe(404);
    expect(withoutRequestId(actual.body)).toEqual(withoutRequestId(expected.body));
    expect(actual.body.code).toBe('not_found');
  }
});

test('sibling preparations share their opening point and clock while every final read checks current visibility', async () => {
  const created = await call(accessKernel, 'POST', '/v1/subjects', {
    type: 'schema:Person',
    labels: { en: 'Concurrent public observations' },
  });
  expect(created.response.status).toBe(201);
  const id = created.body.subject.id as string;
  const resource = { route: routeOf(id)!, id };
  const reader = createPool(databaseUrl!, { max: 2 });
  const statements: string[] = [];
  reader.on('connect', (client) => {
    const query = client.query;
    client.query = ((...args: unknown[]) => {
      const first = args[0];
      if (typeof first === 'string') statements.push(first);
      else if (first && typeof first === 'object' && 'text' in first) statements.push(String(first.text));
      return Reflect.apply(query, client, args);
    }) as typeof client.query;
  });
  const actions = new Map([['subject:read', { anonymous: true }]]);
  const access = createAccess({ actions, clock: () => new Date() });
  const context = { pool: reader, deadline: Date.now() + 5_000 };
  const open = () =>
    accessCheck(
      access,
      { kind: 'anonymous' },
      'subject:read',
      {
        ...resource,
        eligibility: subjectReadEligibility(resource),
      },
      context,
    );
  try {
    await withPageSubjectPreparations(async () => {
      const [one, two] = await Promise.all([open(), open()]);
      expect(statements.filter((s) => s.includes('FROM semantic.subject'))).toHaveLength(1);
      expect(statements.filter((s) => s.includes('"databaseAt"'))).toHaveLength(1);
      expect(statements.find((s) => s.includes('FROM semantic.subject'))).toContain('clock_timestamp()');
      expect(await one(reader)).toBe(true);
      await admin.query(
        'UPDATE semantic.subject SET security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2',
        [resource.route, id],
      );
      expect(await two(reader)).toBe(false);
      expect(await readSubjectReference(reader, id, two, context.deadline)).toBeNull();
      expect(await readLabeledSubjectReference(reader, id, two, context.deadline)).toBeNull();
      const current = await open();
      expect(await current(reader)).toBe(true);
      const observedAt = statements.length;
      expect(await readSubjectReference(reader, id, current, context.deadline)).toHaveProperty('id', id);
      expect(await readLabeledSubjectReference(reader, id, current, context.deadline)).toHaveProperty('id', id);
      expect(statements.slice(observedAt).some((sql) => sql.includes('Eligibility needs no type'))).toBe(false);
      expect(statements.filter((s) => s.includes('"databaseAt"'))).toHaveLength(2);
      statements.length = 0;
      await withCompiledPermissionChecks(async () => {
        expect(await (await open())(reader)).toBe(true);
      });
      expect(statements.some((s) => s.includes('FROM semantic.subject') && s.includes('clock_timestamp()'))).toBe(
        false,
      );
      expect(statements.some((s) => s.includes('FROM semantic.subject'))).toBe(true);
      expect(statements.some((s) => s.includes('clock_timestamp()'))).toBe(true);
    });
  } finally {
    await reader.end();
  }
});
