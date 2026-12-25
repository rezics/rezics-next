-- One parent locator per exact Post. The metadata reader verifies this pair before disclosure.
SELECT parent.post_id AS id, parent.thread_id AS "threadId"
FROM unnest(:ids::uuid[], :routes::integer[]) AS requested(id, route)
CROSS JOIN LATERAL (
  SELECT p.post_id, p.thread_id
  FROM content.post p
  WHERE p.route = requested.route AND p.post_id = requested.id
  LIMIT 1
) AS parent;
