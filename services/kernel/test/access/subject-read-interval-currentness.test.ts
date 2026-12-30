import { afterAll, expect, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import {
  anonymousSubjectRead,
  preparePublicSubjectObservation,
  type AnonymousSubjectReadObservation,
} from '../../src/access/subject-read-observation.ts';
import { anonymousSubjectObservationSql } from '../../src/semantic/anonymous-subject-observation.ts';
import { collectionBatchProfile, readCollectionReaderCut } from '../../src/access/collection-reader-cut.ts';
import { withCompiledPermissionChecks } from '../../src/access/permission.ts';
import { mintReadTime, releaseOperationalTime } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import { bindCommandHistoryEvidence } from '../../src/history/command-evidence.ts';
import { ACCOUNT_ROLE_BITS } from '../../src/history/contract/index.ts';
import { createKernelAccessResolver } from '../../src/composition/kernel-access.ts';
import { NativeCollectionWork } from '../../src/library/collection-native-work.ts';
import { prepareReadDecisions, type AccountActor } from '../../src/request/access.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { scopeAllowance } from '../../src/search/scope-work.ts';
import { observePrivateSubjectDisclosure } from '../../src/semantic/private-subject-disclosure.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { productionActions } from '../support/production-actions.ts';
import { configureTestReceiptKeys, testReceiptKeys } from '../support/receipt-keys.ts';

const pool = createPool(process.env.DATABASE_URL!);
const action = 'subject:read';
afterAll(() => pool.end());

test('an empty Collection slice still needs the original guest, source and ordinary policy', async () => {
  let now = -1;
  const clock = () => new Date(now);
  const access = admittedAccess({ actions: productionActions(), clock });
  const guest = { kind: 'anonymous' } as const;
  const source = {};
  const context = {
    pool,
    source,
    deadline: Date.now() + 10_000,
    charge() {
      throw new Error('Guest policy must not read account state');
    },
  };
  const cut = await readCollectionReaderCut(access, guest, context, clock);
  if (!cut) throw new Error('Guest policy unavailable');
  const profile = () => collectionBatchProfile(cut, source, access, guest, pool, now);
  expect(profile()).toBeNull();
  expect(collectionBatchProfile(cut, {}, access, guest, pool, now)).toBeUndefined();
  expect(collectionBatchProfile(cut, source, access, { ...guest }, pool, now)).toBeUndefined();
  expect(collectionBatchProfile({ ...cut }, source, access, guest, pool, now)).toBeUndefined();
  expect(await readCollectionReaderCut({ ...access }, guest, context, clock)).toBeNull();
  withCompiledPermissionChecks(() => {
    expect(cut.current()).toBe(false);
    expect(profile()).toBeUndefined();
  });
  now = cut.validUntil;
  expect(profile()).toBeUndefined();
});

test('a prepared Collection detects both denial transitions even without a write between turns', async () => {
  const route = 0x1250;
  const accountId = newId(route);
  await pool.query(
    `INSERT INTO access.account (route,account_id,kind,state,transaction_id)
     VALUES ($1,$2,'actor','active',$3)`,
    [route, accountId, newId(route)],
  );
  const deny = (valid: string) =>
    pool.query(
      `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
       VALUES (1,$1,$2,$3,'resource',$4,$5)`,
      [newId(1), accountId, action, valid, newId(1)],
    );
  await deny('[1969-12-31T23:59:59Z,1970-01-01T00:00:00Z)');
  let instant = -2000;
  const clock = () => new Date(instant);
  const access = admittedAccess({ actions: productionActions(), clock });
  const context = { pool, deadline: Date.now() + 10_000, charge() {} };
  const login = () => authenticateAccount(access, context, { accountId, clientId: 'collection-cut', scopes: [action] });
  const actor = await login();
  const read = (viewer = actor) => readCollectionReaderCut(access, viewer, context, clock);
  const before = await read();
  expect(before?.validUntil).toBe(-1000);
  instant = -1000;
  const denied = await read();
  expect(denied?.validUntil).toBe(0);
  expect(denied?.basis).not.toBe(before?.basis);
  instant = 0;
  const lifted = await read();
  expect(lifted?.validUntil).toBeGreaterThan(0);
  expect(lifted?.basis).not.toBe(denied?.basis);
  instant = 1000;
  expect((await read(await login()))?.basis).toBe(lifted?.basis);
  expect(await read({ ...actor })).toBeNull();

  // An unscheduled denial changes only the recipient version. Both next transitions are null.
  await deny('(,)');
  const changed = await read();
  expect(changed).not.toBeNull();
  expect(changed?.basis).not.toBe(lifted?.basis);
});

async function fixtureSubject(actor: AccountActor, actorRoute: number, target: { route: number; id: string }) {
  await createSubject(pool, {
    actor,
    target,
    idempotencyKey: crypto.randomUUID(),
    digest: new Uint8Array(32),
    item: { type: 'schema:Book', labels: { en: 'Subject interval currentness fixture' } },
    release: { digest: bundledDigest, release: bundledRelease },
    authorization: {
      action: 'subject:create',
      resource: target,
      denied: () => new Error('Fixture Subject creation denied'),
      async authorize(tx) {
        bindCommandHistoryEvidence(tx, [
          {
            accountRoute: actorRoute,
            accountId: actor.accountId,
            roles: ACCOUNT_ROLE_BITS.principal | ACCOUNT_ROLE_BITS.actor | ACCOUNT_ROLE_BITS['acting-human'],
          },
        ]);
        return 'execute';
      },
    },
    deadline: Date.now() + 10_000,
  });
}

test('a reserved Realm can deny an original between equal Collection cuts without ever supporting a result', async () => {
  configureTestReceiptKeys(pool);
  await bootstrapRelease(pool, bundledRelease);
  const route = 0x1251;
  const accountId = newId(route);
  const realmRoute = 0x2362;
  const realmId = newId(realmRoute);
  const reservationId = newId(route);
  const target = { route: 0x6750, id: newId(0x6750) };
  const source = {};
  const context = { pool, deadline: Date.now() + 10_000, source, charge() {} };
  let now = Date.parse('2050-01-01T00:00:00Z');
  const clock = () => new Date(now);
  const { resolveAccess } = createKernelAccessResolver({
    pool,
    access: admittedAccess,
    tokens: testReceiptKeys(),
    clock,
    deadlineNow: Date.now,
  });
  const access = resolveAccess({ actions: productionActions() });
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$3)`,
    [route, accountId, newId(route)],
  );
  const actor = await authenticateAccount(access, context, {
    accountId,
    clientId: 'collection-member',
    scopes: [action, 'subject:create'],
  });
  await fixtureSubject(actor, route, target);
  await pool.query(
    `WITH added AS (
       INSERT INTO community.realm(route,realm_id,state,visibility,context_id,head_revision_id,created_at,creator)
       VALUES ($1,$2,'active','protected',$3,$4,$5,$6) RETURNING *
     )
     INSERT INTO community.realm_revision(route,realm_id,revision_id,predecessor,title,summary,visibility,context_id,created_at,author)
     SELECT route,realm_id,head_revision_id,NULL,'Realm','',visibility,context_id,created_at,creator FROM added`,
    [realmRoute, realmId, GLOBAL_CONTEXT, newId(realmRoute), clock(), accountId],
  );
  await pool.query(
    `INSERT INTO access.membership_inverse(route,account_id,kind,group_id,reservation_id,transaction_id)
     VALUES ($1,$2,'realm',$3,$4,$5)`,
    [route, accountId, realmId, reservationId, newId(route)],
  );
  await pool.query(
    `INSERT INTO access.resource_denial(route,resource_id,subject_id,subject_role,action,reason,valid,transaction_id)
     VALUES ($1,$2,$3,'member',$4,'resource','(,)',$5)`,
    [target.route, target.id, realmId, action, newId(target.route)],
  );
  const cut = async () => {
    const reader = await readCollectionReaderCut(access, actor, context, clock);
    if (!reader) throw new Error('Expected a native Realm reader');
    return reader;
  };
  async function observe(reader: Awaited<ReturnType<typeof cut>>) {
    const time = await mintReadTime(pool, clock);
    try {
      const work = new NativeCollectionWork(scopeAllowance(1, 'member'), context.deadline);
      const result = await observePrivateSubjectDisclosure(
        { pool, actor, ownerId: accountId, access, deadline: context.deadline, work, ordered: { source, reader } },
        [{ original: target.id, terminal: target.id }],
        time,
      );
      return result.status === 'complete' ? result.decisions[0]!.state : result.status;
    } finally {
      releaseOperationalTime(time);
    }
  }

  const before = await cut();
  expect(await observe(before)).toBe('disclosed');
  // Publication after the cut, then a leave before closing. The inverse stays reserved.
  now += 1000;
  const end = now + 1000;
  await pool.query(
    `INSERT INTO community.realm_member(route,realm_id,account_id,role,valid,reservation_id,transaction_id)
     VALUES ($1,$2,$3,'member',tstzrange($4,$5,'[)'),$6,$7)`,
    [realmRoute, realmId, accountId, clock(), new Date(end), reservationId, newId(realmRoute)],
  );
  expect(await observe(before)).toBe('unknown');
  const during = await cut();
  expect(during.validUntil).toBe(end);
  expect(await observe(during)).toBe('withheld');
  now = end;
  expect(await observe(during)).toBe('unknown');
  const after = await cut();
  expect(after.basis).toBe(before.basis);
  expect(await observe(after)).toBe('disclosed');
});

test('Subject read grant and denial boundaries change exact decisions without advancing owner witnesses', async () => {
  configureTestReceiptKeys(pool);
  const actorRoute = 0x1234;
  const actorId = newId(actorRoute);
  const transactionId = newId(actorRoute);
  await pool.query(
    `INSERT INTO access.account (route,account_id,kind,state,transaction_id)
     VALUES ($1,$2,'actor','active',$3)`,
    [actorRoute, actorId, transactionId],
  );
  await bootstrapRelease(pool, bundledRelease);
  const boundary = '2050-01-02T00:00:00.000Z';
  const starts = '2050-01-01T00:00:00.000Z';
  const expiredGrant = { route: 0x6790, id: newId(0x6790) };
  const activeDenial = { route: 0x67a0, id: newId(0x67a0) };
  const stable = { route: 0x67b0, id: newId(0x67b0) };
  const targets = [expiredGrant, activeDenial, stable];
  const access = admittedAccess({ actions: productionActions() });
  const actor = await authenticateAccount(
    access,
    { pool, deadline: Date.now() + 10_000 },
    { accountId: actorId, clientId: 'subject-read-interval-fixture', scopes: [action, 'subject:create'] },
  );
  for (const target of targets) {
    await fixtureSubject(actor, actorRoute, target);
    await pool.query(
      `INSERT INTO access.resource_grant (route,resource_id,subject_id,subject_role,action,valid,transaction_id)
       VALUES ($1,$2,$3,'',$4,$5,$6)`,
      [
        target.route,
        target.id,
        actorId,
        action,
        target === expiredGrant ? `[${starts},${boundary})` : '(,)',
        transactionId,
      ],
    );
  }
  await pool.query(
    `INSERT INTO access.resource_denial
      (route,resource_id,subject_id,subject_role,action,reason,valid,transaction_id)
      VALUES ($1,$2,$3,'',$4,'resource',tstzrange($5::timestamptz,NULL,'[)'),$6)`,
    [activeDenial.route, activeDenial.id, actorId, action, boundary, transactionId],
  );

  const ids = targets.map(({ id }) => id);
  const homes = [0, partitionOf(actorRoute), ...targets.map(({ route }) => partitionOf(route))];
  async function observe(at: string) {
    const deadline = Date.now() + 10_000;
    const time = await mintReadTime(pool, () => new Date(at));
    const decisions = await prepareReadDecisions(access, {
      actor,
      actions: new Set([action]),
      context: { pool, deadline },
      time,
    });
    return withReadTransaction(
      pool,
      async (client) => {
        const result = await decisions.decide(client, { action, resourceType: 'semantic.subject', ids }, time);
        const partitions = await client.query(
          `SELECT p.partition_no,p.epoch,p.position,c.generation,c.epoch AS authority_epoch
             FROM core.partition p JOIN core.publication_authority_epoch c ON c.home_no = p.partition_no
            WHERE p.partition_no = ANY($1::integer[]) ORDER BY p.partition_no`,
          [homes],
        );
        const subjects = await client.query(
          `SELECT s.subject_id,s.security_revision,s.visibility,s.current_release
             FROM unnest($1::integer[],$2::uuid[]) k(route,id)
             JOIN semantic.subject s ON (s.route,s.subject_id) = (k.route,k.id)
            ORDER BY s.subject_id`,
          [targets.map(({ route }) => route), ids],
        );
        expect(partitions.rows).toHaveLength(new Set(homes).size);
        expect(subjects.rows).toHaveLength(targets.length);
        return { result, partitions: partitions.rows, subjects: subjects.rows };
      },
      deadline,
    );
  }

  const before = await observe('2050-01-01T23:59:59.999Z');
  const after = await observe(boundary);
  expect(after.partitions).toEqual(before.partitions);
  expect(after.subjects).toEqual(before.subjects);
  const granted = { allowed: true, explicit: true };
  const denied = { allowed: false, explicit: false };
  expect(ids.map((id) => before.result[id])).toEqual([granted, granted, granted]);
  expect(ids.map((id) => after.result[id])).toEqual([denied, denied, granted]);

  // A public-only observation must not decide the other floor. Even an
  // existing authenticated grant cannot disclose a now hidden Subject.
  const deadline = Date.now() + 10_000;
  // A sealed public representation uses a fresh native observation. Copies
  // of the app's callbacks, signed callers and an already used receipt cannot
  // authorize the same bytes.
  const native = admittedAccess({ actions: productionActions(), clock: () => new Date() });
  const anonymous = { kind: 'anonymous' } as const;
  expect(preparePublicSubjectObservation(native, actor, deadline)).toBeUndefined();
  expect(preparePublicSubjectObservation({ ...native }, anonymous, deadline)).toBeUndefined();
  const checkPage = async () => {
    const fresh = preparePublicSubjectObservation(native, anonymous, Date.now() + 10_000);
    expect(fresh).toBeDefined();
    return withReadTransaction(
      pool,
      async (client) => {
        const {
          rows: [point],
        } = await client.query<{ ids: string[]; at: string; checkedAt: string }>({
          text: `WITH live AS MATERIALIZED (
          SELECT k.subject_id::text AS id FROM unnest($1::integer[], $2::uuid[]) k(route,subject_id)
          JOIN semantic.subject USING (route,subject_id) WHERE visibility='visible'
        )
        SELECT ARRAY(SELECT id FROM live) AS ids,transaction_timestamp()::text AS at,
               clock_timestamp()::text AS "checkedAt"`,
          values: [targets.map((t) => t.route), ids],
        });
        const visible = new Set(point!.ids);
        const allowed = fresh!.close(client, ids, visible, point!);
        expect(fresh!.close(client, ids, visible, point!)).toBe(false);
        return allowed;
      },
      Date.now() + 10_000,
    );
  };
  expect(await checkPage()).toBe(true);
  const handle = anonymousSubjectRead(
    await prepareReadDecisions(access, {
      actor: { kind: 'anonymous' },
      actions: new Set([action]),
      context: { pool, deadline },
    }),
  );
  expect(handle).toBeDefined();
  const publicRead = () =>
    withReadTransaction(
      pool,
      (client) =>
        handle!.read(
          client,
          async (bounded, databaseDeadline) => {
            const {
              rows: [row],
            } = await bounded.query<{ visible: string[]; observation: AnonymousSubjectReadObservation }>({
              text: `WITH live AS MATERIALIZED (
                SELECT subject_id::text AS id, visibility FROM unnest($1::integer[], $2::uuid[]) k(route,subject_id)
                JOIN semantic.subject USING (route,subject_id)
              ) SELECT ARRAY(SELECT id FROM live WHERE visibility='visible') AS visible,
                  ${anonymousSubjectObservationSql('ARRAY(SELECT id FROM live)', '$3')} AS observation`,
              values: [targets.map(({ route }) => route), ids, databaseDeadline],
            });
            return { row: row!.visible, observation: row!.observation };
          },
          async (visible, decide) => {
            const decisions = decide!(ids, new Set(visible));
            return ids.map((id) => decisions?.get(id));
          },
        ),
      deadline,
    );
  expect(await publicRead()).toEqual([true, true, true]);
  await pool.query(
    "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)",
    [stable.route, stable.id],
  );
  expect(await publicRead()).toEqual([true, true, false]);
  expect(await checkPage()).toBe(false);
});
