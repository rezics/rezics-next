SELECT source_order::text AS source_order, occurrence_id, kind, source_key, document_id,
       target_revision_id, encode(body_sha256,'hex') AS sha256
FROM content.hosted_publication_staging_candidate c
WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid AND stage_id=:stage_id::uuid
  AND source_order > :after_order::text::bigint
ORDER BY c.source_order LIMIT :page_size::integer;
