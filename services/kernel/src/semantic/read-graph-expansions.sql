-- Keep a single budget across logical homes, in stable home, node, property and direction order.
-- Index the two small inputs directly so an empty branch never rescans a materialized request list.
WITH RECURSIVE input AS NOT MATERIALIZED (
  SELECT :frontier::jsonb AS nodes, :branches::jsonb AS branches,
         jsonb_array_length(:branches::jsonb) AS width,
         jsonb_array_length(:frontier::jsonb) * jsonb_array_length(:branches::jsonb) AS total,
         :limit::integer AS page_size
),
walk AS (
  SELECT 0::integer AS step, :edge_budget::integer AS remaining, '[]'::jsonb AS page_rows
  UNION ALL
  SELECT walk.step + 1,
         walk.remaining - LEAST(input.page_size, walk.remaining, page.fetched_count),
         page.rows
  FROM walk
  CROSS JOIN input
  CROSS JOIN LATERAL jsonb_to_record(input.nodes -> (walk.step / input.width))
    AS node(id uuid, route integer, home integer)
  CROSS JOIN LATERAL jsonb_to_record(input.branches -> (walk.step % input.width))
    AS branch(property text, direction text)
  CROSS JOIN LATERAL (
    SELECT COALESCE(
             jsonb_agg(
               jsonb_build_object(
                 'other', edge.other_id::text,
                 'statement', edge.statement_id::text,
                 'orderKey', edge.order_key
               ) ORDER BY edge.order_key COLLATE "C", edge.sort_subject_id, edge.statement_id
             ),
             '[]'::jsonb
           ) AS rows,
           COUNT(*)::integer AS fetched_count
    FROM (
      (
        SELECT NULLIF(link.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid) AS other_id,
               link.target_subject_id AS sort_subject_id,
               link.statement_id,
               link.order_key
        FROM semantic.outbound_link AS link
        WHERE branch.direction = 'out'
          AND link.context_id = '00000000-0000-8000-8000-000000000000'::uuid
          AND link.route >= node.home * 16 AND link.route < (node.home + 1) * 16
          AND link.route = node.route AND link.subject_id = node.id
          AND link.present AND link.relation AND link.property = branch.property
          AND link.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
        ORDER BY link.order_key, link.target_subject_id, link.statement_id
        LIMIT LEAST(input.page_size + 1, walk.remaining + 1)
      )
      UNION ALL
      (
        SELECT link.source_subject_id AS other_id,
               link.source_subject_id AS sort_subject_id,
               link.statement_id,
               link.order_key
        FROM semantic.inbound_link AS link
        WHERE branch.direction = 'in'
          AND link.context_id = '00000000-0000-8000-8000-000000000000'::uuid
          AND link.route >= node.home * 16 AND link.route < (node.home + 1) * 16
          AND link.route = node.route AND link.subject_id = node.id
          AND link.present AND link.property = branch.property
          AND link.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
        ORDER BY link.order_key, link.source_subject_id, link.statement_id
        LIMIT LEAST(input.page_size + 1, walk.remaining + 1)
      )
    ) AS edge
  ) AS page
  WHERE walk.step < input.total AND walk.remaining > 0
)
SELECT step - 1 AS ordinal, page_rows
FROM walk
WHERE jsonb_array_length(page_rows) > 0
ORDER BY step;
