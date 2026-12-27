import { expect, test } from 'bun:test';
import { createPool, withConnection } from '../../src/database/pool.ts';
import { retainFacetRepair } from '../../src/search/public-preparation-store.ts';
import { encode } from '../../src/search/public-filter-codec.ts';
import { createPublicFilterCustody } from '../../src/search/public-filter-custody.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

test('a lost facet acknowledgement can reopen its live receipt but cannot renew an expired or closed one', async () => {
  const db = await openIsolatedDatabase();
  const pool = createPool(db.url);
  const custody = createPublicFilterCustody(pool);
  try {
    const physicalTarget = 'books-subjects-g1';
    const consumer = {
      physicalTarget,
      incarnation: crypto.randomUUID(),
      consumerGeneration: '1',
      projectionGeneration: '1',
      meaningDigest: 'release',
      readDefinition: crypto.randomUUID(),
      catalogue: null,
    };
    const registration = { partition: 0, id: 'a'.repeat(64) };
    const property = 'schema:keywords';
    const build = `0:${crypto.randomUUID()}`;
    const definition = encode({ data: { capture: { facetPopulation: property } } });
    await pool.query(
      'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
      [physicalTarget, consumer.incarnation],
    );
    await pool.query(
      `INSERT INTO search.public_filter_registration
         (partition_no,id,physical_target,consumer,definition,state)
       VALUES(0,$1,$2,$3,$4,'active')`,
      [registration.id, physicalTarget, encode(consumer), definition],
    );
    const reserve = (id: string, work: string) =>
      withConnection(pool, (db) => retainFacetRepair(db, 'books-', registration.id, id, consumer, work));
    // Lose the first HTTP reply before the ordinary workflow enqueue. Its due job
    // must already agree with the registration. A racing reader cannot rewind it.
    expect(await reserve(build, 'work')).toBe(true);
    const job = { consumer, job: `0:bootstrap:${encodeURIComponent(build)}` };
    const delivery = async () =>
      (
        await pool.query(
          `SELECT r.consumer_work, r.consumer_bootstrap, p.id, p.revision, p.lease_until, p.locator
         FROM search.public_filter_registration r JOIN search.public_preparation p USING(partition_no)
         WHERE (r.partition_no,r.id)=(0,$1) AND p.prefix='books-' AND p.kind='repair' AND p.due_at<=$2`,
          [registration.id, Date.now()],
        )
      ).rows;
    const original = await delivery();
    expect(original).toHaveLength(1);
    expect(original[0]).toMatchObject({
      consumer_work: 'work',
      consumer_bootstrap: build,
      locator: { kind: 'repair', key: JSON.stringify([physicalTarget, job.job]), job },
    });
    await pool.query(
      `UPDATE search.public_preparation SET lease_until=$2,revision=revision+1 WHERE partition_no=0 AND id=$1`,
      [original[0].id, Date.now() + 30_000],
    );
    const leased = await delivery();
    expect(await reserve(build, 'second opener')).toBe(true);
    expect(await reserve(`0:${crypto.randomUUID()}`, 'different cut')).toBe(false);
    expect(await delivery()).toEqual(leased);
    const request = { registration, property, build, covered: { observation: build } };
    const open = () =>
      custody.retainFacetPopulation({ ...request, expiresAt: Date.now() + 60_000 }, { deadline: Date.now() + 15_000 });
    const first = await open();
    if (first.status !== 'retained') throw new Error(first.reason);
    const replay = await open();
    expect(replay).toMatchObject({ status: 'retained', queried: first.queried });
    await pool.query(
      `UPDATE search.public_filter_observation SET expires_at=1 WHERE partition_no=0 AND prepared_build=$1`,
      [build],
    );
    expect(await open()).toMatchObject({ status: 'unready', reason: 'observation_lost' });
    await pool.query(
      `UPDATE search.public_filter_observation SET state='closed',expires_at=$2 WHERE partition_no=0 AND prepared_build=$1`,
      [build, Date.now() + 60_000],
    );
    expect(await open()).toMatchObject({ status: 'unready', reason: 'observation_lost' });
  } finally {
    await custody.close();
    await pool.end();
    await db.close();
  }
}, 60_000);
