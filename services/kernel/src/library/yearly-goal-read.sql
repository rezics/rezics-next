SELECT target, revision::text AS revision
FROM library.yearly_completion_goal
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND year = :year::integer AND metric = :metric::text
LIMIT 1;
