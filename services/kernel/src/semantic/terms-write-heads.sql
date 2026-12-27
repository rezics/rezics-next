-- Both statement triggers must see the final slots. One row per changed
-- language owns the whole ordered alias array, including an empty deletion.
WITH edit AS MATERIALIZED (
  SELECT :route::integer AS route, :subject_id::uuid AS subject_id, :transaction_id::uuid AS transaction_id,
    set_config('semantic.term_edit', :transaction_id::uuid::text, true),
    set_config('semantic.term_label_witness',
      CASE WHEN :label_witness::boolean THEN :transaction_id::uuid::text ELSE '' END, true)
), heads AS MATERIALIZED (
  SELECT edit.route,edit.subject_id,edit.transaction_id,h.*
  FROM edit CROSS JOIN jsonb_to_recordset(:heads::jsonb) AS h(kind text,language text,slot_id uuid,bodies jsonb)
), facts AS (
  INSERT INTO semantic.fact(route,subject_id,slot_id,log_seq,operation,kind,language,body,recorded_transaction_id)
  SELECT h.route,h.subject_id,h.slot_id,f.seq,'assert',h.kind,h.language,f.body,h.transaction_id
  FROM heads h CROSS JOIN LATERAL jsonb_array_elements(h.bodies) WITH ORDINALITY AS f(body,seq)
)
INSERT INTO semantic.term_head(route,subject_id,kind,language,slot_id,first_seq,support_transaction_id,active)
SELECT route,subject_id,kind,language,slot_id,1,transaction_id,jsonb_array_length(bodies)>0 FROM heads
ON CONFLICT(route,subject_id,kind,language) DO UPDATE
SET slot_id=EXCLUDED.slot_id,first_seq=1,active=EXCLUDED.active;
