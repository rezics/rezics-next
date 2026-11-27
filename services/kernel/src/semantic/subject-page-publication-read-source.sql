SELECT source.candidate_id, source.owner_route, source.owner_key
FROM unnest(:candidate_ids::uuid[]) AS wanted(id)
CROSS JOIN LATERAL (
  SELECT candidate_id::text AS candidate_id, owner_route, owner_key FROM semantic.subject_page_source
  WHERE route = :route::integer AND subject_id = :subject_id::uuid AND candidate_id = wanted.id
  LIMIT 1
) source;
