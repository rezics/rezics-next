SELECT w.payload
FROM library.private_withdrawal w
WHERE w.route=:route::integer AND w.account_id=:account_id::uuid AND w.deletion_id=:deletion_id::uuid
LIMIT 1;
