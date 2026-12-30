-- Retained inputs belong to the account. No directory labels or results are joined.
SELECT name, realm_id, board_id, selection, revision
FROM content.discussion_view
WHERE route=:route::integer AND account_id=:owner::uuid AND view_id=:view_id::uuid AND trashed
LIMIT 1;
