import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { createKernel } from '../../src/http/kernel.ts';
import { createPool } from '../../src/database/pool.ts';
import type { Access } from '../../src/request/access.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { itemFacts } from '../../src/semantic/item.ts';
import { createSubjectPagePublicationStore } from '../../src/semantic/subject-page-publication-store.ts';
import enqueueBootstrap from '../../src/semantic/subject-page-publication-enqueue-bootstrap.sql';
import {
  createSubjectPagePublication,
  subjectPagePublicationFor,
} from '../../src/semantic/subject-page-publication.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { createRealAccess } from './real-access.ts';

test('bootstrap durably queues a newly discovered legacy subject before advancing its source checkpoint', async () => {
  const db = await openGrowthDatabase();
  try {
    await bootstrapRelease(db.pool, bundledRelease);
    const clock = () => new Date();
    const routeKey = new Uint8Array(32).fill(95);
    const real = await createRealAccess(db.admin, { editor: newId(0x195) }, ['subject:read']);
    let access!: Access;
    const app = createKernel({
      pool: db.pool,
      routeKey,
      clock,
      access: (config) => real.access(config),
      onAccessReady(resolved) {
        access = resolved;
      },
    });
    const subject = { route: 0, id: newId(0) };
    const transaction = randomUUID();
    const facts = itemFacts(
      subject.id,
      {
        labels: { en: 'Discovered without a feed read' },
        statements: {
          'schema:inLanguage': [{ property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'ja' } }],
        },
      },
      'schema:Book',
      bundledRelease,
    );
    await db.admin.query(
      `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,current_facts,current_release)
       VALUES (0,$1,'schema:Book',$2,$3,$4)`,
      [subject.id, transaction, facts.length, bundledDigest],
    );
    await db.admin.query(
      `INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
       VALUES (0,$1,1,'create',$2,$3)`,
      [subject.id, bundledDigest, transaction],
    );
    for (const fact of facts) {
      const row = {
        ...fact,
        route: 0,
        subject_id: subject.id,
        recorded_transaction_id: transaction,
        release: fact.kind === 'statement' ? bundledDigest : null,
      };
      const keys = Object.keys(row);
      await db.admin.query(
        `INSERT INTO semantic.fact (${keys.join(',')}) VALUES (${keys.map((_, index) => `$${index + 1}`).join(',')})`,
        Object.entries(row).map(([key, value]) => (key === 'body' ? JSON.stringify(value) : value)),
      );
    }
    await db.admin.query(`INSERT INTO semantic.partition_subjects(partition_no,visible) VALUES (0,1)
      ON CONFLICT(partition_no) DO UPDATE SET visible=semantic.partition_subjects.visible+1`);
    const config = { pool: db.pool, access, clock, routeKey };
    const store = createSubjectPagePublicationStore(config);
    expect(await store.read(subject)).toBeNull();
    await subjectPagePublicationFor(app).step({ limit: 32 });
    expect(
      (
        await db.admin.query('SELECT state FROM semantic.subject_page_repair WHERE route=0 AND subject_id=$1', [
          subject.id,
        ])
      ).rows,
    ).toEqual([{ state: 'pending' }]);

    // Reconstruction must resume the committed handoff without a GET or explicit rebuild.
    const runner = createSubjectPagePublication(config);
    let done = false;
    for (let page = 0; page < 256 && !done; page++) done = (await runner.step({ limit: 32 })).done;
    expect(done).toBe(true);
    expect(await store.readCurrent(subject)).toEqual({
      id: subject.id,
      labels: [{ language: 'en', value: 'Discovered without a feed read' }],
      originalLanguage: 'ja',
    });
    expect(await runner.step({ limit: 32 })).toEqual({ processed: 0, next: null, done: true });
  } finally {
    await db.close();
  }
}, 120_000);

