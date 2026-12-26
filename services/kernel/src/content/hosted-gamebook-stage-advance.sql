UPDATE content.hosted_publication_staging
SET gamebook_frontier=:next_order::nullable(text)::bigint
WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid AND stage_id=:stage_id::uuid
  AND status='ready' AND gamebook_entry_id=:entry_id::uuid AND gamebook_frontier=:after_order::text::bigint
RETURNING stage_id;
