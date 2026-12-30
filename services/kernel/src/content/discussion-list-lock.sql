SELECT slot,version,title,realm_ids FROM content.discussion_list
WHERE route=:route::integer AND account_id=:owner::uuid AND slot=:slot::integer
  AND deletion_id IS NULL
LIMIT 1 FOR UPDATE;
