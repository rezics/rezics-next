SELECT c.source_id,c.source_route,c.publisher_id,c.thread_id,c.revision_id,c.claimant_id,t.title,t.publication_place_id,
  p.post_id=t.first_post_id AS opening,
  to_char(p.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
FROM content.external_contribution c
JOIN content.post p ON p.route=c.route AND p.post_id=c.post_id AND p.thread_id=c.thread_id
JOIN content.thread t ON t.route=c.route AND t.thread_id=c.thread_id
WHERE c.route=:route::integer AND c.post_id=:post_id::uuid
LIMIT 1;
