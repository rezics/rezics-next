-- unbound: isolated restore checks the first undelivered decision on the partial index.
SELECT EXISTS (SELECT 1 FROM access.main_authority_decision WHERE pending_actor IS NOT NULL) AS pending,
       EXISTS (SELECT FROM access.main_erasure_receiving WHERE partition_no = 0 AND singleton) AS enrolled,
       to_regclass('platform_control.installation') IS NOT NULL AND NOT pg_is_in_recovery()
         AND EXISTS (SELECT FROM pg_index
                     WHERE indexrelid = to_regclass('access.account_main_lifecycle_feed') AND indisvalid)
         AND current_setting('fsync') = 'on' AND current_setting('full_page_writes') = 'on'
         AND current_setting('synchronous_commit') = 'on' AS issuer;
