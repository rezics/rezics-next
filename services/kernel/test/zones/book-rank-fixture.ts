import type { ReleasedDiscoveryFixture } from '../support/released-discovery.ts';

// Settle only the independent publication prerequisite. A Zone read failure remains terminal.
export async function waitForBookRank(
  fixture: ReleasedDiscoveryFixture,
  ids: readonly string[],
  type: 'schema:Book' | 'bf:Instance' = 'schema:Book',
) {
  const prefix = fixture.search!.indexPrefix;
  const end = Date.now() + 150_000;
  while (Date.now() < end) {
    const { rows } = await fixture.inspect<{ ids: string[] }>(
      `SELECT array_agg(k.subject ORDER BY k.subject) AS ids FROM search.generation_publication j
           JOIN search.type_collection_rank_build b ON (b.partition_no,b.publication_job,b.physical_target,b.incarnation)=(j.partition_no,j.job,j.physical_target,j.native_incarnation)
           JOIN search.type_collection_rank_publication p ON (p.partition_no,p.physical_target,p.incarnation)=(b.partition_no,b.physical_target,b.incarnation)
           JOIN search.type_collection_rank_key k ON (k.partition_no,k.physical_target,k.incarnation,k.subject_type)=(p.partition_no,p.physical_target,p.incarnation,p.subject_type)
           WHERE j.prefix=$1 AND j.family='subjects' AND j.phase='active' AND j.fence IS NULL AND b.phase='ready' AND p.ready AND p.subject_type=$2`,
      [prefix, type],
    );
    if (rows[0]?.ids?.join() === ids.toSorted().join()) return;
    await Bun.sleep(500);
  }
  throw Error('The active type rank did not reach the current ' + type + ' subjects');
}
