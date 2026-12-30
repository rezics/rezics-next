WITH changed AS (
  UPDATE content.discussion_view
  SET enrolled_at = :since::nullable(timestamptz), revision = revision + 1
  WHERE route = :route::integer AND account_id = :owner::uuid AND view_id = :view_id::uuid
    AND NOT trashed AND revision = :expected::integer
  RETURNING route, account_id, view_id, board_id, enrolled_at, revision
), added AS (
  INSERT INTO content.discussion_view_alert (route, account_id, view_id, board_id, signal, anchor_id, enrolled_at)
  SELECT route, account_id, view_id, board_id, signal, anchor_id, enrolled_at
  FROM changed CROSS JOIN unnest(:anchors::uuid[]) input(anchor_id)
    CROSS JOIN unnest(:signals::text[]) triggers(signal)
)
SELECT revision FROM changed LIMIT 1;
