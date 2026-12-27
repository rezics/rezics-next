SELECT decision_id, catalogue_id FROM content.manuscript_discovery_candidate
WHERE route=:route::integer AND title_key=:title_key::bytea AND decision_id>:after_id::uuid
ORDER BY decision_id LIMIT 5;
