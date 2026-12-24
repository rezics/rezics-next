INSERT INTO content.subject_review_summary AS current_summary (route, place_id, subject_id, selection_id, post_id)
VALUES (:route::integer, :place_id::uuid, :subject_id::uuid, :selection_id::uuid, :post_id::nullable(uuid))
ON CONFLICT (route, place_id, subject_id) DO UPDATE
SET selection_id = EXCLUDED.selection_id, post_id = EXCLUDED.post_id
WHERE current_summary.selection_id = :expected::nullable(uuid)
RETURNING selection_id;
