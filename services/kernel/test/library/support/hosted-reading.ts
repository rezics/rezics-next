import { expect } from 'bun:test';
import type { Pool } from 'pg';
import readChain from '../../../src/content/read-chain.sql';
import { nativeOperator } from '../../content/support/native-system.ts';
import { observeSql } from '../../content/support/sql-observer.ts';

export async function openReadingProgress(system: Parameters<typeof nativeOperator>[0]) {
  const response = await system.kernel.handle(
    new Request('https://content.test/v1/platform/exposure/reading_progress:open', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${nativeOperator(system).bearer}`,
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
      },
    }),
  );
  expect(response.status, await response.text()).toBe(200);
}

export function watchChapterBodyReads(pool: Pool) {
  const observer = observeSql(pool);
  let start = 0;
  return {
    observer,
    reset() {
      start = observer.records.length;
    },
    count() {
      return observer.records
        .slice(start)
        .filter(
          ({ statement, parameters }) =>
            statement === readChain.sql && parameters[readChain.params.indexOf('include_body')] === true,
        ).length;
    },
    restore: observer.close,
  };
}
