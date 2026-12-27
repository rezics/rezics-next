SELECT requested.node_id,latest.tree_parent_id,latest.node_state,latest.is_deleted,latest.sequence::text AS sequence,
  latest.subtree_height,latest.maximum_subtree_height,latest.maximum_subtree_occurrence_id,
  identity.kind, identity.thread_id, identity.post_id, identity.document_id
FROM (
  SELECT DISTINCT node_id
  FROM unnest($5::uuid[]) AS selected(node_id)
) requested
CROSS JOIN LATERAL (
  SELECT node.tree_parent_id,node.node_state,node.is_deleted,node.sequence,
    node.subtree_height,node.maximum_subtree_height,node.maximum_subtree_occurrence_id
  FROM content.hosted_order_node_version node
  WHERE node.route=$1 AND node.catalogue_id=$2 AND node.generation_id=$3
    AND node.index_kind=$4 AND node.node_id=requested.node_id AND node.sequence <= $6
  ORDER BY node.sequence DESC
  LIMIT 1
) latest
JOIN content.hosted_occurrence identity
  ON identity.route=$1 AND identity.catalogue_id=$2 AND identity.occurrence_id=requested.node_id
