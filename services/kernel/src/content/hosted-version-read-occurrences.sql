SELECT DISTINCT ON (occurrence.occurrence_id)
  occurrence.occurrence_id,occurrence.parent_occurrence_id,occurrence.subtree_size::text AS subtree_size,
  occurrence.occurrence_state,occurrence.is_deleted,occurrence.sequence::text AS sequence,
  occurrence.subtree_height,
  identity.kind, identity.thread_id, identity.post_id, identity.document_id
FROM content.hosted_occurrence_state_version occurrence
JOIN content.hosted_occurrence identity
  ON identity.route=occurrence.route AND identity.catalogue_id=occurrence.catalogue_id AND identity.occurrence_id=occurrence.occurrence_id
WHERE occurrence.route=$1 AND occurrence.catalogue_id=$2 AND occurrence.generation_id=$3
  AND occurrence.occurrence_id=ANY($4::uuid[]) AND occurrence.sequence <= $5
ORDER BY occurrence.occurrence_id,occurrence.sequence DESC
