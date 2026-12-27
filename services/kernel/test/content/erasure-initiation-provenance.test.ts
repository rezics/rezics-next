import { suspendAccount, reinstateAccount } from '../support/native-suspension-driver.ts';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createCurrentConsentReader } from '../../../auth/src/current-consent.ts';
import canonicalize from 'canonicalize';
import { createDelegationCommands } from '../../src/access/delegation-commands.ts';
import { createInitiatorRestorer, type DurableInitiatorRecord } from '../../src/access/durable-initiator.ts';
import { beginAuthorErasure, readOperation } from '../../src/content/operations.ts';
import type { AuthorErasureDependencies } from '../../src/content/operation-contract.ts';
import { runCommand } from '../../src/command/command.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { capture, checkGrowth, openGrowthDatabase, seed, type Population } from '../support/growth.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { readErasureInitiatorSnapshot } from './support/erasure-initiator-reader.ts';
import { erasureOperationContext, erasureTargets } from './support/erasure-operation-context.ts';

const hash = (value: unknown) => createHash('sha256').update(canonicalize(value)!).digest('hex');
const db = await openGrowthDatabase();
const f = erasureOperationContext(db, 'delegated');
const { route, id, threadId, authorId, postId, upperId, otherId, context, input, fixedBody, fixedBodySha256 } =
  erasureTargets;
const { grant, verified, renew } = f;
let actor: AccountActor;
beforeAll(f.open);
afterAll(f.close);
async function dependencies(): Promise<AuthorErasureDependencies> {
  actor = await verified(authorId);
  return {
    pool: db.pool,
    access: f.access,
    clock: () => new Date(),
    workflows: {
      async enqueue() {
        throw new Error('Initiation must publish through the durable outbox');
      },
      async status() {
        return null;
      },
    },
  };
}
const kind = 'content.author-erasure';
const anchor = (operationId: string) => ({ route, id: operationId, kind, sourceId: operationId });
const columns = [
  'source_digest',
  'original_minimum_authn_epoch',
  'original_operator_account_id',
  'original_delegation_transaction_id',
  'original_delegation_issued_valid',
  'creation_command_kind',
  'creation_idempotency_key',
  'creation_request_digest',
  'creation_target_route',
  'creation_target_id',
] as const;
async function row(operationId: string) {
  return (
    await db.admin.query(
      'SELECT *, upper_created_at::text AS upper_text FROM content.operation WHERE route=$1 AND operation_id=$2',
      [route, operationId],
    )
  ).rows[0];
}
function record(r: Awaited<ReturnType<typeof row>>): DurableInitiatorRecord | null {
  if (
    [
      'source_digest',
      'original_minimum_authn_epoch',
      'creation_command_kind',
      'creation_idempotency_key',
      'creation_request_digest',
      'creation_target_route',
      'creation_target_id',
    ].some((c) => r[c] == null)
  )
    return null;
  if (
    r.actor_requested_by !== null &&
    (r.original_delegation_transaction_id === null || r.original_delegation_issued_valid === null)
  )
    return null;
  return {
    operation: anchor(r.operation_id),
    initiatorAccountId: r.initiator_account_id,
    actor: {
      kind: r.actor_kind,
      accountId: r.actor_account_id,
      clientId: r.actor_client_id,
      scopes: r.actor_scopes,
      requestedBy: r.actor_requested_by,
      authnEpoch: Number(r.actor_authn_epoch),
    },
    recordedTransactionId: r.recorded_transaction_id,
    sourceDigest: r.source_digest,
    originalAccount: {
      minimumAuthnEpoch: r.original_minimum_authn_epoch,
      operatorAccountId: r.original_operator_account_id,
    },
    originalDelegation:
      r.actor_requested_by === null
        ? null
        : { transactionId: r.original_delegation_transaction_id, issuedValid: r.original_delegation_issued_valid },
    creation: {
      commandKind: r.creation_command_kind,
      idempotencyKey: r.creation_idempotency_key,
      requestDigest: r.creation_request_digest,
      target: { route: r.creation_target_route, id: r.creation_target_id },
    },
  };
}
async function restore(operationId: string) {
  const restorer = createInitiatorRestorer({
    pool: db.pool,
    access: f.access,
    readOperation: readErasureInitiatorSnapshot,
    readConsent: ({ actorAccountId, clientId }) =>
      createCurrentConsentReader({ database: f.authPool }).readCurrentConsent({ actorAccountId, clientId }),
  });
  let restored: AccountActor | undefined;
  const outcome = await runCommand(
    db.pool,
    {
      maintenance: true,
      partition: partitionOf(route),
      authorization: {
        action: 'post:erase',
        resource: { route, id: postId },
        denied: () => new Error('Denied'),
        async prepare(attempt) {
          restored = await restorer.restoreInitiator(
            {
              operation: anchor(operationId),
              action: 'post:erase',
              anchor: {
                resource: { route, id: postId },
                async validate(client) {
                  return (
                    (await client.query('SELECT 1 FROM content.post WHERE route=$1 AND post_id=$2', [route, postId]))
                      .rowCount === 1
                  );
                },
              },
              context: { pool: db.pool, deadline: Date.now() + 10000 },
            },
            attempt.time,
          );
        },
        async authorize() {
          return 'execute';
        },
      },
    },
    async () => ({
      value: null,
      events: [{ type: 'erasure-provenance-test.restored', data: { operationId } }],
    }),
  );
  expect(
    (
      await db.admin.query('SELECT type, data FROM core.outbox WHERE partition_no=$1 AND position=$2', [
        outcome.partition,
        outcome.position,
      ])
    ).rows,
  ).toEqual([{ type: 'erasure-provenance-test.restored', data: { operationId } }]);
  return restored;
}
async function delegatedActor() {
  const principal = await verified(otherId);
  await grant(otherId, 'account:delegate', otherId);
  await grant(postId, 'post:erase', otherId);
  await grant(authorId, 'account:read', otherId);
  const requestedBy = (
    await createDelegationCommands({ pool: db.pool, access: f.access, action: 'account:delegate' }).create(
      { pool: db.pool, deadline: Date.now() + 10000, actor: principal },
      {
        principalId: otherId,
        assignedActorId: authorId,
        requestId: newId(routeOf(otherId)!),
        valid: '(,)',
        key: crypto.randomUUID(),
      },
    )
  ).value.requestedBy;
  return f.delegatedActor(requestedBy);
}

