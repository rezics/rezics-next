import { expect, test } from 'bun:test';
import { createPool } from '../../src/database/pool.ts';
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
    const build = crypto.randomUUID();
    const definition = encode({ data: { capture: { facetPopulation: property } } });
    await pool.query(
      'INSERT INTO search.public_filter_target(partition_no,physical_target,incarnation) VALUES(0,$1,$2)',
      [physicalTarget, consumer.incarnation],
    );
    await pool.query(
      `INSERT INTO search.public_filter_registration
         (partition_no,id,physical_target,consumer,definition,state,consumer_work,consumer_bootstrap)
       VALUES(0,$1,$2,$3,$4,'active','work',$5)`,
      [registration.id, physicalTarget, encode(consumer), definition, build],
    );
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
