import { expect, test } from 'bun:test';
import accountShare from '../../src/access/account-share.sql';
import fence from '../../src/command/fence.sql';
import noEffectFence from '../../src/command/no-effect-fence.sql';
import time from '../../src/command/time.sql';
import { libraryIdentityNativeOperationFootprint } from '../../src/library/identity-native-bounds.ts';
import { sql as compiledJobSQL } from '../../src/library/identity-native-planner-job.sql';
import { sql as compiledPlanSQL } from '../../src/library/identity-native-planner-read.sql';
import {
  libraryIdentityBoundedJobSQL,
  libraryIdentityBoundedPlanSQL,
} from '../../src/library/identity-native-planner-projection.ts';

test('native planner projections are owned by the Reylo SQL statements', () => {
  expect(libraryIdentityBoundedPlanSQL()).toBe(compiledPlanSQL);
  expect(libraryIdentityBoundedJobSQL()).toBe(compiledJobSQL);
  expect(compiledPlanSQL).toMatch(/\bprojection_valid\b/i);
  expect(compiledPlanSQL).toMatch(/\bbounds\.old_state_valid\b/i);
  expect(compiledJobSQL).toMatch(/\bscope_digest\b/i);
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
  const raw = footprint(accountShare.sql, values);
  expect(raw).toMatchObject({ statements: 1, emptySeeks: 1, nativePoints: 1 });
  expect(footprint(account.text, values)).toEqual({
    ...raw,
    bytes: raw!.bytes + Buffer.byteLength(account.text) - Buffer.byteLength(accountShare.sql),
  });
  expect(footprint(account.text.replace('FOR SHARE', 'FOR UPDATE'), values)).toBeUndefined();
});