test('author erasure initiation commits the allowlisted durable initiator record on its operation and the matching durableInitiator commitment in its own receipt', async () => {
  const deps = await dependencies();
  for (const [delegated, operator] of [
    [false, null],
    [true, null],
    [true, otherId],
  ] as const) {
    await db.admin.query('UPDATE access.account SET operator_account_id=$3 WHERE route=$1 AND account_id=$2', [
      routeOf(authorId),
      authorId,
      operator,
    ]);
    const creator = delegated ? await delegatedActor() : await verified(authorId);
    const ctx = context();
    const outcome = await beginAuthorErasure(deps, creator, input, ctx);
    expect(outcome.value).toEqual({ operationId: outcome.value.operationId });
    const r = await row(outcome.value.operationId);
    const committed = record(r);
    expect(committed).not.toBeNull();
    expect(committed!.actor).toEqual(creator);
    expect(committed!.operation).toEqual(anchor(outcome.value.operationId));
    expect(committed!.recordedTransactionId).toBe(outcome.transactionId);
    expect(committed!.originalAccount).toEqual({ minimumAuthnEpoch: '1', operatorAccountId: operator });
    if (creator.requestedBy) {
      const assignment = (
        await db.admin.query(
          'SELECT transaction_id, issued_valid::text AS valid FROM access.principal_assignment WHERE route=$1 AND principal_id=$2 AND request_id=$3',
          [routeOf(otherId), otherId, creator.requestedBy.split(':').at(-1)],
        )
      ).rows[0];
      expect(committed!.originalDelegation).toEqual({
        transactionId: assignment.transaction_id,
        issuedValid: assignment.valid,
      });
    } else expect(committed!.originalDelegation).toBeNull();
    expect(committed!.creation).toEqual({
      commandKind: kind,
      idempotencyKey: ctx.idempotencyKey,
      requestDigest: hash([
        {
          principal: { kind: 'account', id: creator.accountId },
          basis: { clientId: creator.clientId, requestedBy: creator.requestedBy },
        },
        input,
      ]),
      target: { route, id: postId },
    });
    expect(committed!.sourceDigest).toBe(
      hash({
        operation: committed!.operation,
        target: committed!.creation.target,
        selection: { ...input, upperCreatedAt: r.upper_text, upperPostId: upperId },
      }),
    );
    const receipt = (
      await db.admin.query('SELECT response FROM core.receipt WHERE transaction_id=$1', [outcome.transactionId])
    ).rows[0];
    expect(receipt.response).toEqual({ operationId: outcome.value.operationId, durableInitiator: hash(committed) });
    expect(await restore(outcome.value.operationId)).toEqual(creator);
    const replay = await beginAuthorErasure(deps, creator, input, context(ctx.idempotencyKey));
    expect(replay.replayed).toBe(true);
    expect(replay.value).toEqual(outcome.value);
    expect(replay.transactionId).toBe(outcome.transactionId);
    expect(await row(outcome.value.operationId)).toEqual(r);
    expect((await readOperation(deps, creator, outcome.value.operationId, context()))?.metadata).toEqual({
      type: 'content.author_erasure',
      ...input,
      processedPosts: 0,
      erasedRevisions: 0,
      steps: 0,
    });
    expect(JSON.stringify(await readOperation(deps, creator, outcome.value.operationId, context()))).not.toContain(
      'durableInitiator',
    );
  }
  await db.admin.query('UPDATE access.account SET operator_account_id=NULL WHERE route=$1 AND account_id=$2', [
    routeOf(authorId),
    authorId,
  ]);
});

