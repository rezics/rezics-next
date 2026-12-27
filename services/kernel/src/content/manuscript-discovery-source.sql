SELECT title_key FROM content.manuscript_discovery
WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid AND decision_id=:decision_id::uuid
LIMIT 1;
