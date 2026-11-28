import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { hasCurrentSubjectEvidence } from './search-evidence.js';

type Hit = { key: { owner: string; kind: string; route: number; id: string } };
type Key = [string, string, number, string];

const { Pool } = createRequire(new URL('../../services/kernel/package.json', import.meta.url))('pg');
assert(process.env.REZICS_CHECK_RUN && process.env.KERNEL_DATABASE_CONTAINER?.startsWith('rezics-capacity-a-'));
const state = process.env.CAPACITY_STATE!;
const root = process.env.KERNEL_URL!;
const { accounts } = await Bun.file(state + '/actors.json').json();
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  application_name: 'capacity-lookahead-observer',
});
const suffix = crypto.randomUUID().replaceAll('-', '');
const schema = 'lookahead_' + suffix;
const title = 'The Linden Orchard Ledger ' + suffix.slice(0, 12);
const headers = { 'content-type': 'application/json' };
const receipt = {
  title,
  created: [] as string[],
  visits: [] as Record<string, unknown>[],
  observedTables: [] as string[],
  passed: false,
};
async function save() {
  await Bun.write(state + '/full-page.json', JSON.stringify(receipt));
}
async function create() {
  const res = await fetch(root + '/v1/subjects', {
    method: 'POST',
    headers: {
      ...headers,
      authorization: 'Bearer ' + accounts[0].bearer,
      'idempotency-key': JSON.stringify(crypto.randomUUID()),
    },
    body: JSON.stringify({ type: 'schema:Book', labels: { en: title } }),
    signal: AbortSignal.timeout(8000),
  });
  const b = await res.json();
  assert.equal(res.status, 201);
  assert.equal(b.subject.labels.en, title);
  assert.equal(res.headers.get('location'), '/v1/subjects/' + b.subject.id);
  receipt.created.push(b.subject.id);
  await save();
  return b.subject.id as string;
}
async function query(limit: number, cursor?: string) {
  const res = await fetch(root + '/v1/subjects:search', {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(6500),
    body: JSON.stringify({
      text: title,
      languages: ['en'],
      representation: 'discovery-v1',
      limit,
      ...(cursor ? { cursor } : {}),
    }),
  });
  const b = await res.json();
  return {
    status: res.status,
    code: b.code,
    keys: b.hits?.map((h: Hit): Key => [h.key.owner, h.key.kind, h.key.route, h.key.id]),
    evidence: b.hits?.every((h: Hit) => hasCurrentSubjectEvidence(h, h.key.id)),
    next: b.next,
  };
}
async function waitFor(ids: string[]) {
  const end = performance.now() + 42000;
  const responses: Record<string, number> = {};
  while (performance.now() < end) {
    const q = await query(20);
    const signature = q.status + ' ' + (q.code ?? '') + ' ' + (q.keys?.length ?? 0);
    responses[signature] = (responses[signature] ?? 0) + 1;
    if (
      q.status === 200 &&
      q.evidence &&
      q.next === null &&
      JSON.stringify(q.keys.map((k: Key) => k[3])) === JSON.stringify(ids)
    ) {
      receipt.visits.push({ stage: 'published', ids, responses });
      await save();
      return;
    }
    await Bun.sleep(450);
  }
  receipt.visits.push({ stage: 'publication-timeout', ids, responses });
  await save();
  throw Error('Controlled Books did not reach the expected independent public order');
}
async function measure(stage: string, cursor?: string) {
  const {
    rows: [{ id }],
  } = await db.query('SELECT coalesce(max(id),0) AS id FROM ' + schema + '.writes');
  const q = await query(1, cursor);
  const { rows: writes } = await db.query(
    'SELECT relation,operation,count(*)::int AS n FROM ' + schema + '.writes WHERE id>$1 GROUP BY 1,2 ORDER BY 1,2',
    [id],
  );
  receipt.visits.push({
    stage,
    status: q.status,
    code: q.code,
    keys: q.keys,
    evidence: q.evidence,
    next: q.next === null ? 'eof' : typeof q.next === 'string' ? 'cursor' : 'missing',
    writes,
  });
  await save();
  assert.equal(q.status, 200);
  assert.equal(q.evidence, true);
  return { q, writes };
}
try {
  const { rows } = await db.query(
    `SELECT relname FROM pg_class WHERE relnamespace='search'::regnamespace AND starts_with(relname,'public_filter_') AND relkind IN ('r','p') AND NOT relispartition ORDER BY relname`,
  );
  const tables: string[] = rows.map((r: { relname: string }) => r.relname);
  assert(
    ['public_filter_registration', 'public_filter_observation', 'public_filter_pit', 'public_filter_execution'].every(
      (n) => tables.includes(n),
    ),
  );
  assert(tables.every((n) => /^[a-z_][a-z_0-9]*$/.test(n)));
  assert(
    Number(
      (
        await db.query(
          "select count(*) n from pg_stat_activity where datname=current_database() and application_name='capacity-http'",
        )
      ).rows[0].n,
    ) > 0,
  );
  await db.query('BEGIN');
  await db.query('CREATE SCHEMA ' + schema);
  await db.query(
    'CREATE TABLE ' + schema + '.writes(id bigint GENERATED ALWAYS AS IDENTITY,relation text,operation text)',
  );
  await db.query(
    'CREATE FUNCTION ' +
      schema +
      '.observe() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN INSERT INTO ' +
      schema +
      '.writes(relation,operation) VALUES(TG_TABLE_NAME,TG_OP);RETURN NULL;END$$',
  );
  // Count committed row changes made by the measured HTTP pool. The worker has its own application name.
  for (const t of tables)
    await db.query(
      'CREATE TRIGGER ' +
        schema +
        ' AFTER INSERT OR UPDATE OR DELETE ON search.' +
        t +
        " FOR EACH ROW WHEN (current_setting('application_name')='capacity-http') EXECUTE FUNCTION " +
        schema +
        '.observe()',
    );
  await db.query('COMMIT');
  receipt.observedTables = tables;
  await save();
  // The 20-hit read verifies publication before either measured one-hit request.
  const first = await create();
  await waitFor([first]);
  const a = await measure('exactly-full');
  assert.equal(a.q.next, null);
  assert.equal(a.q.keys.length, 1);
  assert.equal(a.q.keys[0][3], first);
  assert.deepEqual(a.writes, []);
  const second = await create();
  assert.notEqual(first, second);
  await waitFor([first, second]);
  const b = await measure('eligible-lookahead');
  assert.deepEqual(b.q.keys, a.q.keys);
  assert.equal(typeof b.q.next, 'string');
  assert(b.q.next.length > 0);
  assert(b.writes.length > 0);
  const last = await measure('continuation', b.q.next);
  assert.equal(last.q.next, null);
  assert.equal(last.q.keys.length, 1);
  assert.equal(last.q.keys[0][3], second);
  assert.deepEqual(
    [...b.q.keys, ...last.q.keys].map((k: Key) => k[3]),
    [first, second],
  );
  receipt.passed = true;
  await save();
  console.log('Full-page EOF and eligible retained lookahead passed', receipt.visits.length);
} finally {
  await db.query('ROLLBACK').catch(() => {});
  await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  await db.end();
}
