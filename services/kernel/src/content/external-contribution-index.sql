INSERT INTO content.external_contribution_item(route,source_id,post_id,thread_id)
VALUES (:route::integer,:source_id::uuid,:post_id::uuid,:thread_id::uuid)
ON CONFLICT DO NOTHING RETURNING post_id;
