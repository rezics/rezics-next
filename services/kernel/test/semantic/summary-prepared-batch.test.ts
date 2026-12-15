import { expect, test } from 'bun:test';
import { PassThrough } from 'node:stream';
import pg, { type PoolClient, type QueryConfig } from 'pg';
import { deadlineClient } from '../../src/access/deadline.ts';
import { nativeSourceQuery, preparedStatementClient } from '../../src/database/native-source-query.ts';
import readReceiver from '../../src/semantic/links-ordinary-receiver-ready.sql';
import { nativeRouting } from '../../src/semantic/adapters/routing.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../../src/semantic/contract/subject-values.ts';
import { statementSlotId } from '../../src/semantic/core/item-projection.ts';
import requestedLanguage from '../../src/semantic/summaries-requested-language.sql';
import { summaryStatementName } from '../../src/semantic/summary-language-proof.ts';

test('summary plan names distinguish singleton, measured requested-language batches and other display work', () => {
  expect(summaryStatementName(1, true, true, true)).toBe('semantic_single_summary_language_v1');
  expect(summaryStatementName(1, false, false, false)).toBe('semantic_single_summary_v1');
  for (const count of [2, 11, 12, 20, 64, 111, 256]) {
    expect(summaryStatementName(count, true, false, false)).toBe('semantic_batch_summary_language_v1');
    expect(summaryStatementName(count, false, false, false)).toBeUndefined();
    expect(summaryStatementName(count, true, true, false)).toBeUndefined();
    expect(summaryStatementName(count, true, false, true)).toBeUndefined();
  }
  expect(summaryStatementName(0, true, false, false)).toBeUndefined();
});

test('a query-only command names the declared receiver and binds each current input', async () => {
  const observations: unknown[][] = [];
  const client = {
    async query(...args: unknown[]) {
      observations.push(args);
      return { rows: [{ ready: true }] };
    },
  } as unknown as Pick<PoolClient, 'query'>;
  const statement = readReceiver['~standard'].query;
  const name = 'semantic_link_one_receiver_v1';
  const reader = preparedStatementClient(client, statement.text, name);
  const bindings = (receiver: number) => ['{"' + GLOBAL_SUBJECT_CONTEXT + '"}', receiver];
  for (const receiver of [1, 2]) {
    const input = { receiver, subjects: [GLOBAL_SUBJECT_CONTEXT] };
    expect((await readReceiver.run(reader, input))?.ready).toBe(true);
    expect(observations.at(-1)).toEqual([{ name, text: statement.text, values: bindings(receiver) }]);
  }
  const bounded = preparedStatementClient(deadlineClient(client, Date.now() + 10_000), statement.text, name);
  const point = { receiver: 3, subjects: [GLOBAL_SUBJECT_CONTEXT] };
  await readReceiver.run(bounded, point);
  expect(observations.at(-1)).toMatchObject([
    {
      name,
      text: statement.text,
      values: bindings(point.receiver),
      query_timeout: expect.any(Number),
    },
  ]);
  await reader.query('SELECT $1::integer', [1]);
  expect(observations.at(-1)).toEqual(['SELECT $1::integer', [1]]);
  const config = { text: statement.text, rowMode: 'array' as const, values: [3] };
  await reader.query(config);
  expect(observations.at(-1)).toEqual([{ ...config, name }]);
  expect(config).not.toHaveProperty('name');
});

test('pg parses the named display batch once and binds the current request on each execution', async () => {
  const stream = new PassThrough();
  const messages: Buffer[] = [];
  stream.on('data', (bytes: Buffer) => messages.push(Buffer.from(bytes)));
  const connection = new pg.Connection({ stream: () => stream });
  const client = {
    async query(config: QueryConfig) {
      new pg.Query(config).submit(connection);
      return { rows: [] };
    },
  } as unknown as Pick<PoolClient, 'query'>;
  const name = summaryStatementName(2, true, false, false)!;
  const routing = nativeRouting();
  function bind(ids: string[], languages: string[]) {
    const subjects = ids.map((id) => {
      const route = routing.routeOf(id)!;
      return {
        route,
        partition_no: routing.partitionOf(route),
        id,
        image: statementSlotId(routing, id, 'schema:image'),
        original: statementSlotId(routing, id, 'schema:inLanguage'),
        publication_date: null,
        representatives: [],
      };
    });
    return nativeSourceQuery(
      client,
      requestedLanguage,
      {
        context_id: GLOBAL_SUBJECT_CONTEXT,
        subjects,
        requested_language_keys: languages,
        publication_date_types: [],
      },
      'compiled',
      name,
    );
  }
  const first = '01a2030e-8f4c-7592-bd6e-c91211bbf4f5';
  const second = '01a20315-32e2-779d-92d4-52108c63ee1d';
  expect(await bind([first, '01a20314-c3fd-7556-81b8-ad16714c17a6'], ['zh-Hant', 'en'])).toEqual([]);
  expect(await bind([second, '01a20318-bf89-74c3-8a92-2d362b2e29cb'], ['fr'])).toEqual([]);
  const frames = (kind: string) => messages.filter((m) => m[0] === kind.charCodeAt(0));
  expect(frames('P')).toHaveLength(1);
  expect(
    frames('P')[0]!
      .subarray(5, 6 + name.length)
      .toString(),
  ).toBe(name + '\0');
  expect(frames('B')).toHaveLength(2);
  const [firstBind, secondBind] = frames('B');
  expect(firstBind!.includes(Buffer.from(first))).toBe(true);
  expect(secondBind!.includes(Buffer.from(first))).toBe(false);
  expect(secondBind!.includes(Buffer.from(second))).toBe(true);
  expect(secondBind!.includes(Buffer.from('{"fr"}'))).toBe(true);
  expect(frames('E')).toHaveLength(2);
  stream.destroy();
});
