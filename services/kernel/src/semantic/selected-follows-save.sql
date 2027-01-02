INSERT INTO semantic.follows_step (scan_id, context_id, root, vertex, cursor)
SELECT :scan_id::uuid, context, root, vertex, cursor
FROM jsonb_to_recordset(:steps::jsonb) AS x(context uuid, root uuid, vertex uuid, cursor jsonb)
ON CONFLICT (scan_id, context_id, root, vertex) DO UPDATE SET cursor = EXCLUDED.cursor;
