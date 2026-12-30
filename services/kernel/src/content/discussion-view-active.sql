-- A revision changes on every edit or subscription transition. Keep the winning row until commit.
SELECT v.view_id
FROM content.discussion_view v
JOIN unnest(:views::uuid[], :revisions::integer[]) AS accepted(id, revision)
  ON (v.view_id, v.revision) = (accepted.id, accepted.revision)
WHERE v.route = :route::integer AND v.account_id = :owner::uuid AND NOT v.trashed
  AND v.board_id = :board_id::uuid AND v.enrolled_at < :published_at::timestamptz
ORDER BY v.view_id LIMIT 1 FOR SHARE OF v;
