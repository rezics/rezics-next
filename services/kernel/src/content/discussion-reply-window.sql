-- Limit the seek before disclosure. One additional raw key can disprove exhaustion.
SELECT t.thread_id, p.post_id, p.head_revision_id, p.security_revision::text AS security_revision,
       to_char(p.contribution AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at
FROM jsonb_to_recordset(:keys::jsonb) AS k(route integer, thread_id uuid, before_at timestamptz, before_id uuid)
JOIN content.thread t ON (t.route, t.thread_id) = (k.route, k.thread_id)
CROSS JOIN LATERAL (
  SELECT r.post_id, r.head_revision_id, r.security_revision, COALESCE(r.published_from_draft_at, r.created_at) AS contribution
  FROM content.post r
  WHERE r.route=k.route AND r.thread_id=k.thread_id AND r.post_id<>t.first_post_id
    AND r.availability='available' AND r.visibility IN ('published','protected') AND NOT r.author_erased
    AND (COALESCE(r.published_from_draft_at, r.created_at), r.post_id) < (k.before_at, k.before_id)
  ORDER BY COALESCE(r.published_from_draft_at, r.created_at) DESC, r.post_id DESC
  LIMIT :take::integer
) p
ORDER BY k.thread_id, p.contribution DESC, p.post_id DESC;
