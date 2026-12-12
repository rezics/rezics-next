SELECT requested.id::text AS id, representatives.slot_id::text AS slot_id, representatives.ordinal
FROM jsonb_to_recordset(:subjects::jsonb) AS requested(route integer, partition_no integer, id uuid)
CROSS JOIN LATERAL (
  SELECT payload.slot_id,
         row_number() OVER (ORDER BY ordered.order_key, ordered.target_subject_id, ordered.statement_id)::integer AS ordinal
  FROM (
    -- The present-key index covers the ordered window. Asking it for slot_id
    -- too early can scan unrelated statements for every empty holder.
    SELECT route, subject_id, context_id, property, filter_value, order_key, target_subject_id, statement_id
    FROM semantic.outbound_link
    WHERE route = requested.route AND subject_id = requested.id
      AND context_id = '00000000-0000-8000-8000-000000000000'::uuid
      AND property = 'rezics:representativeEdition'
      AND filter_value = '00000000-0000-0000-0000-000000000000'::uuid AND present
      AND requested.route >= requested.partition_no * 16 AND requested.route < (requested.partition_no + 1) * 16
      AND (order_key, target_subject_id, statement_id) >=
          ('' COLLATE "C", '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
    ORDER BY order_key, target_subject_id, statement_id
    LIMIT 12
  ) AS ordered
  JOIN LATERAL (
    SELECT slot_id FROM semantic.outbound_link
    WHERE (route, subject_id, context_id, property, filter_value) =
          (ordered.route, ordered.subject_id, ordered.context_id, ordered.property, ordered.filter_value)
      AND (order_key, target_subject_id, statement_id) BETWEEN
          (ordered.order_key, ordered.target_subject_id, ordered.statement_id) AND
          (ordered.order_key, ordered.target_subject_id, ordered.statement_id)
    LIMIT 1
  ) AS payload ON true
) AS representatives;
