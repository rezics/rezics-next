import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { CHECK_RESULT_SCHEMA, CHECK_RESULT_TTL_MS, CheckResults, checkResultsMigration } from './check-results.ts';

test('the workspace cache only reuses current, unexpired results with valid timestamps', () => {
  const db = new Database(':memory:');
  try {
    db.exec(checkResultsMigration().sql);
    const results = new CheckResults(db);
    const now = Date.now();
    const put = (key: string, time: number | string, schema = CHECK_RESULT_SCHEMA) =>
      db.query("INSERT INTO check_results VALUES(?,'u',1,'p','h',1,'l',?,?)").run(key, time, schema);
    put('obsolete', now, 0);
    put('invalid', 'bad');
    put('future', now + 1);
    put('expired', now - CHECK_RESULT_TTL_MS - 1);
    put('valid', now - CHECK_RESULT_TTL_MS);
    for (const key of ['obsolete', 'invalid', 'future', 'expired']) expect(results.lookup(key, now)).toBeUndefined();
    expect(results.lookup('valid', now)?.passed).toBe(true);
    expect(results.lookup('valid', now + 1)).toBeUndefined();
  } finally {
    db.close();
  }
});
