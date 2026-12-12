SELECT catalogue_id
FROM content.hosted_catalogue
WHERE route=:route::integer AND thread_id=:thread_id::uuid
  AND publication_id IS NOT NULL AND catalogue_id > :after_id::uuid
ORDER BY catalogue_id
LIMIT :limit::integer;
