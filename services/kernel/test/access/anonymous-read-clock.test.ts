import { afterAll, expect, test } from 'bun:test';
import pg from 'pg';
import { createResourcePublicEligibility } from '../../src/access/eligibility.ts';
import { createAccess } from '../../src/access/permission.ts';
import { accessCheck } from '../../src/request/access.ts';
import { newId } from '../../src/route/route.ts';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
afterAll(() => pool.end());

test('a prepared anonymous read samples the configured instant again when verifying its current public floor', async () => {
  const action = 'subject:read';
  const actor = { kind: 'anonymous' } as const;
  const resource = { route: 17, id: newId(17) };
  const opens = Date.parse('2040-01-01T00:00:00Z');
  const closes = opens + 1000;
  let now = opens;
  const observations: number[] = [];
  const access = createAccess({
    actions: new Map([[action, { anonymous: true }]]),
    accountEvidence: (_actor, request) => request.account,
    clock: () => new Date(now),
  });
  const eligibility = createResourcePublicEligibility({
    resource,
    action,
    async prepare() {
      return { opens, closes };
    },
    async verify({ client, at, evidence }) {
      observations.push(Date.parse(at));
      const { rows } = await client.query(
        'SELECT tstzrange($1::timestamptz,$2::timestamptz) @> $3::timestamptz AS visible',
        [new Date(evidence.opens), new Date(evidence.closes), at],
      );
      return rows[0]?.visible === true;
    },
  });
  const check = await accessCheck(
    access,
    actor,
    action,
    { ...resource, eligibility },
    { pool, deadline: Date.now() + 5000 },
  );
  expect(await check(pool)).toBe(true);
  now = closes;
  expect(await check(pool)).toBe(false);
  expect(observations).toEqual([opens, closes]);
});

test('an unavailable native resource client keeps its error classification on an anonymous denial', async () => {
  const action = 'subject:read';
  const actor = { kind: 'anonymous' } as const;
  const resource = { route: 17, id: newId(17) };
  const api = createAccess({
    actions: new Map([[action, { anonymous: true }]]),
    accountEvidence: (_actor, request) => request.account,
    clock: () => new Date(),
  });
  const eligibility = createResourcePublicEligibility({
    resource,
    action,
    async prepare() {
      return { visible: false };
    },
    async verify({ evidence }) {
      return evidence.visible;
    },
  });
  const check = await accessCheck(
    api,
    actor,
    action,
    { ...resource, eligibility },
    { pool, deadline: Date.now() + 5000 },
  );
  const unavailable = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await unavailable.connect();
  await unavailable.end();
  await expect(check(unavailable)).rejects.toMatchObject({ name: 'AccessUnavailableError', reason: 'overloaded' });
});
