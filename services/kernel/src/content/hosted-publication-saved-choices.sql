-- The owning stage is already locked and admitted. Probe at most one input
-- per occurrence from one outline page, including for unbounded selections.
SELECT matched.occurrence_id
FROM unnest(:occurrence_ids::uuid[]) AS requested(occurrence_id)
CROSS JOIN LATERAL (
  SELECT i.occurrence_id FROM content.hosted_publication_staging_input i
  WHERE i.route = :route::integer AND i.catalogue_id = :catalogue_id::uuid
    AND i.stage_id = :stage_id::uuid AND i.occurrence_id = requested.occurrence_id
  LIMIT 1
) AS matched;
