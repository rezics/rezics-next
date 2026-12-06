import { createKernel } from '../../src/http/kernel.ts';
import { ensureCommunityApplication } from '../../src/community/adapters/runtime.ts';
import { communityDeclaredEffects } from '../../src/community/adapters/effects.ts';
import { readPublicationBookHome } from '../../src/community/publication-book-home.ts';
import { projectPublicationSubjectCandidate } from '../../src/community/publication-subject-candidate.ts';
import { readSubjectCommunityRealmSources } from '../../src/community/subject-community-realms.ts';
import {
  abortCrossHomePublicationIntent,
  finalizeCrossHomePublicationIntent,
  openCrossHomePublicationIntent,
} from '../../src/community/publication-intent.ts';
import { observePublicationPlacement } from '../../src/community/publication-preparation.ts';
import { readPublicationSubjectInventory } from '../../src/community/publication-subject-inventory.ts';
import {
  beginPublicationSubjectRepair,
  repairPublicationSubjectPage,
  replayPublicationSubjectRepairWindow,
} from '../../src/community/publication-subject-repair.ts';
import { AuthenticationError } from '../../src/request/access.ts';
import { setNativePartitionEpochForFixture } from '../semantic/support/public-filter-source.ts';
import { suspendAccount } from '../support/native-suspension-driver.ts';
import { productionActions } from '../support/production-actions.ts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
import type { Effect } from '../../src/events/effects.ts';
import { projectBatch, type CloudEvent } from '../../src/events/log.ts';
import { createAuthService } from '@rezics/auth';
import { exportJWK, generateKeyPair } from 'jose';
import { Pool } from 'pg';
import { migrate as migrateAuth } from '../../../auth/scripts/database.ts';
import { createAccess } from '../../src/access/index.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { GrantDeniedError } from '../../src/access/grant-commands.ts';
import { readAccount } from '../../src/access/account-data.ts';
import { type AccountActor } from '../../src/request/access.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { trustedAccessPorts } from '../support/trusted-access.ts';
import { dropTestDatabase } from '../support/drop-test-database.ts';
import { configureTestReceiptKeys, testReceiptKeys } from '../support/receipt-keys.ts';

const routeKey = new Uint8Array(32).fill(37);
const root = { route: 0, id: GLOBAL_CONTEXT };
const input = {
  title: 'First Realm',
  summary: 'A community',
  visibility: 'protected' as const,
  contextId: GLOBAL_CONTEXT,
};
const context = (idempotencyKey: string = randomUUID()) => ({ idempotencyKey, deadline: Date.now() + 90_000 });
const readContext = (actor: AccountActor | { kind: 'anonymous' }) => ({ actor, deadline: Date.now() + 90_000 });

// Privileged setup only; commands use genuine Auth tokens and production Access.
async function fixture(pool: Pool, admin: Pool) {
  const url = new URL(process.env.DATABASE_URL!);
  const database = `community_auth_${process.pid}`;
  await admin.query(`CREATE DATABASE ${database}`);
  url.pathname = `/${database}`;
  migrateAuth(url.href);
  const authPool = new Pool({ connectionString: url.href });
  const issuer = 'https://community.auth.test';
  const signingKey = {
    ...(await exportJWK((await generateKeyPair('ES256', { extractable: true })).privateKey)),
    kid: 'community',
  };
  const ids = [newId(0x1234), newId(0x2345)];
  const approvals = new Set(ids);
  const actions = [
    'space:create',
    'space:manage',
    'space:read',
    'realm:create',
    'realm:manage',
    'realm:read',
    'realm:publish',
    'context:read',
    'context:adopt',
    'subject:read',
  ];
  const password = 'community test password with enough entropy';
  const auth = await createAuthService({
    database: authPool,
    issuer,
    audience: 'https://community.api.test',
    secret: 'community-test-secret-with-at-least-32-bytes',
    signing: { activeKid: signingKey.kid, privateKeys: [signingKey] },
    trustedAccess: trustedAccessPorts({
      async readAccount(id) {
        const row = await readAccount(admin, routeOf(id)!, id);
        return (
          row && {
            accountId: row.accountId,
            kind: row.kind,
            state: row.state,
            authnEpoch: Number(row.minimumAuthnEpoch),
            automated: false,
          }
        );
      },
      async authorizeProvisioning(reference) {
        if (!approvals.delete(reference)) throw new Error('Unknown fixture provisioning reference');
        return { accountId: reference };
      },
    }),
  });
  await auth.internal.registerClient({ clientId: 'community-test', firstParty: true, scopes: actions });
  const access = createAccess({
    actions: productionActions(),
    auth: {
      issuer,
      audience: 'https://community.api.test',
      jwksUrl: `${issuer}/.well-known/jwks.json`,
      fetch: async (url, init) => auth.handler(new Request(url, init)),
    },
  });
  const actors: AccountActor[] = [];
  const tokens: string[] = [];
  async function issueActors() {
    actors.length = 0;
    tokens.length = 0;
    for (const id of ids) {
      const signin = await auth.handler(
        new Request(`${issuer}/signin`, {
          method: 'POST',
          headers: { origin: issuer, 'content-type': 'application/json' },
          body: JSON.stringify({
            email: `${id}@community.test`,
            password,
            client_id: 'community-test',
            scope: actions,
          }),
        }),
      );
      expect(signin.status).toBe(200);
      const cookie = signin.headers
        .getSetCookie()
        .map((value) => value.split(';')[0])
        .join('; ');
      const issued = await auth.handler(
        new Request(`${issuer}/token`, {
          method: 'POST',
          headers: { origin: issuer, 'content-type': 'application/json', cookie },
          body: '{}',
        }),
      );
      expect(issued.status).toBe(200);
      const token = ((await issued.json()) as { access_token: string }).access_token;
      const actor = await access.authenticate(token, { pool, deadline: Date.now() + 600_000 });
      if (actor.kind !== 'account') throw new Error('Auth did not issue an account actor');
      actors.push(actor);
      tokens.push(token);
    }
  }
  for (const id of ids) {
    await admin.query(
      "INSERT INTO access.account (route, account_id, kind, state, transaction_id) VALUES ($1,$2,'actor','pending',$2)",
      [routeOf(id), id],
    );
    await auth.internal.provisionPassword({ authorization: id, email: `${id}@community.test`, password });
    await admin.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [routeOf(id), id]);
  }
  await issueActors();
  async function grant(id: string, target = root, action = 'space:create') {
    await admin.query(
      "INSERT INTO access.resource_grant (route,resource_id,subject_id,action,valid,transaction_id) VALUES ($1,$2,$3,$4,'(,)'::tstzrange,$3) ON CONFLICT DO NOTHING",
      [target.route, target.id, id, action],
    );
  }
  return {
    access,
    get actor() {
      return actors[0]!;
    },
    get bearer() {
      return tokens[0]!;
    },
    get other() {
      return actors[1]!;
    },
    grant,
    async restoreAccounts() {
      await admin.query(
        `UPDATE access.account
         SET state='active', authn_fenced=false, fence_receipt_id=NULL, suspension_reason=NULL
         WHERE account_id=ANY($1::uuid[])`,
        [ids],
      );
      await issueActors();
    },
    async close() {
      await authPool.end();
      await dropTestDatabase(admin, database);
    },
  };
}

