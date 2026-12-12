-- An ordinary mounted discussion has already observed this exact opening.
-- Bind the Thread, its parentless Post and the admitted head to one route.
-- A changed key yields no chain. Only the later authorized point selects body.
WITH current_root AS MATERIALIZED (
  SELECT t.thread_id, t.board_id, t.first_post_id,
         t.author_account_id AS thread_author, t.title,
         t.visibility AS thread_visibility, t.security_revision AS thread_security,
         t.availability AS thread_availability, t.created_at AS thread_created,
         t.kind, t.publication_place_id, t.question, t.published_at,
         p.post_id, p.author_account_id AS post_author, p.visibility AS post_visibility,
         p.security_revision AS post_security, p.created_at AS post_created,
         p.availability AS post_availability, p.deleted_at,
         p.purge_started_at IS NULL AND NOT p.purge_completed AND h.availability = 'available' AS restorable,
         CASE WHEN h.recorded_transaction_id IS DISTINCT FROM p.recorded_transaction_id
              THEN h.recorded_at ELSE NULL::timestamptz END AS revised_at,
         d.decision_id, h.revision_id, h.board_id AS head_board,
         h.availability AS head_availability, h.recorded_at, h.licence, h.subject_ids, h.media_ids,
         h.body_sha256, h.vote_citation, rr.mode, rr.decision_id AS restriction_decision
  FROM content.thread t
  JOIN content.post p ON p.route = t.route AND p.thread_id = t.thread_id AND p.post_id = t.first_post_id
  JOIN content.revision h ON h.route = p.route AND h.thread_id = p.thread_id
    AND h.post_id = p.post_id AND h.revision_id = p.head_revision_id
  LEFT JOIN content.post_revision_restriction rr ON rr.route = p.route
    AND rr.revision_id = p.head_revision_id AND rr.lifted_at IS NULL
  LEFT JOIN content.moderation_decision d ON d.route = p.route AND d.target_kind = 'post'
    AND d.target_id = p.post_id AND d.security_revision = p.security_revision
  WHERE t.route = :route::integer AND t.thread_id = :thread_id::uuid
    AND p.post_id = :post_id::uuid AND p.reply_to_post_id IS NULL AND h.revision_id = :head_id::uuid
)
SELECT 'thread'::text AS kind, thread_id AS id, thread_id, board_id, NULL::uuid AS parent_id,
       thread_author AS author_id, NULL::uuid AS head_id, first_post_id, title,
       thread_visibility AS visibility, thread_security::text AS security_revision,
       thread_availability AS availability, thread_created AS created_at, NULL::text AS licence,
       NULL::uuid[] AS subject_ids, NULL::uuid[] AS media_ids, NULL::bytea AS body, NULL::bytea AS sha256,
       NULL::timestamptz AS revised_at, kind AS thread_kind, NULL::text AS board_purpose,
       NULL::jsonb AS vote_citation, NULL::uuid AS realm_id, NULL::timestamptz AS deleted_at,
       false AS restorable, NULL::uuid AS decision_id, NULL::text AS revision_restriction,
       NULL::uuid AS revision_restriction_decision_id, publication_place_id, question,
       to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
FROM current_root
UNION ALL
SELECT 'post', post_id, thread_id, NULL::uuid, NULL::uuid, post_author, revision_id,
       NULL::uuid, NULL::text, post_visibility, post_security::text,
       CASE WHEN post_availability = 'erased' THEN 'erased' ELSE head_availability END,
       post_created, NULL::text, NULL::uuid[], NULL::uuid[], NULL::bytea, NULL::bytea,
       revised_at, NULL::text, NULL::text, NULL::jsonb, NULL::uuid, deleted_at, restorable,
       decision_id, mode, restriction_decision, NULL::uuid, NULL::boolean, NULL::text
FROM current_root
UNION ALL
SELECT 'revision', revision_id, thread_id, head_board, post_id, NULL::uuid, NULL::uuid,
       NULL::uuid, NULL::text, NULL::text, NULL::text, head_availability, recorded_at,
       licence, subject_ids, media_ids, NULL::bytea, body_sha256, NULL::timestamptz,
       NULL::text, NULL::text, vote_citation, NULL::uuid, NULL::timestamptz, false, NULL::uuid,
       mode, restriction_decision, NULL::uuid, NULL::boolean, NULL::text
FROM current_root;
