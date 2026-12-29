import { expect, test } from 'bun:test';
import type { Pool, PoolClient, QueryConfig } from 'pg';
import accountShare from '../../src/access/account-share.sql';
import fence from '../../src/command/fence.sql';
import noEffectFence from '../../src/command/no-effect-fence.sql';
import time from '../../src/command/time.sql';
import { noEffect } from '../../src/command/command.ts';
import { NativeCollectionWork } from '../../src/library/collection-native-work.ts';
import { advanceLibraryAdmittedDirectory } from '../../src/library/identity-admitted-directory.ts';
import {
  libraryAdmittedDirectorySQL,
  libraryAdmittedDirectoryStep,
} from '../../src/library/identity-admitted-directory-statements.ts';
import { bindLibraryIdentityDeadline } from '../../src/library/identity-native-planner-work.ts';
import { digestLibraryIdentityValue, libraryIdentityCommand } from '../../src/library/identity-native-planner.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { resolveIdentityAdapterRuntime } from '../../src/semantic/identity-adapter-runtime.ts';
import nativeCommit from '../../src/semantic/identity-epoch-store-insert-native-commit.sql';
import { releasedLibraryDirectory } from '../../src/semantic/identity-pending-library-directory.ts';
import { readIdentitySourceMaintenanceConfig } from '../../src/semantic/identity-source-maintenance-config.ts';
import nativeOwnerFacts from '../../src/library/collection-source-native-facts.sql';
import identityLabelOriginals from '../../src/library/identity-native-label-originals.sql';
import ownerLabelOriginals from '../../src/library/owner-index-native-label-originals.sql';
import { readOwnerNativeFactPage } from '../../src/library/owner-index.ts';
import { libraryIdentityNativeOperationFootprint } from '../../src/library/identity-operation-cost.ts';
import { sql as compiledJobSQL } from '../../src/library/identity-native-planner-job.sql';
import { sql as compiledPlanSQL } from '../../src/library/identity-native-planner-read.sql';
import {
  LIBRARY_IDENTITY_SELECTED_STATEMENTS,
  libraryIdentityBoundedEffectPageSQL,
  libraryIdentityBoundedJobSQL,
  libraryIdentityBoundedPlanSQL,
} from '../../src/library/identity-native-planner-projection.ts';
import { libraryIdentitySQL } from '../../src/library/identity-native-planner-statements.ts';
import { installNativeTestComposition } from '../support/native-history-composition.ts';

test('native planner projections are owned by the Reylo SQL statements', () => {
  expect(libraryIdentityBoundedPlanSQL()).toBe(compiledPlanSQL);
  expect(libraryIdentityBoundedJobSQL()).toBe(compiledJobSQL);
  expect(compiledPlanSQL).toMatch(/\bprojection_valid\b/i);
  expect(compiledPlanSQL).toMatch(/\bbounds\.old_state_valid\b/i);
  expect(compiledJobSQL).toMatch(/\bscope_digest\b/i);
});

test('the bounded effect page preserves the literal end anchor and paging SQL', () => {
  const projection =
    "SELECT CASE WHEN effect_key ~ '^library-native:[0-9a-f]{64}$' THEN effect_key ELSE NULL END AS effect_key,";
  expect(libraryIdentityBoundedEffectPageSQL()).toBe(
    projection + libraryIdentitySQL.effectPage.slice('SELECT effect_key,'.length),
  );
  const { sql, values } = LIBRARY_IDENTITY_SELECTED_STATEMENTS().page;
  expect(libraryIdentityNativeOperationFootprint(sql, values)).toMatchObject({ statements: 1, candidateKeys: 1 });
});

test('ordinary Library identity funds only the admitted compiled Core command controls', () => {
  const transaction_id = '019a1b2c-3d4e-7f00-8a00-ed170e000071';
  const partition_no = 1336;
  const timeQuery = time['~standard'].query;
  const noEffectQuery = noEffectFence['~standard'].query;
  const eventQuery = fence['~standard'].query;
  const noEffect = { partition_no, transaction_id, receipt: null };
  const event = {
    ...noEffect,
    basis: null,
    events: [{ type: 'com.rezics.semantic.identity-epoch.admitted.v1' }],
  };
  const footprint = libraryIdentityNativeOperationFootprint;
  expect(footprint(timeQuery.text, timeQuery.encode({ at: '' }))).toMatchObject({ statements: 1 });
  expect(footprint(noEffectQuery.text, noEffectQuery.encode(noEffect))).toMatchObject({ statements: 1 });
  expect(footprint(eventQuery.text, eventQuery.encode(event))).toMatchObject({ statements: 1 });
  expect(
    footprint(noEffectQuery.text, noEffectQuery.encode({ ...noEffect, receipt: { key: 'receipt' } })),
  ).toBeUndefined();
  expect(footprint(eventQuery.text, eventQuery.encode({ ...event, basis: { principal: 'other' } }))).toBeUndefined();
  expect(footprint(eventQuery.text, eventQuery.encode({ ...event, events: [{ type: 'other' }] }))).toBeUndefined();
});

