SELECT s.subject_id AS id, s.type
FROM unnest(:routes::integer[], :ids::uuid[]) AS requested(route, id)
JOIN semantic.subject AS s ON s.route = requested.route AND s.subject_id = requested.id;
