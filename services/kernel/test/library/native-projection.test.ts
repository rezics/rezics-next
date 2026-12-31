import { expect, test } from 'bun:test';
import { systemClock } from '../../src/clock.ts';
import { jsonParameter } from '../../src/database/json.ts';
import { withConnection } from '../../src/database/pool.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { registerEffects, type NativeEffect } from '../../src/events/effects.ts';
import { readCommittedProjectionEnvelope, type CloudEvent } from '../../src/events/log.ts';
import { registerLibraryProjection } from '../../src/library/native-projection.ts';
import claim from '../../src/library/native-projection-claim.sql';
import finish from '../../src/library/native-projection-finish.sql';
import open from '../../src/library/native-projection-open.sql';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import type { WorkContext, WorkService } from '../../src/work/registry.ts';
import { createCollectionRulesFixture } from './support/collection-rules-fixture.ts';

test('fresh native deliveries resume the failed page, settle in source order and never take an older SDK receipt', async () => {
  const f = await createCollectionRulesFixture();
  let worker: WorkService | undefined;
  try {
    const { admin, pool } = f.database;
    const consumer = 'library_projection_probe';
    const type = 'com.rezics.library.entry.updated.v1';
    const account = f.runtime.identity.ordinary.accountId;
    const partition = partitionOf(routeOf(account)!);
    async function write(title: string) {
      const subject = await f.subject(title);
      await f.entry(subject);
      const {
        rows: [point],
      } = await admin.query<{ epoch: number; position: string; event_seq: number }>(
        `SELECT epoch,position::text,event_seq FROM core.outbox
         WHERE partition_no=$1 AND type=$2 AND subject=$3 AND data->>'subjectId'=$4`,
        [partition, type, account, subject],
      );
      if (!point) throw new Error('Missing entry event');
      const envelope = await readCommittedProjectionEnvelope(
        admin,
        { partition, epoch: point.epoch, position: BigInt(point.position) },
        64,
        'projector',
      );
      if (!envelope) throw new Error('Missing committed entry envelope');
      return {
        envelope,
        event: envelope.events[point.event_seq]!,
        eventSeq: point.event_seq,
        id: effectWorkflowId(envelope, point.event_seq, consumer),
      };
    }
    const old = await write('Existing delivery');
    const first = await write('Interrupted delivery');
    const second = await write('Following delivery');
    const ids = [old.id, first.id, second.id];
    const envelopes = [old.envelope, first.envelope, second.envelope];
    // This older receipt may already have a payload-bearing delivery.
    await admin.query(
      `INSERT INTO core.history_event_consumer(partition_no,position,event_seq,consumer,workflow_id)
       VALUES($1,$2,$3,$4,$5)`,
      [partition, old.envelope.position.toString(), old.eventSeq, consumer, old.id],
    );
    const state = async () =>
      (
        await admin.query(
          `SELECT r.workflow_id AS id,r.state,r.coordinate_only AS coordinates,j.epoch IS NOT NULL AS queued
       FROM core.history_event_consumer r
       LEFT JOIN library.native_projection j USING(partition_no,position,event_seq,consumer)
       WHERE r.partition_no=$1 AND r.workflow_id=ANY($2::text[]) ORDER BY r.position,r.event_seq`,
          [partition, ids],
        )
      ).rows;
    const native: NativeEffect[] = [];
    let start!: Parameters<WorkContext['addService']>[0];
    const observed: CloudEvent[] = [];
    const steps: [string, number][] = [];
    let interrupted = false;
    let beforeRetry: Awaited<ReturnType<typeof state>> | undefined;
    registerLibraryProjection(
      {
        pool,
        client: f.sourceWorkClient,
        queues: WORK_QUEUES,
        clock: systemClock,
        env: {},
        getAuthorization() {
          throw new Error('Unexpected authorization checkout');
        },
        addEffects() {
          throw new Error('Unexpected SDK projection');
        },
        addNativeEffects(effects) {
          native.push(...effects);
        },
        addService(factory) {
          start = factory;
        },
      },
      {
        name: consumer,
        types: [type],
        async run() {
          throw new Error('Unexpected old delivery');
        },
        start(event) {
          observed.push(event);
          let page = 0;
          return async (renew) => {
            await renew();
            steps.push([event.id, page]);
            if (!page) {
              page++;
              return true;
            }
            if (!interrupted) {
              interrupted = true;
              throw Object.assign(new Error('Interrupted page'), { reason: 'contention' });
            }
            if (event.id === first.event.id) beforeRetry = await state();
            return false;
          };
        },
      },
    );
    const effects = registerEffects(native, pool);
    const admit = () =>
      withConnection(pool, async (client) => {
        await client.query('BEGIN');
        try {
          await effects.admit!(client, envelopes);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      });
    await admit();
    await admit();
    await effects.enqueue(envelopes);
    const waiting = [
      { id: old.id, state: 'open', coordinates: false, queued: false },
      { id: first.id, state: 'open', coordinates: false, queued: true },
      { id: second.id, state: 'open', coordinates: false, queued: true },
    ];
    expect(await state()).toEqual(waiting);
    // Simulate loss between application and settlement without damaging the committed fixture.
    await withConnection(pool, async (client) => {
      await client.query('BEGIN');
      try {
        const job = await claim.run(client, { consumer });
        if (!job?.attempt) throw new Error('Missing native projection claim');
        const address = {
          partition_no: partition,
          consumer,
          epoch: first.envelope.epoch,
          position: first.envelope.position,
          event_seq: first.eventSeq,
          attempt: job.attempt,
          workflow_id: first.id,
        };
        expect(await open.run(client, address)).toMatchObject({ id: first.event.id });
        await client.query('DELETE FROM core.outbox WHERE partition_no=$1 AND position=$2 AND event_seq=$3', [
          partition,
          first.envelope.position.toString(),
          first.eventSeq,
        ]);
        expect(await open.run(client, address)).toBeNull();
        expect(
          await finish.run(client, {
            ...address,
            event_id: first.event.id,
            type,
            time: first.event.time,
            subject: first.event.subject ?? null,
            data: jsonParameter(first.event.data),
          }),
        ).toBeNull();
        expect(
          (await client.query('SELECT state FROM core.history_event_consumer WHERE workflow_id=$1', [first.id])).rows,
        ).toEqual([{ state: 'open' }]);
      } finally {
        await client.query('ROLLBACK');
      }
    });
    worker = await start();
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline && (await state()).some((row) => row.queued)) await Bun.sleep(25);
    expect(beforeRetry).toEqual(waiting);
    expect(observed).toEqual([first.event, second.event]);
    expect(steps).toEqual([
      [first.event.id, 0],
      [first.event.id, 1],
      [first.event.id, 1],
      [second.event.id, 0],
      [second.event.id, 1],
    ]);
    await admit();
    expect(await state()).toEqual([
      waiting[0]!,
      { id: first.id, state: 'completed', coordinates: true, queued: false },
      { id: second.id, state: 'completed', coordinates: true, queued: false },
    ]);
    expect(
      (await admin.query('SELECT 1 FROM dbos.workflow_status WHERE workflow_uuid=ANY($1::text[])', [ids])).rows,
    ).toEqual([]);
  } finally {
    try {
      await worker?.stop();
    } finally {
      await f.close();
    }
  }
}, 120_000);
