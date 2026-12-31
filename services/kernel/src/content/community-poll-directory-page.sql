WITH source AS MATERIALIZED (
  SELECT p.route, p.thread_id, p.directory_ends_at
  FROM content.community_poll p
  WHERE p.realm_id = :realm_id::uuid AND p.realm_id IS NOT NULL AND p.question IS NOT NULL AND p.directory_published
    AND p.directory_ends_at > :lower::timestamptz AND p.directory_ends_at <= :upper::timestamptz
    AND (p.directory_ends_at, p.thread_id) < (:after_time::timestamptz, :after_id::uuid)
  ORDER BY p.directory_ends_at DESC, p.thread_id DESC
  LIMIT :scan_limit::integer
), public_content AS MATERIALIZED (
  SELECT p.route, p.thread_id, t.board_id, opening.post_id, t.title, p.question,
         to_char(p.closes_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS closes_at
  FROM source keys
  JOIN content.community_poll p ON (p.route, p.thread_id) = (keys.route, keys.thread_id)
  JOIN content.thread t ON (t.route, t.thread_id) = (p.route, p.thread_id) AND NOT t.interactive_pilot
  JOIN content.post opening ON (opening.route, opening.thread_id, opening.post_id) =
    (t.route, t.thread_id, t.first_post_id)
  JOIN content.revision head ON (head.route, head.thread_id, head.post_id, head.revision_id) =
    (opening.route, opening.thread_id, opening.post_id, opening.head_revision_id)
  JOIN content.publication_policy b ON (b.route, b.board_id) = (:realm_route::integer, t.board_id)
  WHERE b.realm_id = p.realm_id AND b.visibility = 'published'
    AND t.kind = 'discussion' AND t.visibility = 'published' AND t.availability = 'available'
    AND opening.visibility = 'published' AND opening.availability = 'available' AND NOT opening.author_erased
    AND head.availability = 'available'
    AND NOT EXISTS (
      SELECT 1 FROM content.post_revision_restriction rr
      WHERE (rr.route, rr.revision_id) = (head.route, head.revision_id) AND rr.lifted_at IS NULL
    )
)
SELECT source.thread_id, public_content.board_id, public_content.post_id, public_content.title,
       public_content.question, public_content.closes_at,
       CASE WHEN source.directory_ends_at = 'infinity'::timestamptz THEN 'infinity'
            ELSE to_char(source.directory_ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
       END AS directory_ends_at
FROM source
LEFT JOIN public_content USING (route, thread_id)
ORDER BY source.directory_ends_at DESC, source.thread_id DESC;
