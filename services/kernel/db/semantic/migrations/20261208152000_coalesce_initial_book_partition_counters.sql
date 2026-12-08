-- migrate:up
CREATE OR REPLACE FUNCTION semantic.capture_canonical_label_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  owner record;
  extra bigint;
  writer_revision bigint;
  count_visible boolean;
BEGIN
  FOR owner IN SELECT route,subject_id,count(*) AS changes FROM changed_labels WHERE kind='label'
    GROUP BY route,subject_id ORDER BY route,subject_id
  LOOP
    count_visible:=false;
    IF TG_TABLE_NAME='term_head' AND TG_OP='INSERT'
      AND current_setting('semantic.canonical_book_birth',true)=owner.subject_id::text
      AND semantic.close_seeded_book_canonical_name(owner.route,owner.subject_id) THEN
      extra:=owner.changes;
      count_visible:=owner.changes=1
        AND current_setting('semantic.initial_label_subject',true)=owner.subject_id::text;
    ELSE
      PERFORM semantic.refresh_canonical_subject_name(owner.route,owner.subject_id);
      extra:=owner.changes-1;
    END IF;
    CONTINUE WHEN extra=0;
    -- Each label still advances the native witnesses. The holder and purge
    -- boundary and deferred Source capture have already been established.
    UPDATE semantic.kind_type_anchor_fence SET version=version+extra
      WHERE route=owner.route AND subject_id=owner.subject_id;
    UPDATE semantic.identity_public_writer SET revision=revision+extra WHERE partition_no=owner.route/16
      RETURNING revision INTO STRICT writer_revision;
    UPDATE semantic.identity_public_dirty SET revision=writer_revision
      WHERE partition_no=owner.route/16 AND original=owner.subject_id;
    IF count_visible THEN
      UPDATE semantic.partition_subjects
        SET canonical_generation=canonical_generation+2*extra, visible=visible+1
        WHERE partition_no=owner.route/16;
      IF FOUND THEN PERFORM set_config('semantic.initial_label_subject','',true); END IF;
    ELSE
      UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2*extra
        WHERE partition_no=owner.route/16;
    END IF;
    PERFORM nextval('semantic.search_canonical_generation') FROM generate_series(1::bigint,extra);
    -- The title-input witness already records this transaction's Subject write.
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.write_initial_subject_label_body(p_route integer, p_subject uuid, p_tx uuid, p_source_revision integer, p_members jsonb, p_slot uuid, p_log_seq integer, p_language text, p_body jsonb, p_digest text, p_time timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE
  home integer := p_route / 16;
  publication jsonb;
  seeded_book boolean := current_setting('semantic.canonical_book_birth',true)=p_subject::text;
  previous_subject text;
  counted boolean := false;
BEGIN
  PERFORM semantic.append_record_source_set(home, p_tx, p_source_revision, p_members);
  IF seeded_book THEN
    previous_subject := current_setting('semantic.initial_label_subject',true);
    PERFORM set_config('semantic.initial_label_subject',p_subject::text,true);
  END IF;
  INSERT INTO semantic.fact (
    route, subject_id, slot_id, log_seq, operation, kind, language, property, statement_id, body,
    recorded_transaction_id, release, relation
  ) VALUES (
    p_route, p_subject, p_slot, p_log_seq, 'assert', 'label', p_language, NULL, NULL, p_body,
    p_tx, NULL, false
  );
  IF seeded_book THEN
    -- The exact canonical label close can take the visible increment with its home update.
    counted := current_setting('semantic.initial_label_subject',true)='';
    PERFORM set_config('semantic.initial_label_subject',coalesce(previous_subject,''),true);
  END IF;
  IF NOT counted THEN
    UPDATE semantic.partition_subjects SET visible = visible + 1 WHERE partition_no = home;
  END IF;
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
CREATE OR REPLACE FUNCTION semantic.capture_canonical_label_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  owner record;
  extra bigint;
  writer_revision bigint;
BEGIN
  FOR owner IN SELECT route,subject_id,count(*) AS changes FROM changed_labels WHERE kind='label'
    GROUP BY route,subject_id ORDER BY route,subject_id
  LOOP
    IF TG_TABLE_NAME='term_head' AND TG_OP='INSERT'
      AND current_setting('semantic.canonical_book_birth',true)=owner.subject_id::text
      AND semantic.close_seeded_book_canonical_name(owner.route,owner.subject_id) THEN
      extra:=owner.changes;
    ELSE
      PERFORM semantic.refresh_canonical_subject_name(owner.route,owner.subject_id);
      extra:=owner.changes-1;
    END IF;
    CONTINUE WHEN extra=0;
    -- Each label still advances the native witnesses. The holder and purge
    -- boundary and deferred Source capture have already been established.
    UPDATE semantic.kind_type_anchor_fence SET version=version+extra
      WHERE route=owner.route AND subject_id=owner.subject_id;
    UPDATE semantic.identity_public_writer SET revision=revision+extra WHERE partition_no=owner.route/16
      RETURNING revision INTO STRICT writer_revision;
    UPDATE semantic.identity_public_dirty SET revision=writer_revision
      WHERE partition_no=owner.route/16 AND original=owner.subject_id;
    UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2*extra
      WHERE partition_no=owner.route/16;
    PERFORM nextval('semantic.search_canonical_generation') FROM generate_series(1::bigint,extra);
    -- The title-input witness already records this transaction's Subject write.
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.write_initial_subject_label_body(p_route integer, p_subject uuid, p_tx uuid, p_source_revision integer, p_members jsonb, p_slot uuid, p_log_seq integer, p_language text, p_body jsonb, p_digest text, p_time timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql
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
