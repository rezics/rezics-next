-- One bounded primary-key lookup per (route, target) across the selected page.
SELECT requested.target_id AS "targetId",
       stored.kind,
       stored.count,
       stored.source_epoch AS "sourceEpoch",
       stored.source_position AS "sourcePosition"
FROM unnest(:target_ids::uuid[], :routes::integer[]) AS requested(target_id, route)
JOIN LATERAL (
  SELECT count_row.kind, count_row.count, count_row.source_epoch, count_row.source_position
  FROM content.reaction_total AS count_row
  WHERE count_row.route = requested.route
    AND count_row.target_id = requested.target_id
  ORDER BY count_row.kind
  LIMIT 7
) AS stored ON true;