test('an operation without provenance, a changed provenance column or a receipt digest mismatch is not restorable', async () => {
  const deps = await dependencies();
  await db.admin.query('UPDATE access.account SET operator_account_id=$3 WHERE route=$1 AND account_id=$2', [
    routeOf(authorId),
    authorId,
    otherId,
  ]);
  const creator = await delegatedActor();
  const outcome = await beginAuthorErasure(deps, creator, input, context());
  const operationId = outcome.value.operationId;
  expect(await restore(operationId)).toEqual(creator);
  const original = await row(operationId);
  const changed = [
    '0'.repeat(64),
    '2',
    authorId,
    newId(route),
    '[2000-01-01,2100-01-01)',
    'content.other',
    'other-key',
    '1'.repeat(64),
    route + 1,
    upperId,
  ];
  // Simulate corrupted storage below the immutable-row guard, then restore it.
  await db.admin.query('ALTER TABLE content.operation DISABLE TRIGGER operation_identity');
  try {
    for (const [index, column] of columns.entries()) {
      for (const value of [changed[index], null]) {
        let stored = false;
        try {
          await db.admin.query(`UPDATE content.operation SET ${column}=$3 WHERE route=$1 AND operation_id=$2`, [
            route,
            operationId,
            value,
          ]);
          stored = true;
        } catch (error) {
          expect((error as { code: string }).code).toBe('23514');
        }
        if (stored) await expect(restore(operationId)).rejects.toThrow();
        await db.admin.query(`UPDATE content.operation SET ${column}=$3 WHERE route=$1 AND operation_id=$2`, [
          route,
          operationId,
          original[column],
        ]);
      }
    }
    for (const [column, value] of [
      ['source_digest', 'A'.repeat(64)],
      ['source_digest', 'a'.repeat(63)],
      ['creation_request_digest', 'F'.repeat(64)],
      ['original_minimum_authn_epoch', '0'],
      ['original_minimum_authn_epoch', '01'],
      ['original_minimum_authn_epoch', '1'.repeat(20)],
      ['original_delegation_issued_valid', 'a'.repeat(257)],
      ['original_operator_account_id', '00000000-0000-4000-8000-000000000000'],
      ['original_delegation_transaction_id', '00000000-0000-4000-8000-000000000000'],
      ['creation_target_id', '00000000-0000-4000-8000-000000000000'],
      ['creation_target_route', -1],
      ['creation_idempotency_key', 'has space'],
      ['creation_idempotency_key', 'x'.repeat(256)],
    ] as const) {
      await expect(
        db.admin.query(`UPDATE content.operation SET ${column}=$3 WHERE route=$1 AND operation_id=$2`, [
          route,
          operationId,
          value,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
    }
    await db.admin.query(
      `UPDATE content.operation SET ${columns.map((c) => `${c}=NULL`).join(',')} WHERE route=$1 AND operation_id=$2`,
      [route, operationId],
    );
    await expect(restore(operationId)).rejects.toThrow();
    await db.admin.query(
      `UPDATE content.operation SET ${columns.map((c, i) => `${c}=$${i + 3}`).join(',')} WHERE route=$1 AND operation_id=$2`,
      [route, operationId, ...columns.map((c) => original[c])],
    );
  } finally {
    await db.admin.query('ALTER TABLE content.operation ENABLE TRIGGER operation_identity');
  }
  await expect(
    db.admin.query('UPDATE content.operation SET source_digest=$3 WHERE route=$1 AND operation_id=$2', [
      route,
      operationId,
      '0'.repeat(64),
    ]),
  ).rejects.toThrow('immutable');
  const receipt = (
    await db.admin.query('SELECT request_digest FROM core.receipt WHERE transaction_id=$1', [outcome.transactionId])
  ).rows[0];
  await db.admin.query('UPDATE core.receipt SET request_digest=$2 WHERE transaction_id=$1', [
    outcome.transactionId,
    Buffer.alloc(32, 9),
  ]);
  await expect(restore(operationId)).rejects.toThrow();
  await db.admin.query('UPDATE core.receipt SET request_digest=$2 WHERE transaction_id=$1', [
    outcome.transactionId,
    receipt.request_digest,
  ]);
  await db.admin.query(
    "UPDATE core.receipt SET response=jsonb_set(response, '{durableInitiator}', to_jsonb($2::text)) WHERE transaction_id=$1",
    [outcome.transactionId, '0'.repeat(64)],
  );
  await expect(restore(operationId)).rejects.toThrow();
  await db.admin.query('UPDATE access.account SET operator_account_id=NULL WHERE route=$1 AND account_id=$2', [
    routeOf(authorId),
    authorId,
  ]);
});

test('a serialization retry captures the committing attempt observation again at its own T', async () => {
  const deps = await dependencies();
  const creator = await delegatedActor();
  let active = true;
  let failed = false;
  const times: Date[] = [];
  const patched = new WeakSet<object>();
  const hook = (client: import('pg').PoolClient) => {
    if (patched.has(client)) return;
    patched.add(client);
    const query = client.query.bind(client);
    client.query = (async (...args: Parameters<typeof client.query>) => {
      const text = typeof args[0] === 'string' ? args[0] : (args[0] as { text?: string })?.text;
      if (active && text?.includes('INSERT INTO content.operation') && !failed) {
        failed = true;
        throw Object.assign(new Error('Serialization failure'), { code: '40001' });
      }
      return query(...args);
    }) as typeof client.query;
  };
  db.pool.on('acquire', hook);
  try {
    const observed = await capture(db, () =>
      beginAuthorErasure(
        {
          ...deps,
          clock: () => {
            const time = new Date(Math.max(Date.now(), (times.at(-1)?.getTime() ?? 0) + 1));
            times.push(time);
            return time;
          },
        },
        creator,
        input,
        context(),
      ),
    );
    const outcome = observed.value;
    expect(failed).toBe(true);
    expect(times).toHaveLength(2);
    expect(times[1]!.getTime()).toBeGreaterThan(times[0]!.getTime());
    expect(observed.capture.statements.filter((sql) => sql.includes('issued_valid::text'))).toHaveLength(2);
    const committed = await row(outcome.value.operationId);
    expect(committed.requested_at).toEqual(times[1]);
    expect(committed.original_minimum_authn_epoch).toBe('1');
    expect(committed.original_operator_account_id).toBeNull();
    expect(await restore(outcome.value.operationId)).toEqual(creator);
    expect(
      (
        await db.admin.query('SELECT count(*)::int AS n FROM content.operation WHERE recorded_transaction_id=$1', [
          outcome.transactionId,
        ])
      ).rows[0].n,
    ).toBe(1);
  } finally {
    active = false;
    db.pool.off('acquire', hook);
  }
});

test('initiation keeps its wire, admission and one-attempt cost; the growth check holds at three scales', async () => {
  const deps = await dependencies();
  for (const creator of [actor, await delegatedActor()]) {
    const observed = await capture(db, () => beginAuthorErasure(deps, creator, input, context()));
    expect(Object.keys(observed.value.value)).toEqual(['operationId']);
    const statements = observed.capture.statements;
    expect(
      statements.filter(
        (sql) =>
          sql.includes('minimum_authn_epoch::text AS "minimumAuthnEpoch"') && sql.includes('FROM access.account'),
      ),
    ).toHaveLength(1);
    expect(statements.filter((sql) => sql.includes('issued_valid::text'))).toHaveLength(creator.requestedBy ? 1 : 0);
    expect(statements.filter((sql) => sql.includes('INSERT INTO content.operation'))).toHaveLength(1);
    expect(statements.filter((sql) => sql.includes('FROM content.post'))).toHaveLength(1);
  }
  const restricted = await verified(authorId, ['account:read']);
  await expect(beginAuthorErasure(deps, restricted, input, context())).rejects.toThrow();
  const key = context();
  await beginAuthorErasure(deps, actor, input, key);
  await suspendAccount(db.admin, authorId);
  await expect(beginAuthorErasure(deps, actor, input, key)).rejects.toThrow();
  await reinstateAccount(db.admin, authorId);
  await renew(authorId);
  actor = await verified(authorId);
  const population: Population = {
    name: 'erasure-provenance-history',
    hotPartition: partitionOf(route),
    hotShare: 1,
    rows: ({ ordinal }) => {
      const noiseThreadId = id(`noise-thread-${ordinal}`);
      const noiseAnchorPostId = id(`noise-anchor-${ordinal}`);
      return {
        'core.receipt': [
          {
            partition_no: partitionOf(route),
            principal_kind: 'account',
            principal_id: id(`receipt-principal-${ordinal}`),
            command_kind: kind,
            idempotency_key: `history-${ordinal}`,
            request_digest: Buffer.alloc(32, 1),
            epoch: 1,
            position: ordinal + 1,
            transaction_id: id(`receipt-transaction-${ordinal}`),
            response: {},
          },
        ],
        'access.resource_grant': [
          {
            route,
            resource_id: id(`grant-${ordinal}`),
            subject_id: authorId,
            action: 'post:erase',
            valid: '(,)',
            transaction_id: id('transaction'),
          },
        ],
        'access.resource_denial': [
          {
            route,
            resource_id: id(`denial-${ordinal}`),
            subject_id: authorId,
            action: 'post:erase',
            reason: 'resource',
            valid: '(,)',
            transaction_id: id('transaction'),
          },
        ],
        'content.thread': [
          {
            route,
            thread_id: noiseThreadId,
            publication_place_id: GLOBAL_CONTEXT,
            first_post_id: noiseAnchorPostId,
            author_account_id: otherId,
            board_id: f.policyId,
            title: 'Fixture',
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: id('transaction'),
            created_at: new Date('2010-01-01T00:00:00Z'),
          },
        ],
        'content.post': [
          {
            route,
            thread_id: threadId,
            post_id: id(`history-${ordinal}`),
            author_account_id: authorId,
            head_revision_id: id(`revision-${ordinal}`),
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: id('transaction'),
            created_at: new Date('2020-06-01T00:00:00Z'),
          },
          {
            route,
            thread_id: noiseThreadId,
            post_id: noiseAnchorPostId,
            author_account_id: otherId,
            head_revision_id: id(`noise-revision-${ordinal}`),
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: id('transaction'),
            created_at: new Date('2010-01-01T00:00:00Z'),
          },
        ],
        'content.revision': [
          {
            route,
            thread_id: threadId,
            post_id: id(`history-${ordinal}`),
            revision_id: id(`revision-${ordinal}`),
            body: fixedBody,
            body_sha256: fixedBodySha256,
            search_text: 'fixed',
            licence: 'CC0-1.0',
            subject_ids: [],
            board_id: f.policyId,
            availability: 'available',
            recorded_transaction_id: id('transaction'),
          },
          {
            route,
            thread_id: noiseThreadId,
            post_id: noiseAnchorPostId,
            revision_id: id(`noise-revision-${ordinal}`),
            body: fixedBody,
            body_sha256: fixedBodySha256,
            search_text: 'fixed',
            licence: 'CC0-1.0',
            subject_ids: [],
            board_id: f.policyId,
            availability: 'available',
            recorded_transaction_id: id('transaction'),
          },
        ],
        'content.operation': [
          {
            route,
            operation_id: id(`noise-${ordinal}`),
            initiator_account_id: authorId,
            author_account_id: otherId,
            thread_id: noiseThreadId,
            anchor_post_id: noiseAnchorPostId,
            actor_kind: 'account',
            actor_account_id: authorId,
            actor_client_id: actor.clientId,
            actor_scopes: actor.scopes,
            actor_requested_by: null,
            actor_authn_epoch: 1,
            empty_scope: true,
            requested_at: new Date(),
            recorded_transaction_id: id('transaction'),
          },
        ],
      };
    },
  };
  const report = await checkGrowth(db, {
    name: 'author erasure initiation provenance',
    scales: [256, 1024, 4096],
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    grow: async (_, scale, previous) => {
      await seed(db, population, { from: previous, to: scale });
    },
    operation: async () => {
      const outcome = await beginAuthorErasure(deps, actor, input, context());
      expect(Object.keys(outcome.value)).toEqual(['operationId']);
    },
  });
  expect(report.samples.map((s) => s.scale)).toEqual([256, 1024, 4096]);
  for (const { cost } of report.samples) {
    expect(cost.relations!['content.post']?.rows).toBe(2);
    expect(cost.relations!['core.receipt']?.rows).toBe(1);
    expect(cost.relations!['core.receipt']?.sequentialScans).toBe(0);
    for (const [name, relation] of Object.entries(cost.relations!))
      if (name.startsWith('content.')) expect(relation.sequentialScans).toBe(0);
  }
}, 90000);
