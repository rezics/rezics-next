WITH owner AS MATERIALIZED (
  SELECT p.partition_no AS home, p.epoch, p.position::text AS position, p.write_state,
    CASE WHEN h.owner_epoch=p.epoch AND NOT h.needs_work AND h.sealed_generation=h.generation
      AND n.epoch=p.epoch AND n.position<=p.position AND n.purpose='bootstrap' THEN h.sealed_generation END AS sealed
  FROM core.partition p
  LEFT JOIN semantic.identity_epoch_bootstrap_home h USING (partition_no)
  LEFT JOIN semantic.identity_epoch_native_commit n
    ON (n.partition_no,n.transaction_id,n.epoch,n.position)=
       (h.partition_no,h.sealed_transaction_id,h.sealed_epoch,h.sealed_position)
  WHERE p.partition_no = :partition_no::integer
)
SELECT owner.epoch, owner.position, owner.write_state,
  raw.route, raw.subject_id::text AS id, raw.visibility, redirect.target::text AS redirect,
  coalesce(mapping.terminal = raw.subject_id AND mapping.epoch > 0
    AND mapping.control_partition = owner.home AND mapping.control_group = raw.subject_id
    AND mapping.owner_epoch = owner.epoch
    AND coalesce(dirty.revision, 0) <= coalesce(dirty.captured_revision, 0)
    AND identity_group.owner_epoch = owner.epoch AND identity_group.published_epoch > 0
    AND identity_group.pending_job IS NULL AND identity_group.pending_epoch IS NULL
    AND identity_group.closure_state='open' AND identity_group.closure_claim IS NULL
    AND identity_group.published_epoch=mapping.epoch
    AND CASE WHEN identity_group.ready THEN true
      -- Restored directories retain ready=false. Require the source ACK,
      -- the current local seal and this exact generation's received original.
      -- The caller checks global cutover separately before accepting this row.
      ELSE owner.sealed IS NOT NULL AND mapping.source_revision=dirty.captured_revision
        AND mapping.closure_state IN ('legacy','active') AND EXISTS (
          SELECT 1 FROM semantic.identity_epoch_original o
          WHERE (o.partition_no,o.generation,o.original)=(owner.home,identity_group.generation,raw.subject_id)
            AND o.present AND o.terminal=raw.subject_id AND o.source_partition=owner.home
            AND o.source_generation BETWEEN 1 AND owner.sealed
            AND ((mapping.closure_state='legacy' AND o.closure_state='legacy')
              OR (mapping.closure_state='active' AND o.closure_state='installed'
                AND mapping.closure_generation=identity_group.generation
                AND mapping.closure_incarnation=identity_group.closure_incarnation
                AND o.closure_incarnation=identity_group.closure_incarnation
                AND o.closure_enrollment=mapping.closure_enrollment
                AND o.closure_source_epoch=owner.epoch AND o.closure_source_revision=mapping.source_revision))
        ) END, false) AS identity_ready,
  identity_group.ready IS FALSE AS requires_cutover
FROM owner
LEFT JOIN LATERAL (
  SELECT s.route, s.subject_id, s.visibility
  FROM semantic.search_subject s
  WHERE s.route >= owner.home * 16 AND s.route < (owner.home + 1) * 16
    AND (s.route, s.subject_id) > (:after_route::integer, :after_id::uuid)
  ORDER BY s.route, s.subject_id
  LIMIT CASE WHEN owner.write_state = 'active' THEN :input_limit::integer ELSE 0 END
) raw ON true
LEFT JOIN LATERAL (
  SELECT target FROM semantic.redirect
  WHERE route = raw.route AND subject_id = raw.subject_id
  ORDER BY sequence DESC LIMIT 1
) redirect ON true
LEFT JOIN LATERAL (
  SELECT terminal, epoch, control_partition, control_group, owner_epoch, source_revision,
    closure_state, closure_generation, closure_incarnation, closure_enrollment
  FROM semantic.identity_epoch_mapping
  WHERE (route, original) = (raw.route, raw.subject_id) LIMIT 1
) mapping ON true
LEFT JOIN LATERAL (
  SELECT revision, captured_revision FROM semantic.identity_epoch_dirty
  WHERE (route, original) = (raw.route, raw.subject_id) LIMIT 1
) dirty ON true
-- Only unredirected native originals can be candidates, so their terminal control home is local.
-- No foreign control group is read, even when a stale/mutated mapping names one.
LEFT JOIN LATERAL (
  SELECT owner_epoch, published_epoch, pending_job, pending_epoch, ready, generation,
    closure_state, closure_claim, closure_incarnation FROM semantic.identity_epoch_group
  WHERE (partition_no, terminal) = (owner.home, raw.subject_id) LIMIT 1
) identity_group ON true
ORDER BY raw.route, raw.subject_id;
