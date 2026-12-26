-- Some initial Book inventories precede the editorial log. An empty projection
-- alone proves nothing. Seek each authorized original and require a fully
-- current links consumer plus absence in both source and projection.
SELECT k.id::text AS id
FROM unnest(:routes::integer[], :ids::uuid[]) AS k(route,id)
CROSS JOIN LATERAL (
  SELECT 1
  FROM semantic.subject s
  JOIN core.partition p ON p.partition_no=k.route/16 AND p.write_state='active' AND p.moved_to IS NULL
  JOIN LATERAL (
    SELECT epoch,position FROM core.consumer_checkpoint
    WHERE partition_no=k.route/16 AND consumer='semantic_links' LIMIT 1
  ) c ON c.epoch=p.epoch AND c.position=p.position
  JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(k.route,k.id,1)
  JOIN semantic.search_selection_state q ON (q.route,q.subject_id)=(k.route,k.id) AND q.ready
  WHERE (s.route,s.subject_id)=(k.route,k.id)
    AND s.type='schema:Book' AND s.visibility='visible' AND s.security_revision=0 AND NOT s.projection_pending
    AND s.first_book_listing_transaction_id=s.recorded_transaction_id
    AND r.kind='create' AND r.release=s.current_release AND r.recorded_transaction_id=s.recorded_transaction_id
    AND NOT r.source_unavailable AND (r.source IS NULL OR r.source='null'::jsonb)
    AND (SELECT 1 FROM editorial.write_basis b
         WHERE (b.partition_no,b.transaction_id)=(k.route/16,r.recorded_transaction_id) LIMIT 1) IS NULL
    AND NOT EXISTS (SELECT FROM semantic.revision v WHERE (v.route,v.subject_id)=(k.route,k.id) AND v.revision>1)
    AND NOT EXISTS (SELECT FROM semantic.redirect d WHERE (d.route,d.subject_id)=(k.route,k.id))
    AND NOT EXISTS (SELECT FROM semantic.fact f WHERE (f.route,f.subject_id)=(k.route,k.id) AND f.kind='statement')
    AND NOT EXISTS (SELECT FROM semantic.candidate a WHERE (a.route,a.subject_id)=(k.route,k.id))
    AND NOT EXISTS (SELECT FROM semantic.search_selection_slot t WHERE (t.route,t.subject_id)=(k.route,k.id))
    AND NOT EXISTS (SELECT FROM semantic.search_selected x WHERE (x.route,x.subject_id)=(k.route,k.id))
    AND NOT EXISTS (SELECT FROM semantic.outbound_link l WHERE (l.route,l.subject_id)=(k.route,k.id))
  LIMIT 1
) pristine;