test('the ordinary planner funds the exact Reylo wire for the Access account lock', () => {
  const account = accountShare['~standard'].query;
  const values = account.encode({ route: 0xac10, account_id: '019a1b2c-3d4e-7f00-8a00-ed170e000071' });
  const footprint = libraryIdentityNativeOperationFootprint;
  expect(footprint(account.text, values)).toMatchObject({
    bytes: Buffer.byteLength(account.text) + Buffer.byteLength(JSON.stringify(values)) + 64,
    statements: 1,
    emptySeeks: 1,
    nativePoints: 1,
  });
  expect(footprint(account.text.replace('FOR SHARE', 'FOR UPDATE'), values)).toBeUndefined();
});

test('one admitted tagged SQL dispatch funds each owner RAW page with its original limits', async () => {
  const accountId = '019a1b2c-3d4e-7f00-8a00-ed170e000071';
  const footprint = libraryIdentityNativeOperationFootprint;
  for (const [statement, driver, projectAssignments, baseRows, rowsPerKey, basePoints, pointsPerKey, emptySeeks] of [
    [nativeOwnerFacts, 'entry', false, 49, 32, 9, 2, 9],
    [ownerLabelOriginals, 'label', false, 1, 1, 1, 0, 1],
    [identityLabelOriginals, 'label', true, 1, 1, 1, 0, 1],
  ] as const) {
    const limitIndex = statement.params.indexOf('limit');
    for (const limit of [1, 100]) {
      const sent: QueryConfig[] = [];
      const client = {
        query: (async (command: QueryConfig) => {
          sent.push(command);
          return { rows: [] };
        }) as PoolClient['query'],
      };
      await expect(
        readOwnerNativeFactPage(client, accountId, driver, null, limit, projectAssignments),
      ).resolves.toMatchObject({
        rows: [],
        exhausted: true,
      });
      expect(sent).toHaveLength(1);
      const { text: sql, values } = sent[0]!;
      if (!values) throw new Error('Expected native query parameters');
      expect(sql).toBe(statement['~standard'].query.text);
      expect(values[limitIndex]).toBe(String(limit));
      expect(footprint(sql, values)).toMatchObject({
        statements: 1,
        candidateKeys: limit,
        nativeRows: baseRows + rowsPerKey * limit,
        nativePoints: basePoints + pointsPerKey * limit,
        emptySeeks,
        bytes: Buffer.byteLength(sql) + Buffer.byteLength(JSON.stringify(values)) + 256 * limit,
      });
      for (const refused of ['0', '01', '1e0', '101']) {
        const oversized = [...values];
        oversized[limitIndex] = refused;
        expect(footprint(sql, oversized)).toBeUndefined();
      }
      expect(footprint(sql + '\nSELECT 1', values)).toBeUndefined();
    }
  }
});

