import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { eraseAccountModerationPage } from '../../src/content/account-erasure-moderation.ts';
import { createModerationDecisionEffect } from '../../src/content/moderation-decisions.ts';
import { createPartyLocatorEffect } from '../../src/content/party-locator.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { HIGH_RATE_OVERRIDES, seedGovernanceAuthority } from './support/disclosure-fixtures.ts';
import { createNativeContentSystemWithWriteRateOverrides, type NativeContentSystem } from './support/native-system.ts';

setDefaultTimeout(180_000);
type Person = { accountId: string; bearer: string };
let system: NativeContentSystem;
const pool = () => system.database.pool;
const runtime = () => accountDeletionRuntime(system);
const reviewer = () => system.actors.moderator;
const appellantText = 'Private appeal marker';
const resolverText = 'Independent resolution marker';

async function allowReview(id: string) {
  await seedGovernanceAuthority(pool(), 0, GLOBAL_CONTEXT, id, ['moderation:takedown', 'moderation:read_reports']);
}

beforeAll(async () => {
  system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL! },
    HIGH_RATE_OVERRIDES,
  );
  await bootstrapRelease(pool(), bundledRelease);
  await allowReview(reviewer().actor.accountId);
  await allowReview(system.actors.other.actor.accountId);
});
afterAll(() => system?.close());

