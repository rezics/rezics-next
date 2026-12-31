-- The control receipt binds the exact mapping unit. An effect on a different
-- physical home cannot authorize this command without an imported cut.
WITH input AS (
  SELECT :partition_no::integer AS home,:record_key::text::bigint AS k,
         :store::text AS store,:origin::uuid AS origin
), frame AS MATERIALIZED (
  SELECT h.partition_no,h.job_id,h.transaction_id AS issuer,h.xmin AS issued,NULL::integer AS unit
  FROM input i JOIN semantic.identity_epoch_mapping_head h ON (h.partition_no,h.erasure_key)=(i.home,i.k)
  WHERE i.store='identity_epoch_mapping_head'
  UNION ALL
  SELECT j.partition_no,j.job_id,h.transaction_id,h.xmin,NULL::integer
  FROM input i JOIN semantic.identity_epoch_job j ON (j.partition_no,j.erasure_key)=(i.home,i.k)
  JOIN semantic.identity_epoch_mapping_head h USING(partition_no,job_id)
  WHERE i.store='identity_epoch_job' AND j.receipt->>'kind' IN ('subject.merge','erased')
    AND NOT (j.intent ? 'verificationReceipt')
  UNION ALL
  SELECT p.partition_no,p.job_id,i.origin,p.xmin,p.unit
  FROM input i JOIN semantic.identity_epoch_mapping_plan p ON (p.partition_no,p.erasure_key)=(i.home,i.k)
  WHERE i.store='identity_epoch_mapping_plan' AND p.home=i.home AND p.follow_classified
  UNION ALL
  SELECT e.partition_no,e.job_id,e.transaction_id,e.xmin,e.unit
  FROM input i JOIN semantic.identity_epoch_mapping_effect e ON (e.partition_no,e.erasure_key)=(i.home,i.k)
  WHERE i.store='identity_epoch_mapping_effect'
  UNION ALL
  SELECT u.partition_no,u.job_id,u.transaction_id,u.xmin,u.unit
  FROM input i JOIN semantic.identity_epoch_mapping_undo u ON (u.partition_no,u.erasure_key)=(i.home,i.k)
  WHERE i.store='identity_epoch_mapping_undo'
  UNION ALL
  SELECT f.route/16,f.job_id,f.transaction_id,f.xmin,e.unit
  FROM input i JOIN semantic.identity_epoch_mapping_fence f
    ON (f.route/16,f.erasure_key)=(i.home,i.k)
  JOIN semantic.identity_epoch_mapping_effect e
    ON (e.partition_no,e.job_id,e.transaction_id,e.job_epoch)=(i.home,f.job_id,f.transaction_id,f.job_epoch)
    AND e.xmin=f.xmin
  WHERE i.store='identity_epoch_mapping_fence'
  UNION ALL
  SELECT p.partition_no,p.job_id,p.transaction_id,p.xmin,NULL::integer
  FROM input i JOIN semantic.identity_epoch_mapping_point_custody p ON (p.partition_no,p.erasure_key)=(i.home,i.k)
  JOIN semantic.identity_epoch_native_commit n
    ON (n.partition_no,n.transaction_id,n.epoch,n.position)=
       (p.control_partition,p.registration_transaction_id,p.registration_epoch,p.registration_position)
    AND n.xmin::text=p.registration_xid
  WHERE i.store='identity_epoch_mapping_point_custody' AND p.control_partition=i.home
  UNION ALL
  SELECT w.partition_no,w.job_id,w.transaction_id,w.xmin,w.unit
  FROM input i JOIN semantic.identity_epoch_mapping_withdrawal w ON (w.partition_no,w.erasure_key)=(i.home,i.k)
  WHERE i.store='identity_epoch_mapping_withdrawal'
    AND NOT (w.row ?| ARRAY['roles','erasure_roles'])
    AND w.row->>'external' IS NULL AND w.row->>'order_key'='' AND w.row->>'source_order_key'=''
    AND w.row->>'value' IN ('value','novalue','somevalue')
    AND (w.row->>'role_count')::integer BETWEEN 0 AND 8
    AND (w.row->>'role_count')::integer=(SELECT count(*) FROM (
      SELECT FROM semantic.erasure_source_role r
      WHERE (r.partition_no,r.transaction_id)=(w.partition_no,w.transaction_id) LIMIT 9
    ) roles)
)
SELECT true AS closed
FROM frame f
JOIN core.partition p ON p.partition_no=f.partition_no AND p.write_state='active' AND p.moved_to IS NULL
JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(f.partition_no,f.issuer)
  AND n.xmin=f.issued AND n.purpose='mapping' AND n.epoch=p.epoch AND n.position<=p.position