let pool: Pool;
let admin: Pool;
let f: Awaited<ReturnType<typeof fixture>>;
let realm: typeof import('../../src/community/realm.ts');
let space: typeof import('../../src/community/space.ts');
let publication: typeof import('../../src/community/publication.ts');
beforeAll(async () => {
  pool = createPool(process.env.DATABASE_URL!);
  pool.options.max = 1;
  configureTestReceiptKeys(pool);
  admin = new Pool({ connectionString: process.env.DATABASE_URL });
  f = await fixture(pool, admin);
  space = await import('../../src/community/space.ts');
  realm = await import('../../src/community/realm.ts');
  publication = await import('../../src/community/publication.ts');
});
beforeEach(async () => {
  await admin.query(
    'TRUNCATE community.subject_community_realms, community.publication_head, community.publication, community.publication_intent, community.publication_subject_candidate, community.publication_subject_reservation, community.realm, community.realm_revision, community.space, community.space_revision, access.resource_initialization, access.resource_role_grant, access.resource_grant, core.receipt, core.outbox, editorial.write_basis CASCADE',
  );
  await f.restoreAccounts();
  await f.grant(f.actor.accountId);
});
afterAll(async () => {
  await f?.close();
  await pool?.end();
  await admin?.end();
});
const deps = () => ({
  clock: () => new Date(),
  pool,
  access: f.access,
  routeKey,
  deadlineNow: () => Date.now(),
});
async function createSpace() {
  return (await space.createSpace(deps(), f.actor, { title: 'Host Space' }, context())).value.spaceId;
}
async function createRealm(visibility: 'public' | 'protected' = 'protected') {
  const spaceId = await createSpace();
  await f.grant(f.actor.accountId, root, 'realm:create');
  const created = await realm.createRealm(deps(), f.actor, { ...input, spaceId, visibility }, context());
  const realmId = created.value.realmId;
  await f.grant(f.actor.accountId, { route: routeOf(realmId)!, id: realmId }, 'realm:publish');
  return { realmId, revisionId: created.value.revisionId, route: routeOf(realmId)! };
}
async function insertSubject(route = 0x4321) {
  const subjectId = newId(route);
  await admin.query(
    "INSERT INTO semantic.subject (route, subject_id, type, recorded_transaction_id) VALUES ($1,$2,'schema:Book',$2)",
    [route, subjectId],
  );
  return subjectId;
}
async function counts() {
  return (
    await admin.query(`SELECT
      (SELECT count(*)::integer FROM community.publication) AS records,
      (SELECT count(*)::integer FROM community.publication_head) AS heads,
      (SELECT count(*)::integer FROM access.resource_grant) AS grants,
      (SELECT count(*)::integer FROM access.resource_initialization) AS initialized,
      (SELECT count(*)::integer FROM access.resource_role_grant) AS roles,
      (SELECT count(*)::integer FROM semantic.subject) AS subjects,
      (SELECT count(*)::integer FROM semantic.revision) AS revisions,
      (SELECT count(*)::integer FROM semantic.fact) AS facts,
      (SELECT count(*)::integer FROM semantic.context) AS contexts,
      (SELECT count(*)::integer FROM core.receipt) AS receipts,
      (SELECT count(*)::integer FROM core.outbox) AS events,
      (SELECT sum(position)::text FROM core.partition) AS position`)
  ).rows[0];
}
async function slot(realmId: string, subjectId: string) {
  return (
    await admin.query(
      `SELECT h.publication_id, h.verdict, p.predecessor, p.subject_revision_id, p.actor,
              p.xmin::text = h.xmin::text AS same_transaction
       FROM community.publication_head h
       JOIN community.publication p ON p.route = h.route AND p.publication_id = h.publication_id
       WHERE h.realm_id = $1 AND h.subject_id = $2`,
      [realmId, subjectId],
    )
  ).rows[0] as
    | {
        publication_id: string;
        verdict: string;
        predecessor: string | null;
        subject_revision_id: string | null;
        actor: string;
        same_transaction: boolean;
      }
    | undefined;
}

test('an exact cross-home Realm abort records terminal custody while leaving the publication slot empty', async () => {
  const { realmId, route, revisionId } = await createRealm();
  const partition = partitionOf(route);
  const subjectRoute = partition === partitionOf(0x4321) ? 0x4332 : 0x4321;
  const subjectId = await insertSubject(subjectRoute);
  const input = { realmId, subjectId, expectedRealmRevision: revisionId };
  const request = context();
  const otherRequest = context();
  const application = ensureCommunityApplication();
  const abort = () =>
    application.abortCrossHomePublication({ dependencies: deps(), actor: f.actor, intent: input, context: request });

  expect(await abort()).toEqual({ kind: 'preparing' });
  const opened = await openCrossHomePublicationIntent(deps(), f.actor, input, request);
  const other = await openCrossHomePublicationIntent(deps(), f.actor, input, otherRequest);
  if (!opened || !other) throw new Error('Expected cross-home Realm intent receipts');
  expect(await openCrossHomePublicationIntent(deps(), f.actor, input, request)).toEqual({ ...opened, replayed: true });
  expect(await slot(realmId, subjectId)).toBeUndefined();
  await expect(abortCrossHomePublicationIntent(deps(), f.other, input, request)).rejects.toBeInstanceOf(
    GrantDeniedError,
  );

  const result = await abort();
  if (result.kind !== 'aborted') throw new Error('Expected the exact native Realm terminal receipt');
  expect(result.receipt).toMatchObject({
    value: { intentId: opened.value.intentId },
    partition,
    replayed: false,
  });
  expect(await abort()).toEqual({ kind: 'aborted', receipt: { ...result.receipt, replayed: true } });
  expect(await finalizeCrossHomePublicationIntent(deps(), f.actor, input, request)).toEqual({ kind: 'preparing' });
  expect(
    (
      await admin.query(
        `SELECT i.accepted_transaction_id, i.aborted_transaction_id, e.type, e.subject, e.data,
                i.xmin = b.xmin AND b.xmin = e.xmin AS same_transaction
         FROM community.publication_intent i
         JOIN editorial.write_basis b ON b.transaction_id = i.aborted_transaction_id AND b.partition_no = $3
         JOIN core.outbox e ON (e.partition_no, e.epoch, e.position, e.event_seq) = (b.partition_no, b.epoch, b.position, 0)
         WHERE (i.route, i.intent_id) = ($1, $2)`,
        [route, opened.value.intentId, partition],
      )
    ).rows,
  ).toEqual([
    {
      accepted_transaction_id: opened.transactionId,
      aborted_transaction_id: result.receipt.transactionId,
      type: 'com.rezics.community.publication-intent.aborted.v1',
      subject: realmId,
      data: { intentId: opened.value.intentId },
      same_transaction: true,
    },
  ]);

  // An intent from the previous authority generation cannot settle under the new one.
  await admin.query("UPDATE core.partition SET write_state = 'fenced' WHERE partition_no = $1", [partition]);
  await admin.query("UPDATE core.partition SET write_state = 'active' WHERE partition_no = $1", [partition]);
  expect(await abortCrossHomePublicationIntent(deps(), f.actor, input, otherRequest)).toEqual({ kind: 'preparing' });
  expect(
    (
      await admin.query(
        'SELECT aborted_transaction_id FROM community.publication_intent WHERE (route, intent_id) = ($1, $2)',
        [route, other.value.intentId],
      )
    ).rows,
  ).toEqual([{ aborted_transaction_id: null }]);
  expect(await slot(realmId, subjectId)).toBeUndefined();
}, 120_000);

