-- Each branch locks only its own terminal source and catalogue. An ordinary
-- withdrawal, moderation hold or account id alone never permits redaction.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :catalogue_id::uuid AS catalogue_id, :author_account_id::uuid AS author_id
), post_source AS (
  SELECT c.thread_id
  FROM input i JOIN content.hosted_catalogue c USING (route,catalogue_id)
  JOIN content.post p ON p.route=c.route AND p.post_id=c.catalogue_id AND p.thread_id=c.thread_id
  WHERE p.author_account_id=i.author_id
    AND ((p.availability='erased' AND p.purge_started_at IS NOT NULL)
      OR (p.availability='available' AND p.visibility='published' AND p.author_erased))
  FOR UPDATE OF p,c
), manuscript_source AS (
  SELECT c.thread_id
  FROM input i JOIN content.hosted_catalogue c USING (route,catalogue_id)
  JOIN content.manuscript m ON m.route=c.route AND m.catalogue_id=c.catalogue_id AND m.document_id=c.manuscript_id
  WHERE c.thread_id IS NULL AND m.document_id=c.catalogue_id AND m.author_account_id=i.author_id
    AND m.author_erased AND m.availability='erased'
  FOR UPDATE OF m,c
)
SELECT thread_id FROM post_source
UNION ALL
SELECT thread_id FROM manuscript_source;
