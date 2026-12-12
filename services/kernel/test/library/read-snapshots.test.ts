import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import { withCollectionDiscoveryReadSnapshot } from '../../src/library/collection-discovery-read-connection.ts';
import {
  withCollectionReadConnection,
  withCollectionReadSnapshot,
} from '../../src/library/collection-read-connection.ts';
import { withContinueReadSnapshot } from '../../src/library/continue-read-connection.ts';
import { withFollowDiscoveryReadConnection } from '../../src/library/follow-discovery-read-connection.ts';
import type { AccessClient } from '../../src/request/access.ts';

function connection(failRollback = false) {
  const statements: string[] = [];
  const released = Promise.withResolvers<Error | undefined>();
  const pool = {
    async connect() {
      return {
        async query({ text }: { text: string }) {
          statements.push(text);
          if (text === 'ROLLBACK' && failRollback) throw new Error('rollback failed');
          return { rows: [{ value: 'current' }] };
        },
        release: released.resolve,
      };
    },
  } as unknown as Pool;
  return { pool, statements, released: released.promise };
}

const read = async (client: AccessClient) => (await client.query<{ value: string }>('SELECT private')).rows[0]!.value;
const begin = 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY';

// Keep late checkout, blocked phase and recovery races at the lease owner.
// The adapter chooses the transaction boundary and the public error type.
for (const [name, visit] of Object.entries({
  collection: withCollectionReadSnapshot,
  discovery: withCollectionDiscoveryReadSnapshot,
  continue: withContinueReadSnapshot,
  follow: withFollowDiscoveryReadConnection,
  point: withCollectionReadConnection,
})) {
  test(`${name} honors the visit deadline and returns a current private read`, async () => {
    const current = connection();
    await expect(visit(current.pool, Date.now(), read)).rejects.toBeInstanceOf(AccessUnavailableError);
    expect(current.statements).toEqual([]);
    expect(await visit(current.pool, Date.now() + 1_000, read)).toBe('current');
    const expected = name === 'point' ? ['SELECT private'] : [begin, 'SELECT private', 'COMMIT'];
    expect(current.statements).toEqual(expected);
    expect(await current.released).toBeUndefined();
  });
}

test('a failed collection snapshot preserves the caller failure when rollback fails', async () => {
  const broken = connection(true);
  const failure = Object.assign(new Error('collection changed'), { code: '40001' });
  await expect(
    withCollectionReadSnapshot(broken.pool, Date.now() + 1_000, async () => {
      throw failure;
    }),
  ).rejects.toBe(failure);
  expect(broken.statements).toEqual([begin, 'ROLLBACK']);
  expect(await broken.released).toBeInstanceOf(Error);
});
