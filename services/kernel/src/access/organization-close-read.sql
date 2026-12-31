SELECT step, complete, handle, handle_key AS "handleKey", cursor_row_key AS "cursorRowKey"
FROM access.organization_close
WHERE route = :route AND organization_id = :organization_id
FOR UPDATE;
