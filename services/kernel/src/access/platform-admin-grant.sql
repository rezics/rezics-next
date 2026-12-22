-- unbound: exact Global account, action and temporal predecessor. No ACL or history scan.
SELECT valid::text AS "interval", transaction_id AS "transactionId"
FROM (
  SELECT valid, transaction_id FROM access.resource_grant
  WHERE route = 0 AND resource_id = :resource_id::uuid
    AND subject_kind = 'identity' AND subject_id = :account_id::uuid AND subject_role = ''
    AND action = :action::text AND valid <= tstzrange(:at::timestamptz, NULL, '[)')
  ORDER BY valid DESC LIMIT 1
) AS predecessor WHERE valid @> :at::timestamptz LIMIT 1;