test('a bootstrap page reads the requested publication points without taking a table-wide predicate lock', async () => {
  const db = await openIsolatedDatabase();
  const pool = createPool(db.url);
  try {
    const existing = Array.from({ length: 1024 }, () => newId(0));
    await pool.query(
      `INSERT INTO semantic.subject_page_publication(route,subject_id,generation,change_position)
       SELECT 0,id,5,9 FROM unnest($1::uuid[]) AS id`,
      [existing],
    );
    await pool.query('ANALYZE semantic.subject_page_publication');
    const complete = existing[0]!;
    await pool.query(
      `UPDATE semantic.subject_page_publication SET generation=1,readiness='ready',completed_position=change_position
        WHERE route=0 AND subject_id=$1`,
      [complete],
    );
    const known = existing.slice(1, 16);
    const created = Array.from({ length: 16 }, () => newId(0));
    const page = [complete, ...known, ...created].map((subject_id) => ({ route: 0, subject_id }));
    const client = await pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      await enqueueBootstrap.run(client, { subjects: page });
      const locked = await client.query(
        `SELECT FROM pg_locks WHERE pid=pg_backend_pid() AND mode='SIReadLock'
         AND relation='semantic.subject_page_publication'::regclass AND locktype='relation'`,
      );
      expect(locked.rows).toHaveLength(0);
      const queued = await client.query<{ subject_id: string; generation: string; high_water: string }>(
        `SELECT subject_id,generation::text,high_water::text FROM semantic.subject_page_repair
         WHERE route=0 AND subject_id=ANY($1::uuid[]) AND state='pending'`,
        [page.map((subject) => subject.subject_id)],
      );
      const byId = new Map(queued.rows.map((row) => [row.subject_id, [row.generation, row.high_water]]));
      expect(byId.has(complete)).toBe(false);
      for (const id of known) expect(byId.get(id)).toEqual(['6', '9']);
      for (const id of created) expect(byId.get(id)).toEqual(['2', '0']);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  } finally {
    await pool.end();
    await db.close();
  }
}, 120_000);

test('a complete original and the next Book on its home require no Page bootstrap command', async () => {
  const db = await openIsolatedDatabase();
  const pool = createPool(db.url);
  try {
    await bootstrapRelease(pool, bundledRelease);
    const routeKey = new Uint8Array(32).fill(94);
    const editor = newId(0x196);
    const actions = [
      'subject:create',
      'subject:read',
      'subject:batch_write',
      'statement:propose',
      'context:accept',
      'context:adopt',
    ];
    const real = await createRealAccess(pool, { editor }, actions);
    for (const action of actions) await real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', action);
    await pool.query("UPDATE access.account SET rate_tier='trusted' WHERE route=$1 AND account_id=$2", [
      routeOf(editor),
      editor,
    ]);
    const app = createKernel({
      pool,
      routeKey,
      writeRate: real.writeRate,
      access: real.access,
      tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(95)]]) },
    });
    const create = async (key: string, body: object) => {
      const response = await app.handle(
        new Request('http://kernel.test/v1/subjects', {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + real.bearer('editor'),
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(key),
          },
          body: JSON.stringify(body),
        }),
      );
      const value = (await response.json()) as { subject: { id: string } };
      expect(response.status).toBe(201);
      return value.subject.id;
    };
    const tag = await create(randomUUID(), { type: 'skos:Concept', labels: { en: 'Fresh pair' } });
    const runner = subjectPagePublicationFor(app);
    expect((await runner.step({ limit: 32 })).done).toBe(true);
    // Find two genuine command keys on an unoccupied home.
    const keys = new Map<number, string>();
    const reserved = new Set([0, partitionOf(routeOf(tag)!), partitionOf(routeOf(editor)!)]);
    const pair = () => {
      for (let i = 0; i < 4097; i++) {
        const key = randomUUID();
        const home = partitionOf(subjectTarget(routeKey, editor, key).route);
        if (reserved.has(home)) continue;
        const first = keys.get(home);
        if (first) return { home, first, second: key };
        keys.set(home, key);
      }
      throw new Error('No pair of fresh Subject homes');
    };
    const { home, first, second } = pair();
    const state = async () =>
      (
        await pool.query(
          `SELECT b.version::text,b.state,w.pending FROM semantic.subject_page_bootstrap b
       JOIN semantic.subject_page_work_home w USING(partition_no) WHERE b.partition_no=$1`,
          [home],
        )
      ).rows;
    const before = await state();
    expect(before).toEqual([{ version: expect.any(String), state: 'done', pending: 0 }]);
    const statement = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
    for (const key of [first, second]) {
      const id = await create(key, {
        type: 'schema:Book',
        labels: { en: key },
        statements: {
          'schema:keywords': [statement('schema:keywords', tag)],
          'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
        },
      });
      const route = routeOf(id)!;
      expect(partitionOf(route)).toBe(home);
      expect(
        (
          await pool.query(
            `SELECT 1 FROM semantic.subject_page_publication p WHERE (p.route,p.subject_id)=($1,$2)
         AND generation=1 AND readiness='ready' AND change_position=completed_position AND change_position>0
         AND EXISTS(SELECT FROM semantic.subject_page_dependency d WHERE (d.route,d.subject_id)=(p.route,p.subject_id)
                    AND d.owner_key=$3 AND d.present)`,
            [route, id, tag],
          )
        ).rowCount,
      ).toBe(1);
      expect(await state()).toEqual(before);
      expect(await runner.step({ limit: 32 })).toEqual({ processed: 0, next: null, done: true });
    }
  } finally {
    await pool.end();
    await db.close();
  }
}, 120_000);