test('the Work home holds atomic dispatch custody until the exact Realm abort is received', async () => {
  const { realmId, route, revisionId } = await createRealm();
  const workRoute = partitionOf(route) === partitionOf(0x4321) ? 0x4332 : 0x4321;
  const subjectId = await insertSubject(workRoute);
  const input = { realmId, subjectId, expectedRealmRevision: revisionId };
  const application = ensureCommunityApplication();
  const stage = (request: ReturnType<typeof context>) =>
    application.stageCrossHomePublication({
      dependencies: deps(),
      actor: f.actor,
      intent: input,
      context: request,
    });

  const refusedRequest = context();
  await openCrossHomePublicationIntent(deps(), f.actor, input, refusedRequest);
  expect((await abortCrossHomePublicationIntent(deps(), f.actor, input, refusedRequest)).kind).toBe('aborted');
  expect(await stage(refusedRequest)).toEqual({ kind: 'preparing' });

  const request = context();
  const intent = await openCrossHomePublicationIntent(deps(), f.actor, input, request);
  if (!intent) throw new Error('Expected an exact cross-home Realm receipt');
  const dispatched = await stage(request);
  if (dispatched.kind !== 'recorded') throw new Error(`Expected Work dispatch, received ${dispatched.kind}`);
  expect(dispatched.receipt).toMatchObject({
    value: { intentId: intent.value.intentId, realmId, subjectId },
    partition: partitionOf(workRoute),
    replayed: false,
  });

  const custody = async () =>
    (
      await admin.query(
        `SELECT r.intent_id,r.source_transaction_id,r.recorded_transaction_id,r.dispatched_transaction_id,
                c.seek_key,e.type,e.subject,e.data,
                r.xmin=c.xmin AND c.xmin=b.xmin AND b.xmin=e.xmin AS same_transaction
         FROM community.publication_subject_reservation r
         JOIN community.publication_subject_candidate c ON (c.route,c.subject_id,c.realm_id)=(r.route,r.subject_id,r.realm_id)
         JOIN editorial.write_basis b ON b.partition_no=$3 AND b.transaction_id=r.dispatched_transaction_id
         JOIN core.outbox e ON (e.partition_no,e.epoch,e.position,e.event_seq)=(b.partition_no,b.epoch,b.position,0)
         WHERE (r.route,r.subject_id)=($1,$2)`,
        [workRoute, subjectId, partitionOf(workRoute)],
      )
    ).rows;
  const retained = await custody();
  expect(retained).toEqual([
    {
      intent_id: intent.value.intentId,
      source_transaction_id: intent.transactionId,
      recorded_transaction_id: expect.any(String),
      dispatched_transaction_id: dispatched.receipt.transactionId,
      seek_key: expect.any(String),
      type: 'com.rezics.community.publication-subject-reservation.dispatched.v1',
      subject: subjectId,
      data: { intentId: intent.value.intentId, realmId, subjectId },
      same_transaction: true,
    },
  ]);
  expect(retained[0]!.recorded_transaction_id).not.toBe(dispatched.receipt.transactionId);
  const workHome = partitionOf(workRoute);
  const fenceWork = () =>
    admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [workHome]);
  await expect(fenceWork()).rejects.toMatchObject({
    code: '55P03',
    message: 'Community publication handoff is outstanding',
  });

  const effects = communityDeclaredEffects({ pool, clock: () => new Date(), client: undefined }) as readonly Effect[];
  const effect = effects.find((entry) => entry.name === 'community_publication_subject_abort_ack');
  if (!effect) throw new Error('The default worker does not own Work abort acknowledgement');
  async function eventAt(receipt: { partition: number; position: bigint }, type: string) {
    let selected: CloudEvent | undefined;
    await projectBatch(pool, {
      partition: receipt.partition,
      consumer: 'publication_abort_ack_native_test',
      async apply(envelopes) {
        selected = envelopes
          .find((entry) => entry.position === receipt.position)
          ?.events.find((event) => event.type === type);
      },
    });
    if (!selected) throw new Error(`Expected native ${type} delivery`);
    return selected;
  }
  const dispatchEvent = await eventAt(
    dispatched.receipt,
    'com.rezics.community.publication-subject-reservation.dispatched.v1',
  );
  await effect.run(dispatchEvent);
  await expect(fenceWork()).rejects.toMatchObject({ code: '55P03' });
  const abort = await abortCrossHomePublicationIntent(deps(), f.actor, input, request);
  if (abort.kind !== 'aborted') throw new Error('Expected the exact Realm abort');
  const abortEvent = await eventAt(abort.receipt, 'com.rezics.community.publication-intent.aborted.v1');
  await expect(effect.run({ ...abortEvent, id: randomUUID() })).rejects.toMatchObject({ reason: 'contention' });
  await expect(fenceWork()).rejects.toMatchObject({ code: '55P03' });

  await effect.run(dispatchEvent);
  await effect.run(abortEvent);
  expect(
    (
      await admin.query(
        `SELECT terminal_transaction_id,terminal_position::text,terminal_event_id,terminal_publication_id
     FROM community.publication_subject_handoff WHERE (route,subject_id,intent_id)=($1,$2,$3)`,
        [workRoute, subjectId, intent.value.intentId],
      )
    ).rows,
  ).toEqual([
    {
      terminal_transaction_id: abort.receipt.transactionId,
      terminal_position: abort.receipt.position.toString(),
      terminal_event_id: abortEvent.id,
      terminal_publication_id: null,
    },
  ]);
  expect(await stage(request)).toEqual({ kind: 'recorded', receipt: { ...dispatched.receipt, replayed: true } });
  expect(await custody()).toEqual(retained);
  expect(await slot(realmId, subjectId)).toBeUndefined();
  const realmHome = partitionOf(route);
  await admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [realmHome]);
  try {
    await effect.run(abortEvent);
  } finally {
    await admin.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [realmHome]);
  }
  await fenceWork();
  await admin.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [workHome]);
}, 120_000);