async function call<T = unknown>(viewer: { bearer: string }, path: string, status: number, body?: unknown) {
  const response = await system.kernel.handle(
    new Request('https://content.test' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: 'Bearer ' + viewer.bearer,
        ...(body === undefined
          ? {}
          : { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const text = await response.text();
  expect(response.status, path + ' ' + text).toBe(status);
  return JSON.parse(text) as T;
}

async function eventFor(appealId: string, action: 'created' | 'resolved'): Promise<CloudEvent> {
  const partition = partitionOf(routeOf(appealId)!);
  const type = 'com.rezics.content.moderation.appeal-' + action + '.v1';
  const {
    rows: [row],
  } = await pool().query(
    'SELECT id,epoch,position::text,data,recorded_at FROM core.outbox WHERE partition_no=$1 AND type=$2 AND subject=$3',
    [partition, type, appealId],
  );
  return {
    specversion: '1.0',
    id: row.id,
    source: `urn:rezics:log:${partition}.${row.epoch}`,
    type,
    subject: appealId,
    sequence: row.position.padStart(19, '0'),
    datacontenttype: 'application/json',
    time: row.recorded_at.toISOString(),
    data: row.data,
  };
}

async function submit(author: { bearer: string }) {
  const { documentId } = await call<{ documentId: string }>(author, '/v1/manuscripts', 201, {
    title: 'Private draft',
    body: fromPlainText('Draft'),
    licence: 'MIT',
    subjectIds: [],
  });
  const source = '/v1/manuscript-documents/' + documentId;
  await call(reviewer(), source + ':takeDown', 200, { reason: 'Decision reason' });
  const {
    rows: [row],
  } = await pool().query(
    "SELECT decision_id FROM content.moderation_decision WHERE route=$1 AND target_kind='manuscript' AND target_id=$2",
    [routeOf(documentId), documentId],
  );
  const decision = '/v1/moderation-decisions/' + row.decision_id;
  const { id } = await call<{ id: string }>(author, decision + ':appeal', 201, { statement: appellantText });
  const created = await eventFor(id, 'created');
  await createPartyLocatorEffect(pool()).run(created);
  const queue = source + '/appeals';
  return { id, decision, queue, inspect: queue + '?inspect=' + id, created };
}

async function resolve(id: string, resolver: { bearer: string }) {
  await call(resolver, '/v1/moderation-appeals/' + id + ':resolve', 200, {
    outcome: 'uphold',
    statement: resolverText,
  });
  return eventFor(id, 'resolved');
}

async function stored(id: string) {
  const {
    rows: [row],
  } = await pool().query(
    `SELECT appellant_account_id,statement,resolver_account_id,resolver_statement,outcome,resolved_at
     FROM content.moderation_appeal WHERE route=$1 AND appeal_id=$2`,
    [routeOf(id), id],
  );
  return row;
}

async function erase(person: Person) {
  const obligation = await deletePersona({ version: 1, pool: pool(), auth: runtime().auth }, person);
  const home = routeOf(person.accountId)!;
  await pool().query(
    `INSERT INTO content.erasure_fence(route,account_id,closed_at) VALUES ($1,$2,now())
       ON CONFLICT (route,account_id) DO UPDATE SET closed_at=now()`,
    [home, person.accountId],
  );
  await pool().query(
    `INSERT INTO content.account_erasure_progress(route,account_id,phase,step,erased_at)
     VALUES ($1,$2,'moderation',1,$3)`,
    [home, person.accountId, obligation.at],
  );
  return () =>
    eraseAccountModerationPage({ pool: pool() }, person.accountId, { erasedAt: new Date(obligation.at), after: null });
}

async function obligations(accountId: string) {
  const {
    rows: [row],
  } = await pool().query(
    `SELECT EXISTS(SELECT FROM content.party_locator WHERE route=$1 AND account_id=$2 AND kind IN ('appellant','resolver')) AS located,
            EXISTS(SELECT FROM access.erasure_late_item WHERE route=$1 AND account_id=$2 AND participant='content'
              AND resolved_at IS NULL) AS late`,
    [routeOf(accountId), accountId],
  );
  return row;
}

// Failure is injected only in this fixture's isolated application database.
// The source has already committed when the account-home acknowledgement fails.
async function interruptAfterSource(late: boolean, work: () => Promise<unknown>) {
  const table = late ? 'access.erasure_late_item' : 'content.party_locator';
  const operation = late ? 'UPDATE OF resolved_at' : 'DELETE';
  await pool().query(`CREATE FUNCTION content.interrupt_appeal_erasure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Interrupted appeal acknowledgement'; END $$;
    CREATE TRIGGER interrupt_appeal_erasure BEFORE ${operation} ON ${table}
      FOR EACH ROW EXECUTE FUNCTION content.interrupt_appeal_erasure()`);
  try {
    await expect(work()).rejects.toThrow();
  } finally {
    await pool().query(
      `DROP TRIGGER interrupt_appeal_erasure ON ${table}; DROP FUNCTION content.interrupt_appeal_erasure()`,
    );
  }
}

test('appellant erasure drops pending review and its text, retains the other party and survives a lost page reply', async () => {
  const person = await runtime().person();
  const pending = await submit(person);
  const resolved = await submit(person);
  const independent = await submit(system.actors.author);
  const resolution = await resolve(resolved.id, system.actors.other);
  const locator = createPartyLocatorEffect(pool());
  await locator.run(resolution);
  expect(await call(reviewer(), pending.queue, 200)).toMatchObject({
    appeals: [{ id: pending.id, statement: appellantText }],
  });
  const page = await erase(person);
  expect(await call(reviewer(), pending.queue, 200)).toMatchObject({ appeals: [] });
  await call(reviewer(), pending.inspect, 404);
  await interruptAfterSource(false, page);
  expect(await obligations(person.accountId)).toEqual({ located: true, late: false });
  const interrupted = [await stored(pending.id), await stored(resolved.id)];
  expect(interrupted.filter((row) => row.appellant_account_id === null && row.statement === null)).toHaveLength(1);
  expect(await page()).toMatchObject({ found: 2, pending: 0, next: null, statementsKeptUntil: null });
  expect(await page()).toMatchObject({ found: 0 });
  for (const event of [pending.created, resolved.created, resolution]) {
    await locator.run(event);
    await createModerationDecisionEffect(pool()).run(event);
  }
  expect(await obligations(person.accountId)).toEqual({ located: false, late: false });
  expect(await stored(pending.id)).toMatchObject({ appellant_account_id: null, statement: null, outcome: null });
  expect(await stored(resolved.id)).toMatchObject({
    appellant_account_id: null,
    statement: null,
    outcome: 'upheld',
    resolver_account_id: system.actors.other.actor.accountId,
    resolver_statement: resolverText,
  });
  await expect(
    pool().query(
      'UPDATE content.moderation_appeal SET appellant_account_id=$3,statement=$4 WHERE route=$1 AND appeal_id=$2',
      [routeOf(pending.id), pending.id, person.accountId, appellantText],
    ),
  ).rejects.toThrow('Invalid appeal party transition');
  await call(reviewer(), pending.inspect, 404);
  await call(reviewer(), resolved.inspect, 404);
  expect(
    (
      await pool().query('SELECT 1 FROM content.notice WHERE route=$1 AND recipient_id=$2 AND source_id=$3', [
        routeOf(person.accountId),
        person.accountId,
        resolved.id,
      ])
    ).rows,
  ).toEqual([]);
  expect(await call(reviewer(), independent.queue, 200)).toMatchObject({
    appeals: [{ id: independent.id, statement: appellantText }],
  });
});

test('a late resolver locator resumes after minimization and preserves the outcome without its private statement', async () => {
  const author = system.actors.author;
  const record = await submit(author);
  let resolver = await runtime().person();
  for (
    let attempt = 1;
    attempt < 8 && partitionOf(routeOf(resolver.accountId)!) === partitionOf(routeOf(record.id)!);
    attempt++
  )
    resolver = await runtime().person();
  expect(partitionOf(routeOf(resolver.accountId)!)).not.toBe(partitionOf(routeOf(record.id)!));
  await allowReview(resolver.accountId);
  const resolved = await resolve(record.id, resolver);
  expect(resolved.data).toEqual({ appealId: record.id, partyRoute: routeOf(resolver.accountId) });
  const before = await stored(record.id);
  expect(before.resolver_statement).toBe(resolverText);
  const page = await erase(resolver);
  expect(await page()).toMatchObject({ found: 0 });
  expect(await call(reviewer(), record.inspect, 200)).toMatchObject({
    selectedAppeal: { resolution: { outcome: 'upheld', statement: '' } },
  });
  expect(await call(author, record.decision, 200)).toMatchObject({
    appeal: { id: record.id, outcome: 'upheld', statement: null },
  });
  const locator = createPartyLocatorEffect(pool());
  await interruptAfterSource(true, () => locator.run(resolved));
  expect(await obligations(resolver.accountId)).toEqual({ located: false, late: true });
  expect(await stored(record.id)).toEqual({ ...before, resolver_account_id: null, resolver_statement: null });
  for (const event of [resolved, record.created, resolved]) {
    await locator.run(event);
    await createModerationDecisionEffect(pool()).run(event);
  }
  expect(await obligations(resolver.accountId)).toEqual({ located: false, late: false });
  const exact = await call(reviewer(), record.inspect, 200);
  expect(exact).toMatchObject({
    selectedAppeal: { id: record.id, statement: appellantText, resolution: { outcome: 'upheld', statement: '' } },
  });
  expect(await call(author, '/v1/moderation-appeals/' + record.id, 200)).toMatchObject({ status: 'upheld' });
  const { rows: notices } = await pool().query(
    'SELECT notice_id FROM content.notice WHERE route=$1 AND recipient_id=$2 AND source_id=$3',
    [routeOf(author.actor.accountId), author.actor.accountId, record.id],
  );
  expect(notices).toHaveLength(1);
  const notice = await call(
    author,
    '/v1/accounts/' + author.actor.accountId + '/notifications/' + notices[0]!.notice_id,
    200,
  );
  const decisions = await call(author, record.decision, 200);
  expect(decisions).toMatchObject({ appeal: { id: record.id, outcome: 'upheld', statement: null } });
  for (const value of [exact, notice, decisions]) {
    expect(JSON.stringify(value)).not.toContain(resolver.accountId);
    expect(JSON.stringify(value)).not.toContain(resolverText);
  }
});
