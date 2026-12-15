-- The wake needs existence only. Selection and wraparound remain with the repair worker.
SELECT semantic.identity_epoch_bootstrap_remaining() AS remaining,
  coalesce(
    (SELECT partition_no FROM semantic.identity_epoch_bootstrap_home WHERE needs_work ORDER BY partition_no LIMIT 1),
    (SELECT route/16 FROM semantic.identity_epoch_dirty WHERE pending ORDER BY route,original LIMIT 1)
  ) AS repair_partition
FROM semantic.identity_epoch_bootstrap_topology WHERE partition_no=0;
