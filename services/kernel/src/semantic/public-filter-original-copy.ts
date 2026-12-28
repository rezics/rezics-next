import { memoizedValue } from '../memoized.ts';
import { publicStoreLineageSql } from './book-detail-proof.ts';

// Return this value in the INSERT and recompute it on the same bootstrap in
// FINAL. A later snapshot on the same database cannot authorize an older PIT.
export function originalOpeningSql() {
  return memoizedValue(
    originalOpeningSql,
    () => `CASE WHEN octet_length(native_snapshot::text)<=8192
  THEN (${publicStoreLineageSql}) || '/' || native_snapshot::text END`,
  );
}

// The home serializes each selection with its command. A full refresh-visible
// copy through the latest command covers every earlier reduction on this direct
// original, including properties outside the requested filter. An unrelated
// birth at the same position cannot supply the matching log. Both readers must
// prove a raw key and supply their own pre-engine snapshot in this store.
export const positionedOriginalCopy = `SELECT FROM semantic.public_filter_privacy_log l
  JOIN editorial.write_basis c ON (c.partition_no,c.epoch,c.transaction_id)=(l.partition_no,l.owner_epoch,l.transaction_id)
  JOIN core.partition n ON n.partition_no=l.partition_no AND n.epoch=l.owner_epoch
    AND n.write_state='active' AND n.moved_to IS NULL AND pg_visible_in_snapshot(n.relay_head_xid,i.opened)
  JOIN semantic.subject t ON (t.route,t.subject_id)=(s.route,k.id)
    AND t.visibility='visible' AND t.current_release=i.digest AND NOT t.projection_pending
    AND NOT EXISTS (SELECT FROM semantic.redirect WHERE (route,subject_id)=(t.route,t.subject_id))
  JOIN search.identity_writer_gate g ON (g.partition_no,g.physical_target)=(k.home,i.target)
    AND g.incarnation=i.incarnation AND g.owner_epoch=n.epoch AND g.closed_token IS NULL AND g.publication_fence IS NULL
  JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(k.home,i.target,k.id)
    AND w.incarnation=i.incarnation AND w.owner_epoch=n.epoch AND w.writer_token IS NULL AND w.closed_job IS NULL
    AND w.dispatch_state='settled' AND NOT w.visible_as_observation AND w.catalogue_delete_token IS NULL
    AND w.visible_transaction_id=w.settled_transaction_id AND w.visible_position=w.settled_position
    AND w.writer_position<w.settled_position AND w.source_position>=c.position
    AND w.settled_position>w.source_position AND w.settled_position<=n.position
  WHERE h.position>=s.position
    AND (l.partition_no,l.owner_epoch,l.position)=(k.home,s.owner_epoch,s.position)
    AND l.cause='selection' AND jsonb_array_length(l.affected)=1
    AND l.affected->0 @> jsonb_build_object('kind','selection','route',s.route,'subject',k.id)
    AND l.impacts=jsonb_build_array(jsonb_build_object('kind','keys','route',s.route,'subject',k.id,
      'keys',jsonb_build_array(jsonb_build_object('kind','property','property',l.impacts#>>'{0,keys,0,property}'))))
    AND l.impacts#>>'{0,keys,0,property}' IS NOT NULL`;
