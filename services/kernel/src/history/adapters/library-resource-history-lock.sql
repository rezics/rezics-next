-- unbound: One selected job and original, their singleton registry and their exact home and account keys.
-- The cursor can advance while this copy waits. Its paid predecessor and recorded successor cannot change.
SELECT j.partition_no,j.job_id,j.account_id,j.account_route,j.barrier_at,j.barrier_version
FROM core.preference_history_job j
JOIN core.local_history_work w USING(job_id)
JOIN core.identity_history_original o ON o.original_id=w.selected_original_id AND o.job_id=j.job_id
JOIN core.identity_history_allocation a ON a.original_id=o.original_id
JOIN core.history_registry r ON r.singleton AND r.digest=j.registry_digest AND r.generation=j.registry_generation
JOIN core.partition p ON p.partition_no=:partition_no::integer AND p.epoch=w.partition_epoch
JOIN core.history_progress h ON h.account_route=j.account_route AND h.account_id=j.account_id
  AND h.barrier_id=j.barrier_id AND h.store_kind='kernel' AND h.partition_no=p.partition_no
JOIN core.history_seal s ON s.partition_no=p.partition_no AND s.account_route=j.account_route
  AND s.account_id=j.account_id AND s.barrier_id=j.barrier_id
WHERE j.job_id=:job_id::uuid AND (w.receiver='account-copy' OR j.partition_no=:partition_no::integer)
  AND p.moved_to IS NULL AND j.barrier_id=j.account_id
  AND j.phase<>'complete' AND w.receiver=:receiver::text AND w.locator=:locator::bytea
  AND w.selected_original_id=:original_id::uuid AND w.next_attempt=:ticket::text::timestamptz
  AND r.digest=:registry_digest::text AND p.write_state='active' AND p.epoch=:epoch::integer
  AND h.partition_no=:partition_no::integer AND s.partition_no=:partition_no::integer AND p.partition_no=:partition_no::integer
  AND h.partition_epoch=p.epoch AND s.phase IN ('sealed','complete')
  AND o.dispatched AND o.advanced AND o.spent=o.allowance AND o.allowance=a.parent_work AND a.local_entered
  AND o.binding @> jsonb_build_object(
    'job_id',j.job_id,'partition_no',j.partition_no,'account_id',j.account_id,'account_route',j.account_route,
    'barrier_id',j.barrier_id,'barrier_at',j.barrier_at,'barrier_version',j.barrier_version,
    'phase','scan','scan_partition',p.partition_no,'registry_digest',r.digest,'registry_generation',r.generation::text
  )
  AND (COALESCE(o.binding->>'scan_type','') COLLATE "C", COALESCE(o.binding->>'scan_locator','') COLLATE "C")
        < (:artifact_type::text COLLATE "C", encode(w.locator,'hex') COLLATE "C")
  AND a.next_binding=(o.binding || jsonb_build_object('scan_type',:artifact_type::text,'scan_locator',encode(w.locator,'hex')))
LIMIT 1 FOR UPDATE OF j,w FOR SHARE OF o,a,r,p,h,s;
