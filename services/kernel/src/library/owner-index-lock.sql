SELECT h.route, c.chronology_ready AS "chronologyReady" FROM library.fact_source_head h
LEFT JOIN library.owner_index_control c USING (route,account_id)
WHERE h.route=:route::integer AND h.account_id=:account_id::uuid AND h.owner_index_attempt=:attempt::uuid
LIMIT 1 FOR UPDATE OF h;
