import { expect, test } from 'bun:test';
import { createReleasedDiscoveryFixture, discoveryKey } from '../support/released-discovery.ts';

test('the owned Search worker opens a real held Subject subscription on an enforcing clone', async () => {
  const fixture = await createReleasedDiscoveryFixture({
    version: 1,
    search: 'native',
    searchWorker: 'owned-child',
    subjectSubscriptionProtocol: 1,
  });
  try {
    const current = await fixture.inspect(
      `SELECT restore_generation IS NOT NULL AND store_identity=core.subject_retention_store_v1()
        AND NOT fenced AS enforcing FROM core.subject_retention_domain WHERE singleton`,
    );
    expect(current.rows[0]?.enforcing).toBe(true);
    await fixture.setup.openFeatures(['search']);
    const prefix = fixture.search!.indexPrefix;
    const result = await fixture.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:Book', labels: { en: 'Native held retention fixture' } },
      discoveryKey(),
    );
    expect(result.status).toBe(201);
    const deadline = Date.now() + 60_000;
    for (;;) {
      const admitted = await fixture.inspect(
        `SELECT j.subscription_protocol,
                (m.physical_target,m.consumer)=(j.physical_target,j.consumer)
                  AND (m.registration_generation,m.restore_generation)=(d.registration_generation,d.restore_generation)
                  AS bound
         FROM search.generation_publication j
         JOIN core.subject_subscription_v1 m ON m.job=j.job
         JOIN semantic.subject_source_preparation_v1 s ON (s.birth,s.bootstrap)=(m.birth,m.bootstrap)
         JOIN core.subject_retention_domain d ON d.singleton AND NOT d.fenced
         WHERE j.partition_no=0 AND j.prefix=$1 AND j.family='subjects'`,
        [prefix],
      );
      if (admitted.rows[0]) {
        expect(admitted.rows[0]).toEqual({ subscription_protocol: 1, bound: true });
        break;
      }
      if (Date.now() >= deadline) throw new Error('Owned worker did not enroll the held Subject subscription');
      await Bun.sleep(250);
    }
  } finally {
    await fixture.close();
  }
}, 780_000);
