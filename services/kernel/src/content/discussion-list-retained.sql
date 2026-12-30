SELECT title,slot,realm_ids
FROM content.discussion_list
WHERE route=:route::integer AND account_id=:owner::uuid AND version=:id::uuid
  AND deletion_id=:episode::uuid
LIMIT 1;
