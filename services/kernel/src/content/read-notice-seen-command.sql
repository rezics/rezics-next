SELECT notice_id
FROM content.notice_seen_command
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND operation = :operation::text AND receipt_key = ANY(:receipt_keys::text[])
LIMIT 1;
