SELECT partition_no, origin_epoch, origin_position::text, publication_id::text, dirty_keys,
  generation, phase, after_context::text, repair_page, repair_exhausted, withdrawn_candidates::text[], withdrawal, origin_input
FROM semantic.relation_publication
WHERE partition_no = :partition::integer AND origin_epoch = :epoch::integer
  AND origin_position = :position::text::bigint
LIMIT 1;
