import { expect, test } from 'bun:test';
import { subjectAlias } from '../../src/search/indices.ts';
import { createOpenSearch, INDEX_UUID_QUERY } from '../../src/search/opensearch.ts';
import { createReleasedDiscoveryFixture } from '../support/released-discovery.ts';

test('the owned Search worker activates a 131-key cold Subject cut without a second physical pass', async () => {
  const rawCount = 131;
  // The owned worker creates nine Person records during its startup.
  const bookCount = rawCount - 9;
  const fixture = await createReleasedDiscoveryFixture({
    version: 1,
    search: 'native',
    searchWorker: 'owned-child',
    subjectSubscriptionProtocol: 1,
    writeRateOverrides: JSON.stringify({ 'new-account': { write: { maximum: 256, seconds: 60 } } }),
  });
  try {
    const current = await fixture.inspect(
      `SELECT restore_generation IS NOT NULL AND store_identity=core.subject_retention_store_v1()
        AND NOT fenced AS enforcing FROM core.subject_retention_domain WHERE singleton`,
    );
    expect(current.rows[0]?.enforcing).toBe(true);
    await fixture.search!.backgroundWork('paused');
    const ids: string[] = [];
    for (let ordinal = 0; ordinal < bookCount; ordinal++) {
      const subject = await fixture.createSubject('schema:Book', `Native held retention book ${ordinal}`);
      ids.push(subject.id);
    }
    await fixture.setup.openFeatures(['search']);
    const prefix = fixture.search!.indexPrefix;
    await fixture.search!.backgroundWork('running');
    const publicationStartedAt = performance.now();
    const enrollmentDeadline = publicationStartedAt + 60_000;
    type Original = { job: string; target: string; incarnation: string };
    let original: Original;
    for (;;) {
      const admitted = await fixture.inspect<Original & { subscription_protocol: number; bound: boolean }>(
        `SELECT j.job::text AS job, j.physical_target AS target, j.native_incarnation AS incarnation, j.subscription_protocol,
                (m.physical_target,m.incarnation,m.generation,m.consumer)=
                  (j.physical_target,j.native_incarnation,j.generation,j.consumer)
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
        expect(admitted.rows).toHaveLength(1);
        expect(admitted.rows[0]).toMatchObject({ subscription_protocol: 1, bound: true });
        const { job, target, incarnation } = admitted.rows[0];
        original = { job, target, incarnation };
        break;
      }
      if (performance.now() >= enrollmentDeadline)
        throw new Error('Owned worker did not enroll the held Subject subscription');
      await Bun.sleep(250);
    }
    const activated = async () => {
      const result = await fixture.inspect(
        `SELECT j.job::text AS job, j.pass::text AS pass, j.subject_fenced_cut IS NOT NULL AS exact_cut
         FROM search.generation_publication j
         JOIN core.subject_subscription_v1 m ON (m.job,m.physical_target,m.incarnation,m.generation,m.consumer)=
           (j.job,j.physical_target,j.native_incarnation,j.generation,j.consumer)
         JOIN core.subject_retention_domain d ON d.singleton AND NOT d.fenced
           AND (d.registration_generation,d.restore_generation)=(m.registration_generation,m.restore_generation)
         JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.publication_job,b.bootstrap)=
           (j.source_home,j.job,m.bootstrap)
         JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.bootstrap,c.definition,c.generation,c.root)=
           (b.partition_no,b.bootstrap,b.read_definition,b.coverage_generation,b.coverage_root)
         WHERE (j.partition_no,j.prefix,j.family,j.job,j.physical_target,j.native_incarnation)=
               (0,$1,'subjects',$2::uuid,$3,$4)
           AND j.phase='active' AND j.ack_protocol=1 AND j.subscription_protocol=1
           AND j.fenced_pass AND j.fence IS NULL AND b.state='adopted' AND b.coverage_sealed
           AND b.coverage_after=4096 AND c.after_home=4096 AND c.ack_protocol=1
           AND b.subscription_protocol=1 AND c.subscription_protocol=1
           AND (j.bootstrap,j.observation,j.execution)=
               ('0:'||b.bootstrap::text,b.publication_observation,b.publication_execution)
           AND EXISTS (
             SELECT 1 FROM semantic.public_filter_ack_origin(c.registration,b.bootstrap) a
             JOIN semantic.public_filter_repair_step s ON (s.partition_no,s.bootstrap,s.execution,s.step)=
               (b.partition_no,b.bootstrap,b.publication_execution,a.terminal)
             WHERE (a.job,a.observation,a.execution,a.ack_after)=
               (j.job,b.publication_observation,b.publication_execution,4096)
               AND s.complete AND s.verified_root IS NOT NULL AND s.verified_next IS NULL AND s.ack_after=4096
           )`,
        [prefix, original.job, original.target, original.incarnation],
      );
      return result.rows;
    };
    // The installed Web case owns the 30-second public deadline. This diagnostic follows the enrolled job.
    const activationDeadline = publicationStartedAt + 360_000;
    while (!(await activated()).length) {
      if (performance.now() >= activationDeadline)
        throw new Error(`Original held Subject job did not activate: ${original.job}`);
      await Bun.sleep(1_000);
    }
    const search = createOpenSearch(process.env.OPENSEARCH_URL!);
    const alias = subjectAlias(prefix);
    const aliasResult = await search.request<Record<string, { aliases: Record<string, unknown> }>>(
      'GET',
      `/_alias/${alias}`,
      undefined,
      { timeoutMs: 5_000 },
    );
    expect(aliasResult.status).toBe(200);
    expect(Object.keys(aliasResult.body)).toEqual([original.target]);
    expect(Object.hasOwn(aliasResult.body[original.target]!.aliases, alias)).toBe(true);
    const identity = await search.request<Record<string, { settings: { index: { uuid: string } } }>>(
      'GET',
      `/${alias}/_settings`,
      undefined,
      { query: INDEX_UUID_QUERY, timeoutMs: 5_000 },
    );
    expect(identity.status).toBe(200);
    expect(Object.keys(identity.body)).toEqual([original.target]);
    expect(identity.body[original.target]?.settings.index.uuid).toBe(original.incarnation);
    const authors = await search.request<{ count: number; _shards: { failed: number } }>('POST', `/${alias}/_count`, {
      query: { ids: { values: ids } },
    });
    expect(authors.body).toMatchObject({ count: bookCount, _shards: { failed: 0 } });
    expect((await fixture.inspect('SELECT count(*)::integer AS count FROM semantic.subject')).rows).toEqual([
      { count: rawCount },
    ]);
    expect(await activated()).toEqual([{ job: original.job, pass: '2', exact_cut: true }]);
  } finally {
    await fixture.close();
  }
}, 780_000);
