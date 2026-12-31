-- Only a new Global adoption can commit custody. Restoration and type changes
-- may reclassify previously adopted media, never a proposal or arbitrary upload.
WITH input AS MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id,
         CASE WHEN content.file_subject_supported(:subject_type::text) THEN :subject_type END AS subject_type,
         :covers::uuid[] AS covers, :screenshots::uuid[] AS screenshots, :adopted::uuid[] AS adopted
), selected AS MATERIALIZED (
  SELECT m.route,m.media_id,i.subject_type,
         CASE WHEN i.subject_type IS NOT NULL THEN
           CASE WHEN m.media_id=ANY(i.covers) THEN 'cover' ELSE 'screenshot' END
         END AS purpose,
         -- A hidden holder may retain or release a use. A moderator restoring a
         -- statement cannot initiate a new charge on that holder.
         :visible::boolean OR i.subject_type IS NULL OR m.taken_down OR
           (m.wiki_active AND (m.wiki_purpose='cover' OR NOT (m.media_id=ANY(i.covers)))) AS allowed
  FROM input i
  JOIN content.media m ON m.route=i.route AND m.media_id=ANY(i.covers || i.screenshots)
  WHERE m.container_id=i.subject_id AND m.purpose='cover' AND m.state='available'
    AND m.claimed_at IS NOT NULL AND NOT m.erased AND NOT m.collection_pending
    AND (m.wiki_adopted OR (m.media_id=ANY(i.adopted) AND NOT m.taken_down))
  FOR UPDATE OF m
), changed AS (
  UPDATE content.media m
  SET wiki_adopted=true,wiki_subject_type=s.subject_type,wiki_purpose=s.purpose,
      wiki_active=s.subject_type IS NOT NULL
  FROM selected s
  WHERE m.route=s.route AND m.media_id=s.media_id AND s.allowed
    AND (m.wiki_adopted,m.wiki_subject_type,m.wiki_purpose,m.wiki_active)
      IS DISTINCT FROM (true,s.subject_type,s.purpose,s.subject_type IS NOT NULL)
)
SELECT media_id FROM selected WHERE NOT allowed;
