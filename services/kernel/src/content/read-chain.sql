-- Each branch is an exact route/identity probe. Boards are always invoked on
-- their own independently anchored connection, never joined to thread storage.
-- Ordinary opening and thread_post observations return the two linked
-- metadata rows together. Only a separate revision read may select bytes.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :id::uuid AS id, :kind::text AS kind,
         :thread_id::uuid AS thread_id, :include_body::boolean AS include_body
)
SELECT 'board'::text AS kind, b.board_id AS id, NULL::uuid AS thread_id,
       NULL::uuid AS board_id, NULL::uuid AS parent_id, NULL::uuid AS author_id,
       NULL::uuid AS head_id, NULL::uuid AS first_post_id, b.title,
       b.visibility, b.security_revision::text, 'available'::text AS availability,
       b.created_at, NULL::text AS licence, NULL::uuid[] AS subject_ids,
       NULL::uuid[] AS media_ids, NULL::bytea AS body, NULL::bytea AS sha256,
       NULL::timestamptz AS revised_at, NULL::text AS thread_kind,
       b.purpose AS board_purpose, NULL::jsonb AS vote_citation, b.realm_id AS realm_id,
       NULL::timestamptz AS restore_until, false AS restorable, NULL::uuid AS decision_id,
       NULL::text AS revision_restriction, NULL::uuid AS revision_restriction_decision_id,
       NULL::uuid AS publication_place_id, NULL::boolean AS question, NULL::text AS published_at,
       NULL::uuid[] AS review_tag_ids, NULL::uuid[] AS platform_review_tag_ids,
       NULL::jsonb AS translations, NULL::bytea AS translation_body, false AS published_by_delegate,
       NULL::boolean AS video_comment, false AS interactive_pilot, NULL::jsonb AS interactive_presentation
FROM input i JOIN content.publication_policy b ON b.route=i.route AND b.board_id=i.id
WHERE i.kind='board'
UNION ALL
SELECT 'thread', t.thread_id, t.thread_id, t.board_id, NULL::uuid, t.author_account_id,
       NULL::uuid, t.first_post_id, t.title, t.visibility, t.security_revision::text,
       t.availability, t.created_at, NULL::text, NULL::uuid[], NULL::uuid[], NULL::bytea, NULL::bytea,
       NULL::timestamptz, t.kind, NULL::text, NULL::jsonb, NULL::uuid, NULL::timestamptz, false, NULL::uuid,
       NULL::text, NULL::uuid, t.publication_place_id, t.question,
       to_char(t.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), NULL::uuid[], NULL::uuid[], NULL::jsonb, NULL::bytea,
       t.published_by_delegate, t.video_comment, t.interactive_pilot, NULL::jsonb
FROM input i JOIN content.thread t ON t.route=i.route
  AND t.thread_id=CASE WHEN i.kind='thread' THEN i.id ELSE i.thread_id END
WHERE i.kind IN ('thread','opening','thread_post')
UNION ALL
SELECT 'post', p.post_id, p.thread_id, NULL::uuid, p.reply_to_post_id, p.author_account_id,
       p.head_revision_id, NULL::uuid, NULL::text, p.visibility, p.security_revision::text,
       CASE WHEN p.availability='erased' THEN 'erased' ELSE h.availability END, p.created_at, NULL::text, NULL::uuid[], NULL::uuid[], NULL::bytea, NULL::bytea,
       CASE WHEN h.recorded_transaction_id IS DISTINCT FROM p.recorded_transaction_id THEN h.recorded_at ELSE NULL::timestamptz END,
       NULL::text, NULL::text, NULL::jsonb, NULL::uuid, trash.restore_until,
       p.purge_started_at IS NULL AND NOT p.purge_completed AND h.availability='available'
         AND p.visibility <> 'taken_down' AND rr.mode IS NULL, d.decision_id,
       rr.mode, rr.decision_id, NULL::uuid, NULL::boolean, NULL::text, NULL::uuid[], NULL::uuid[], NULL::jsonb, NULL::bytea,
       p.published_by_delegate, NULL::boolean, false, NULL::jsonb
FROM input i JOIN content.post p ON p.route=i.route AND p.thread_id=i.thread_id
  AND p.post_id=CASE WHEN i.kind='opening' THEN (
    SELECT t.first_post_id FROM content.thread t WHERE t.route=i.route AND t.thread_id=i.thread_id
  ) ELSE i.id END
LEFT JOIN core.trash_item trash ON trash.route = p.route AND trash.owner_id = p.author_account_id
  AND trash.kind = 'post' AND trash.resource_id = p.post_id::text AND trash.cleared_at IS NULL
  AND trash.deleted_at = p.deleted_at
JOIN content.revision h ON h.route=i.route AND h.thread_id=p.thread_id
  AND h.post_id=p.post_id AND h.revision_id=p.head_revision_id
LEFT JOIN content.post_revision_restriction rr ON rr.route=p.route AND rr.revision_id=p.head_revision_id
  AND rr.lifted_at IS NULL
LEFT JOIN content.moderation_decision d ON d.route=p.route AND d.target_kind='post'
  AND d.target_id=p.post_id AND d.security_revision=p.takedown_revision AND d.revision_id IS NULL AND d.prior_visibility='published'
WHERE i.kind IN ('post','opening','thread_post')
UNION ALL
SELECT 'revision', r.revision_id, r.thread_id, r.board_id, r.post_id, NULL::uuid,
       NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::text,
       r.availability, r.recorded_at, r.licence, r.subject_ids, r.media_ids,
       CASE WHEN i.include_body THEN r.body ELSE NULL::bytea END, r.body_sha256, NULL::timestamptz,
       NULL::text, NULL::text, r.vote_citation, NULL::uuid, NULL::timestamptz, false, NULL::uuid,
       rr.mode, rr.decision_id, NULL::uuid, NULL::boolean, NULL::text, r.review_tag_ids, r.platform_review_tag_ids,
       r.translations, CASE WHEN i.include_body AND i.kind='translated_revision' THEN r.translation_body ELSE NULL::bytea END,
       false, NULL::boolean, false, r.interactive_presentation
FROM input i JOIN content.revision r ON r.route=i.route AND r.revision_id=i.id AND r.thread_id=i.thread_id
LEFT JOIN content.post_revision_restriction rr ON rr.route=r.route AND rr.revision_id=r.revision_id
  AND rr.lifted_at IS NULL
WHERE i.kind IN ('revision','translated_revision');
