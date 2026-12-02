-- The reviewed Thread body belongs to its exact opening Post.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :kind::text AS kind, :id::uuid AS id,
         :expected_revision_id::uuid AS expected_revision_id
), selected_post AS MATERIALIZED (
  SELECT p.post_id FROM input i
  JOIN content.post p ON p.route = i.route AND p.post_id = i.id
  WHERE i.kind = 'post' AND p.head_revision_id = i.expected_revision_id
    AND p.availability = 'available' AND p.visibility <> 'taken_down'
  FOR UPDATE OF p
), selected_thread AS MATERIALIZED (
  SELECT p.post_id FROM input i
  JOIN content.thread t ON t.route = i.route AND t.thread_id = i.id
  JOIN content.post p ON p.route = i.route AND p.post_id = t.first_post_id AND p.thread_id = t.thread_id
  WHERE i.kind = 'thread' AND p.head_revision_id = i.expected_revision_id
    AND t.availability = 'available' AND t.visibility <> 'taken_down'
    AND p.availability = 'available' AND p.visibility <> 'taken_down'
  FOR UPDATE OF t, p
)
SELECT post_id FROM selected_post
UNION ALL
SELECT post_id FROM selected_thread;
