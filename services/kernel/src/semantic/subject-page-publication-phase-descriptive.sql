-- Give both ordered inputs their own native seek. Only the union consumes
-- the shared allowance. Keep the extra source key free of payload columns.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id,
         :after_slot::uuid AS after_slot, :after_seq::integer AS after_seq
), subject_page_source_window_descriptive AS MATERIALIZED (
  (SELECT term.slot_id, term.log_seq
   FROM input i CROSS JOIN LATERAL semantic.read_current_subject_terms(i.route, i.subject_id) term
   WHERE NOT term.relation AND (term.slot_id, term.log_seq) > (i.after_slot, i.after_seq)
   ORDER BY term.slot_id, term.log_seq)
  UNION ALL
  (SELECT f.slot_id, f.log_seq
   FROM input i JOIN semantic.fact f ON (f.route, f.subject_id) = (i.route, i.subject_id)
   WHERE f.kind = 'statement' AND NOT f.relation
     AND (f.slot_id, f.log_seq) > (i.after_slot, i.after_seq)
   ORDER BY f.slot_id, f.log_seq)
  ORDER BY slot_id, log_seq LIMIT :limit::integer
)
SELECT w.slot_id::text, w.log_seq, f.kind, f.language, f.property, f.statement_id::text
FROM subject_page_source_window_descriptive w CROSS JOIN input i
CROSS JOIN LATERAL (
  SELECT kind, language, property, statement_id FROM semantic.fact
  WHERE (route, subject_id, slot_id, log_seq) = (i.route, i.subject_id, w.slot_id, w.log_seq)
  LIMIT 1
) f
ORDER BY w.slot_id, w.log_seq;
