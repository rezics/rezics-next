-- An import or reservation may commit before its locator. Seek each authoritative
-- owner index directly. Successful dispositions remove the role as well as the key.
INSERT INTO content.account_upload(route,account_id,phase,id)
SELECT :route::integer,:account_id::uuid,roles.phase,roles.id FROM (
  (SELECT 'media'::text AS phase,media_id AS id FROM content.media
   WHERE uploader_id=:account_id::uuid ORDER BY route,media_id LIMIT 50)
  UNION ALL
  (SELECT 'fields'::text AS phase,id FROM content.authored_field
   WHERE author_account_id=:account_id::uuid ORDER BY route,id LIMIT 50)
) roles ON CONFLICT DO NOTHING;
