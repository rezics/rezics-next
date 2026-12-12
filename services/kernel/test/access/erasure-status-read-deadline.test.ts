import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import {
  withManagedAdviceReadConnection,
  withManagedAdviceReadSnapshot,
} from '../../src/access/managed-advice-read-connection.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../../src/command/command.ts';
import { readManagedErasureStatus } from '../../src/access/erasure-status-read.ts';
import {
  withErasureStatusReadConnection,
  withErasureStatusReadSnapshot,
} from '../../src/access/erasure-status-read-connection.ts';
import type { Access } from '../../src/access/check.ts';
import type { AccessClient, Actor } from '../../src/request/access.ts';

// The lease tests own checkout, rollback and transaction races. These Access adapters
// must preserve the request deadline, the read boundary and checkout accounting.
for (const [name, point, snapshot] of [
  ['managed advice', withManagedAdviceReadConnection, withManagedAdviceReadSnapshot],
  ['erasure status', withErasureStatusReadConnection, withErasureStatusReadSnapshot],
] as const) {
  test(`${name} refuses expired reads and accounts one checkout for a fresh snapshot`, async () => {
    const statements: string[] = [];
    const releases: unknown[] = [];
    const pool = {
      async connect() {
        return {
          async query({ text }: { text: string }) {
            statements.push(text);
            return { rows: [] };
          },
          release(error?: Error) {
            releases.push(error);
          },
        };
      },
    } as unknown as Pool;
    const read = async (client: AccessClient) => {
      await client.query('SELECT current');
      return 'current';
    };
    await expect(point(pool, Date.now(), read)).rejects.toBeInstanceOf(AccessUnavailableError);
    await expect(snapshot(pool, Date.now(), read)).rejects.toBeInstanceOf(AccessUnavailableError);
    expect(statements).toEqual([]);
    let checkouts = 0;
    const current = await withQueryAccounting(
      {
        query: (_sql, _operands, dispatch) => dispatch(),
        connection: (dispatch) => {
          checkouts++;
          return dispatch();
        },
      },
      () => snapshot(pool, Date.now() + 1000, read),
    );
    expect(current).toBe('current');
    expect(statements).toEqual(['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', 'SELECT current', 'COMMIT']);
    expect(checkouts).toBe(1);
    expect(releases).toEqual([undefined]);
  });
}

test('expired authority preparation releases the minted operational time', async () => {
  const at = '2026-11-14T00:00:00.000Z';
  const pool = {
    async connect() {
      return {
        async query(statement: { rowMode?: string }) {
          return { rows: statement.rowMode === 'array' ? [[at]] : [{ at }] };
        },
        release() {},
      };
    },
  } as unknown as Pool;
  let captured: AuthoritativeTime | undefined;
  const preparation = Promise.withResolvers<unknown>();
  const access = {
    async prepare(_actor: Actor, _action: string, _resource: unknown, context: { time: AuthoritativeTime }) {
      captured = context.time;
      return preparation.promise;
    },
    async authorize() {
      return true;
    },
  } as unknown as Access;
  const identity = {
    kind: 'account',
    accountId: '00000000-0000-8000-8000-000000000001',
    authnEpoch: 1,
    clientId: 'erasure-reader',
    requestedBy: null,
  } as Actor;
  const visit = readManagedErasureStatus(
    { pool, access },
    identity,
    { accountId: '00000000-0000-8000-8000-000000000002' },
    { deadline: Date.now() + 60 },
  );

  await expect(visit).rejects.toMatchObject({ code: 'deadline_exceeded' });
  expect(captured).toBeDefined();
  expect(() => authoritativeTimeValue(captured!)).toThrow();
  preparation.resolve(null);
});
