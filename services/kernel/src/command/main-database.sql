-- unbound: Main and the recovery worker share one database and transaction owner.
SELECT current_setting('max_prepared_transactions')::integer AS slots,
       to_regclass('access.main_authority_delivery') IS NOT NULL
         AND to_regclass('access.main_recovery') IS NOT NULL AS installed,
       to_regclass('platform_control.installation') IS NOT NULL AS issuer,
       current_setting('fsync') = 'on' AND current_setting('full_page_writes') = 'on'
         AND current_setting('synchronous_commit') = 'on' AS durable,
       pg_is_in_recovery() AS standby;
