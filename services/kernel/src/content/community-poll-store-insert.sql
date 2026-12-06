WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id, :question::text AS question,
         :closes_at::nullable(timestamptz) AS closes_at, :choices::jsonb AS choices
), new_poll AS (
  INSERT INTO content.community_poll (route, thread_id, question, closes_at, realm_id, directory_published)
  SELECT i.route, i.thread_id, i.question, i.closes_at, b.realm_id,
         b.realm_id IS NOT NULL AND t.visibility = 'published' AND opening.visibility = 'published'
  FROM input i
  JOIN content.thread t ON (t.route, t.thread_id) = (i.route, i.thread_id)
  JOIN content.post opening ON (opening.route, opening.thread_id, opening.post_id) =
    (t.route, t.thread_id, t.first_post_id)
  JOIN content.publication_policy b ON (b.route, b.board_id) =
    (get_byte(uuid_send(t.board_id), 10) * 256 + get_byte(uuid_send(t.board_id), 11), t.board_id)
  WHERE opening.availability = 'available' AND NOT opening.author_erased
    AND opening.visibility IN ('published', 'protected')
    AND t.kind = 'discussion' AND t.availability = 'available' AND t.visibility IN ('published', 'protected')
    AND jsonb_array_length(i.choices) BETWEEN 2 AND 16
  RETURNING route, thread_id
)
INSERT INTO content.community_poll_option (route, thread_id, option_id, ordinal, label, subject_id)
SELECT p.route, p.thread_id, (c.choice ->> 'id')::uuid, (c.ordinal - 1)::smallint,
       c.choice ->> 'label', (c.choice ->> 'subjectId')::uuid
FROM new_poll p CROSS JOIN input i
CROSS JOIN LATERAL jsonb_array_elements(i.choices) WITH ORDINALITY c(choice, ordinal)
RETURNING option_id;