test('the held cross-home dispatch finalizes and acknowledges one native Realm adoption', async () => {
  const { realmId, route, revisionId } = await createRealm();
  const realmHome = partitionOf(route);
  const workRoute = realmHome === partitionOf(0x4321) ? 0x4332 : 0x4321;
  const workHome = partitionOf(workRoute);
  const subjectId = await insertSubject(workRoute);
  const input = { realmId, subjectId, expectedRealmRevision: revisionId };
  const request = context();
  const application = ensureCommunityApplication();
  const original = { dependencies: deps(), actor: f.actor, intent: input, context: request };
  const finish = () => application.publishCrossHomePublication(original);
  const fenceWork = () =>
    admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [workHome]);
  expect(await application.finalizeCrossHomePublication(original)).toEqual({ kind: 'preparing' });
  expect(await application.finalizeCrossHomePublication({ ...original, context: context() })).toEqual({
    kind: 'preparing',
  });
  expect(await slot(realmId, subjectId)).toBeUndefined();
  const committed = await finish();
  if (committed.kind !== 'committed') throw new Error(`Expected native Realm adoption, received ${committed.kind}`);
  const staged = await application.stageCrossHomePublication(original);
  if (staged.kind !== 'recorded') throw new Error('Expected the exact Work dispatch');
  expect(staged.receipt.replayed).toBe(true);
  expect(await finish()).toEqual({ kind: 'committed', receipt: { ...committed.receipt, replayed: true } });
  expect(await application.abortCrossHomePublication(original)).toEqual({ kind: 'preparing' });
  expect(await slot(realmId, subjectId)).toMatchObject({
    publication_id: committed.receipt.value.publicationId,
    verdict: 'adopt',
    same_transaction: true,
  });
  await expect(fenceWork()).rejects.toMatchObject({ code: '55P03' });

  const adoptions: CloudEvent[] = [];
  await projectBatch(pool, {
    partition: realmHome,
    consumer: 'publication_cross_home_adoption_native_test',
    async apply(envelopes) {
      const adoption = envelopes.find((entry) => entry.position === committed.receipt.position)?.events[0];
      if (adoption) adoptions.push(adoption);
    },
  });
  const [adoption] = adoptions;
  if (!adoption) throw new Error('Expected native adoption outbox event');
  const effects = communityDeclaredEffects({ pool, clock: () => new Date(), client: undefined }) as readonly Effect[];
  const effect = effects.find((entry) => entry.name === 'community_publication_subject_candidate');
  if (!effect) throw new Error('Expected the mounted Community publication relay');
  await expect(effect.run({ ...adoption, id: randomUUID() })).rejects.toMatchObject({ reason: 'contention' });
  await expect(fenceWork()).rejects.toMatchObject({ code: '55P03' });
  await admin.query('UPDATE community.publication SET actor=NULL WHERE (route,publication_id)=($1,$2)', [
    route,
    committed.receipt.value.publicationId,
  ]);
  await effect.run(adoption);
  await effect.run(adoption);
  const { rows } = await admin.query(
    `SELECT terminal_transaction_id,terminal_position::text,terminal_event_id,terminal_publication_id
     FROM community.publication_subject_handoff WHERE (route,subject_id,intent_id)=($1,$2,$3)`,
    [workRoute, subjectId, staged.receipt.value.intentId],
  );
  expect(rows).toEqual([
    {
      terminal_transaction_id: committed.receipt.transactionId,
      terminal_position: committed.receipt.position.toString(),
      terminal_event_id: adoption.id,
      terminal_publication_id: committed.receipt.value.publicationId,
    },
  ]);
  await fenceWork();
  await admin.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [workHome]);
}, 120_000);

test('the default Community effect projects an exact native Realm slot into the Work home once', async () => {
  const { realmId, route } = await createRealm();
  const realmHome = partitionOf(route);
  const workRoute = realmHome === partitionOf(0x4321) ? 0x4332 : 0x4321;
  const subjectId = await insertSubject(workRoute);
  const adopted = await publication.publish(deps(), f.actor, { realmId, subjectId }, context());
  const withdrawn = await publication.withdraw(
    deps(),
    f.actor,
    { realmId, subjectId, expectedHead: adopted.value.publicationId },
    context(),
  );
  const rejected = await publication.reject(
    deps(),
    f.actor,
    { realmId, subjectId, expectedHead: withdrawn.value.publicationId },
    context(),
  );

  const effects = communityDeclaredEffects({ pool, clock: () => new Date(), client: undefined }) as readonly Effect[];
  const effect = effects.find((item) => item.name === 'community_publication_subject_candidate');
  if (!effect) throw new Error('The default worker does not own publication candidate projection');
  const decisions: CloudEvent[] = [];
  expect(
    await projectBatch(pool, {
      partition: realmHome,
      consumer: 'publication_candidate_native_test',
      async apply(envelopes) {
        decisions.push(
          ...envelopes.flatMap((entry) => entry.events).filter((event) => effect.types.includes(event.type)),
        );
      },
    }),
  ).toMatchObject({ status: 'read', position: rejected.position });
  expect(decisions.map((event) => event.type)).toEqual([
    'com.rezics.community.publication.adopted.v1',
    'com.rezics.community.publication.withdrawn.v1',
    'com.rezics.community.publication.rejected.v1',
  ]);
  const candidates = async () =>
    (
      await admin.query(
        'SELECT realm_id,seek_key FROM community.publication_subject_candidate WHERE (route,subject_id)=($1,$2)',
        [workRoute, subjectId],
      )
    ).rows;
  const [adoptedEvent, withdrawnEvent, rejectedEvent] = decisions;
  await expect(effect.run({ ...adoptedEvent!, sequence: withdrawnEvent!.sequence })).rejects.toMatchObject({
    reason: 'contention',
  });
  await admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [realmHome]);
  try {
    await expect(effect.run(rejectedEvent!)).rejects.toMatchObject({ reason: 'contention' });
    expect(await candidates()).toEqual([]);
  } finally {
    await admin.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [realmHome]);
  }

  await setNativePartitionEpochForFixture({ admin }, realmHome, rejected.epoch + 1);
  try {
    await effect.run(rejectedEvent!);
    const retained = await candidates();
    expect(retained).toEqual([{ realm_id: realmId, seek_key: expect.any(String) }]);
    await effect.run(withdrawnEvent!);
    await effect.run(adoptedEvent!);
    await effect.run(rejectedEvent!);
    expect(await candidates()).toEqual(retained);
    expect(await slot(realmId, subjectId)).toMatchObject({
      publication_id: rejected.value.publicationId,
      verdict: 'reject',
    });
    expect(
      (
        await admin.query(
          `SELECT subject,data FROM core.outbox WHERE partition_no=$1
           AND type='com.rezics.community.publication-subject-candidate.projected.v1'`,
          [partitionOf(workRoute)],
        )
      ).rows,
    ).toEqual([{ subject: subjectId, data: { subjectId } }]);
  } finally {
    await setNativePartitionEpochForFixture({ admin }, realmHome, rejected.epoch);
  }
}, 120_000);

