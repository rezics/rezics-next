import { expect, test } from 'bun:test';
import { readFirstPostTrialConfig } from '../../src/incentive/trial-config.ts';
import { newId } from '../../src/route/route.ts';

const accountId = newId(21);
const trial = {
  accountId,
  startsAt: '2026-11-30T00:00:00.1234Z',
  programId: 'first-post',
  assetId: 'test-credit',
  issuanceSource: 'trial-opening',
  amount: '1',
};
const economy = { KERNEL_ECONOMY_BOOK_ID: 'test:contribution', KERNEL_ECONOMY_NODE: 'b' };

test('a configured Economy ledger alone does not enable the private trial', () => {
  expect(readFirstPostTrialConfig(economy)).toBeUndefined();
});

test('the private trial binds one account, exact source cutoff and an existing test ledger', () => {
  expect(readFirstPostTrialConfig({ ...economy, KERNEL_FIRST_POST_TRIAL: JSON.stringify(trial) })).toEqual({
    accountId,
    startsAt: '2026-11-30T00:00:00.123400Z',
    credit: {
      mode: 'test',
      bookId: 'test:contribution',
      node: 'b',
      programId: 'first-post',
      assetId: 'test-credit',
      issuanceSource: 'trial-opening',
      amount: '1',
    },
  });
});

test('explicit invalid trial configuration fails startup without echoing values', () => {
  for (const invalid of [
    '',
    'private-value',
    '[]',
    JSON.stringify({ ...trial, accountId: undefined }),
    JSON.stringify({ ...trial, recipients: [accountId] }),
    JSON.stringify({ ...trial, startsAt: '2026-02-30T00:00:00Z' }),
    JSON.stringify({ ...trial, amount: '9223372036854775808' }),
  ]) {
    expect(() => readFirstPostTrialConfig({ ...economy, KERNEL_FIRST_POST_TRIAL: invalid })).toThrow(
      /^Invalid or missing KERNEL_FIRST_POST_TRIAL$/,
    );
  }
  const setting = { KERNEL_FIRST_POST_TRIAL: JSON.stringify(trial) };
  expect(() => readFirstPostTrialConfig({ ...setting, ...economy, KERNEL_ECONOMY_BOOK_ID: 'live' })).toThrow(
    'KERNEL_ECONOMY_BOOK_ID',
  );
  expect(() => readFirstPostTrialConfig({ ...setting, KERNEL_ECONOMY_BOOK_ID: 'test:contribution' })).toThrow(
    'KERNEL_ECONOMY_NODE',
  );
});
