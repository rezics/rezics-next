-- Only the actual resource supplies identity and lifecycle. Each branch is an
-- exact route + ID probe; no author, revision, descendant or variant expansion.
WITH input AS NOT MATERIALIZED (
  SELECT :kind::text AS kind, :route::integer AS route, :id::uuid AS id
)
SELECT board_id AS id, NULL::uuid AS container_id, false AS collection_pending, NULL::uuid AS board_id,
       NULL::uuid AS owner_id
FROM content.publication_policy t CROSS JOIN input i WHERE i.kind = 'board' AND t.route = i.route AND board_id = i.id
UNION ALL
SELECT thread_id, NULL::uuid, false, t.board_id, NULL::uuid
FROM content.thread t CROSS JOIN input i WHERE i.kind = 'thread' AND t.route = i.route AND thread_id = i.id
UNION ALL
-- Posts and their threads share a route, enforced by content.post's constraints.
SELECT post_id, thread_id, false,
       (SELECT th.board_id FROM content.thread th WHERE th.route = i.route AND th.thread_id = t.thread_id), t.author_account_id
FROM content.post t CROSS JOIN input i WHERE i.kind = 'post' AND t.route = i.route AND post_id = i.id
UNION ALL
SELECT media_id, container_id, collection_pending, NULL::uuid,
       CASE WHEN t.wiki_adopted OR t.claimed_realm_id IS NOT NULL
         OR (t.purpose IN ('zone-avatar','zone-header-artwork','blog-image') AND t.claimed_at IS NOT NULL)
         OR (t.claimed_item_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM content.post p
           WHERE p.route=i.route AND p.post_id=t.claimed_item_id AND p.author_account_id=t.uploader_id
         ))
       THEN NULL ELSE t.uploader_id END
FROM content.media t CROSS JOIN input i WHERE i.kind = 'media' AND t.route = i.route AND media_id = i.id;
