// Each read is an indexed point in the explicitly selected owner home.
export const pendingLibraryMappingSQL = Object.freeze({
  membership: `WITH i AS MATERIALIZED (
    SELECT $1::integer home,$2::uuid terminal,$3::uuid generation,$4::bigint version,$5::integer owner_epoch,
           $6::uuid job,$7::bigint epoch,$8::text scope_digest,$9::uuid original
  )
  SELECT membership.original IS NOT NULL AS present
  FROM i
  JOIN core.partition p ON p.partition_no=i.home AND p.epoch=i.owner_epoch
    AND p.write_state='active' AND p.moved_to IS NULL
  JOIN semantic.identity_epoch_group g ON (g.partition_no,g.terminal,g.owner_epoch,g.pending_job,g.pending_epoch)
    =(i.home,i.terminal,i.owner_epoch,i.job,i.epoch)
  JOIN semantic.identity_epoch_prearm_bridge b
    ON (b.partition_no,b.generation,b.terminal,b.basis_version,b.owner_epoch,b.job_id,b.job_epoch,b.scope_digest)
    =(i.home,i.generation,i.terminal,i.version,i.owner_epoch,i.job,i.epoch,i.scope_digest)
  JOIN semantic.identity_epoch_admission_attempt a
    ON (a.partition_no,a.job_id,a.job_epoch,a.scope_digest)=(i.home,i.job,i.epoch,i.scope_digest) AND a.state='acquired'
  LEFT JOIN semantic.identity_epoch_original membership
    ON (membership.partition_no,membership.generation,membership.original)=(i.home,i.generation,i.original)
   AND membership.present AND membership.terminal=i.terminal
  WHERE (g.generation,g.version)=(i.generation,i.version)
     OR (g.generation<>i.generation AND g.version-i.version=1 AND EXISTS (
      SELECT 1 FROM semantic.identity_epoch_mapping_generation retained
      WHERE (retained.partition_no,retained.generation,retained.job_id,retained.terminal)
        =(i.home,i.generation,i.job,i.terminal)
    ))`,
  affected: `WITH i AS MATERIALIZED (
    SELECT $1::integer route,$2::uuid original,$3::uuid job,$4::bigint epoch,$5::text scope_digest
  )
  SELECT m.terminal::text,m.control_partition AS "controlHome",m.owner_epoch AS "ownerEpoch",
         m.source_revision::text AS "sourceRevision",n.transaction_id::text AS "transactionId",
         n.position::text,e.unit
  FROM i
  JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=(i.route,i.original)
    AND m.origin='published' AND m.epoch=i.epoch AND m.control_group=m.terminal
  JOIN core.partition p ON p.partition_no=i.route/16 AND p.epoch=m.owner_epoch
    AND p.write_state='active' AND p.moved_to IS NULL
  JOIN semantic.identity_epoch_mapping_fence f
    ON (f.route,f.destination,f.job_id,f.job_epoch,f.transaction_id)
     =(i.route,i.original,i.job,i.epoch,m.recorded_transaction_id) AND f.xmin=m.xmin
  JOIN semantic.identity_epoch_native_commit n
    ON (n.partition_no,n.transaction_id)=(p.partition_no,m.recorded_transaction_id)
    AND n.xmin=m.xmin AND n.purpose='mapping' AND n.epoch=p.epoch AND n.position<=p.position
  JOIN LATERAL (
    SELECT effect.unit FROM semantic.identity_epoch_mapping_effect effect
    WHERE (effect.partition_no,effect.transaction_id)=(n.partition_no,n.transaction_id)
      AND (effect.job_id,effect.job_epoch,effect.scope_digest)=(i.job,i.epoch,i.scope_digest)
      AND effect.xmin=n.xmin AND effect.source_image_version=1
    ORDER BY effect.unit LIMIT 2
  ) e ON true
  LEFT JOIN semantic.identity_epoch_dirty d ON (d.route,d.original)=(m.route,m.original)
  WHERE coalesce(d.revision,0)=m.source_revision AND coalesce(d.captured_revision,0)=m.source_revision`,
  unaffected: `WITH i AS (SELECT $1::integer route,$2::uuid original)
    SELECT s.subject_id,s.original,s.terminal,s.control_partition,s.control_group,s.epoch,s.owner_epoch,
      s.dirty_revision,s.captured_revision,s.closure_state,s.closure_immediate,s.current_target,s.source_revision,
      s.closure_enrollment,s.closure_generation,s.closure_incarnation,s.closure_install_transaction,
      s.closure_registration_transaction,s.closure_export_transaction,s.recorded_transaction_id,
      m.xmin::text AS xid
    FROM i
    JOIN core.partition p ON p.partition_no=i.route/16 AND p.write_state='active' AND p.moved_to IS NULL
    CROSS JOIN LATERAL semantic.identity_epoch_mapping_sources(ARRAY[i.original],ARRAY[i.route]) x
    CROSS JOIN LATERAL (SELECT x.subject_id,(x.mapping).*,x.dirty_revision,x.captured_revision,x.current_target) s
    JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=(i.route,i.original)
    WHERE s.owner_epoch=p.epoch AND s.control_group=s.terminal`,
  unaffectedControl: `WITH i AS (SELECT $1::integer home,$2::uuid terminal,$3::uuid original)
    SELECT g.*,p.epoch AS native_owner_epoch
    FROM i
    JOIN core.partition p ON p.partition_no=i.home AND p.write_state='active' AND p.moved_to IS NULL
    CROSS JOIN LATERAL semantic.identity_epoch_group_points(ARRAY[i.home],ARRAY[i.terminal],ARRAY[i.original]) g
    WHERE g.owner_epoch=p.epoch AND g.pending_job IS NULL AND g.pending_epoch IS NULL`,
});
