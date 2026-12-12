import { expect, test } from 'bun:test';
import { checkGrowth } from '../support/growth.ts';
import { fixture, head, home, nativeProducer, readContext } from './support/public-filter-source.ts';

// A projected page cannot be served until every prior withdrawal in its home was checked in order.
test('privacy log seeks the next numeric reductions through digit boundaries and refuses a real gap', async () => {
  const { publicFilterSource } = await nativeProducer();
  const f = await fixture();
  try {
    const source = publicFilterSource(f.config);
    const subject = await f.create('schema:Book');
    const partition = home(subject);
    await f.post(`/v1/subjects/${subject}:hide`, { reason: 'Public source withdrawn' });
    const { position, epoch } = await head(source, partition);
    expect(position).toBeGreaterThan(0n);
    const read = (after: number, through: number, inputLimit = 4) =>
      source.readPrivacyReductionPage({
        context: readContext(),
        partition,
        epoch,
        after: BigInt(after),
        through: BigInt(through),
        inputLimit,
        retentionProtocol: 1,
      });
    const report = await checkGrowth(f.db, {
      name: 'Semantic privacy log current home first, deep and exhausted windows',
      scales: [256, 1024, 4096],
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      indexProbes: 3,
      seededRelations: ['semantic.public_filter_privacy_log', 'semantic.public_filter_privacy_head'],
      async grow({ admin }, scale, previous) {
        // Extend only the selected home using the genuine reduction's shape. Every transaction is distinct.
        await admin.query(
          `WITH extended AS (
          INSERT INTO semantic.public_filter_privacy_log
            (partition_no,owner_epoch,position,transaction_id,cause,affected,impacts,recorded_at)
          SELECT p.partition_no,p.owner_epoch,n,gen_random_uuid(),p.cause,p.affected,p.impacts,p.recorded_at
          FROM semantic.public_filter_privacy_log AS p,
            generate_series(greatest($2::bigint,$3::bigint)+1,$4::bigint) AS n
          WHERE p.partition_no=$1 AND p.position=$2
          RETURNING position
        )
        UPDATE semantic.public_filter_privacy_head SET position=(SELECT max(position) FROM extended)
        WHERE partition_no=$1`,
          [partition, position.toString(), previous, scale],
        );
      },
      async operation(_db, scale) {
        for (const after of [8, 98, scale - 4]) {
          const page = await read(after, scale);
          expect(page.status).toBe(after + 4 === scale ? 'complete' : 'progress');
          if (page.status !== 'progress' && page.status !== 'complete')
            throw new Error('Missing contiguous privacy coverage');
          expect(page.entries.map((item) => item.head.position)).toEqual([1, 2, 3, 4].map((i) => BigInt(after + i)));
          expect(page.after).toBe(BigInt(after + 4));
        }
        expect(await read(scale, scale)).toMatchObject({ status: 'complete', entries: [], after: BigInt(scale) });
      },
    });
    console.info(
      'privacy-pages',
      JSON.stringify(
        report.samples.map(({ scale, cost: { statements, rows, blocks } }) => ({ scale, statements, rows, blocks })),
      ),
    );
    // A high-water mark with no corresponding entry must never be mistaken for an empty success.
    await f.db.admin.query('UPDATE semantic.public_filter_privacy_head SET position=position+1 WHERE partition_no=$1', [
      partition,
    ]);
    expect(await read(4096, 4097)).toMatchObject({ status: 'unready', reason: 'metadata_missing' });
  } finally {
    await f.close();
  }
}, 120_000);
