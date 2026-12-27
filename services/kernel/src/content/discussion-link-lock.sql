-- Both routed keys were admitted on this snapshot. Hold the two opening Posts
-- in Thread order until the Realm insertion commits against concurrent erasure.
SELECT p.post_id
FROM (VALUES
  (:lower_route::integer, :lower_id::uuid),
  (:upper_route::integer, :upper_id::uuid)
) AS i(route, thread_id)
JOIN content.thread t ON t.route = i.route AND t.thread_id = i.thread_id
JOIN content.post p ON p.route = t.route AND p.thread_id = t.thread_id AND p.post_id = t.first_post_id
ORDER BY t.thread_id
LIMIT 2 FOR SHARE OF p;
