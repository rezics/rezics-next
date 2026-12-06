-- migrate:up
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
    PERFORM semantic.refresh_canonical_subject_name(owner.route,owner.subject_id);
    extra:=owner.changes-1;
    CONTINUE WHEN extra=0;
    -- The first update has taken the live holder and purge guards and queued
    -- erasure capture. The remaining same-image updates only repeated signals.
    UPDATE semantic.kind_type_anchor_fence SET version=version+extra
      WHERE route=owner.route AND subject_id=owner.subject_id;
    UPDATE semantic.identity_public_writer SET revision=revision+extra WHERE partition_no=owner.route/16
      RETURNING revision INTO STRICT writer_revision;
    UPDATE semantic.identity_public_dirty SET revision=writer_revision
      WHERE partition_no=owner.route/16 AND original=owner.subject_id;
    UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2*extra
      WHERE partition_no=owner.route/16;
    PERFORM nextval('semantic.search_canonical_generation') FROM generate_series(1::bigint,extra);
    -- The title-input witness already records this transaction's first update.
  END LOOP;
  RETURN NULL;
END;
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.capture_canonical_label_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner record;
BEGIN
  FOR owner IN SELECT route,subject_id,count(*) AS changes FROM changed_labels WHERE kind='label'
    GROUP BY route,subject_id ORDER BY route,subject_id
  LOOP
    PERFORM semantic.refresh_canonical_subject_name(owner.route,owner.subject_id);
    FOR i IN 2..owner.changes LOOP
      UPDATE semantic.subject SET canonical_name=canonical_name WHERE route=owner.route AND subject_id=owner.subject_id;
    END LOOP;
  END LOOP;
  RETURN NULL;
END;
$$;
