SELECT occurrence_id
FROM content.hosted_publication_staging_candidate
WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid AND stage_id=:stage_id::uuid
  AND occurrence_id = ANY(:ids::uuid[]) AND kind='chapter';
