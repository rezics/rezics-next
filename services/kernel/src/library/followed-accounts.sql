SELECT target_id AS "targetId", target_account_kind AS "accountKind", state, reason
FROM library.follow
WHERE route = :route::integer AND account_id = :account_id::uuid AND target_id = ANY(:targets::uuid[])
  AND target_type = 'subject';
