import type { Static } from 'typebox';
import type { PoolClient } from 'pg';
import { readCommittedProjectionEnvelope } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import type { SessionComponent } from '../tokens/session.ts';
import type { GlobalRelationPreview } from './current-relations.ts';
import { LINKS_CHANGED, SUBJECT_PAGE_DEPENDENCIES_CHANGED, type SEMANTIC_EVENTS } from './events.ts';

/** The current holder's one local birth can supply its original outgoing keyword preview. */
export async function readBookDetailBirthKeyword(
  client: PoolClient,
  subject: string,
  anchor: SessionComponent,
): Promise<GlobalRelationPreview | undefined> {
  const route = routeOf(subject);
  if (route === null || partitionOf(route) !== anchor.partition) return;
  const { rows } = await client.query({
    name: 'semantic_book_detail_birth_basis_v1',
    text: `SELECT 1
      FROM core.partition p
      JOIN semantic.subject s ON (s.route,s.subject_id)=($2,$3)
      JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(s.route,s.subject_id,1)
        AND r.kind='create' AND r.recorded_transaction_id=s.recorded_transaction_id
      JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(p.partition_no,r.recorded_transaction_id)
        AND (b.epoch,b.position)=(p.epoch,p.position) AND b.principal_kind='account'
      JOIN access.resource_initialization a ON (a.route,a.resource_id)=(s.route,s.subject_id)
        AND a.resource_type='semantic.subject' AND a.creator_id=b.actor_account_id
      WHERE p.partition_no=$1 AND (p.epoch,p.position)=($4,$5) AND p.write_state='active' AND p.moved_to IS NULL
        AND s.type='schema:Book' AND s.visibility='visible' AND s.security_revision=0
        AND NOT EXISTS (SELECT FROM semantic.merge_member m WHERE (m.route,m.subject_id)=(s.route,s.subject_id))
        AND (EXISTS (
          SELECT FROM core.consumer_checkpoint c WHERE c.partition_no=p.partition_no AND c.consumer='semantic_links'
            AND c.epoch=p.epoch AND c.position=p.position-1
        ) OR (p.epoch=1 AND p.position=1 AND NOT EXISTS (
          SELECT FROM core.consumer_checkpoint c WHERE c.partition_no=p.partition_no AND c.consumer='semantic_links'
        )))`,
    values: [anchor.partition, route, subject, anchor.epoch, String(anchor.position)],
  });
  if (rows.length !== 1) return;
  const envelope = await readCommittedProjectionEnvelope(client, anchor, 3);
  if (!envelope || envelope.events.length !== 3 || envelope.events.some((event) => event.subject !== subject)) return;
  const [birth, changed, dependencies] = envelope.events;
  if (
    birth?.type !== 'com.rezics.subject.created.v1' ||
    (birth.data as { id: string }).id !== subject ||
    changed?.type !== LINKS_CHANGED ||
    dependencies?.type !== SUBJECT_PAGE_DEPENDENCIES_CHANGED
  )
    return;
  const change = changed.data as Static<(typeof SEMANTIC_EVENTS)[typeof LINKS_CHANGED]>;
  if (
    change.subject !== subject ||
    change.revision !== 1 ||
    change.security_revision !== 0 ||
    change.changes.length !== 1
  )
    return;
  const [link] = change.changes;
  if (
    !link ||
    link.property !== 'schema:keywords' ||
    link.context_id !== undefined ||
    link.suppressed ||
    !link.present ||
    link.project_outbound !== true ||
    link.relation !== true ||
    link.value !== 'value' ||
    link.external !== null ||
    link.filter_value !== '00000000-0000-0000-0000-000000000000' ||
    !link.slot_id ||
    routeOf(link.slot_id) !== route ||
    routeOf(link.statement) !== route ||
    !link.target ||
    link.target === subject ||
    routeOf(link.target) === null
  )
    return;
  const { deltas } = dependencies.data as Static<(typeof SEMANTIC_EVENTS)[typeof SUBJECT_PAGE_DEPENDENCIES_CHANGED]>;
  if (deltas.length !== 1) return;
  const [delta] = deltas;
  if (
    !delta?.present ||
    delta.subject.id !== subject ||
    delta.subject.route !== route ||
    delta.component.kind !== 'relation' ||
    delta.component.key !== link.statement ||
    delta.owner.kind !== 'subject' ||
    delta.owner.key !== link.target ||
    delta.owner.route !== routeOf(link.target)
  )
    return;
  // A singleton cannot change order as the target's label changes.
  return {
    property: link.property,
    slot: link.slot_id,
    statement: link.statement,
    target: link.target,
    external: null,
    value: 'value',
    order_key: '',
  };
}
