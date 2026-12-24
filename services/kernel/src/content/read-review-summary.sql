SELECT selection_id, post_id
FROM content.subject_review_summary
WHERE route = :route::integer AND place_id = :place_id::uuid AND subject_id = :subject_id::uuid;
