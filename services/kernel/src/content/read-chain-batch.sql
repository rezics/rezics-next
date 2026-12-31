-- A batch of thread row keys. Every key includes its route and identity; the
-- caller groups keys by partition database before starting this snapshot.
WITH input AS NOT MATERIALIZED (
  SELECT k.route, k.id
  FROM jsonb_to_recordset(:keys::jsonb) AS k(route integer, id uuid)
)
SELECT 'thread'::text AS kind, t.thread_id AS id, t.thread_id AS thread_id,
       t.board_id AS board_id, NULL::uuid AS parent_id, t.author_account_id AS author_id,
       NULL::uuid AS head_id, t.first_post_id AS first_post_id, t.title AS title,
       t.visibility AS visibility, t.security_revision::text AS security_revision,
       t.availability AS availability, t.created_at AS created_at,
       NULL::timestamptz AS revised_at, NULL::text AS licence,
       NULL::uuid[] AS subject_ids, NULL::uuid[] AS media_ids,
       NULL::bytea AS body, NULL::bytea AS sha256, t.kind AS thread_kind,
       NULL::text AS board_purpose, NULL::jsonb AS vote_citation, NULL::uuid AS realm_id,
       NULL::timestamptz AS restore_until, false AS restorable, NULL::uuid AS decision_id,
       NULL::text AS revision_restriction, NULL::uuid AS revision_restriction_decision_id,
       NULL::boolean AS matches, t.publication_place_id, t.question, t.video_comment, t.discussion_subject_id, t.published_by_delegate, t.interactive_pilot,
       to_char(t.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM input i
CROSS JOIN LATERAL (
  SELECT t.thread_id, t.board_id, t.publication_place_id, t.author_account_id, t.first_post_id, t.title,
         t.visibility, t.security_revision, t.availability, t.created_at, t.kind, t.question, t.video_comment,
         t.discussion_subject_id, t.published_at, t.published_by_delegate, t.interactive_pilot
  FROM content.thread t
  WHERE t.route = i.route AND t.thread_id = i.id
  LIMIT 1
) t;
