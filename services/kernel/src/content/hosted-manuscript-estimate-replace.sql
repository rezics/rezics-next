-- All canonical pins in a direct selection have passed public release
-- admission under the locked authority vector. Only chapters enter this batch.
WITH grouped AS (
  SELECT document_id, revision_id, count(*) AS uses,
         row_number() OVER (PARTITION BY document_id ORDER BY revision_id)=1 AS counted
  FROM unnest(:documents::uuid[], :revisions::uuid[]) AS pins(document_id,revision_id)
  GROUP BY document_id,revision_id
), installed AS (
  INSERT INTO content.hosted_manuscript_pin
    (route,catalogue_id,document_id,revision_id,selection_id,uses,restricted,counted)
  SELECT :route::integer,:catalogue_id::uuid,document_id,revision_id,:publication_id::uuid,uses,false,counted
  FROM grouped
  ON CONFLICT (route,catalogue_id,document_id,revision_id) DO UPDATE SET
    selection_id=excluded.selection_id,uses=excluded.uses,restricted=false,counted=excluded.counted
  RETURNING document_id,revision_id,counted
)
INSERT INTO content.hosted_manuscript_estimate
  (route,catalogue_id,selection_id,publication_id,chapter_count,character_count,word_count,missing_character_count,missing_word_count)
SELECT :route,:catalogue_id,:publication_id,:publication_id,
       count(*),coalesce(sum(r.character_count_v1),0),coalesce(sum(r.word_count_v1),0),
       count(*)-count(r.character_count_v1),count(*)-count(r.word_count_v1)
FROM installed p
CROSS JOIN LATERAL (
  SELECT character_count_v1,word_count_v1 FROM content.manuscript_revision
  WHERE route=:route AND catalogue_id=:catalogue_id AND document_id=p.document_id AND revision_id=p.revision_id
  LIMIT 1
) r
WHERE p.counted
ON CONFLICT (route,catalogue_id) DO UPDATE SET
  selection_id=excluded.selection_id,publication_id=excluded.publication_id,
  chapter_count=excluded.chapter_count,character_count=excluded.character_count,word_count=excluded.word_count,
  missing_character_count=excluded.missing_character_count,missing_word_count=excluded.missing_word_count;
