import { expect, test } from 'bun:test';
import { PassThrough } from 'node:stream';
import pg, { type PoolClient, type QueryConfig } from 'pg';
import { preparedStatementClient } from '../../src/database/native-source-query.ts';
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

test('pg parses the named display batch once and binds the current request on each execution', () => {
  const stream = new PassThrough();
  const messages: Buffer[] = [];
  stream.on('data', (bytes: Buffer) => messages.push(Buffer.from(bytes)));
  const connection = new pg.Connection({ stream: () => stream });
  const client = {
    query(config: QueryConfig) {
      new pg.Query(config).submit(connection);
    },
  } as unknown as Pick<PoolClient, 'query'>;
  const statement = requestedLanguage['~standard'].query;
  const { text } = statement;
  const name = summaryStatementName(2, true, false, false)!;
  const named = preparedStatementClient(client, text, name);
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
    const values = statement.encode({
      context_id: GLOBAL_SUBJECT_CONTEXT,
      subjects,
      requested_language_keys: languages,
      publication_date_types: [],
    });
    named.query({ text, values: [...values] });
  }
  const first = '01a2030e-8f4c-7592-bd6e-c91211bbf4f5';
  const second = '01a20315-32e2-779d-92d4-52108c63ee1d';
  bind([first, '01a20314-c3fd-7556-81b8-ad16714c17a6'], ['zh-Hant', 'en']);
  bind([second, '01a20318-bf89-74c3-8a92-2d362b2e29cb'], ['fr']);
  named.query({ name: 'other_query', text: 'SELECT $1::integer', values: [7] });
  const frames = (kind: string) => messages.filter((m) => m[0] === kind.charCodeAt(0));
  expect(frames('P')).toHaveLength(2);
  expect(
    frames('P')[0]!
      .subarray(5, 6 + name.length)
      .toString(),
  ).toBe(name + '\0');
  expect(frames('P')[1]!.subarray(5, 17).toString()).toBe('other_query\0');
  expect(frames('B')).toHaveLength(3);
  const [firstBind, secondBind] = frames('B');
  expect(firstBind!.includes(Buffer.from(first))).toBe(true);
  expect(secondBind!.includes(Buffer.from(first))).toBe(false);
  expect(secondBind!.includes(Buffer.from(second))).toBe(true);
  expect(secondBind!.includes(Buffer.from('{"fr"}'))).toBe(true);
  expect(frames('E')).toHaveLength(3);
  stream.destroy();
});
