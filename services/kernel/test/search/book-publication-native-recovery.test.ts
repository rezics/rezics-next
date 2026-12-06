import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { readBookDiscoveryScope } from '../../src/search/discovery-owner-registry.ts';
import { discoveryPhysicalTargetMatches } from '../../src/search/indices.ts';
import { activeRelease } from '../../src/semantic/definitions.ts';
import { PUBLIC_FILTER_ACCOUNT_DOMAIN } from '../../src/semantic/public-filter-coverage-maintenance.ts';
import { readConfig, startServer } from '../../src/server.ts';
import { createSemanticDriver } from '../semantic/outcome-driver.ts';
import { discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { startOutcomeWorkerProcess } from './support/outcome-rpc.ts';

async function waitFor<T>(description: string, ms: number, read: () => Promise<T | undefined>): Promise<T> {
  const deadline = performance.now() + ms;
  do {
    const result = await read();
    if (result !== undefined) return result;
    await Bun.sleep(150);
  } while (performance.now() < deadline);
  throw new Error(description);
}

test('cold Book publication replaces an acknowledged baseline when a native account home advances', async () => {
  const endpoint = process.env.OPENSEARCH_URL;
  if (!endpoint) throw new Error('OPENSEARCH_URL must name the check node');
  const driver = await createSemanticDriver(undefined, {
    isolatedAuth: true,
    linkProjection: 'external',
    strictCleanup: true,
  });
  const { fixtures } = driver;
  const { pool, runtime } = fixtures;
  const prefix = `book-recovery-${randomUUID().slice(0, 8)}-`;
  let worker: ReturnType<typeof startOutcomeWorkerProcess> | undefined;
  let server: Awaited<ReturnType<typeof startServer>> | undefined;
  try {
    await fixtures.openFeatures(['search', 'search_advanced']);
    const actors = [];
    for (let index = 0; index < 6; index++) {
      const account = await fixtures.person('publication' + index);
      const route = routeOf(account.accountId)!;
      actors.push({ account, home: partitionOf(route) });
    }
    const nonLeader = actors.filter((actor) => actor.home !== 0).sort((a, b) => a.home - b.home)[0];
    if (!nonLeader) throw new Error('The test needs an account outside the receiver leader home');
    const { account, home } = nonLeader;
    const create = async (body: Record<string, unknown>) => {
      const response = await driver.request('editor', 'POST', '/v1/subjects', body, discoveryKey());
      expect(response.status).toBe(201);
      return (response.body.subject as { id: string }).id;
    };
    const title = '海風航誌';
    const tag = await create({ type: 'skos:Concept', labels: { en: 'Sea stories' } });
    const book = await create({
      type: 'schema:Book',
      labels: { en: title },
      statements: {
        'schema:keywords': [discoveryStatement('schema:keywords', tag)],
        'schema:wordCount': [discoveryStatement('schema:wordCount', { amount: '+100000', unit: '1' })],
      },
    });
    const env = workerTestEnv({
      DATABASE_URL: runtime.databaseUrl,
      KERNEL_ROUTE_KEY: runtime.routeKey,
      KERNEL_SESSION_KEYS: runtime.sessionKeys,
      KERNEL_RECEIPT_KEYS: runtime.receiptKeys,
      AUTH_ISSUER: runtime.authIssuer,
      AUTH_AUDIENCE: runtime.authAudience,
      AUTH_JWKS_URL: runtime.authJwksUrl,
      OPENSEARCH_URL: endpoint,
      KERNEL_SEARCH_PREFIX: prefix,
      KERNEL_WRITE_RATE_SECRET: randomUUID(),
      KERNEL_HOSTNAME: '127.0.0.1',
      KERNEL_PORT: '0',
      REZICS_BOOK_RANK_REQUEST_KEY: process.env.REZICS_BOOK_RANK_REQUEST_KEY,
      REZICS_BOOK_RANK_RECEIPT_KEY: process.env.REZICS_BOOK_RANK_RECEIPT_KEY,
      REZICS_BOOK_RANK_LIFETIME_DOMAIN: process.env.REZICS_BOOK_RANK_LIFETIME_DOMAIN,
    });
    // Hold only the Source terminal advance. Its real receiver ACK and account maintenance can still commit.
    await pool.query(`
      CREATE TABLE public.book_publication_recovery_gate (prefix text PRIMARY KEY, home integer NOT NULL);
      CREATE FUNCTION public.hold_book_publication_ack() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.ack_after > OLD.ack_after AND EXISTS (
          SELECT FROM public.book_publication_recovery_gate gate
          JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(NEW.partition_no,NEW.bootstrap)
          JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
          WHERE OLD.ack_after<=gate.home AND gate.home<NEW.ack_after
            AND semantic.discovery_book_view_capture(d.capture)
            AND starts_with(semantic.public_filter_native_json(b.consumer::jsonb)->>'physicalTarget',gate.prefix)
        ) THEN
          PERFORM pg_advisory_xact_lock(5395802, 1112493931);
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER hold_book_publication_ack BEFORE UPDATE OF ack_after ON semantic.public_filter_repair_step
      FOR EACH ROW EXECUTE FUNCTION public.hold_book_publication_ack();
    `);
    await pool.query('INSERT INTO public.book_publication_recovery_gate VALUES($1,$2)', [prefix, home]);
    const gate = await pool.connect();
    type Original = { bootstrap: string; registration: string; execution: string; enqueue: string };
    let original: Original | undefined;
    try {
      await gate.query('SELECT pg_advisory_lock(5395802,1112493931)');
      worker = startOutcomeWorkerProcess(env);
      await worker.ready;
      original = await waitFor('original Book receiver never acknowledged the test home', 420_000, async () => {
        const { rows } = await pool.query<Original>(
          `SELECT b.bootstrap::text,r.id AS registration,t.execution,h.acknowledged_native_enqueue::text AS enqueue
           FROM search.public_filter_registration r
           JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,$2)
           JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,h.acknowledged_baseline)
           JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
           JOIN semantic.public_filter_repair_step t ON (t.partition_no,t.bootstrap,t.execution)=(0,b.bootstrap,h.acknowledged_execution)
           WHERE r.partition_no=0 AND starts_with(r.physical_target,$1) AND r.state='active'
             AND semantic.discovery_book_view_capture(d.capture) AND t.complete AND t.verified_root IS NOT NULL
             AND t.ack_after<=$2 AND NOT h.behind
             AND EXISTS (
               SELECT FROM pg_locks
               WHERE locktype='advisory' AND classid=5395802 AND objid=1112493931 AND objsubid=2 AND NOT granted
             )
             AND NOT EXISTS (SELECT FROM search.discovery_book_view WHERE prefix=$1)
           LIMIT 1`,
          [prefix, home],
        );
        return rows[0];
      });
      console.info('Book publication observed its original home ACK');
      await fixtures.renewCredential(account, 120_000);
      // The native command also emits the event that wakes the coverage worker for this home.
      const edit = await fixtures.send(
        account,
        'PATCH',
        `/v1/accounts/${account.accountId}`,
        { displayName: 'Updated during Book publication' },
        discoveryKey(),
      );
      expect(edit.status, JSON.stringify(edit.body)).toBe(200);
      const { rows: pending } = await pool.query<{ enqueue: string }>(
        `SELECT enqueue_revision::text AS enqueue FROM semantic.public_filter_privacy_pending
         WHERE (partition_no,input_key)=($1,$2)`,
        [home, PUBLIC_FILTER_ACCOUNT_DOMAIN],
      );
      expect(BigInt(pending[0]!.enqueue)).toBe(BigInt(original.enqueue) + 1n);
      console.info('Book publication Account edit committed its native enqueue');
      await waitFor('new native account operand never reached the original receiver', 60_000, async () => {
        const { rows } = await pool.query<{ enqueue: string }>(
          `SELECT native_enqueue_revision::text AS enqueue FROM search.public_filter_coverage_home
           WHERE (partition_no,registration,source_home)=(0,$1,$2)
             AND acknowledged_baseline=$3 AND acknowledged_execution=$4 AND behind
             AND relevant_position=acknowledged_position
             AND native_revision IS DISTINCT FROM acknowledged_native_revision
             AND native_claim_revision IS NOT DISTINCT FROM acknowledged_native_claim_revision`,
          [original!.registration, home, original!.bootstrap, original!.execution],
        );
        if (!rows[0]) return;
        expect(BigInt(rows[0].enqueue)).toBe(BigInt(original!.enqueue) + 1n);
        return true;
      });
      console.info('Book publication observed a newer native enqueue after the original home ACK');
    } finally {
      try {
        await gate.query('SELECT pg_advisory_unlock(5395802,1112493931)');
      } finally {
        gate.release();
      }
    }
    const engine = createOpenSearch(endpoint);
    await waitFor('ordinary Book view never published a newer acknowledged baseline', 600_000, async () => {
      const deadline = Date.now() + 5000;
      const release = await activeRelease(pool);
      if (!release) return;
      const selected = await readBookDiscoveryScope(pool, prefix, deadline, release);
      if (!selected || !(await discoveryPhysicalTargetMatches(engine, selected))) return;
      const { rows } = await pool.query<{ bootstrap: string; enqueue: string }>(
        `SELECT v.bootstrap::text,h.acknowledged_native_enqueue::text AS enqueue
         FROM search.discovery_book_view v
         JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,v.registration,$2)
           AND h.acknowledged_baseline=v.bootstrap AND NOT h.behind
         WHERE v.prefix=$1`,
        [prefix, home],
      );
      if (!rows[0]) return;
      expect(rows[0].bootstrap).not.toBe(original!.bootstrap);
      expect(BigInt(rows[0].enqueue)).toBeGreaterThan(BigInt(original!.enqueue));
      return true;
    });
    console.info('Book publication adopted a successor with the current native enqueue');
    server = await startServer(readConfig(env));
    const search = await fetch(new URL('/v1/subjects:search', server.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        representation: 'discovery-v1',
        text: title,
        filter: {
          and: [
            { type: { in: ['schema:Book'] } },
            { statement: { property: 'schema:keywords', in: [tag] } },
            { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
          ],
        },
        limit: 1,
      }),
    });
    const page = (await search.json()) as { hits?: { key: { id: string } }[] };
    expect(search.status, JSON.stringify(page)).toBe(200);
    expect(page.hits?.map((hit) => hit.key.id)).toEqual([book]);
    const detail = await fetch(new URL(`/v1/subjects/${book}`, server.url));
    expect(detail.status).toBe(200);
    expect(((await detail.json()) as { subject: { id: string } }).subject.id).toBe(book);
  } finally {
    try {
      await server?.stop();
    } finally {
      try {
        await worker?.close();
      } finally {
        await driver.close();
      }
    }
  }
}, 1_250_000);
