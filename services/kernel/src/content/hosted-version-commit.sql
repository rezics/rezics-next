-- Keep the bulk JSON parameters out of the row joined to every binding.
-- Erased chapters alone need indexed access to their original input rows.
WITH write_input AS (
  SELECT
    $1::integer AS route,
    $2::uuid AS catalogue_id,
    $3::uuid AS generation_id,
    $4::bigint AS next_sequence,
    $5::bigint AS expected_sequence,
    $9::uuid AS preorder_root_id,
    $10::uuid AS chapter_root_id,
    $11::bigint AS placement_count,
    $12::bigint AS chapter_count
), payload AS (
  SELECT $6::jsonb AS node_rows, $7::jsonb AS occurrence_rows, $8::jsonb AS sibling_root_rows
), conflict AS (
  -- Never advance the head if any changed payload would repurpose a permanent occurrence.
  SELECT 1
  FROM write_input input
  CROSS JOIN LATERAL jsonb_to_recordset($13::jsonb) AS binding(
    occurrence_id uuid,kind text,thread_id uuid,post_id uuid,document_id uuid,revision_id uuid,sha256 text,
    node_offsets integer[],occurrence_offset integer
  )
  LEFT JOIN content.hosted_occurrence identity
    ON identity.route=input.route AND identity.catalogue_id=input.catalogue_id
      AND identity.occurrence_id=binding.occurrence_id
  WHERE binding.kind IS DISTINCT FROM identity.kind
    OR ((binding.kind='part' OR binding.post_id IS NOT NULL OR binding.document_id IS NOT NULL)
      AND ROW(binding.thread_id,binding.post_id,binding.document_id)
        IS DISTINCT FROM ROW(identity.thread_id,identity.post_id,identity.document_id))
    -- Only originals share this transaction home. Reused Posts keep their own attachment proof.
    OR (binding.document_id IS NOT NULL AND NOT EXISTS (
      SELECT FROM content.manuscript_revision revision
      JOIN content.manuscript document USING (route,catalogue_id,document_id)
      WHERE revision.route=input.route AND revision.catalogue_id=input.catalogue_id
        AND revision.document_id=binding.document_id AND revision.revision_id=binding.revision_id
        AND CASE WHEN document.availability='erased' THEN EXISTS (
          -- A rotation or move may carry an erased chapter, never attach it again. Select
          -- the latest state before testing for a tombstone so removal cannot be undone.
          SELECT FROM (
            SELECT occurrence_state,is_deleted FROM content.hosted_occurrence_state_version
            WHERE route=input.route AND catalogue_id=input.catalogue_id AND generation_id=input.generation_id
              AND occurrence_id=binding.occurrence_id AND sequence<=input.expected_sequence
            ORDER BY sequence DESC LIMIT 1
          ) previous
          WHERE NOT previous.is_deleted
            AND (binding.occurrence_offset IS NOT NULL OR cardinality(binding.node_offsets)>0)
            AND (binding.occurrence_offset IS NULL OR (
              (SELECT occurrence_rows FROM payload)->binding.occurrence_offset->>'occurrence_id'=binding.occurrence_id::text
              AND (SELECT occurrence_rows FROM payload)->binding.occurrence_offset->'occurrence_state'=previous.occurrence_state
            ))
            -- Check each index independently. Its tree links and aggregates can change,
            -- but its encoded product value must be an exact copy at that same key.
            AND NOT EXISTS (
              SELECT FROM unnest(binding.node_offsets) AS changed(row_offset)
              CROSS JOIN LATERAL (SELECT (SELECT node_rows FROM payload)->changed.row_offset AS node) incoming
              WHERE NOT EXISTS (
                SELECT FROM (
                  SELECT node_state FROM content.hosted_order_node_version
                  WHERE route=input.route AND catalogue_id=input.catalogue_id AND generation_id=input.generation_id
                    AND index_kind=incoming.node->>'index_kind' AND node_id=binding.occurrence_id
                    AND sequence<=input.expected_sequence
                  ORDER BY sequence DESC LIMIT 1
                ) prior
                WHERE incoming.node->>'node_id'=binding.occurrence_id::text
                  AND jsonb_path_query_first(prior.node_state,'strict $.value[*] ? (@[0] == "value")[1]') =
                      jsonb_path_query_first(incoming.node->'node_state','strict $.value[*] ? (@[0] == "value")[1]')
              )
            )
        ) ELSE document.availability='available' AND revision.availability='available'
          AND revision.body_sha256=decode(binding.sha256,'hex')
        END
    ))
  LIMIT 1
), advanced AS (
  UPDATE content.hosted_tree_generation generation
  SET head_sequence=write_input.next_sequence
  FROM write_input
  WHERE generation.route=write_input.route
    AND generation.catalogue_id=write_input.catalogue_id
    AND generation.generation_id=write_input.generation_id
    AND generation.head_sequence=write_input.expected_sequence
    AND write_input.next_sequence=write_input.expected_sequence+1
    AND NOT EXISTS (SELECT FROM conflict)
  RETURNING generation.route,generation.catalogue_id,generation.generation_id,generation.head_sequence
), node_rows AS (
  INSERT INTO content.hosted_order_node_version
    (route,catalogue_id,generation_id,index_kind,node_id,sequence,tree_parent_id,node_state,is_deleted,
     subtree_height,maximum_subtree_height,maximum_subtree_occurrence_id)
  SELECT head.route,head.catalogue_id,head.generation_id,node.index_kind,node.node_id,head.head_sequence,
    node.tree_parent_id,node.node_state,node.is_deleted,node.subtree_height,node.maximum_subtree_height,
    node.maximum_subtree_occurrence_id
  FROM advanced head
  CROSS JOIN LATERAL jsonb_to_recordset((SELECT node_rows FROM payload)) AS node(
    index_kind text,node_id uuid,tree_parent_id uuid,node_state jsonb,is_deleted boolean,
    subtree_height smallint,maximum_subtree_height smallint,maximum_subtree_occurrence_id uuid
  )
  RETURNING node_id
), occurrence_rows AS (
  INSERT INTO content.hosted_occurrence_state_version
    (route,catalogue_id,generation_id,occurrence_id,sequence,parent_occurrence_id,subtree_size,
     occurrence_state,is_deleted,subtree_height)
  SELECT head.route,head.catalogue_id,head.generation_id,occurrence.occurrence_id,head.head_sequence,
    occurrence.parent_occurrence_id,occurrence.subtree_size,occurrence.occurrence_state,occurrence.is_deleted,
    occurrence.subtree_height
  FROM advanced head
  CROSS JOIN LATERAL jsonb_to_recordset((SELECT occurrence_rows FROM payload)) AS occurrence(
    occurrence_id uuid,parent_occurrence_id uuid,subtree_size bigint,occurrence_state jsonb,is_deleted boolean,
    subtree_height smallint
  )
  RETURNING occurrence_id
), sibling_roots AS (
  INSERT INTO content.hosted_sibling_root_version
    (route,catalogue_id,generation_id,parent_id,parent_is_null,parent_key,sequence,root_node_id)
  SELECT head.route,head.catalogue_id,head.generation_id,root.parent_id,root.parent_is_null,root.parent_key,
    head.head_sequence,root.root_node_id
  FROM advanced head
  CROSS JOIN LATERAL jsonb_to_recordset((SELECT sibling_root_rows FROM payload)) AS root(
    parent_id uuid,parent_is_null boolean,parent_key uuid,root_node_id uuid
  )
  RETURNING parent_key
), snapshot_row AS (
  INSERT INTO content.hosted_tree_snapshot_version
    (route,catalogue_id,generation_id,sequence,preorder_root_id,chapter_root_id,placement_count,chapter_count)
  SELECT head.route,head.catalogue_id,head.generation_id,head.head_sequence,
    write_input.preorder_root_id,write_input.chapter_root_id,write_input.placement_count,write_input.chapter_count
  FROM advanced head
  CROSS JOIN write_input
  RETURNING sequence
)
SELECT head.head_sequence::text AS sequence FROM advanced head
UNION ALL SELECT NULL::text FROM conflict
