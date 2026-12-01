import { expect, test } from 'bun:test';
import type { PoolClient, QueryConfig } from 'pg';
import accountShare from '../../src/access/account-share.sql';
import fence from '../../src/command/fence.sql';
import noEffectFence from '../../src/command/no-effect-fence.sql';
import time from '../../src/command/time.sql';
import nativeOwnerFacts from '../../src/library/collection-source-native-facts.sql';
import identityLabelOriginals from '../../src/library/identity-native-label-originals.sql';
import ownerLabelOriginals from '../../src/library/owner-index-native-label-originals.sql';
import { readOwnerNativeFactPage } from '../../src/library/owner-index.ts';
import { libraryIdentityNativeOperationFootprint } from '../../src/library/identity-native-bounds.ts';
import { sql as compiledJobSQL } from '../../src/library/identity-native-planner-job.sql';
import { sql as compiledPlanSQL } from '../../src/library/identity-native-planner-read.sql';
import {
  LIBRARY_IDENTITY_SELECTED_STATEMENTS,
  libraryIdentityBoundedEffectPageSQL,
  libraryIdentityBoundedJobSQL,
  libraryIdentityBoundedPlanSQL,
} from '../../src/library/identity-native-planner-projection.ts';
import { libraryIdentitySQL } from '../../src/library/identity-native-planner-statements.ts';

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
  expect(libraryIdentityBoundedEffectPageSQL).toBe(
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
      const [{ text: sql, values }] = sent as (QueryConfig & { values: unknown[] })[];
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
