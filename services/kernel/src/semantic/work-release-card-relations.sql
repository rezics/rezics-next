-- Global release cards admit at most 20 holders and 12 properties. Each
-- selected property gets its own ordered sentinel, including empty fields.
SELECT requested.ordinal::integer AS ordinal, page.statement_id::text AS statement,
       page.slot_id::text AS slot,
       NULLIF(page.target_subject_id, '00000000-0000-0000-0000-000000000000'::uuid)::text AS target,
       page.external, page.value
FROM unnest(:routes::integer[], :subjects::uuid[], :properties::text[])
     WITH ORDINALITY AS requested(route, subject_id, property, ordinal)
JOIN LATERAL (
  SELECT l.order_key, l.target_subject_id, l.statement_id, l.slot_id, l.external, l.value
  FROM semantic.outbound_link l
  WHERE (l.route, l.subject_id) = (requested.route, requested.subject_id)
    AND l.context_id = '00000000-0000-8000-8000-000000000000'::uuid
    AND l.property = requested.property
    AND l.filter_value = '00000000-0000-0000-0000-000000000000'::uuid
    AND l.present AND l.relation
    AND (l.order_key, l.target_subject_id, l.statement_id) >
        ('' COLLATE "C", '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
  ORDER BY l.order_key, l.target_subject_id, l.statement_id
  LIMIT :page_limit::integer
) AS page ON true
ORDER BY requested.ordinal, page.order_key, page.target_subject_id, page.statement_id;
