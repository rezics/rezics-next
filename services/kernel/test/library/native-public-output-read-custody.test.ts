import { expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool, PoolClient, QueryConfig } from 'pg';
import { withConnection } from '../../src/database/pool.ts';
import { NativeCollectionWork, instrumentNativeCollectionWork } from '../../src/library/collection-native-work.ts';
import { nativeCollectionFootprint } from '../../src/library/collection-source-native.ts';
import { createNativePublicOutputCustody } from '../../src/library/native-public-output-custody.ts';
import bindingSQL from '../../src/library/native-public-output-binding.sql';
import xminSQL from '../../src/library/native-public-output-binding-xmin.sql';
import provenanceSQL from '../../src/library/native-public-output-provenance.sql';
import successorSQL from '../../src/library/native-public-output-frozen-successor-read.sql';
import { newId, partitionOf } from '../../src/route/route.ts';
import { outputCaptureFootprint, publicOutputReadWork } from '../../src/semantic/identity-public-output-work.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { scopeAllowance } from '../../src/search/scope-work.ts';
import { readPublicDisclosureRows } from '../../src/library/public-collection-members.ts';
import { readSelectedPublicIdentityOutput } from '../../src/semantic/identity-public-output-capture.ts';
import selected from '../../src/semantic/identity-public-output-selected-capture.sql';
import acceptedSQL from '../../src/semantic/identity-public-output-accepted.sql';
import scope from '../../src/semantic/identity-public-output-scope-read.sql';
import fence from '../../src/semantic/identity-public-output-fence.sql';
import seal from '../../src/semantic/identity-public-output-seal.sql';
import originals from '../../src/semantic/identity-public-output-readable-originals.sql';

function frozenSuccessor(members: number) {
  const route = 0;
  const collectionId = newId(route);
  const generation = randomUUID();
  const observation = { partition: partitionOf(route), epoch: 1, position: '2' };
  const accepted = { ...observation, transactionId: randomUUID() };
  const activation = { transactionId: randomUUID(), position: '1', sourceGeneration: '3' };
  const tuple = {
    identity: {
      scope: 'public_output' as const,
      route,
      collectionId,
      incarnation: `${collectionId}:1`,
      generation: activation.sourceGeneration,
      receivingEpoch: '1',
      ownerEpoch: observation.epoch,
      effectKey: 'a'.repeat(64),
      outputGeneration: generation,
      activation,
    },
    publication: { ...activation, generation, nativeXid: '123', memberFence: '1', members: String(members) },
    observation,
  };
  const definition = { value: 'published' };
  const definitionDigest = createHash('sha256').update(canonicalize(definition)!).digest('hex');
  const body = { captureId: generation, holdId: randomUUID(), definitionDigest, tuple, accepted };
  const bindingDigest = createHash('sha256').update(canonicalize(body)!).digest('hex');
  const binding = {
    ...body,
    bindingDigest,
    tuple: { ...tuple, observation: { ...observation, position: 2n } },
    accepted: { ...accepted, position: 2n },
  };
  const rows = new Map<string, unknown[]>([
    [bindingSQL.sql, [{ ...accepted, payload: { ...body, bindingDigest }, bindingDigest, nativeXid: '123' }]],
    [xminSQL.sql, [{ xmin: '123' }]],
    [provenanceSQL.sql, [{ '?column?': 1 }]],
    [successorSQL.sql, [{ '?column?': 1 }]],
  ]);
  const begin = 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY';
  const statements: string[] = [];
  const physical = {
    async query(config: string | QueryConfig) {
      const sql = typeof config === 'string' ? config : config.text;
      statements.push(sql);
      return { rows: rows.get(sql) ?? [] };
    },
    release: () => {},
  } as unknown as PoolClient;
  const pool = { connect: async () => physical } as unknown as Pool;
  const native = createNativePublicOutputCustody({
    observe: async () => null,
    lockDisposition: async () => {
      throw new Error('A frozen read must not lock a disposition');
    },
  });
  return { pool, native, rows, begin, statements, binding, definition, accepted };
}

