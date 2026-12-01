WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id,
         :account_id::nullable(uuid) AS account_id
)
SELECT p.question, p.closes_at::text, p.closed_at::text, o.option_id, o.label, o.subject_id,
       COALESCE(tally.count, 0)::text AS count, b.revision AS ballot_revision, b.option_id AS ballot_option_id
FROM input i
JOIN content.community_poll p ON (p.route, p.thread_id) = (i.route, i.thread_id)
JOIN content.community_poll_option o ON (o.route, o.thread_id) = (i.route, i.thread_id)
LEFT JOIN content.community_poll_ballot b ON (b.route, b.thread_id, b.account_id) = (i.route, i.thread_id, i.account_id)
CROSS JOIN LATERAL (
  SELECT sum(c.count) AS count FROM content.community_poll_count c
  WHERE (c.route, c.thread_id, c.option_id) = (i.route, i.thread_id, o.option_id)
) tally
WHERE p.question IS NOT NULL
ORDER BY o.ordinal;
