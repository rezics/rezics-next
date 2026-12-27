-- A subscribed opening and any other notice for that same publication share the recipient/source lock.
SELECT source_id
FROM content.notice
WHERE route = :route::integer AND recipient_id = :recipient_id::uuid AND source_id = :source_id::uuid
  AND kind = ANY(:kinds::text[])
LIMIT 1;
