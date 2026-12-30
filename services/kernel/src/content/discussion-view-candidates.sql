-- All active views for this owner participate in the same recipient decision, even beyond the fanout page.
SELECT v.view_id, v.selection, v.revision
FROM content.discussion_view v
WHERE v.route = :route::integer AND v.account_id = :owner::uuid AND NOT v.trashed AND v.board_id = :board_id::uuid
  AND v.realm_id = :realm_id::uuid AND v.enrolled_at < :published_at::timestamptz
  AND NOT EXISTS (
    SELECT 1 FROM content.notice_finalization f
    WHERE f.route = :route::integer AND f.recipient_id = :owner::uuid
      AND f.kind = 'discussion_view' AND f.source_id = :post_id::uuid
  )
ORDER BY v.view_id LIMIT 20;
