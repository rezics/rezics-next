-- The caller supplies a bounded Author Item keyset. Each key is checked at
-- its Thread home against the exact current Post and Revision.
WITH candidates AS MATERIALIZED (
  SELECT k.route, k.item_id, k.thread_id, k.post_id
  FROM jsonb_to_recordset(:keys::jsonb)
    AS k(route integer, item_id uuid, thread_id uuid, post_id uuid)
), options AS (
  SELECT :author_id::uuid AS author_id, :query::text AS query, :reply_only::boolean AS reply_only
)
SELECT c.item_id::text AS "itemId", matched.post_id::text AS "postId",
       matched.revision_id::text AS "revisionId", matched.opening, matched.title, matched.verify_spoilers AS "verifySpoilers"
FROM candidates c
CROSS JOIN options
CROSS JOIN LATERAL (
  SELECT p.post_id, r.revision_id, p.post_id = t.first_post_id AS opening, t.title, witness.verify_spoilers
  FROM content.thread t
  JOIN content.post p ON p.route = t.route AND p.thread_id = t.thread_id
    AND p.post_id = COALESCE(c.post_id, t.first_post_id)
  JOIN content.revision r ON r.route = p.route AND r.thread_id = p.thread_id
    AND r.post_id = p.post_id AND r.revision_id = p.head_revision_id
  CROSS JOIN LATERAL (
    SELECT options.query <> '' AND
      position(convert_to('"type":"spoiler"', 'UTF8') IN r.body) > 0 AS verify_spoilers
  ) witness
  WHERE t.route = c.route AND t.thread_id = c.thread_id
    AND t.visibility IN ('published', 'protected') AND t.availability = 'available'
    AND p.author_account_id = options.author_id
    AND (p.post_id <> t.first_post_id OR (NOT options.reply_only AND t.kind = 'discussion'))
    AND p.visibility IN ('published', 'protected') AND p.availability = 'available'
    AND r.availability = 'available'
    AND (options.query = '' OR witness.verify_spoilers OR
      to_tsvector('simple'::regconfig,
        CASE WHEN p.post_id = t.first_post_id THEN COALESCE(t.title || ' ', '') ELSE '' END ||
        COALESCE(r.search_text, '')) @@ plainto_tsquery('simple'::regconfig, options.query))
  LIMIT 1
) matched;
