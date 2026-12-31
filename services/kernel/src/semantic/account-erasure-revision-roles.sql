-- Eight native role bits per account and one overflow key.
SELECT account_id,role FROM semantic.erasure_source_role
WHERE partition_no=:partition_no::integer AND transaction_id=:transaction_id::uuid
ORDER BY account_id,role LIMIT 513;
