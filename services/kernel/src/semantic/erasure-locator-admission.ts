import { memoizedValue } from '../memoized.ts';
import type { PoolClient } from 'pg';
import { openLocatorWork } from '../access/erasure.ts';
import type { EffectSlot } from '../events/effects.ts';
import {
  CANONICAL_GENERATION_DELIVERED,
  IDENTITY_EPOCH_PROGRESS,
  LINKS_CHANGED,
  LINKS_PROJECTED,
  SEMANTIC_LOCATOR_ADVANCED,
  SUBJECT_PAGE_DEPENDENCIES_CHANGED,
  SUBJECT_PAGE_WORK_COMMITTED,
} from './events.ts';

const effect = 'semantic_erasure_locator';
const created = 'com.rezics.subject.created.v1';
// These notices describe a projection step. They can have real roles, including
// roles captured by deferred triggers. Only a post-commit empty seek can close one.
function progressEvents() {
  return memoizedValue(
    progressEvents,
    () =>
      new Set<string>([
        CANONICAL_GENERATION_DELIVERED,
        IDENTITY_EPOCH_PROGRESS,
        LINKS_PROJECTED,
        SUBJECT_PAGE_WORK_COMMITTED,
      ]),
  );
}

/** Only the deferred native role closure can install this immutable receipt.
 * An open workflow keeps custody even if the role set is already complete. */
async function deliveredOriginals(client: PoolClient, births: Map<EffectSlot['envelope'], string>) {
  if (!births.size) return new Set<string>();
  const { rows } = await client.query<{ workflow_id: string }>({
    name: 'semantic_locator_delivered_originals_v2',
    text: `WITH requested AS (
       SELECT * FROM unnest($1::integer[],$2::integer[],$3::bigint[],$4::uuid[],$5::text[])
         AS r(partition_no,epoch,position,event_id,job)
     )
     UPDATE core.history_event_consumer h SET state='completed',coordinate_only=true
       FROM requested r
       JOIN core.outbox o ON (o.partition_no,o.epoch,o.position,o.event_seq,o.id)=
                             (r.partition_no,r.epoch,r.position,0,r.event_id)
       JOIN semantic.erasure_delivery d ON (d.partition_no,d.source_position,d.original_epoch)=
                                            (r.partition_no,r.position,r.epoch)
       JOIN semantic.erasure_source_commit c ON (c.partition_no,c.transaction_id,c.position,c.epoch)=
          (d.partition_no,d.original_transaction_id,d.source_position,d.original_epoch)
      WHERE (h.partition_no,h.position,h.event_seq,h.consumer,h.workflow_id)=
            (r.partition_no,r.position,0,$6,r.job)
        AND o.type=$7 AND o.payload_state='present' AND d.complete
        AND (h.state='open' OR (h.state='completed' AND h.coordinate_only))
        AND (SELECT true FROM access.erasure_locator_work w WHERE w.workflow_id=r.job LIMIT 1) IS NULL
      RETURNING h.workflow_id`,
    values: [
      [...births.keys()].map((e) => e.partition),
      [...births.keys()].map((e) => e.epoch),
      [...births.keys()].map((e) => String(e.position)),
      [...births.keys()].map((e) => e.events[0]!.id),
      [...births.values()],
      effect,
      created,
    ],
  });
  return new Set(rows.map((row) => row.workflow_id));
}

/** A locator page belongs to (partition, position). Birth companions address the
 * exact same page as slot zero, including every actor, late role and continuation.
 * Never group scheduled continuations, which name an earlier source position. */