test.each(['COMMIT', 'ROLLBACK'] as const)(
  'a frozen successor read leaves %s and connection reuse to the snapshot owner',
  async (terminal) => {
    const { pool, native, rows, begin, statements, binding } = frozenSuccessor(2);
    const deadline = Date.now() + 5000;
    const allowance = { reservationId: randomUUID(), remaining: publicOutputReadWork(1) };
    const work = new NativeCollectionWork(allowance, deadline);
    const refused = new Error('Page refused after successor validation');

    const page = instrumentNativeCollectionWork(
      pool,
      work,
      (sql, values) => outputCaptureFootprint(work, sql, values),
      () =>
        withReadTransaction(
          pool,
          async (snapshot) => {
            const result = await work.compose((allowance) =>
              native.readNativeFrozenCollectionOutputSuccessor(snapshot, binding, { pool, allowance, deadline }),
            );
            expect(result.status).toBe('current');
            if (terminal === 'ROLLBACK') throw refused;
          },
          deadline,
        ),
    );
    if (terminal === 'ROLLBACK') await expect(page).rejects.toBe(refused);
    else await page;

    await instrumentNativeCollectionWork(
      pool,
      new NativeCollectionWork(allowance, deadline),
      nativeCollectionFootprint,
      () =>
        withConnection(pool, async (client) => {
          await client.query(begin);
          await client.query('COMMIT');
        }),
    );
    expect(statements).toEqual([
      begin,
      expect.stringMatching(/^SET LOCAL statement_timeout/),
      ...rows.keys(),
      terminal,
      begin,
      'COMMIT',
    ]);
    work.close();
  },
);

test('one Search reservation covers two sealed reads of 149 aliases and keeps misses on incomplete restoration', async () => {
  const limit = 149;
  const { pool, native, rows, binding, definition, accepted } = frozenSuccessor(limit);
  const { captureId, bindingDigest, holdId, tuple } = binding;
  const { collectionId, route, generation: sourceGeneration } = tuple.identity;
  const definitionBytes = Buffer.byteLength(JSON.stringify(definition)) + 1; // jsonb space after the colon
  const terminal = newId(route);
  const keys = Array.from({ length: limit }, () => newId(route))
    .sort()
    .map((original) => ({ original, terminal }));
  rows.set(selected.sql, [{ captureId, bindingDigest, definitionBytes }]);
  rows.set(acceptedSQL.sql, [
    {
      capture_id: captureId,
      binding,
      definition,
      scope_key: 'f'.repeat(64),
      native_epoch: accepted.epoch,
      native_position: accepted.position,
      transaction_id: accepted.transactionId,
    },
  ]);
  rows.set(scope.sql, [{ revision: '1', active: 0, state: 'ready', registration: holdId, capture_id: captureId }]);
  rows.set(fence.sql, [{ kind: 'applied' }]);
  rows.set(seal.sql, [{ raw_count: String(limit), canonical_count: '1', manifest_digest: 'd'.repeat(64) }]);
  rows.set(originals.sql, keys);
  const members = keys.map(({ original }) => ({ subjectId: original, originalSubjectId: newId(route) }));
  const restored = members.map(({ originalSubjectId }) => ({ original: originalSubjectId, terminal }));
  const response = members.toReversed();
  const source = {
    connect: async () => ({ query: async () => ({ rows: response }), release: () => {} }),
  } as unknown as Pool;
  const deadline = Date.now() + 5000;
  const work = new NativeCollectionWork(scopeAllowance(600, randomUUID()), deadline);
  const request = { collectionId, sourceGeneration, after: null, limit, accountFree: true };
  const read = () =>
    work.compose((allowance) =>
      readSelectedPublicIdentityOutput(pool, { ...request, visitorLimit: 150 }, { deadline, allowance }, native),
    );
  for (let pass = 0; pass < 2; pass++) {
    const page = await read();
    if (page.status !== 'ready') throw new Error(page.reason);
    expect(page.more).toBe(false);
    expect(await readPublicDisclosureRows(source, deadline, route, collectionId, page, work)).toEqual(restored);
  }
  expect(work.receipt().used.candidateKeys).toBe(2 * limit);
  const before = work.receipt().used.emptySeeks;
  response[0] = response[1]!;
  await expect(
    readPublicDisclosureRows(source, deadline, route, collectionId, { generation: captureId, rows: keys }, work),
  ).rejects.toMatchObject({ code: 'dependency_unavailable' });
  expect(work.receipt().used.emptySeeks - before).toBe(limit + 1);
  work.close();
});