test('a mixed-home directory closes two sentinel seeks without spending its nonempty candidate', async () => {
  await installNativeTestComposition();
  resolveIdentityAdapterRuntime();
  const route = 0xac10;
  const home = partitionOf(route);
  const job = { jobId: newId(route), epoch: 1n };
  const inputs = [route, 0xaa10].map((inputRoute, index) => ({
    control_partition: partitionOf(inputRoute),
    terminal: newId(inputRoute),
    generation: crypto.randomUUID(),
    basis_version: '2',
    owner_epoch: 1,
    prearm_sequence: index === 0 ? '2' : '1',
    prearm_transaction_id: crypto.randomUUID(),
    prearm_epoch: 1,
    prearm_position: '12',
  }));
  const seal = { partition: home, epoch: 1, position: '8', transactionId: crypto.randomUUID() };
  const admission = { transaction_id: crypto.randomUUID(), scope_digest: 'f'.repeat(64), seal };
  const inputDigest = digestLibraryIdentityValue([job, admission.transaction_id, admission.scope_digest, inputs, seal]);
  const frontier = {
    segment: 1,
    after: [libraryAdmittedDirectoryStep, inputDigest, '0', '2', '1', 'a'.repeat(64), 'b'.repeat(64)],
  };
  const dir = libraryAdmittedDirectorySQL;
  const isEnd = (text: string) => text.startsWith('WITH released_eof AS (');
  const name = 'KERNEL_IDENTITY_SOURCE_MAINTENANCE_LIBRARY_IDENTITY_METADATA_ROWS';

  async function run(env: Record<string, string> = {}) {
    const sent: string[] = [];
    let saved: unknown;
    const pool = {
      connect: async () => ({
        release() {},
        async query(config: string | QueryConfig, args: unknown[] = []) {
          const text = typeof config === 'string' ? config : config.text;
          const values = typeof config === 'string' ? args : (config.values ?? []);
          sent.push(text);
          let rows: unknown[] = [];
          if (text === dir.checkpoint) rows = [{ frontier, proven: true }];
          if (text === dir.inputs) rows = inputs;
          if (text === dir.jobSeal) rows = [admission];
          if (isEnd(text)) {
            const input = inputs.find((candidate) => candidate.generation === values[7])!;
            expect(values[15]).toBe(input.prearm_sequence);
            rows = [
              {
                page_id: crypto.randomUUID(),
                empty: true,
                disposition_transaction_id: input.prearm_transaction_id,
                disposition_epoch: input.prearm_epoch,
                disposition_position: input.prearm_position,
                source_receipt: null,
                digest: '1'.repeat(64),
              },
            ];
          }
          if (text === dir.copy) rows = [{ copy_transaction_id: crypto.randomUUID() }];
          // The compiled controls use PostgreSQL array mode with raw text codecs.
          if (text === time['~standard'].query.text) rows = [[new Date().toISOString()]];
          if (text === noEffectFence['~standard'].query.text || text === fence['~standard'].query.text)
            rows = [['1', '22']];
          if (text === nativeCommit.sql || text === dir.insert) rows = [{ transaction_id: values[1] }];
          if (text === dir.insert) saved = JSON.parse(String(values[5]));
          return { rows, rowCount: rows.length, command: text.split(' ')[0] };
        },
      }),
    } as unknown as Pool;
    const deadline = Date.now() + 5_000;
    const remaining = readIdentitySourceMaintenanceConfig(env, { independentLibraryReceiver: true }).library;
    const work = bindLibraryIdentityDeadline(
      new NativeCollectionWork({ reservationId: 'directory-close', remaining }, deadline),
      deadline,
    );
    // The ordinary receiver checks for retained logical scopes before entering the directory.
    await libraryIdentityCommand(pool, work, home, async (tx) => {
      const { rows } = await tx.query(libraryIdentitySQL.nextReceiveScope, [home, job.jobId, '1']);
      return noEffect(rows[0]);
    });
    return { result: advanceLibraryAdmittedDirectory(pool, job, work), sent, work, pool, saved: () => saved };
  }

  const full = await run();
  await expect(full.result).resolves.toBe('progress');
  const ends = full.sent.filter(isEnd);
  expect(ends).toHaveLength(2);
  expect(ends[0]).toBe(ends[1]);
  expect(full.sent.filter((text) => text === dir.copy)).toHaveLength(2);
  expect(full.saved()).toMatchObject({ segment: 2, after: expect.arrayContaining(['3', '1']) });
  expect(full.work.receipt().used).toMatchObject({ candidateKeys: 0, identityMetadataRows: 73 });
  expect(full.work.available('candidateKeys')).toBe(1);

  const smaller = await run({ [name]: '72' });
  await expect(smaller.result).rejects.toMatchObject({ code: 'dependency_unavailable' });
  expect(smaller.sent).not.toContain(fence['~standard'].query.text);

  const end = ends[0]!;
  expect(end).toContain('i.sequence=i.final_sequence AND page.original IS NULL AND v.source_receipt IS NULL');

  // Capture the ordinary shape from the same reader on the recording client.
  const closing = full.sent.length;
  const client = await full.pool.connect();
  try {
    await releasedLibraryDirectory().read(client, job, home, {
      input: inputs[0]!,
      sequence: '1',
      scopeDigest: admission.scope_digest,
      jobTransactionId: admission.transaction_id,
      seal,
    });
  } finally {
    client.release();
  }
  const page = full.sent[closing]!;
  expect(full.sent.slice(0, closing)).not.toContain(page);
  const footprint = libraryIdentityNativeOperationFootprint;
  const values = Array(16).fill('1');
  for (const [sql, candidateKeys] of [
    [page, 1],
    [end, 0],
  ] as const) {
    const issued = `-- recorded\n${sql}`;
    expect(footprint(issued, values)).toMatchObject({
      candidateKeys,
      identityMetadataRows: 17,
      nativeRows: 17,
      nativePoints: 15,
      emptySeeks: 15,
      statements: 1,
      bytes: Buffer.byteLength(issued) + Buffer.byteLength(JSON.stringify(values)) + 640,
    });
  }
  expect(footprint(end.replace('i.sequence=i.final_sequence', 'TRUE'), values)).toBeUndefined();
  expect(footprint(page, values.slice(1))).toBeUndefined();
});
