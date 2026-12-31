-- Redirects and stale receiver inputs can leave fewer installed roles than
-- the source page. Only this attempt's exact native copies are authoritative.
SELECT DISTINCT account_id,role FROM semantic.erasure_copy_role
WHERE partition_no=:partition_no::integer AND transaction_id=:transaction_id::uuid
ORDER BY account_id,role LIMIT 513;
