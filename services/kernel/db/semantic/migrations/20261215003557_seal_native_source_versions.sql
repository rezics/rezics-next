-- migrate:up
-- Unit cardinality and the two-version limit use exact unit_key values.
-- Only source_hash addresses a member or an inverse Source lookup.
CREATE OR REPLACE FUNCTION semantic.guard_record_source_set() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Immutable Semantic record source set'; END IF;
 IF TG_TABLE_NAME='record_source_set' THEN
  IF TG_OP='UPDATE' AND (OLD.sealed OR OLD.native_xid<>pg_current_xact_id()::text
    OR (NEW.partition_no,NEW.transaction_id,NEW.revision,NEW.native_xid,NEW.erasure_key)
      IS DISTINCT FROM (OLD.partition_no,OLD.transaction_id,OLD.revision,OLD.native_xid,OLD.erasure_key)) THEN
   RAISE EXCEPTION 'Immutable Semantic record source set';
  END IF;
 ELSE
  SELECT * INTO STRICT owner FROM semantic.record_source_set
    WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id;
  IF TG_OP<>'INSERT' OR owner.sealed OR owner.native_xid<>pg_current_xact_id()::text THEN
   RAISE EXCEPTION 'Immutable Semantic record source set membership';
  END IF;
  NEW.source_hash:=sha256(convert_to(NEW.source_key,'UTF8'));
 END IF;
 RETURN NEW;
END; $$;
DROP INDEX semantic.record_source_set_member_unit;
ALTER TABLE semantic.record_source_set_member DROP COLUMN unit_hash;

CREATE OR REPLACE FUNCTION semantic.seal_record_source_set(p_home integer, p_tx uuid, p_revision integer) RETURNS void
LANGUAGE plpgsql AS $_$
DECLARE owner semantic.record_source_set; n integer; calculated text; failure text;
BEGIN
 SELECT * INTO STRICT owner FROM semantic.record_source_set
 WHERE partition_no=p_home AND transaction_id=p_tx AND revision=p_revision FOR UPDATE;
 IF owner.sealed OR owner.native_xid<>pg_current_xact_id()::text THEN
  RAISE EXCEPTION 'Semantic record source set is not building';
 END IF;

 -- Resolve each distinct original version once. A whole contribution must
 -- include every document. A point reference covers only its own document.
 WITH members AS MATERIALIZED (
  SELECT unit_key,source_key,kind,subject_id,candidate_id,source_revision,field,language,document_id
  FROM semantic.record_source_set_member WHERE partition_no=p_home AND transaction_id=p_tx
 ), versions AS (
  SELECT kind,subject_id,candidate_id,source_revision,field,language,
   get_byte(uuid_send(subject_id),10)*256+get_byte(uuid_send(subject_id),11) AS native_route,
   bool_or(document_id IS NULL) AS whole,
   coalesce(array_agg(document_id::text) FILTER(WHERE document_id IS NOT NULL),'{}') AS documents
  FROM members GROUP BY kind,subject_id,candidate_id,source_revision,field,language
 ), resolved AS MATERIALIZED (
  SELECT v.*,
   CASE WHEN native_route/16<>p_home THEN NULL
    WHEN v.kind='terms' THEN (
     SELECT '{}'::text[] FROM semantic.fact f JOIN semantic.revision r
      ON r.route=f.route AND r.subject_id=f.subject_id AND r.recorded_transaction_id=f.recorded_transaction_id
     WHERE f.route=v.native_route AND f.subject_id=v.subject_id AND r.revision=v.source_revision
       AND f.kind=CASE v.field WHEN 'labels' THEN 'label' WHEN 'descriptions' THEN 'description' ELSE 'alias' END
       AND f.language=v.language LIMIT 1
    )
    ELSE (
     -- Only a missing candidate permits compact fallback. Both native
     -- bodies are non-null. Keep the payload local to this version.
     WITH origin AS MATERIALIZED (
      SELECT coalesce(
       (SELECT c.statement FROM semantic.candidate c
        WHERE c.route=v.native_route AND c.subject_id=v.subject_id AND c.candidate_id=v.candidate_id
          AND c.revision=v.source_revision),
       (SELECT f.body FROM semantic.fact f JOIN semantic.revision r
          ON r.route=f.route AND r.subject_id=f.subject_id AND r.recorded_transaction_id=f.recorded_transaction_id
        WHERE f.route=v.native_route AND f.subject_id=v.subject_id AND f.statement_id=v.candidate_id
          AND f.kind='statement' AND f.operation='assert' AND r.revision=v.source_revision LIMIT 1)
      ) AS body
     )
     SELECT ARRAY(
      SELECT value #>> '{}' FROM jsonb_path_query(body,'$.value.content.document') AS document(value)
      UNION ALL SELECT value #>> '{}' FROM jsonb_path_query(body,'$.qualifiers[*].value.content.document') AS document(value)
      UNION ALL SELECT value #>> '{}' FROM jsonb_path_query(body,'$.references[*].parts[*].value.content.document') AS document(value)
     ) FROM origin WHERE body IS NOT NULL
    ) END AS expected
  FROM versions v
 )
 SELECT count(DISTINCT unit_key),encode(sha256(convert_to(coalesce(string_agg(source_key,E'\n' ORDER BY source_key),''),'UTF8')),'hex'),
  (SELECT CASE WHEN native_route/16<>p_home THEN 'Semantic source is outside native command home'
      WHEN expected IS NULL AND kind='terms' THEN 'Unknown native Semantic term source'
      WHEN expected IS NULL THEN 'Unknown native Semantic contribution source'
      ELSE 'Semantic contribution source omitted or invented a native document' END
   FROM resolved WHERE expected IS NULL OR NOT (documents <@ expected AND (NOT whole OR expected <@ documents))
   ORDER BY subject_id,candidate_id,source_revision,field,language LIMIT 1)
 INTO n,calculated,failure FROM members;
 IF failure IS NOT NULL THEN RAISE EXCEPTION '%',failure; END IF;
 UPDATE semantic.record_source_set SET sealed=true,members=n,digest=calculated
 WHERE partition_no=p_home AND transaction_id=p_tx;
