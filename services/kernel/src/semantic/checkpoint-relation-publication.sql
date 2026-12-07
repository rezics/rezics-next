WITH requested AS (SELECT :after::uuid AS after_context)
UPDATE semantic.relation_publication AS publication
SET after_context = requested.after_context, repair_page = NULL
FROM requested
WHERE publication.partition_no = :partition::integer AND publication.origin_epoch = :epoch::integer
  AND publication.origin_position = :position::text::bigint AND publication.publication_id = :publication_id::uuid
  AND publication.generation = :generation::integer AND publication.phase = 'projected'
  AND publication.withdrawal IS NULL
  AND publication.after_context IS NOT DISTINCT FROM :previous::nullable(uuid)
  AND (publication.repair_page ->> 'through')::uuid = requested.after_context
  AND (publication.after_context IS NULL OR publication.after_context < requested.after_context)
RETURNING publication.after_context::text;
