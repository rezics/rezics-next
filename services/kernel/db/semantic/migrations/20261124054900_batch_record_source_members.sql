-- migrate:up
CREATE OR REPLACE FUNCTION semantic.append_record_source_set(p_home integer, p_tx uuid, p_revision integer, p_input jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set; n integer; revisions integer;
BEGIN
 SELECT * INTO STRICT owner FROM semantic.record_source_set
 WHERE partition_no=p_home AND transaction_id=p_tx AND revision=p_revision FOR UPDATE;
 IF owner.sealed OR owner.native_xid<>pg_current_xact_id()::text THEN
  RAISE EXCEPTION 'Semantic record source set is not building';
 END IF;
 IF jsonb_array_length(p_input)>512 THEN RAISE EXCEPTION 'Semantic source append exceeds 512 inputs'; END IF;
 INSERT INTO semantic.record_source_set_member(partition_no,transaction_id,unit_key,source_key,kind,
    subject_id,candidate_id,source_revision,document_id,field,language)
 SELECT p_home,p_tx,entry->>'unit',entry->>'key',entry->>'kind',(entry->>'subject')::uuid,
    (entry->>'candidate')::uuid,(entry->>'revision')::integer,(entry->>'document')::uuid,
    entry->>'field',entry->>'language'
 FROM jsonb_array_elements(p_input) WITH ORDINALITY AS input(entry,ordinal)
 ORDER BY ordinal ON CONFLICT DO NOTHING;
 -- Verify all original keys after the insert is visible, including any digest conflict.
 IF EXISTS (SELECT FROM jsonb_array_elements(p_input) AS input(entry)
   WHERE NOT EXISTS (SELECT FROM semantic.record_source_set_member m
     WHERE m.partition_no=p_home AND m.transaction_id=p_tx
       AND m.source_hash=sha256(convert_to(entry->>'key','UTF8')) AND m.source_key=entry->>'key')) THEN
   RAISE EXCEPTION 'Semantic source key collision';
 END IF;
 SELECT count(*),max(versions) INTO n,revisions FROM (
   SELECT count(DISTINCT source_revision) AS versions FROM semantic.record_source_set_member
   WHERE partition_no=p_home AND transaction_id=p_tx GROUP BY unit_key
 ) AS units;
 IF n>512 THEN RAISE EXCEPTION 'Semantic command exceeds the existing 512 source-member bound'; END IF;
 IF revisions>2 THEN RAISE EXCEPTION 'Semantic source unit exceeds an old/current pair'; END IF;
END; $$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.append_record_source_set(p_home integer, p_tx uuid, p_revision integer, p_input jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set; entry jsonb; n integer; revisions integer;
BEGIN
 SELECT * INTO STRICT owner FROM semantic.record_source_set
 WHERE partition_no=p_home AND transaction_id=p_tx AND revision=p_revision FOR UPDATE;
 IF owner.sealed OR owner.native_xid<>pg_current_xact_id()::text THEN
  RAISE EXCEPTION 'Semantic record source set is not building';
 END IF;
 IF jsonb_array_length(p_input)>512 THEN RAISE EXCEPTION 'Semantic source append exceeds 512 inputs'; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_input) LOOP
  INSERT INTO semantic.record_source_set_member(partition_no,transaction_id,unit_key,source_key,kind,
    subject_id,candidate_id,source_revision,document_id,field,language)
  VALUES(p_home,p_tx,entry->>'unit',entry->>'key',entry->>'kind',(entry->>'subject')::uuid,
    (entry->>'candidate')::uuid,(entry->>'revision')::integer,(entry->>'document')::uuid,
    entry->>'field',entry->>'language') ON CONFLICT DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM semantic.record_source_set_member WHERE partition_no=p_home AND transaction_id=p_tx
   AND source_hash=sha256(convert_to(entry->>'key','UTF8')) AND source_key=entry->>'key') THEN
   RAISE EXCEPTION 'Semantic source key collision';
  END IF;
 END LOOP;
 SELECT count(DISTINCT unit_key) INTO n FROM semantic.record_source_set_member
 WHERE partition_no=p_home AND transaction_id=p_tx;
 IF n>512 THEN RAISE EXCEPTION 'Semantic command exceeds the existing 512 source-member bound'; END IF;
 -- One old/current pair per actual contribution/document reference or term field/language unit.
 SELECT max(versions) INTO revisions FROM (
  SELECT count(DISTINCT source_revision) versions FROM semantic.record_source_set_member
  WHERE partition_no=p_home AND transaction_id=p_tx GROUP BY unit_key
 ) counted;
 IF revisions>2 THEN RAISE EXCEPTION 'Semantic source unit exceeds an old/current pair'; END IF;
END; $$;