END; $_$;

-- migrate:down
-- Rebuild the derived bytes under the table rewrite lock. Preserve both
-- immutable guards and the actual source rows.
ALTER TABLE semantic.record_source_set_member ADD COLUMN unit_hash bytea;
ALTER TABLE semantic.record_source_set_member
 ALTER COLUMN unit_hash TYPE bytea USING sha256(convert_to(unit_key,'UTF8')),
 ALTER COLUMN unit_hash SET NOT NULL;
CREATE INDEX record_source_set_member_unit ON semantic.record_source_set_member
 (partition_no,transaction_id,unit_hash,source_revision);
CREATE OR REPLACE FUNCTION semantic.guard_record_source_set() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Immutable Semantic record source set'; END IF;
 IF TG_TABLE_NAME='record_source_set' THEN
  IF TG_OP='UPDATE' AND (OLD.sealed OR OLD.native_xid<>pg_current_xact_id()::text
    OR (NEW.partition_no,NEW.transaction_id,NEW.revision,NEW.native_xid,NEW.erasure_key)
      IS DISTINCT FROM (OLD.partition_no,OLD.transaction_id,OLD.revision,OLD.native_xid,OLD.erasure_key)) THEN
   RAISE EXCEPTION 'Immutable Semantic record source set';
  END IF;
 ELSE
  SELECT * INTO STRICT owner FROM semantic.record_source_set
    WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id;
  IF TG_OP<>'INSERT' OR owner.sealed OR owner.native_xid<>pg_current_xact_id()::text THEN
   RAISE EXCEPTION 'Immutable Semantic record source set membership';
  END IF;
  NEW.source_hash:=sha256(convert_to(NEW.source_key,'UTF8'));
  NEW.unit_hash:=sha256(convert_to(NEW.unit_key,'UTF8'));
 END IF;
 RETURN NEW;
END; $$;
CREATE OR REPLACE FUNCTION semantic.seal_record_source_set(p_home integer, p_tx uuid, p_revision integer) RETURNS void
    LANGUAGE plpgsql
    AS $_$
DECLARE owner semantic.record_source_set; member semantic.record_source_set_member; native_route integer;
 native_body jsonb; n integer; calculated text;
