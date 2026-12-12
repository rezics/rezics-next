import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { AccessUnavailableError, GrantDeniedError } from '../../src/access/contract/errors.ts';
import { withAuthorReadConnection } from '../../src/content/author-read-connection.ts';
import { withFeedReadConnection } from '../../src/content/feed-read-connection.ts';
import { mediaParentSnapshot } from '../../src/content/media-parent.ts';
import { moderationReadSnapshot } from '../../src/content/moderation-read-connection.ts';
import { withNoticeInboxReadConnection } from '../../src/content/notice-inbox-read-connection.ts';
import { withReportReadConnection } from '../../src/content/report-read-connection.ts';
import type { AccessClient } from '../../src/request/access.ts';
import { partitionOf } from '../../src/route/route.ts';

const route = 0x1234;
const partition = partitionOf(route);
const begin = 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY';

function connection(stall?: string, moved = false) {
  const statements: string[] = [];
  const released = Promise.withResolvers<Error | undefined>();
  const client = {
    async query(input: { text: string }) {
      const sql = input.text;
      statements.push(sql);
      if (stall && sql.includes(stall)) return new Promise<never>(() => {});
      if (sql.includes('FROM core.partition')) {
        // The native partition reader decodes text columns in array mode.
        return { rows: [[String(partition), 'local', moved ? 'moved' : 'active', null, '4', '27']] };
      }
      return { rows: [{ value: 'current' }] };
    },
    release: released.resolve,
  };
  return { client, statements, released: released.promise };
}

function poolFor(...connections: ReturnType<typeof connection>[]) {
  return { connect: async () => connections.shift()!.client } as unknown as Pool;
}

const read = async (client: AccessClient) => (await client.query<{ value: string }>('SELECT source')).rows[0]!.value;

// The database lease suite owns checkout, transaction phase and rollback races.
// Each adapter must apply its caller's deadline and leave a new snapshot usable.
type Visit = (pool: Pool, deadline: number) => Promise<string>;
const readers: [name: string, phase: string, visit: Visit][] = [
  ['author', 'SET LOCAL', (pool, deadline) => withAuthorReadConnection(pool, deadline, read)],
  ['feed', 'SELECT source', (pool, deadline) => withFeedReadConnection(pool, deadline, read)],
  ['report', 'SELECT source', (pool, deadline) => withReportReadConnection(pool, deadline, read)],
  [
    'inbox',
    'SELECT source',
    (pool, deadline) => withNoticeInboxReadConnection(pool, deadline, read, { repeatableRead: true }),
  ],
  ['media', 'FROM core.partition', (pool, deadline) => mediaParentSnapshot(pool, route, deadline, read)],
  [
    'moderation',
    'FROM core.partition',
    async (pool, deadline) => {
      const result = await moderationReadSnapshot(pool, route, deadline, read);
      expect(result.anchor).toEqual({ partition, epoch: 4, position: 27n });
      return result.value;
    },
  ],
];

for (const [name, phase, visit] of readers) {
  test(`${name} rejects a stalled snapshot and retries on a fresh connection`, async () => {
    const stalled = connection(phase);
    const next = connection();
    const pool = poolFor(stalled, next);
    await expect(visit(pool, Date.now() + 100)).rejects.toBeInstanceOf(AccessUnavailableError);
    expect(await stalled.released).toBeInstanceOf(AccessUnavailableError);
    expect(stalled.statements.at(-1)).toContain(phase);
    expect(await visit(pool, Date.now() + 1_000)).toBe('current');
    expect(next.statements[0]).toBe(begin);
    expect(next.statements.slice(-2)).toEqual(['SELECT source', 'COMMIT']);
    expect(await next.released).toBeUndefined();
  });
}

test('media cannot disclose a parent from a moved partition', async () => {
  const moved = connection(undefined, true);
  await expect(mediaParentSnapshot(poolFor(moved), route, Date.now() + 1_000, read)).rejects.toBeInstanceOf(
    GrantDeniedError,
  );
  expect(moved.statements).not.toContain('SELECT source');
});

test('an inbox failure rolls back without poisoning a settled connection', async () => {
  const inbox = connection();
  const original = new Error('notice source failed');
  await expect(
    withNoticeInboxReadConnection(
      poolFor(inbox),
      Date.now() + 1_000,
      async () => {
        throw original;
      },
      { repeatableRead: true },
    ),
  ).rejects.toBe(original);
  expect(inbox.statements).toEqual([begin, 'ROLLBACK']);
  expect(await inbox.released).toBeUndefined();
});
