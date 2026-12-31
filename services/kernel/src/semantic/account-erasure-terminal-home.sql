SELECT partition_no FROM semantic.erasure_home
WHERE partition_no=4095 AND account_id=:account_id::uuid AND state='complete' AND at=:at::text::timestamptz
LIMIT 1;