export async function transferLocatorSources(client: PoolClient, slots: readonly EffectSlot[]) {
  const births = new Map(
    slots
      .filter(({ envelope, eventSeq }) => eventSeq === 0 && envelope.events[0]?.type === created)
      .map(({ envelope, workflowId }) => [envelope, workflowId]),
  );
  const terminal = await deliveredOriginals(client, births);
  const progress = progressEvents();
  const anchors = new Set<string>();
  const claims = [];
  for (const { envelope, eventSeq, workflowId } of slots) {
    const event = envelope.events[eventSeq]!;
    const checkEmpty = eventSeq === 0 && envelope.events.length === 1 && progress.has(event.type);
    const primary = births.get(envelope);
    let anchor: string | null = null;
    if (primary && (event.type === LINKS_CHANGED || event.type === SUBJECT_PAGE_DEPENDENCIES_CHANGED)) {
      anchor = primary;
      if (!terminal.has(primary)) anchors.add(primary);
    } else if (
      !checkEmpty &&
      (event.type !== SUBJECT_PAGE_WORK_COMMITTED ||
        eventSeq !== 0 ||
        envelope.events[1]?.type !== SEMANTIC_LOCATOR_ADVANCED ||
        envelope.events.length !== 2)
    )
      continue;
    claims.push({
      partition_no: envelope.partition,
      epoch: envelope.epoch,
      position: String(envelope.position),
      slot: eventSeq,
      job: workflowId,
      anchor,
      event_id: event.id,
      event_type: event.type,
      check_empty: checkEmpty,
    });
  }
  if (!claims.length) return [...terminal];
  // A failed enqueue leaves the primary barrier open and the relay checkpoint
  // unchanged. Only the primary workflow or a named platform resolution closes it.
  if (anchors.size)
    await openLocatorWork(
      client,
      [...anchors].map((workflow_id) => ({ workflow_id, effect })),
    );
  // Keep each absence or witness probe tied to one admitted coordinate. Under
  // these OR arms, EXISTS can pre-hash an entire owner's history even for one
  // slot. Leave mutable receipt state on the UPDATE target for concurrent replay.
  const { rows } = await client.query<{ workflow_id: string }>({
    name: 'semantic_locator_source_handoff_v4',
    text: `WITH input AS MATERIALIZED (
       SELECT * FROM unnest($1::integer[],$2::integer[],$3::bigint[],$4::integer[],$5::text[],
                            $6::text[],$7::uuid[],$8::text[],$9::boolean[])
         AS i(partition_no,epoch,position,slot,job,anchor,event_id,event_type,check_empty)
     )
     UPDATE core.history_event_consumer h
        SET state=CASE WHEN i.anchor IS NULL THEN 'completed' ELSE 'transferred' END,
            coordinate_only=(i.anchor IS NULL)
       FROM input i
       CROSS JOIN LATERAL (
         SELECT o.event_count,o.subject FROM core.outbox o
          WHERE (o.partition_no,o.epoch,o.position,o.event_seq,o.id)
                =(i.partition_no,i.epoch,i.position,i.slot,i.event_id)
            AND o.payload_state='present' AND o.type=i.event_type
          LIMIT 1
       ) source
      WHERE (h.partition_no,h.position,h.event_seq,h.consumer,h.workflow_id)
            =(i.partition_no,i.position,i.slot,$10,i.job)
        AND h.workflow_id=ANY($5::text[])
        AND (SELECT true FROM access.erasure_locator_work old WHERE old.workflow_id=i.job LIMIT 1) IS NULL
        AND ((i.check_empty AND (h.state='open' OR (h.state='completed' AND h.coordinate_only))
              AND i.slot=0 AND source.event_count=1 AND source.subject IS NULL
              AND (SELECT true FROM core.partition p
                    WHERE p.partition_no=i.partition_no AND p.epoch=i.epoch AND p.position>=i.position LIMIT 1) IS TRUE
              AND (SELECT true FROM semantic.erasure_delivery d
                    WHERE d.partition_no=i.partition_no AND d.source_position=i.position LIMIT 1) IS NULL
              AND (SELECT true FROM semantic.erasure_locator l
                    WHERE l.partition_no=i.partition_no AND l.delivery_position=i.position LIMIT 1) IS NULL)
          OR (NOT i.check_empty AND i.anchor IS NULL AND (h.state='open' OR (h.state='completed' AND h.coordinate_only))
              AND (SELECT true FROM semantic.erasure_delivery d
                    WHERE d.partition_no=i.partition_no AND d.source_position=i.position AND d.complete LIMIT 1) IS TRUE
              AND (SELECT true FROM core.outbox receipt
                    WHERE (receipt.partition_no,receipt.epoch,receipt.position,receipt.event_seq)
                          =(i.partition_no,i.epoch,i.position,1)
                      AND receipt.type=$11 AND receipt.payload_state='present'
                      AND receipt.data->>'position'=lpad(i.position::text,19,'0') LIMIT 1) IS TRUE)
          OR (i.anchor IS NOT NULL AND h.state IN ('open','transferred')
              AND (SELECT true FROM core.history_event_consumer parent
                     JOIN core.outbox birth USING (partition_no,position,event_seq)
                     LEFT JOIN access.erasure_locator_work w ON w.workflow_id=parent.workflow_id AND w.effect=parent.consumer
                    WHERE (parent.partition_no,parent.position,parent.event_seq,parent.consumer,parent.workflow_id)
                          =(i.partition_no,i.position,0,$10,i.anchor)
                      AND ((parent.state IN ('open','completed') AND w.workflow_id IS NOT NULL)
                        OR (parent.state='completed' AND parent.coordinate_only AND parent.workflow_id=ANY($13::text[])))
                      AND birth.epoch=i.epoch
                      AND birth.type=$12 AND birth.payload_state='present' LIMIT 1) IS TRUE))
      RETURNING h.workflow_id`,
    values: [
      claims.map((c) => c.partition_no),
      claims.map((c) => c.epoch),
      claims.map((c) => c.position),
      claims.map((c) => c.slot),
      claims.map((c) => c.job),
      claims.map((c) => c.anchor),
      claims.map((c) => c.event_id),
      claims.map((c) => c.event_type),
      claims.map((c) => c.check_empty),
      effect,
      SEMANTIC_LOCATOR_ADVANCED,
      created,
      [...terminal],
    ],
  });
  return [...terminal, ...rows.map(({ workflow_id }) => workflow_id)];
}
