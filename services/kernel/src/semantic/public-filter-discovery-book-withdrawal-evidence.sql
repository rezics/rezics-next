-- The ordinary physical writer classified the local withdrawal and settled the
-- copy. Recheck its covered positions and current identity against the named cut.
WITH named AS MATERIALIZED (
  /* discovery-withdrawal-parent */
  SELECT v.prefix,v.generation,v.registration,v.bootstrap,d.coverage_keys
  FROM search.discovery_book_view v
  JOIN search.discovery_generation g
    ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
       (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(v.partition_no,v.registration)
  JOIN search.public_filter_target t
    ON (t.partition_no,t.physical_target,t.incarnation)=(r.partition_no,r.physical_target,v.index_uuid)
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(v.partition_no,v.definition)
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(v.partition_no,v.bootstrap)
  JOIN search.public_filter_coverage_preparation c
    ON (c.partition_no,c.registration,c.bootstrap)=(v.partition_no,v.registration,v.bootstrap)
  JOIN LATERAL (
    SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
  ) release ON (release.head,release.digest)=(v.release_head,v.release_digest)
  WHERE (v.partition_no,v.prefix,v.generation,v.bootstrap)=(0,$1,$2,$3)
    AND g.state IN ('ready','active','retiring') AND r.state='active'
    AND r.physical_target=v.prefix||'discovery-g'||v.generation::text
    AND d.release_digest=v.release_digest AND semantic.discovery_book_view_capture(d.capture)
    AND b.read_definition=v.definition AND b.state='adopted' AND b.snapshot_kind='pit'
    AND b.coverage_publication IS NULL AND b.publication_job IS NULL AND b.coverage_sealed
    AND b.coverage_after=4096 AND b.account_after=4096
    AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096
    AND (c.definition,c.consumer,c.generation,c.root)=(v.definition,r.consumer,b.coverage_generation,b.coverage_root)
  /* end-discovery-withdrawal-parent */
), dirty AS MATERIALIZED (
  SELECT h.* FROM named n
  CROSS JOIN LATERAL semantic.public_filter_effective_homes(n.registration,n.bootstrap,NULL,9) h
), homes AS MATERIALIZED (
  SELECT h.source_home,h.source_epoch,base.source_position,h.relevant_position
  FROM dirty h
  JOIN named n ON (h.baseline_bootstrap,h.acknowledged_baseline)=(n.bootstrap,n.bootstrap)
  JOIN search.public_filter_coverage_baseline base
    ON (base.partition_no,base.registration,base.bootstrap,base.source_home)=(0,n.registration,n.bootstrap,h.source_home)
  JOIN core.partition owner ON owner.partition_no=h.source_home AND owner.write_state='active'
    AND owner.epoch=h.source_epoch AND base.source_epoch=owner.epoch
  JOIN semantic.public_filter_privacy_head privacy ON privacy.partition_no=h.source_home
    AND privacy.owner_epoch=owner.epoch AND NOT privacy.population_fenced AND privacy.position=h.relevant_position
  WHERE h.acknowledged_position=base.source_position AND h.relevant_position>base.source_position
    AND h.native_enqueue_revision=h.acknowledged_native_enqueue
    AND h.native_revision IS NOT DISTINCT FROM h.acknowledged_native_revision
    AND h.native_claim_revision IS NOT DISTINCT FROM h.acknowledged_native_claim_revision
), budget AS MATERIALIZED (
  SELECT sum(relevant_position-source_position) AS steps FROM homes
  HAVING count(*)=(SELECT count(*) FROM dirty)
    AND sum(relevant_position-source_position) BETWEEN 1 AND 8
), settled AS MATERIALIZED (
  SELECT h.source_home,h.source_epoch,expected.position,s.route,s.subject_id,s.visibility,s.security_revision,
    copy.book_withdrawal_command AS command_position
  FROM budget CROSS JOIN homes h CROSS JOIN named n
  CROSS JOIN LATERAL generate_series(
    h.source_position+1,least(h.relevant_position,h.source_position+8)
  ) expected(position)
  JOIN LATERAL (
    SELECT copy.route,copy.source_id,copy.book_withdrawal_revision,copy.book_withdrawal_command
    FROM search.discovery_copy copy
    WHERE (copy.prefix,copy.generation,copy.route/16,copy.book_withdrawal_epoch,copy.book_withdrawal_position)=
          (n.prefix,n.generation,h.source_home,h.source_epoch,expected.position)
      AND copy.book_withdrawal_position IS NOT NULL AND copy.kind='schema:Book' AND copy.deleted AND copy.settled
    OFFSET 0
  ) copy ON true
  JOIN semantic.subject s ON (s.route,s.subject_id)=(copy.route,copy.source_id)
    AND s.type='schema:Book' AND s.visibility IN ('hidden','taken_down')
    AND s.security_revision=copy.book_withdrawal_revision
), decision AS (
  SELECT CASE
    WHEN (SELECT steps FROM budget) IS NULL THEN 'unclassified'
    WHEN EXISTS (
        SELECT FROM named n JOIN semantic.public_filter_privacy_pending p ON p.live AND p.input_key=ANY(n.coverage_keys)
      )
      OR semantic.public_filter_population_is_fenced() THEN 'awaiting'
    WHEN (SELECT steps FROM budget) IS DISTINCT FROM (SELECT count(*) FROM settled) THEN 'unclassified'
    ELSE 'settled'
  END AS status
)
SELECT status,CASE WHEN status='settled' THEN (
  SELECT jsonb_agg(jsonb_build_object(
    'home',source_home,'epoch',source_epoch,'position',position::text,
    'route',route,'id',subject_id,'visibility',visibility,'revision',security_revision::text,
    'command',command_position::text
  ) ORDER BY source_home,position) FROM settled
) ELSE '[]'::jsonb END AS withdrawals
FROM decision;
