WITH requested AS (SELECT :page::nullable(jsonb) AS page)
UPDATE semantic.relation_publication AS publication
SET repair_page = requested.page, repair_exhausted = requested.page IS NULL
FROM requested
WHERE publication.partition_no = :partition::integer AND publication.origin_epoch = :epoch::integer
  AND publication.origin_position = :position::text::bigint AND publication.publication_id = :publication_id::uuid
  AND publication.generation = :generation::integer AND publication.phase = 'projected'
  AND publication.after_context IS NOT DISTINCT FROM :previous::nullable(uuid)
  AND publication.repair_page IS NULL AND NOT publication.repair_exhausted AND publication.withdrawal IS NULL
  AND (requested.page IS NULL OR publication.after_context IS NULL OR
       publication.after_context < (requested.page ->> 'through')::uuid)
RETURNING publication.repair_exhausted;
