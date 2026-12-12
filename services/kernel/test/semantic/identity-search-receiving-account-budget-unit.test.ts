import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { WorkDimensions } from '../../src/library/contract/work-dimensions.ts';
import {
  prepareSearchReceivingCaptures,
  searchReceivingCaptureStatementCosts,
  searchReceivingCaptureStatements as sql,
} from '../../src/semantic/identity-search-receiving-capture.ts';
import { readIdentitySourceMaintenanceConfig } from '../../src/semantic/identity-source-maintenance-config.ts';

const admission = '00000000-0000-4000-8000-000000000001';
const application = '00000000-0000-4000-8000-000000000002';
const account = '00000000-0000-4000-8000-000000000003';
const editor = '00000000-0000-4000-8000-000000000004';
const roles = [
  { account_id: account, role: 'actor' },
  { account_id: account, role: 'subject' },
  { account_id: editor, role: 'editor' },
];
const statementCosts = new Map<string, (typeof searchReceivingCaptureStatementCosts)[number]['work']>(
  searchReceivingCaptureStatementCosts.map(({ sql, work }) => [sql, work]),
);
const axes = ['statements', 'nativePoints', 'emptySeeks'] as const;
type Limit = Pick<WorkDimensions, (typeof axes)[number]>;
type Capture = { store: string; origin: string; native: string | null; jobId?: string };

function sourceIdentity(transaction: string) {
  return roles.reduce(
    (prior, role) =>
      createHash('sha256').update(`${prior}|source|${transaction}|${role.account_id}|${role.role}`).digest('hex'),
    '0'.repeat(64),
  );
}

// Replay the real planner and its SQL prices over ordered rows from the two
// installed multi-capture commands. Terminal controls each cost one statement.
function replay(captures: readonly Capture[], limit: Limit, reached: Limit) {
  const used = { ...reached };
  const armed: unknown[][] = [];
  const controls: string[] = [];
  let endSeek = false;
  const debit = (cost: Limit) => {
    for (const axis of axes) {
      const remaining = limit[axis] - used[axis];
      if (cost[axis] > remaining) throw new Error(`${axis} requires ${cost[axis]}, remaining ${remaining}`);
    }
    for (const axis of axes) used[axis] += cost[axis];
  };
  const control = (name: 'COMMIT' | 'ROLLBACK') => {
    debit({ statements: 1, nativePoints: 0, emptySeeks: 0 });
    controls.push(name);
  };
  const client = {
    async query(text: string, values: unknown[]) {
      debit(statementCosts.get(text)!);
      if (text === sql.next) {
        const ordinal = Number(values[0]) + 1;
        const event = captures[ordinal - 1];
        if (!event) {
          endSeek = true;
          return { rows: [] };
        }
        return {
          rows: [
            {
              ordinal: String(ordinal),
              partition_no: 1,
              store: event.store,
              record_key: String(ordinal),
              job_id: event.jobId ?? null,
              source_transaction_id: event.jobId ? null : event.origin,
              native_transaction_id: event.native,
            },
          ],
        };
      }
      if (text === sql.jobOrigin) return { rows: [{ recorded_transaction_id: admission }] };
      if (text === sql.copyFirst || text === sql.copyNext) return { rows: [] };
      if (text === sql.sourceFirst || text === sql.sourceNext) {
        const previous = roles.findIndex(({ account_id, role }) => account_id === values[2] && role === values[3]);
        return { rows: roles.slice(previous + 1, previous + 2) };
      }
      if (text === sql.basis)
        return { rows: values[1] === admission ? [{ actor: true, delegated: false, requested_bytes: 0 }] : [] };
      if (text === sql.arm) {
        armed.push(values);
        return { rows: [{}], rowCount: 1 };
      }
      throw new Error('Unexpected Search capture SQL in receiver replay');
    },
  } as unknown as PoolClient;
  return {
    armed,
    controls,
    used,
    endSeek: () => endSeek,
    async run() {
      try {
        await prepareSearchReceivingCaptures(client, debit);
        control('COMMIT');
      } catch (error) {
        control('ROLLBACK');
        throw error;
      }
    },
  };
}

test.each([
  {
    phase: 'control plan',
    scope: { independentSearchReceiver: true } as const,
    captures: [
      { store: 'identity_epoch_effect_receipt', origin: admission, native: null, jobId: 'job' },
      { store: 'identity_epoch_receiving_plan', origin: application, native: null },
    ],
    reached: { statements: 25, nativePoints: 2, emptySeeks: 2 },
  },
  {
    phase: 'foreign application',
    scope: { independentSearchWriter: true } as const,
    captures: [
      { store: 'identity_epoch_receiving_effect', origin: application, native: application },
      { store: 'identity_epoch_step', origin: application, native: application },
    ],
    reached: { statements: 44, nativePoints: 24, emptySeeks: 20 },
  },
])('the independent Search $phase funds both complete Account captures', async ({ scope, captures, reached }) => {
  const generic = readIdentitySourceMaintenanceConfig({});
  const original = replay(captures, generic.library, reached);
  await expect(original.run()).rejects.toThrow('statements requires 10, remaining 9');
  expect(original.controls).toEqual(['ROLLBACK']);
  expect(original.armed).toHaveLength(1);
  expect(original.endSeek()).toBe(false);

  const receiving = readIdentitySourceMaintenanceConfig({}, scope);
  expect(receiving.native).toEqual(generic.native);
  expect(generic.library.statements).toBe(128);
  expect(receiving.library.statements).toBe(receiving.native.statements);
  const complete = replay(captures, receiving.library, reached);
  await complete.run();
  expect(complete.controls).toEqual(['COMMIT']);
  expect(complete.endSeek()).toBe(true);
  expect(complete.armed).toEqual(
    captures.map(({ origin, native }, index) => [
      String(index + 1),
      origin,
      native,
      0,
      roles.length,
      origin === admission ? 2 : null,
      origin === admission ? 0 : null,
      null,
      null,
      '0'.repeat(64),
      sourceIdentity(origin),
    ]),
  );
  expect(complete.used.statements + 1).toBeLessThanOrEqual(receiving.native.statements);
});

test('Search capture funding retains explicit limits and independent Library defaults', () => {
  const generic = readIdentitySourceMaintenanceConfig({});
  const library = readIdentitySourceMaintenanceConfig({}, { independentLibraryReceiver: true });
  expect(library.library).toEqual({ ...generic.library, identityMetadataRows: 38 });
  const limited = readIdentitySourceMaintenanceConfig(
    {
      KERNEL_IDENTITY_SOURCE_MAINTENANCE_LIBRARY_STATEMENTS: '128',
      KERNEL_IDENTITY_SOURCE_MAINTENANCE_LIBRARY_NATIVE_POINTS: '128',
      KERNEL_IDENTITY_SOURCE_MAINTENANCE_LIBRARY_EMPTY_SEEKS: '128',
    },
    { independentSearchReceiver: true },
  );
  expect(limited).toEqual(generic);
});