test('two remote Realm placements keep independent current decisions and leave all-Realm inventory preparing', async () => {
  const workRoute = 0x4321;
  const subjectId = await insertSubject(workRoute);
  await f.grant(f.actor.accountId, { route: workRoute, id: subjectId }, 'subject:read');
  await f.grant(f.actor.accountId, root, 'realm:create');
  const usedHomes = new Set([partitionOf(workRoute)]);

  async function createRemoteRealm(title: string) {
    for (let candidate = 0; candidate < 64; candidate++) {
      const request = context(`inventory:${title}:${candidate}`);
      const route = anchorRoute(routeKey, `${f.actor.accountId}\ncommunity.space.create\n${request.idempotencyKey}`);
      const home = partitionOf(route);
      if (usedHomes.has(home)) continue;
      usedHomes.add(home);
      const spaceId = (await space.createSpace(deps(), f.actor, { title: `${title} Host` }, request)).value.spaceId;
      const { value } = await realm.createRealm(deps(), f.actor, { ...input, title, spaceId }, context());
      expect(routeOf(value.realmId)).toBe(route);
      await f.grant(f.actor.accountId, { route, id: spaceId }, 'space:read');
      await f.grant(f.actor.accountId, { route, id: value.realmId }, 'realm:publish');
      await f.grant(f.actor.accountId, { route, id: value.realmId }, 'realm:read');
      return { realmId: value.realmId, title, home };
    }
    throw new Error('Could not choose a distinct native Realm home');
  }

  const left = await createRemoteRealm('First inventory Realm');
  const right = await createRemoteRealm('Second inventory Realm');
  const consumer = 'publication_two_realm_placements_test';
  await admin.query(
    `INSERT INTO core.consumer_checkpoint (partition_no, consumer, epoch, position)
     SELECT partition_no, $1, epoch, position FROM core.partition WHERE partition_no = ANY($2::integer[])`,
    [consumer, [left.home, right.home]],
  );
  const first = await publication.publish(deps(), f.actor, { realmId: left.realmId, subjectId }, context());
  const { deadline } = readContext(f.actor);
  const replayStart = await beginPublicationSubjectRepair(pool, right.home, deadline);
  const second = await publication.publish(deps(), f.actor, { realmId: right.realmId, subjectId }, context());
  const replayEnd = await beginPublicationSubjectRepair(pool, right.home, deadline);
  expect([first.partition, second.partition]).toEqual([left.home, right.home]);

  const effects = communityDeclaredEffects({ pool, clock: () => new Date(), client: undefined }) as readonly Effect[];
  const effect = effects.find((entry) => entry.name === 'community_publication_subject_candidate');
  if (!effect) throw new Error('Expected the mounted Community publication relay');
  const deliver = async (receipt: { partition: number; position: bigint }) => {
    expect(
      await projectBatch(pool, {
        consumer,
        partition: receipt.partition,
        async apply(envelopes) {
          const event = envelopes.find(({ position }) => position === receipt.position)?.events[0];
          if (!event || !effect.types.includes(event.type)) throw new Error('Expected the exact Realm decision');
          await effect.run(event);
        },
      }),
    ).toMatchObject({ status: 'read', position: receipt.position });
  };
  const candidates = async () =>
    (
      await admin.query<{ realm_id: string; seek_key: string }>(
        'SELECT realm_id,seek_key FROM community.publication_subject_candidate WHERE (route,subject_id)=($1,$2) ORDER BY realm_id',
        [workRoute, subjectId],
      )
    ).rows;
  const placement = (realmId: string) => observePublicationPlacement(deps(), realmId, subjectId, readContext(f.actor));
  const inventory = () => readPublicationBookHome(deps(), subjectId, readContext(f.actor));
  const sameHome = { state: 'ready', scope: 'same-home', allRealms: 'preparing', items: [] };
  const privateDeps = {
    ...deps(),
    tokens: { current: 1, keys: new Map([[1, crypto.getRandomValues(new Uint8Array(32))]]) },
  };
  const coverage = { generation: randomUUID(), current: async () => true };

  const cut = await beginPublicationSubjectRepair(pool, left.home, deadline);
  await expect(repairPublicationSubjectPage(pool, { ...cut, generation: randomUUID() }, deadline)).rejects.toThrow();
  expect(await candidates()).toEqual([]);
  expect(await repairPublicationSubjectPage(pool, cut, deadline)).toEqual({ examined: 1, next: null });
  const repaired = await candidates();
  expect(repaired.map((row) => row.realm_id)).toEqual([left.realmId]);
  expect(await repairPublicationSubjectPage(pool, cut, deadline)).toEqual({ examined: 1, next: null });
  expect(await candidates()).toEqual(repaired);

  await deliver(first);
  expect(await candidates()).toEqual(repaired);
  expect(await inventory()).toEqual(sameHome);

  const replay = { start: replayStart, end: replayEnd, after: BigInt(replayStart.position) };
  expect(await replayPublicationSubjectRepairWindow(pool, replay, deadline)).toEqual({
    through: second.position,
    drained: true,
  });
  const retained = await candidates();
  await deliver(second);
  expect(await candidates()).toEqual(retained);
  expect(retained.map((row) => row.realm_id)).toEqual([left.realmId, right.realmId].sort());
  expect(new Set(retained.map((row) => row.seek_key)).size).toBe(2);
  const observedLeft = await placement(left.realmId);
  const observedRight = await placement(right.realmId);
  expect(observedLeft?.item).toEqual({ realmId: left.realmId, title: left.title, verdict: 'adopt' });
  expect(observedRight?.item).toEqual({ realmId: right.realmId, title: right.title, verdict: 'adopt' });
  expect(await inventory()).toEqual(sameHome);
  expect(await readPublicationSubjectInventory(privateDeps, subjectId, readContext(f.actor), null)).toEqual({
    kind: 'preparing',
  });
  expect(await readPublicationSubjectInventory(privateDeps, subjectId, readContext(f.actor), coverage)).toMatchObject({
    kind: 'private-page',
    items: expect.arrayContaining([observedLeft!.item, observedRight!.item]),
    next: null,
  });

  const withdrawn = await publication.withdraw(
    deps(),
    f.actor,
    { realmId: right.realmId, subjectId, expectedHead: second.value.publicationId },
    context(),
  );
  await deliver(withdrawn);
  expect(await observedLeft?.current()).toBe(true);
  expect(await observedRight?.current()).toBe(false);
  expect((await placement(right.realmId))?.item.verdict).toBe('withdraw');
  expect(await candidates()).toEqual(retained);
  expect(await inventory()).toEqual(sameHome);
}, 120_000);

