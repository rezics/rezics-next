WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :target_kind::text AS kind, :target_id::uuid AS id
)
SELECT t.author_account_id, t.thread_id, NULL::uuid AS post_id, t.board_id
FROM content.thread t CROSS JOIN input i
WHERE i.kind = 'thread' AND t.route = i.route AND t.thread_id = i.id
UNION ALL
SELECT p.author_account_id, p.thread_id, p.post_id, t.board_id
FROM content.post p JOIN content.thread t ON t.route = p.route AND t.thread_id = p.thread_id
CROSS JOIN input i
WHERE i.kind = 'post' AND p.route = i.route AND p.post_id = i.id
UNION ALL
SELECT m.author_account_id, NULL::uuid, NULL::uuid, NULL::uuid
FROM content.manuscript m CROSS JOIN input i
WHERE i.kind='manuscript' AND m.route=i.route AND m.document_id=i.id
  AND NOT m.author_erased AND m.availability='available';
