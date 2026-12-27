SELECT requested.occurrence_id,latest.parent_occurrence_id,latest.subtree_size::text AS subtree_size,
  latest.occurrence_state,latest.is_deleted,latest.sequence::text AS sequence,latest.subtree_height,
  identity.kind, identity.thread_id, identity.post_id, identity.document_id
FROM (
  SELECT DISTINCT occurrence_id
  FROM unnest($4::uuid[]) AS selected(occurrence_id)
) requested
CROSS JOIN LATERAL (
  SELECT occurrence.parent_occurrence_id,occurrence.subtree_size,occurrence.occurrence_state,
    occurrence.is_deleted,occurrence.sequence,occurrence.subtree_height
  FROM content.hosted_occurrence_state_version occurrence
  WHERE occurrence.route=$1 AND occurrence.catalogue_id=$2 AND occurrence.generation_id=$3
    AND occurrence.occurrence_id=requested.occurrence_id AND occurrence.sequence <= $5
  ORDER BY occurrence.sequence DESC
  LIMIT 1
) latest
JOIN content.hosted_occurrence identity
  ON identity.route=$1 AND identity.catalogue_id=$2 AND identity.occurrence_id=requested.occurrence_id