test('first-visible bootstrap keeps hidden sources and unfinished origins and avoids table-wide predicates', async () => {
  const db = await openIsolatedDatabase();
  const pool = createPool(db.url);
  const client = await pool.connect();
  try {
    const home = 191;
    const route = home * 16;
    const probes = async () =>
      (
        await client.query(
          `SELECT relation::regclass::text FROM pg_locks WHERE pid=pg_backend_pid() AND mode='SIReadLock'
       AND locktype='relation' AND relation IN ('semantic.subject'::regclass,'semantic.revision'::regclass,
         'semantic.erasure_source_commit'::regclass,'semantic.subject_page_publication'::regclass)
       ORDER BY relation`,
        )
      ).rows;
    for (const fault of ['clean', 'hidden', 'unfinished', 'foreign', 'immediate', 'leased'] as const) {
      // Inspect the deferred check in isolation and roll back every component.
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      const id = newId(route);
      const transaction = randomUUID();
      await client.query(
        `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility)
         VALUES ($1,$2,'schema:Book',$3,'visible')`,
        [route, id, transaction],
      );
      if (fault === 'hidden') {
        await client.query(
          `INSERT INTO semantic.subject(route,subject_id,type,recorded_transaction_id,visibility)
           VALUES ($1,$2,'schema:Book',$3,'hidden')`,
          [route + 1, newId(route + 1), randomUUID()],
        );
        // Neither an apparent singleton nor a single visible item proves no older work.
        await client.query('UPDATE semantic.partition_subjects SET canonical_count=1 WHERE partition_no=$1', [home]);
      }
      await client.query(
        `INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
         VALUES ($1,$2,1,'create',$3,$4)`,
        [route, id, bundledDigest, transaction],
      );
      await client.query(
        'INSERT INTO semantic.erasure_source_commit(partition_no,transaction_id,epoch,position) VALUES($1,$2,1,1)',
        [home, transaction],
      );
      await client.query("SELECT set_config('semantic.erasure_native_transaction',$1,true)", [
        fault === 'foreign' ? randomUUID() : transaction,
      ]);
      if (fault === 'leased')
        await client.query("UPDATE semantic.subject_page_bootstrap SET state='leased' WHERE partition_no=$1", [home]);
      const close = 'SET CONSTRAINTS semantic.subject_page_bootstrap_transition IMMEDIATE';
      if (fault === 'immediate') await client.query(close);
      await client.query('UPDATE semantic.partition_subjects SET visible=1 WHERE partition_no=$1', [home]);
      await client.query(
        `INSERT INTO semantic.subject_page_publication(route,subject_id,readiness,completed_position,change_position,
          evidence,public_effective_at) VALUES ($1,$2,'ready',$3,1,'known',statement_timestamp())`,
        [route, id, fault === 'unfinished' ? 0 : 1],
      );
      const before = await probes();
      await client.query(close);
      expect(await probes()).toEqual(before);
      expect(
        (await client.query('SELECT state FROM semantic.subject_page_bootstrap WHERE partition_no=$1', [home])).rows,
      ).toEqual([{ state: fault === 'clean' ? 'done' : fault === 'leased' ? 'leased' : 'pending' }]);
      await client.query('ROLLBACK');
    }
  } finally {
    client.release(true);
    await pool.end();
    await db.close();
  }
}, 120_000);