JOIN semantic.identity_epoch_job j ON (j.partition_no,j.job_id)=(f.partition_no,f.job_id)
  AND j.state='published'
JOIN semantic.identity_epoch_mapping_head h ON (h.partition_no,h.job_id)=(f.partition_no,f.job_id)
  AND h.frontier#>>'{after,1}'='complete' AND h.follow_enrolled_through=h.unit
  AND (h.payload IS NULL OR h.payload='null'::jsonb) AND (h.change IS NULL OR h.change='null'::jsonb)
JOIN semantic.identity_epoch_ack a ON (a.partition_no,a.job_id,a.step)=(j.partition_no,j.job_id,'mapping')
  AND a.scope_digest=j.scope_digest AND a.version=1 AND a.native_transaction_id=h.transaction_id
JOIN semantic.identity_epoch_step s ON (s.partition_no,s.job_id,s.job_epoch,s.step,s.transaction_id)=
  (j.partition_no,j.job_id,j.epoch,'mapping',h.transaction_id)
  AND s.version=a.version AND s.state='complete' AND s.scope_digest=j.scope_digest AND s.frontier=h.frontier
  AND (s.partition_no,s.native_epoch,s.native_position)=(a.native_partition,a.native_epoch,a.native_position)
JOIN semantic.identity_epoch_native_commit final ON (final.partition_no,final.transaction_id)=(s.partition_no,s.transaction_id)
  AND (final.epoch,final.position)=(s.native_epoch,s.native_position) AND final.purpose='mapping'
  AND final.xmin=s.xmin AND final.xmin=h.xmin AND final.epoch=p.epoch AND final.position<=p.position
WHERE NOT EXISTS (
  SELECT FROM unnest(ARRAY['search-canonical-index','library-private-follow-counts']) AS required(step)
  WHERE NOT EXISTS (SELECT FROM semantic.identity_epoch_ack participant
    WHERE (participant.partition_no,participant.job_id,participant.step)=(j.partition_no,j.job_id,required.step)
      AND participant.version=1 AND participant.scope_digest=j.scope_digest
      AND participant.progress->>'state'='complete' FOR SHARE)
)
AND (f.unit IS NULL OR EXISTS (
  SELECT FROM semantic.identity_epoch_mapping_plan plan
  JOIN semantic.identity_epoch_mapping_effect e USING(partition_no,job_id,unit)
  JOIN semantic.identity_epoch_native_commit effect ON (effect.partition_no,effect.transaction_id)=(e.partition_no,e.transaction_id)
    AND effect.xmin=e.xmin AND effect.purpose='mapping' AND effect.epoch=p.epoch AND effect.position<=p.position
  JOIN semantic.identity_epoch_effect_receipt r ON (r.partition_no,r.job_id,r.step,r.effect_key)=
    (e.partition_no,e.job_id,'mapping',e.unit::text)
    AND (r.native_partition,r.native_transaction_id,r.native_epoch,r.native_position)=
        (effect.partition_no,effect.transaction_id,effect.epoch,effect.position)
  WHERE (plan.partition_no,plan.job_id,plan.unit)=(f.partition_no,f.job_id,f.unit)
    AND plan.home=e.partition_no AND plan.plan_digest=e.plan_digest
    AND e.job_epoch=j.epoch AND e.scope_digest=j.scope_digest
    AND NOT EXISTS (SELECT FROM semantic.identity_epoch_mapping_payload payload
      WHERE (payload.partition_no,payload.job_id,payload.unit)=(e.partition_no,e.job_id,e.unit))
  FOR SHARE OF plan,e,effect,r
))
LIMIT 1 FOR SHARE OF n,p,j,h,a,s,final;
