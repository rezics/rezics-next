import { expect, test } from 'bun:test';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { publishBookOriginals } from './support/book-composition.ts';

test('a borrowed Discovery reader commits its own Source cut with its grant and preserves earlier cursors on refusal', async () => {
  const { fixture, database } = await publishBookOriginals(Date.now() + 240_000, 120_000, {
    searchWorker: 'owned-child',
    mixedDiscovery: true,
  });
  const request = {
    representation: 'discovery-v1',
    filter: { kind: { in: [...BOOK_CATALOGUE_TYPES] } },
    languages: ['en'],
    limit: 1,
  };
  const page = (cursor?: string) =>
    fixture.request('anonymous', 'POST', '/v1/subjects:search', { ...request, ...(cursor && { cursor }) });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    // Subject and mixed publication run independently. Warm only with the real mixed read.
    const deadline = Date.now() + 120_000;
    let first = await page();
    while (first.status === 503 && Date.now() < deadline) {
      await Bun.sleep(100);
      first = await page();
    }
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const cursor = first.body.next;
    if (typeof cursor !== 'string') throw new Error('Expected a continuing Discovery page');

    await database.pool.query(`
      CREATE TABLE search.test_reader_writes(id uuid PRIMARY KEY, cut xid8 NOT NULL, grant_xid xid8);
      CREATE FUNCTION search.test_reader_cut() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          INSERT INTO search.test_reader_writes VALUES(NEW.bootstrap,pg_current_xact_id(),NULL);
          RETURN NEW;
        END $$;
      CREATE FUNCTION search.test_reader_grant() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          UPDATE search.test_reader_writes SET grant_xid=pg_current_xact_id() WHERE id=NEW.bootstrap;
          RETURN NEW;
        END $$;
      CREATE TRIGGER test_reader_cut AFTER INSERT ON semantic.public_filter_bootstrap
        FOR EACH ROW WHEN (NEW.request_key LIKE 'pit:%') EXECUTE FUNCTION search.test_reader_cut();
      CREATE TRIGGER test_reader_grant AFTER UPDATE OF state ON search.public_filter_pit_claim
        FOR EACH ROW WHEN (NEW.state='opening') EXECUTE FUNCTION search.test_reader_grant()`);
    const borrowed = await page();
    expect(borrowed.status, JSON.stringify(borrowed.body)).toBe(200);
    expect(borrowed.body.hits).toEqual(first.body.hits);
    expect(borrowed.body.next).not.toBe(cursor);
    const receipt = await database.pool.query(`
      SELECT w.cut=w.grant_xid AS atomic, b.native_snapshot IS NOT NULL AS sampled,
        (SELECT count(*)::integer FROM search.public_filter_pit r WHERE r.locator=p.locator AND r.state='owned') AS owners
      FROM search.test_reader_writes w JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,w.id)
      JOIN search.public_filter_pit p ON (p.partition_no,p.observation)=(b.partition_no,b.queried)
      WHERE b.state='adopted' AND p.state='owned'`);
    expect(receipt.rows).toHaveLength(1);
    expect(receipt.rows[0]).toMatchObject({ atomic: true, sampled: true });
    expect(receipt.rows[0]!.owners).toBeGreaterThanOrEqual(2);

    await database.pool.query(`
      CREATE FUNCTION search.test_refuse_reader() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
      CREATE TRIGGER test_refuse_reader BEFORE UPDATE OF state ON search.public_filter_pit_claim
        FOR EACH ROW WHEN (OLD.state='new' AND NEW.state='opening') EXECUTE FUNCTION search.test_refuse_reader()`);
    try {
      expect((await page()).status).toBe(503);
    } finally {
      await database.pool.query('DROP TRIGGER test_refuse_reader ON search.public_filter_pit_claim');
    }
    const next = await page(cursor);
    expect(next.status, JSON.stringify(next.body)).toBe(200);
    expect(next.body.hits).not.toEqual(first.body.hits);
  } finally {
    await fixture.close(Date.now() + 120_000);
  }
}, 600_000);
