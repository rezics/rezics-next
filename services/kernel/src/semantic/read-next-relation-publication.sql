SELECT partition_no, origin_epoch, origin_position::text, publication_id::text, dirty_keys,
  generation, phase, after_context::text
FROM semantic.relation_publication AS publication
WHERE partition_no = :partition::integer AND phase <> 'complete'
ORDER BY publication.origin_epoch, publication.origin_position LIMIT 1;
