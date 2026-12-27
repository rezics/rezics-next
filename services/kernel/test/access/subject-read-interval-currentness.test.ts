import { afterAll, expect, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import {
  anonymousSubjectObservationSql,
  anonymousSubjectRead,
  preparePublicSubjectObservation,
  type AnonymousSubjectReadObservation,
} from '../../src/access/anonymous-subject-read.ts';
import { readCollectionReaderCut } from '../../src/access/collection-reader-cut.ts';
import { mintReadTime } from '../../src/command/command.ts';
import { createPool } from '../../src/database/pool.ts';
import { bindCommandHistoryEvidence } from '../../src/history/command-evidence.ts';
import { ACCOUNT_ROLE_BITS } from '../../src/history/contract/index.ts';
import { prepareReadDecisions } from '../../src/request/access.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { productionActions } from '../support/production-actions.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';

const pool = createPool(process.env.DATABASE_URL!);
const action = 'subject:read';
afterAll(() => pool.end());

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
              accountId: actorId,
              roles: ACCOUNT_ROLE_BITS.principal | ACCOUNT_ROLE_BITS.actor | ACCOUNT_ROLE_BITS['acting-human'],
            },
          ]);
          return 'execute';
        },
      },
      deadline: Date.now() + 10_000,
    });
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
