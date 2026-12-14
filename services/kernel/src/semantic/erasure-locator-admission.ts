import type { PoolClient } from 'pg';
import { openLocatorWork } from '../access/erasure.ts';
import type { LocatorSlot } from '../events/effects.ts';
import { SEMANTIC_LOCATOR_ADVANCED } from './erasure-locator-receipt.ts';
import {
  CANONICAL_GENERATION_DELIVERED,
  LINKS_CHANGED,
  LINKS_PROJECTED,
  SUBJECT_PAGE_DEPENDENCIES_CHANGED,
  SUBJECT_PAGE_WORK_COMMITTED,
} from './events.ts';

const effect = 'semantic_erasure_locator';
const created = 'com.rezics.subject.created.v1';
// These notices describe a projection step. They can have real roles, including
// roles captured by deferred triggers. Only a post-commit empty seek can close one.
const progress = new Set<string>([CANONICAL_GENERATION_DELIVERED, LINKS_PROJECTED, SUBJECT_PAGE_WORK_COMMITTED]);

/** A locator page belongs to (partition, position). Birth companions address the
 * exact same page as slot zero, including every actor, late role and continuation.
 * Never group scheduled continuations, which name an earlier source position. */
export async function transferLocatorSources(client: PoolClient, slots: readonly LocatorSlot[]) {
  const births = new Map(
    slots
      .filter(({ envelope, eventSeq }) => eventSeq === 0 && envelope.events[0]?.type === created)
      .map(({ envelope, workflowId }) => [envelope, workflowId]),
  );
  const anchors = new Set<string>();
  const claims = [];
  for (const { envelope, eventSeq, workflowId } of slots) {
    const event = envelope.events[eventSeq]!;
    const checkEmpty = eventSeq === 0 && envelope.events.length === 1 && progress.has(event.type);
    const primary = births.get(envelope);
    let anchor: string | null = null;
    if (primary && (event.type === LINKS_CHANGED || event.type === SUBJECT_PAGE_DEPENDENCIES_CHANGED)) {
      anchor = primary;
      anchors.add(primary);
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
  if (!claims.length) return [];
  // A failed enqueue leaves the primary barrier open and the relay checkpoint
  // unchanged. Only the primary workflow or a named platform resolution closes it.
  if (anchors.size)
    await openLocatorWork(
      client,
      [...anchors].map((workflow_id) => ({ workflow_id, effect })),
    );
  const { rows } = await client.query<{ workflow_id: string }>({
    name: 'semantic_locator_source_handoff_v2',
    text: `WITH input AS MATERIALIZED (
       SELECT * FROM jsonb_to_recordset($1::jsonb)
       AS i(partition_no integer,epoch integer,position bigint,slot integer,job text,anchor text,event_id uuid,
            event_type text,check_empty boolean)
     )
     UPDATE core.history_event_consumer h
        SET state=CASE WHEN i.anchor IS NULL THEN 'completed' ELSE 'transferred' END,
            coordinate_only=(i.anchor IS NULL)
       FROM input i
       JOIN core.outbox source ON (source.partition_no,source.epoch,source.position,source.event_seq,source.id)
                                 =(i.partition_no,i.epoch,i.position,i.slot,i.event_id)
      WHERE (h.partition_no,h.position,h.event_seq,h.consumer,h.workflow_id)
            =(i.partition_no,i.position,i.slot,$2,i.job)
        AND source.payload_state='present' AND source.type=i.event_type
        AND NOT EXISTS (SELECT FROM access.erasure_locator_work old WHERE old.workflow_id=i.job)
        AND ((i.check_empty AND (h.state='open' OR (h.state='completed' AND h.coordinate_only))
              AND i.slot=0 AND source.event_count=1 AND source.subject IS NULL
              AND EXISTS (SELECT FROM core.partition p
                           WHERE p.partition_no=i.partition_no AND p.epoch=i.epoch AND p.position>=i.position)
              AND NOT EXISTS (SELECT FROM semantic.erasure_delivery d
                               WHERE d.partition_no=i.partition_no AND d.source_position=i.position)
              AND NOT EXISTS (SELECT FROM semantic.erasure_locator l
                               WHERE l.partition_no=i.partition_no AND l.delivery_position=i.position))
          OR (NOT i.check_empty AND i.anchor IS NULL AND (h.state='open' OR (h.state='completed' AND h.coordinate_only))
              AND EXISTS (SELECT FROM semantic.erasure_delivery d
                           WHERE d.partition_no=i.partition_no AND d.source_position=i.position AND d.complete)
              AND EXISTS (SELECT FROM core.outbox receipt
                           WHERE (receipt.partition_no,receipt.epoch,receipt.position,receipt.event_seq)
                                 =(i.partition_no,i.epoch,i.position,1)
                             AND receipt.type=$3 AND receipt.payload_state='present'
                             AND receipt.data->>'position'=lpad(i.position::text,19,'0')))
          OR (i.anchor IS NOT NULL AND h.state IN ('open','transferred')
              AND EXISTS (SELECT FROM core.history_event_consumer parent
                            JOIN access.erasure_locator_work w ON w.workflow_id=parent.workflow_id AND w.effect=parent.consumer
                            JOIN core.outbox birth USING (partition_no,position,event_seq)
                           WHERE (parent.partition_no,parent.position,parent.event_seq,parent.consumer,parent.workflow_id)
                                 =(i.partition_no,i.position,0,$2,i.anchor)
                             AND parent.state IN ('open','completed') AND birth.epoch=i.epoch
                             AND birth.type=$4 AND birth.payload_state='present')))
      RETURNING h.workflow_id`,
    values: [JSON.stringify(claims), effect, SEMANTIC_LOCATOR_ADVANCED, created],
  });
  return rows.map(({ workflow_id }) => workflow_id);
}