BEGIN
 SELECT * INTO STRICT owner FROM semantic.record_source_set
 WHERE partition_no=p_home AND transaction_id=p_tx AND revision=p_revision FOR UPDATE;
 IF owner.sealed OR owner.native_xid<>pg_current_xact_id()::text THEN
  RAISE EXCEPTION 'Semantic record source set is not building';
 END IF;
 -- Resolve each actual version once. A point reference to an original document does not
 -- assert that its entire containing snapshot was copied by this command.
 FOR member IN SELECT DISTINCT ON(subject_id,candidate_id,source_revision,field,language) *
  FROM semantic.record_source_set_member WHERE partition_no=p_home AND transaction_id=p_tx
  ORDER BY subject_id,candidate_id,source_revision,field,language,document_id NULLS FIRST LOOP
  native_route:=(get_byte(uuid_send(member.subject_id),10)*256+get_byte(uuid_send(member.subject_id),11));
  IF native_route/16<>p_home THEN RAISE EXCEPTION 'Semantic source is outside native command home'; END IF;
  IF member.kind='contribution' THEN
   SELECT c.statement INTO native_body FROM semantic.candidate c WHERE c.route=native_route
    AND c.subject_id=member.subject_id AND c.candidate_id=member.candidate_id AND c.revision=member.source_revision;
   IF NOT FOUND THEN
    SELECT f.body INTO native_body FROM semantic.fact f JOIN semantic.revision r
      ON r.route=f.route AND r.subject_id=f.subject_id AND r.recorded_transaction_id=f.recorded_transaction_id
    WHERE f.route=native_route AND f.subject_id=member.subject_id AND f.statement_id=member.candidate_id
      AND f.kind='statement' AND f.operation='assert' AND r.revision=member.source_revision LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unknown native Semantic contribution source'; END IF;
   END IF;
   IF EXISTS(
    WITH expected AS MATERIALIZED (
     SELECT value #>> '{}' AS id FROM jsonb_path_query(native_body,'$.value.content.document') AS document(value)
     UNION SELECT value #>> '{}' FROM jsonb_path_query(native_body,'$.qualifiers[*].value.content.document') AS document(value)
     UNION SELECT value #>> '{}' FROM jsonb_path_query(native_body,'$.references[*].parts[*].value.content.document') AS document(value)
    ), collected AS MATERIALIZED (
     SELECT document_id::text AS id FROM semantic.record_source_set_member m
     WHERE m.partition_no=p_home AND m.transaction_id=p_tx AND m.kind='contribution'
      AND m.subject_id=member.subject_id AND m.candidate_id=member.candidate_id
      AND m.source_revision=member.source_revision AND m.document_id IS NOT NULL
    )
    SELECT 1 FROM (
     (SELECT id FROM expected WHERE member.document_id IS NULL EXCEPT SELECT id FROM collected)
     UNION ALL (SELECT id FROM collected EXCEPT SELECT id FROM expected)) mismatch
   ) THEN RAISE EXCEPTION 'Semantic contribution source omitted or invented a native document'; END IF;
  ELSE
   IF NOT EXISTS(SELECT 1 FROM semantic.fact f JOIN semantic.revision r
    ON r.route=f.route AND r.subject_id=f.subject_id AND r.recorded_transaction_id=f.recorded_transaction_id
    WHERE f.route=native_route AND f.subject_id=member.subject_id AND r.revision=member.source_revision
      AND f.kind=CASE member.field WHEN 'labels' THEN 'label' WHEN 'descriptions' THEN 'description' ELSE 'alias' END
      AND f.language=member.language) THEN RAISE EXCEPTION 'Unknown native Semantic term source'; END IF;
  END IF;
 END LOOP;
 SELECT count(DISTINCT unit_key),encode(sha256(convert_to(coalesce(string_agg(source_key,E'\n' ORDER BY source_key),''),'UTF8')),'hex')
 INTO n,calculated FROM semantic.record_source_set_member WHERE partition_no=p_home AND transaction_id=p_tx;
 UPDATE semantic.record_source_set SET sealed=true,members=n,digest=calculated
 WHERE partition_no=p_home AND transaction_id=p_tx;
END; $_$;
