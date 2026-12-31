DELETE FROM community.worker_page
WHERE task = :task::text AND partition_no = :partition_no::integer
  AND locator = :locator::text AND lease = :lease::uuid AND NOT again;
