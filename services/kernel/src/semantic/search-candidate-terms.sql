SELECT wanted.id::text AS id, fact.kind, fact.language, fact.operation, fact.body
FROM unnest(:routes::integer[], :subject_ids::uuid[]) AS wanted(route, id)
CROSS JOIN LATERAL (
  SELECT f.kind, f.language, f.operation, f.body, f.slot_id, f.log_seq
  FROM semantic.current_term_fact f
  WHERE (f.route, f.subject_id) = (wanted.route, wanted.id) AND f.kind <> 'statement'
  ORDER BY f.slot_id, f.log_seq LIMIT :term_limit::integer
) fact
ORDER BY wanted.id, fact.slot_id, fact.log_seq;
