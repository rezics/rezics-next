-- migrate:up
-- The caller owns this Serializable command and its building Source set.
CREATE FUNCTION semantic.append_initial_book_term(
  p_home integer, p_command uuid, p_set_revision integer, p_members jsonb,
  p_route integer, p_subject uuid, p_slot uuid, p_log_seq integer, p_label text
) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER AS $term$
BEGIN
  PERFORM semantic.append_record_source_set(p_home, p_command, p_set_revision, p_members);
  INSERT INTO semantic.fact (
    route, subject_id, slot_id, log_seq, operation, kind, language, property, statement_id, body,
    recorded_transaction_id, release, relation
  ) VALUES (p_route, p_subject, p_slot, p_log_seq, 'assert', 'label', 'en', NULL, NULL,
            to_jsonb(p_label), p_command, NULL, false);
  UPDATE semantic.partition_subjects SET visible = visible + 1 WHERE partition_no = p_home;
END;
$term$;

-- migrate:down
DROP FUNCTION semantic.append_initial_book_term(integer,uuid,integer,jsonb,integer,uuid,uuid,integer,text);
