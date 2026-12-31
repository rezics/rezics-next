-- One Thread home. The opening seek preserves all raw IDs, including
-- one lookahead. Only consumed IDs may enter the revision/restriction check.
WITH target AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :thread_id::uuid AS thread_id, :first_limit::integer AS first_limit
), opening AS MATERIALIZED (
  SELECT p.post_id, p.thread_id, p.reply_to_post_id, p.author_account_id, p.published_by_delegate,
         p.visibility, p.security_revision, p.created_at, p.deleted_at,
         p.purge_started_at, p.purge_completed, p.recorded_transaction_id,
         p.head_revision_id, p.takedown_revision, p.availability, p.route
  FROM target i JOIN content.post p ON p.route=i.route AND p.thread_id=i.thread_id
  WHERE i.first_limit>0
    AND (p.created_at,p.post_id)>('-infinity'::timestamptz,'00000000-0000-0000-0000-000000000000'::uuid)
  ORDER BY p.created_at,p.post_id
  LIMIT (SELECT first_limit+1 FROM target)
), requested AS NOT MATERIALIZED (
  (SELECT * FROM opening ORDER BY created_at,post_id LIMIT (SELECT first_limit FROM target))
  UNION ALL
  SELECT h.*
  FROM target i
  CROSS JOIN unnest(:post_ids::uuid[]) AS k(post_id)
  CROSS JOIN LATERAL (
    SELECT p.post_id, p.thread_id, p.reply_to_post_id, p.author_account_id, p.published_by_delegate,
           p.visibility, p.security_revision, p.created_at, p.deleted_at,
           p.purge_started_at, p.purge_completed, p.recorded_transaction_id,
           p.head_revision_id, p.takedown_revision, p.availability, p.route
    FROM content.post p
    WHERE p.route=i.route AND p.thread_id=i.thread_id AND p.post_id=k.post_id
    LIMIT 1
  ) h
  WHERE i.first_limit=0
), selected AS MATERIALIZED (
  SELECT p.post_id, p.thread_id, p.reply_to_post_id, p.author_account_id, p.published_by_delegate,
         p.visibility, p.security_revision, p.created_at, p.deleted_at,
         p.purge_started_at IS NULL AND NOT p.purge_completed AS restorable,
         CASE WHEN r.recorded_transaction_id IS DISTINCT FROM p.recorded_transaction_id
           THEN r.recorded_at END AS revised_at,
         d.decision_id, r.revision_id, r.recorded_at, r.board_id, r.licence,
         r.subject_ids, r.media_ids, r.body_sha256, r.vote_citation, r.interactive_presentation
  FROM requested p
  CROSS JOIN LATERAL (
    SELECT r.revision_id, r.recorded_at, r.recorded_transaction_id, r.board_id,
           r.licence, r.subject_ids, r.media_ids, r.body_sha256, r.vote_citation, r.interactive_presentation
    FROM content.revision r
    WHERE r.route=p.route AND r.thread_id=p.thread_id AND r.post_id=p.post_id
      AND r.revision_id=p.head_revision_id AND r.availability='available'
      AND NOT EXISTS (
        SELECT 1 FROM content.post_revision_restriction rr
        WHERE rr.route=r.route AND rr.revision_id=r.revision_id AND rr.lifted_at IS NULL
      )
    LIMIT 1
  ) r
  LEFT JOIN LATERAL (
    SELECT d.decision_id FROM content.moderation_decision d
    WHERE d.route=p.route AND d.target_kind='post' AND d.target_id=p.post_id
      AND d.security_revision=p.takedown_revision AND d.revision_id IS NULL AND d.prior_visibility='published'
    LIMIT 1
  ) d ON true
  WHERE p.visibility='published' AND p.availability='available'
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
       NULL::timestamptz AS deleted_at, false AS restorable, NULL::uuid AS decision_id,
       NULL::text AS revision_restriction, NULL::uuid AS revision_restriction_decision_id,
       t.publication_place_id, t.published_by_delegate,
       CASE WHEN i.first_limit>0 THEN (
         SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id',o.post_id,'at',to_char(o.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
         ) ORDER BY o.created_at,o.post_id),'[]'::jsonb) FROM opening o
       ) END AS raw_keys, t.interactive_pilot, NULL::jsonb AS interactive_presentation
FROM target i JOIN content.thread t ON t.route=i.route AND t.thread_id=i.thread_id
UNION ALL
SELECT 'post', p.post_id, p.thread_id, NULL::uuid, p.reply_to_post_id, p.author_account_id,
       p.revision_id, NULL::uuid, NULL::text, p.visibility, p.security_revision::text,
       'available', p.created_at, p.revised_at, NULL::text, NULL::uuid[], NULL::uuid[],
       NULL::bytea, NULL::bytea, NULL::text, NULL::text, NULL::jsonb, NULL::uuid,
       p.deleted_at, p.restorable, p.decision_id, NULL::text, NULL::uuid, NULL::uuid, p.published_by_delegate, NULL::jsonb, false, NULL::jsonb
FROM selected p
UNION ALL
SELECT 'revision', p.revision_id, p.thread_id, p.board_id, p.post_id, NULL::uuid,
       NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::text,
       'available', p.recorded_at, NULL::timestamptz, p.licence, p.subject_ids, p.media_ids,
       NULL::bytea, p.body_sha256, NULL::text, NULL::text, p.vote_citation, NULL::uuid,
       NULL::timestamptz, false, NULL::uuid, NULL::text, NULL::uuid, NULL::uuid, false, NULL::jsonb, false, p.interactive_presentation
FROM selected p;
