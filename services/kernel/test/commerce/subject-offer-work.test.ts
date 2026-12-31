import { expect, test } from 'bun:test';
import { runCommand } from '../../src/command/command.ts';
import { advanceSubjectOfferWork } from '../../src/commerce/subject-offer-work.ts';
import claim from '../../src/commerce/subject-offers-claim.sql';
import settle from '../../src/commerce/subject-offers-settle.sql';
import {
  identityEpochWake,
  identityJobPartition,
} from '../../src/semantic/identity-adapters/identity-epoch-contract.ts';
import { createIdentityMappingFixture } from '../semantic/support/identity-epoch-mapping.ts';
import { subjectOfferRelay } from './support/subject-offer-effects.ts';

test('native offer discovery preserves concurrent identity wakes and resumes a lost claim', async () => {
  const f = await createIdentityMappingFixture({ poolMax: 1 });
  try {
    const relay = subjectOfferRelay(f.pool);
    const { job } = await f.admitMerge();
    const home = identityJobPartition(job);
    expect((await f.readJob(job))?.state).toBe('pending');

    async function wake(partition = home) {
      const { position } = await runCommand(f.pool, { partition, maintenance: true }, async () => ({
        value: null,
        events: [identityEpochWake(job, partition)],
      }));
      await relay(partition);
      return position.toString();
    }

    await wake(home ^ 1);
    expect(await advanceSubjectOfferWork(f.pool)).toBe(false);
    const first = await wake();
    const stale = await claim.run(f.pool);
    if (!stale?.lease) throw new Error('Missing initial claim');
    expect(stale).toMatchObject({ source: job.jobId, position: first, identityEpoch: job.epoch.toString() });
    // A pending job finishes its wake without a move. Publication uses this
    // same event and can arrive between reading the job and settlement.
    const next = await wake();
    const finish = {
      home,
      source: job.jobId,
      identity_epoch: job.epoch.toString(),
      position: first,
      lease: stale.lease,
      slot: stale.slot,
      after: stale.afterOffer,
      done: true,
      retry: false,
    };
    await settle.run(f.pool, finish);
    const lost = await claim.run(f.pool);
    if (!lost?.lease) throw new Error('The first claim discarded a later wake');
    expect(lost.position).toBe(next);
    expect(await advanceSubjectOfferWork(f.pool)).toBe(false);

    await f.admin.query('UPDATE commerce.subject_offer_work SET next_run=statement_timestamp() WHERE lease=$1', [
      lost.lease,
    ]);
    const resumed = await claim.run(f.pool);
    if (!resumed?.lease) throw new Error('Missing resumed claim');
    await settle.run(f.pool, { ...finish, lease: lost.lease, position: next });
    expect(await advanceSubjectOfferWork(f.pool)).toBe(false);
    const recovered = await f.admin.query(
      'UPDATE commerce.subject_offer_work SET next_run=statement_timestamp() WHERE lease=$1 RETURNING source_id',
      [resumed.lease],
    );
    expect(recovered.rows).toEqual([{ source_id: job.jobId }]);
    const workers = await Promise.all([advanceSubjectOfferWork(f.pool), advanceSubjectOfferWork(f.pool)]);
    expect(workers.filter(Boolean)).toHaveLength(1);
    const receipts = await f.admin.query(
      `SELECT position::text AS wake, state FROM core.history_event_consumer
       WHERE partition_no=$1 AND position IN ($2,$3) AND consumer='commerce_subject_offer_identity'
       ORDER BY position`,
      [home, first, next],
    );
    expect(receipts.rows).toEqual([
      { wake: first, state: 'transferred' },
      { wake: next, state: 'transferred' },
    ]);
  } finally {
    await f.close();
  }
}, 120_000);