test('Subject Realm directory, official designation, and feed scope obey current adoption and disclosure', async () => {
  const publicRealm = await createRealm('public');
  const relatedRealm = await createRealm('public');
  const protectedRealm = await createRealm();
  const subjectId = await insertSubject();
  const otherSubjectId = await insertSubject();
  const publicHead = await publication.publish(deps(), f.actor, { realmId: publicRealm.realmId, subjectId }, context());
  await publication.publish(deps(), f.actor, { realmId: protectedRealm.realmId, subjectId }, context());
  await publication.publish(deps(), f.actor, { realmId: relatedRealm.realmId, subjectId }, context());
  await projectPublicationSubjectCandidate(pool, subjectId, publicRealm.realmId, context().deadline);
  await projectPublicationSubjectCandidate(pool, subjectId, protectedRealm.realmId, context().deadline);
  await projectPublicationSubjectCandidate(pool, subjectId, relatedRealm.realmId, context().deadline);
  const app = createKernel({
    pool,
    routeKey,
    access: f.access,
    receiptKeys: testReceiptKeys(),
    writeRate: createWriteRateLimiter({ secret: 'community-realm-config-fixture-write-key' }),
  });
  const path = `/v1/subjects/${subjectId}/community-realms`;
  const config = (actor = f.bearer) =>
    app.handle(
      new Request(`https://community.api.test${path}/config`, {
        headers: { authorization: `Bearer ${actor}` },
      }),
    );
  const write = (body: unknown, idempotencyKey = randomUUID()) =>
    app.handle(
      new Request(`https://community.api.test${path}/config`, {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${f.bearer}`,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(idempotencyKey),
        },
        body: JSON.stringify(body),
      }),
    );
  const list = (cursor?: string, id = subjectId) =>
    app.handle(
      new Request(
        `https://community.api.test/v1/subjects/${id}/community-realms?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      ),
    );
  const read = { actor: { kind: 'anonymous' } as const, deadline: context().deadline };
  expect((await config()).status).toBe(403);
  expect((await write({ revision: null, sourceRealmIds: [], officialRealmId: null })).status).toBe(403);
  await f.grant(f.actor.accountId, root, 'context:adopt');
  expect(await (await config()).json()).toEqual({
    revision: null,
    sourceRealmIds: [],
    officialRealmId: null,
    withheld: false,
  });

  const before = await list();
  expect(before.status).toBe(200);
  const initial = await before.json();
  expect(initial.next).toEqual(expect.any(String));
  expect((await list(initial.next, otherSubjectId)).status).toBe(400);
  const remaining = await (await list(initial.next)).json();
  expect([...initial.realms, ...remaining.realms]).toEqual(
    [publicRealm.realmId, relatedRealm.realmId].sort().map((id) => ({
      id,
      title: input.title,
      official: false,
      includeInFeed: false,
    })),
  );
  expect(await readSubjectCommunityRealmSources(deps(), subjectId, read)).toEqual([]);

  const chosen = {
    revision: null,
    sourceRealmIds: [publicRealm.realmId, protectedRealm.realmId],
    officialRealmId: relatedRealm.realmId,
  };
  const receipt = randomUUID();
  const saved = await write(chosen, receipt);
  expect(saved.status).toBe(200);
  const stored = await saved.json();
  expect(stored).toMatchObject({
    revision: expect.any(String),
    officialRealmId: relatedRealm.realmId,
    withheld: false,
  });
  expect(await (await write(chosen, receipt)).json()).toEqual(stored);
  expect((await write(chosen)).status).toBe(412);
  expect(await readSubjectCommunityRealmSources(deps(), subjectId, read)).toEqual([publicRealm.realmId]);

  const tagged = await (await list()).json();
  const nextTagged = await (await list(tagged.next)).json();
  expect([...tagged.realms, ...nextTagged.realms]).toEqual(
    [
      { id: publicRealm.realmId, title: input.title, official: false, includeInFeed: true },
      { id: relatedRealm.realmId, title: input.title, official: true, includeInFeed: false },
    ].sort((left, right) => left.id.localeCompare(right.id)),
  );

  await publication.withdraw(
    deps(),
    f.actor,
    { realmId: publicRealm.realmId, subjectId, expectedHead: publicHead.value.publicationId },
    context(),
  );
  expect(await readSubjectCommunityRealmSources(deps(), subjectId, read)).toEqual([]);
  expect(await (await config()).json()).toMatchObject({
    revision: stored.revision,
    sourceRealmIds: [protectedRealm.realmId],
    officialRealmId: relatedRealm.realmId,
    withheld: true,
  });
}, 120_000);

test("a Realm moderator publishes an existing subject into the Realm's single slot for it, and withdraw or reject moves the same head", async () => {
  const { realmId, route } = await createRealm();
  const subjectId = await insertSubject();
  const request = context();
  const adopted = await publication.publish(deps(), f.actor, { realmId, subjectId }, request);
  expect(adopted.partition).toBe(partitionOf(route));
  expect(routeOf(adopted.value.publicationId)).toBe(route);
  expect(adopted.value).toMatchObject({
    realmId,
    subjectId,
    verdict: 'adopt',
    predecessor: null,
    subjectRevisionId: null,
  });
  expect(await slot(realmId, subjectId)).toMatchObject({
    publication_id: adopted.value.publicationId,
    verdict: 'adopt',
    predecessor: null,
    subject_revision_id: null,
    actor: f.actor.accountId,
    same_transaction: true,
  });
  expect(
    (
      await admin.query(
        'SELECT count(*)::integer AS n FROM community.publication_head WHERE realm_id=$1 AND subject_id=$2',
        [realmId, subjectId],
      )
    ).rows,
  ).toEqual([{ n: 1 }]);
  const beforeReplay = await counts();
  expect(await publication.publish(deps(), f.actor, { realmId, subjectId }, context(request.idempotencyKey))).toEqual({
    ...adopted,
    replayed: true,
  });
  expect(await counts()).toEqual(beforeReplay);
  const withdrawn = await publication.withdraw(
    deps(),
    f.actor,
    { realmId, subjectId, expectedHead: adopted.value.publicationId },
    context(),
  );
  expect(withdrawn.value).toMatchObject({
    verdict: 'withdraw',
    predecessor: adopted.value.publicationId,
    subjectRevisionId: null,
  });
  expect(withdrawn.value.publicationId).not.toBe(adopted.value.publicationId);
  expect(await slot(realmId, subjectId)).toMatchObject({
    publication_id: withdrawn.value.publicationId,
    verdict: 'withdraw',
    predecessor: adopted.value.publicationId,
    same_transaction: true,
  });
  expect(await publication.readPublication(deps(), realmId, subjectId, readContext(f.actor))).toBeNull();
  expect((await publication.listPublications(deps(), realmId, readContext(f.actor), { limit: 10 }))!.items).toEqual([]);
  const rejected = await publication.reject(
    deps(),
    f.actor,
    { realmId, subjectId, expectedHead: withdrawn.value.publicationId },
    context(),
  );
  expect(rejected.value).toMatchObject({ verdict: 'reject', predecessor: withdrawn.value.publicationId });
  expect(await slot(realmId, subjectId)).toMatchObject({
    publication_id: rejected.value.publicationId,
    verdict: 'reject',
  });
  expect(
    (
      await admin.query(
        'SELECT count(*)::integer AS n FROM community.publication_head WHERE realm_id=$1 AND subject_id=$2',
        [realmId, subjectId],
      )
    ).rows,
  ).toEqual([{ n: 1 }]);
  expect(
    (
      await admin.query(
        'SELECT count(*)::integer AS n FROM community.publication WHERE realm_id=$1 AND subject_id=$2',
        [realmId, subjectId],
      )
    ).rows,
  ).toEqual([{ n: 3 }]);
  const again = await publication.publish(
    deps(),
    f.actor,
    { realmId, subjectId, expectedHead: rejected.value.publicationId },
    context(),
  );
  expect(await publication.readPublication(deps(), realmId, subjectId, readContext(f.actor))).toMatchObject({
    realmId,
    subjectId,
    publicationId: again.value.publicationId,
    verdict: 'adopt',
    subjectRevisionId: null,
  });
  for (const query of [
    "UPDATE community.publication SET verdict='adopt' WHERE publication_id=$1",
    'DELETE FROM community.publication WHERE publication_id=$1',
  ])
    expect(await admin.query(query, [adopted.value.publicationId]).catch((error) => error)).toMatchObject({
      code: '23514',
    });
});

test('publishing grants nothing on the subject or the Global Context, and a non-moderator, suspended account, missing subject or stale head writes nothing', async () => {
  const { realmId, route } = await createRealm();
  const subjectId = await insertSubject();
  const otherSubject = await insertSubject(0x2222);
  const before = await counts();
  const adopted = await publication.publish(deps(), f.actor, { realmId, subjectId }, context());
  const after = await counts();
  expect(after.records).toBe(before.records + 1);
  expect(after.heads).toBe(before.heads + 1);
  expect(after.receipts).toBe(before.receipts + 1);
  expect(after.events).toBe(before.events + 1);
  expect(after.grants).toBe(before.grants);
  expect(after.initialized).toBe(before.initialized);
  expect(after.roles).toBe(before.roles);
  expect(after.subjects).toBe(before.subjects);
  expect(after.revisions).toBe(before.revisions);
  expect(after.facts).toBe(before.facts);
  expect(after.contexts).toBe(before.contexts);
  for (const resource of [subjectId, otherSubject, GLOBAL_CONTEXT]) {
    expect(
      (
        await admin.query(
          'SELECT count(*)::integer AS n FROM access.resource_grant WHERE resource_id=$1 AND action LIKE $2',
          [resource, 'subject:%'],
        )
      ).rows,
    ).toEqual([{ n: 0 }]);
    expect(
      (
        await admin.query('SELECT count(*)::integer AS n FROM access.resource_initialization WHERE resource_id=$1', [
          resource,
        ])
      ).rows,
    ).toEqual(resource === GLOBAL_CONTEXT ? expect.any(Array) : [{ n: 0 }]);
  }
  expect(
    (
      await admin.query(
        "SELECT count(*)::integer AS n FROM access.resource_grant WHERE resource_id=$1 AND action='realm:publish'",
        [GLOBAL_CONTEXT],
      )
    ).rows,
  ).toEqual([{ n: 0 }]);
  expect(
    (await admin.query('SELECT count(*)::integer AS n FROM access.resource_grant WHERE resource_id=$1', [subjectId]))
      .rows,
  ).toEqual([{ n: 0 }]);

  const untouched = async (run: () => Promise<unknown>) => {
    const snapshot = await counts();
    const error = await run().catch((cause) => cause);
    expect(await counts()).toEqual(snapshot);
    return error;
  };
  expect(
    await untouched(() => publication.publish(deps(), f.other, { realmId, subjectId: otherSubject }, context())),
  ).toBeInstanceOf(GrantDeniedError);
  expect(
    await untouched(() => publication.publish(deps(), f.actor, { realmId, subjectId: newId(route) }, context())),
  ).toBeInstanceOf(GrantDeniedError);
  expect(
    await untouched(() =>
      publication.publish(deps(), f.actor, { realmId, subjectId, expectedHead: newId(route) }, context()),
    ),
  ).toBeInstanceOf(publication.PublicationConflictError);
  expect(await untouched(() => publication.publish(deps(), f.actor, { realmId, subjectId }, context()))).toBeInstanceOf(
    publication.PublicationConflictError,
  );
  expect(
    await untouched(() =>
      publication.withdraw(deps(), f.actor, { realmId, subjectId, expectedHead: newId(route) }, context()),
    ),
  ).toBeInstanceOf(publication.PublicationConflictError);
  await suspendAccount(admin, f.actor.accountId);
  expect(
    await untouched(() =>
      publication.reject(deps(), f.actor, { realmId, subjectId, expectedHead: adopted.value.publicationId }, context()),
    ),
  ).toBeInstanceOf(AuthenticationError);
  expect(await slot(realmId, subjectId)).toMatchObject({
    publication_id: adopted.value.publicationId,
    verdict: 'adopt',
  });
});

test("a Realm's publication list is a keyset page whose every item passes final disclosure", async () => {
  const { realmId, revisionId } = await createRealm();
  const subjects = [await insertSubject(0x3100), await insertSubject(0x3200), await insertSubject(0x3300)];
  const published = [];
  for (const subjectId of subjects)
    published.push(await publication.publish(deps(), f.actor, { realmId, subjectId }, context()));
  const owner = readContext(f.actor);
  const first = await publication.listPublications(deps(), realmId, owner, { limit: 2 });
  expect(first!.items).toHaveLength(2);
  expect(
    first!.items.every(
      (item) => item.verdict === 'adopt' && item.subjectRevisionId === null && item.realmId === realmId,
    ),
  ).toBe(true);
  expect(first!.next).toBeString();
  const second = await publication.listPublications(deps(), realmId, owner, { cursor: first!.next!, limit: 2 });
  expect(second!.items).toHaveLength(1);
  expect(second!.next).toBeNull();
  expect(first!.items[0]!.publishedAt >= first!.items[1]!.publishedAt).toBe(true);
  expect(first!.items[1]!.publishedAt >= second!.items[0]!.publishedAt).toBe(true);
  const seen = [...first!.items, ...second!.items].map((item) => item.publicationId);
  expect(new Set(seen)).toEqual(new Set(published.map((row) => row.value.publicationId)));
  await Bun.sleep(5);
  const newest = await publication.publish(
    deps(),
    f.actor,
    { realmId, subjectId: await insertSubject(0x3400) },
    context(),
  );
  const continued = await publication.listPublications(deps(), realmId, owner, { cursor: first!.next!, limit: 2 });
  const firstIds = new Set(first!.items.map((item) => item.publicationId));
  expect(continued!.items.every((item) => !firstIds.has(item.publicationId))).toBe(true);
  expect(continued!.items.some((item) => item.publicationId === newest.value.publicationId)).toBe(false);
  const refreshed = await publication.listPublications(deps(), realmId, owner, { limit: 1 });
  expect(refreshed!.items[0]!.publicationId).toBe(newest.value.publicationId);
  expect(await publication.listPublications(deps(), realmId, readContext(f.other), { limit: 10 })).toBeNull();
  expect(
    await publication.listPublications(deps(), realmId, readContext({ kind: 'anonymous' }), { limit: 10 }),
  ).toBeNull();
  expect(await publication.readPublication(deps(), realmId, subjects[2]!, readContext(f.other))).toBeNull();
  const cleanup = await admin.connect();
  try {
    await cleanup.query('BEGIN');
    await cleanup.query("SELECT set_config('semantic.erasure_cleanup','on',true)");
    await cleanup.query('DELETE FROM semantic.search_selection_state WHERE subject_id=$1', [subjects[1]]);
    await cleanup.query('DELETE FROM semantic.subject WHERE subject_id=$1', [subjects[1]]);
    await cleanup.query('COMMIT');
  } catch (error) {
    await cleanup.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    cleanup.release();
  }
  const disclosed = await publication.listPublications(deps(), realmId, owner, { limit: 10 });
  expect(disclosed!.items.map((item) => item.subjectId)).not.toContain(subjects[1]);
  expect(new Set(disclosed!.items.map((item) => item.subjectId))).toEqual(
    new Set([subjects[2]!, subjects[0]!, newest.value.subjectId]),
  );
  expect(await publication.readPublication(deps(), realmId, subjects[1]!, owner)).toBeNull();
  await realm.updateRealm(deps(), f.actor, { realmId, expectedHead: revisionId, visibility: 'public' }, context());
  const anonymous = await publication.listPublications(deps(), realmId, readContext({ kind: 'anonymous' }), {
    limit: 10,
  });
  expect(anonymous!.items.map((item) => item.subjectId).sort()).toEqual(
    [subjects[2]!, subjects[0]!, newest.value.subjectId].sort(),
  );
  await realm.updateRealm(
    deps(),
    f.actor,
    {
      realmId,
      expectedHead: (await realm.readRealm(deps(), f.actor, realmId, { deadline: Date.now() + 5000 }))!.headRevisionId,
      visibility: 'protected',
    },
    context(),
  );
  expect(
    await publication.listPublications(deps(), realmId, readContext({ kind: 'anonymous' }), { limit: 10 }),
  ).toBeNull();
  expect(
    await publication
      .listPublications(deps(), realmId, owner, { cursor: 'not-a-cursor', limit: 2 })
      .catch((error) => error),
  ).toBeInstanceOf(publication.PublicationCursorError);
  await publication.withdraw(
    deps(),
    f.actor,
    { realmId, subjectId: subjects[2]!, expectedHead: published[2]!.value.publicationId },
    context(),
  );
  expect(
    (await publication.listPublications(deps(), realmId, owner, { limit: 10 }))!.items.map((item) => item.subjectId),
  ).not.toContain(subjects[2]);
  expect(await publication.readPublication(deps(), realmId, subjects[2]!, owner)).toBeNull();
});

test('Book editor inventory lists manageable same-home adoptions without implying global coverage', async () => {
  const { realmId, route } = await createRealm();
  const local = await insertSubject(route);
  const remote = await insertSubject(route >> 4 === 0x432 ? 0x4331 : 0x4321);
  const inventory = (id: string) => readPublicationBookHome(deps(), id, readContext(f.actor));
  const empty = { state: 'ready', scope: 'same-home', allRealms: 'preparing', items: [] };
  expect(await inventory(local)).toEqual(empty);
  const adopted = await publication.publish(deps(), f.actor, { realmId, subjectId: local }, context());
  await publication.publish(deps(), f.actor, { realmId, subjectId: remote }, context());
  expect(await inventory(remote)).toEqual(empty);
  const placed = { ...empty, items: [{ realmId, title: input.title }] };
  expect(await inventory(local)).toEqual(placed);
  const kernel = createKernel({ pool, routeKey, access: f.access, receiptKeys: testReceiptKeys() });
  const url = `https://community.api.test/v1/books/${local}/realmPlacements/sameHome`;
  const authorizedRead = () => kernel.handle(new Request(url, { headers: { authorization: `Bearer ${f.bearer}` } }));
  const authorized = await authorizedRead();
  expect(authorized.status).toBe(200);
  expect(authorized.headers.get('cache-control')).toBe('private, no-store');
  expect(await authorized.json()).toEqual(placed);
  // Private inventory hides the existence of the route from an anonymous reader.
  expect((await kernel.handle(new Request(url))).status).toBe(404);
  expect(await readPublicationBookHome(deps(), local, readContext({ kind: 'anonymous' }))).toBeNull();
  const outsider = await readPublicationBookHome(deps(), local, readContext(f.other));
  expect(outsider === null || (outsider.state === 'ready' && outsider.items.length === 0)).toBe(true);
  await publication.withdraw(
    deps(),
    f.actor,
    { realmId, subjectId: local, expectedHead: adopted.value.publicationId },
    context(),
  );
  const withdrawn = await authorizedRead();
  expect(withdrawn.status).toBe(200);
  expect(await withdrawn.json()).toEqual(empty);
}, 120_000);
