-- migrate:up
CREATE FUNCTION semantic.write_initial_subject_label_body(
  p_route integer, p_subject uuid, p_tx uuid, p_source_revision integer, p_members jsonb,
  p_slot uuid, p_log_seq integer, p_language text, p_body jsonb, p_digest text, p_time timestamptz
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
AS $$
DECLARE
  home integer := p_route / 16;
  publication jsonb;
BEGIN
  PERFORM semantic.append_record_source_set(home, p_tx, p_source_revision, p_members);
  INSERT INTO semantic.fact (
    route, subject_id, slot_id, log_seq, operation, kind, language, property, statement_id, body,
    recorded_transaction_id, release, relation
  ) VALUES (
    p_route, p_subject, p_slot, p_log_seq, 'assert', 'label', p_language, NULL, NULL, p_body,
    p_tx, NULL, false
  );
  UPDATE semantic.partition_subjects SET visible = visible + 1 WHERE partition_no = home;
  publication := semantic.record_initial_subject_page_label(
    p_route, p_subject, p_tx::text || ':label:' || p_language, p_language, p_digest, p_time
  );
  -- A retained publication point or dependency returns to the Page owner before sealing.
  IF publication->>'stage' = 'done' THEN
    PERFORM semantic.seal_record_source_set(home, p_tx, p_source_revision);
  END IF;
  RETURN publication;
END;
$$;

-- migrate:down
DROP FUNCTION semantic.write_initial_subject_label_body(
  integer, uuid, uuid, integer, jsonb, uuid, integer, text, jsonb, text, timestamptz
);
