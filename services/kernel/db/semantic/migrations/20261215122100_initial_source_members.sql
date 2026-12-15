-- migrate:up
-- A newly authored version has one reverse address per unit through its immutable first revision.
-- Preserve independent membership and erasure identities inside the source set itself.
CREATE TYPE semantic.initial_source_member AS (
	unit_key text,
	source_key text,
	subject_id uuid,
	candidate_id uuid,
	field text,
	language text,
	erasure_key bigint
);

ALTER TABLE semantic.record_source_set ADD COLUMN initial_sources semantic.initial_source_member[];

CREATE OR REPLACE FUNCTION semantic.write_initial_book_body(p_home integer, p_route integer, p_subject uuid, p_tx uuid, p_revision integer, p_members jsonb, p_facts jsonb, p_routes integer[], p_targets uuid[], p_homes integer[], p_candidates uuid[]) RETURNS TABLE(generation text, readiness text, change_position text, completed_position text, public_effective_at text, evidence text, witnesses jsonb, direct boolean)
    LANGUAGE plpgsql
    AS $$
DECLARE
  previous_subject text;
  counted boolean := false;
  page semantic.subject_page_publication;
  initial semantic.initial_source_member[];
BEGIN
  IF p_home IS DISTINCT FROM p_route / 16 OR (p_members IS NULL) <> (p_facts IS NULL)
    OR cardinality(p_targets)>256 OR cardinality(p_candidates)>512
    OR cardinality(p_routes)<>cardinality(p_targets) OR cardinality(p_homes)<>cardinality(p_targets) THEN
    RAISE EXCEPTION 'Invalid initial Book Page inputs' USING ERRCODE='23514';
  END IF;

  -- Documents and non-native writers have already appended their members and facts.
  IF p_facts IS NOT NULL THEN
    IF jsonb_array_length(p_facts) NOT BETWEEN 1 AND 256 THEN
      RAISE EXCEPTION 'Invalid initial Book Fact count' USING ERRCODE='23514';
    END IF;
    IF jsonb_array_length(p_members) BETWEEN 1 AND 6
       AND jsonb_array_length(p_members)=jsonb_array_length(p_facts)
       AND octet_length(p_members::text)<=4096 THEN
      SELECT array_agg(ROW(entry->>'unit',entry->>'key',p_subject,(entry->>'candidate')::uuid,
                           entry->>'field',entry->>'language',NULL)::semantic.initial_source_member
                       ORDER BY ordinal)
      INTO initial
      FROM jsonb_array_elements(p_members) WITH ORDINALITY AS input(entry,ordinal)
      WHERE entry->>'subject'=p_subject::text AND entry->>'revision'='1'
        AND entry->>'document' IS NULL AND
        ((entry->>'kind'='terms' AND entry->>'candidate' IS NULL AND entry->>'language' IS NOT NULL
          AND entry->>'field' IN ('labels','aliases','descriptions')) OR
         (entry->>'kind'='contribution' AND entry->>'candidate' IS NOT NULL
          AND entry->>'field' IS NULL AND entry->>'language' IS NULL))
      HAVING count(*)=jsonb_array_length(p_members) AND count(DISTINCT entry->>'unit')=count(*)
         AND count(DISTINCT entry->>'key')=count(*);
    END IF;
    IF initial IS NOT NULL THEN
      UPDATE semantic.record_source_set s SET initial_sources=initial
        WHERE (s.partition_no,s.transaction_id,s.revision)=(p_home,p_tx,p_revision)
          AND s.initial_sources IS NULL AND NOT s.sealed AND s.native_xid=pg_current_xact_id()::text
          AND NOT EXISTS(SELECT FROM semantic.record_source_set_member m
                         WHERE (m.partition_no,m.transaction_id)=(p_home,p_tx));
      IF NOT FOUND THEN initial:=NULL; END IF;
    END IF;
    IF initial IS NULL THEN
      PERFORM semantic.append_record_source_set(p_home,p_tx,p_revision,p_members);
    END IF;
    previous_subject := current_setting('semantic.initial_label_subject',true);
    PERFORM set_config('semantic.initial_label_subject',p_subject::text,true);
    INSERT INTO semantic.fact (
      route,subject_id,slot_id,log_seq,operation,kind,language,property,statement_id,body,
      recorded_transaction_id,release,relation
    )
    SELECT p_route,p_subject,f.slot_id,f.log_seq,f.operation,f.kind,f.language,f.property,f.statement_id,
           f.body,p_tx,f.release,coalesce(f.relation,false)
    FROM jsonb_to_recordset(p_facts) AS f(
      slot_id uuid, log_seq integer, operation text, kind text, language text,
      property text, statement_id uuid, body jsonb, release text, relation boolean
    );
    -- Only the verified canonical close consumes the visibility increment.
    counted := current_setting('semantic.initial_label_subject',true)='';
    PERFORM set_config('semantic.initial_label_subject',coalesce(previous_subject,''),true);
  END IF;

  IF NOT counted THEN
    UPDATE semantic.partition_subjects SET visible=visible+1 WHERE partition_no=p_home;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing initial Book home'; END IF;
  END IF;
  INSERT INTO semantic.subject_page_publication (route,subject_id,readiness)
    VALUES (p_route,p_subject,'ready')
    ON CONFLICT (route,subject_id) DO UPDATE SET readiness='ready'
    RETURNING * INTO STRICT page;
  PERFORM semantic.seal_record_source_set(p_home,p_tx,p_revision);

  -- Read after the Fact triggers, including any newly attached Page Source.
  -- Keep direct visibility and redirect checks for every target.
  RETURN QUERY
  SELECT page.generation::text,page.readiness,page.change_position::text,page.completed_position::text,
         page.public_effective_at::text,page.evidence,page.witnesses,
         NOT EXISTS (
           SELECT FROM unnest(p_routes,p_targets,p_homes) AS target(route,id,home)
           LEFT JOIN LATERAL (
             SELECT s.subject_id FROM semantic.subject s
             WHERE (s.route,s.subject_id)=(target.route,target.id)
               AND s.route>=target.home*16 AND s.route<(target.home+1)*16 AND s.visibility='visible'
             LIMIT 1
           ) visible ON true
           LEFT JOIN LATERAL (
             SELECT r.target FROM semantic.redirect r
             WHERE (r.route,r.subject_id)=(target.route,target.id)
               AND r.route>=target.home*16 AND r.route<(target.home+1)*16
             ORDER BY r.sequence DESC LIMIT 1
           ) redirect ON true
           WHERE visible.subject_id IS NULL OR redirect.target IS NOT NULL
         ) AND NOT EXISTS (
           SELECT FROM unnest(p_candidates) AS candidate(id)
           CROSS JOIN LATERAL (
             SELECT FROM semantic.subject_page_source s
             WHERE (s.route,s.subject_id,s.candidate_id)=(p_route,p_subject,candidate.id)
               AND s.route>=p_home*16 AND s.route<(p_home+1)*16
             LIMIT 1
           ) owner
         );
END;
$$;

CREATE OR REPLACE FUNCTION semantic.guard_record_source_set() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set; first_id uuid; initial semantic.initial_source_member[];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Immutable Semantic record source set'; END IF;
 IF TG_TABLE_NAME='record_source_set' THEN
  IF TG_OP='INSERT' THEN
   IF NEW.initial_sources IS NOT NULL THEN
    RAISE EXCEPTION 'An initial Source must belong to the current original' USING ERRCODE='23514';
   END IF;
   RETURN NEW;
  END IF;
  IF NEW.initial_sources IS DISTINCT FROM OLD.initial_sources THEN
   first_id:=(NEW.initial_sources[1]).subject_id;
   IF OLD.initial_sources IS NOT NULL OR NEW.sealed OR cardinality(NEW.initial_sources) NOT BETWEEN 1 AND 6
       OR array_ndims(NEW.initial_sources)<>1 OR array_lower(NEW.initial_sources,1)<>1
       OR first_id IS NULL OR pg_column_size(NEW.initial_sources)>4096
       OR NOT EXISTS (
         SELECT FROM semantic.revision r WHERE r.route=get_byte(uuid_send(first_id),10)*256+get_byte(uuid_send(first_id),11)
           AND r.route/16=NEW.partition_no AND r.subject_id=first_id AND r.revision=1 AND r.kind='create'
           AND r.recorded_transaction_id=NEW.transaction_id AND r.xmin::text=pg_current_xact_id()::text)
       OR EXISTS (SELECT FROM semantic.record_source_set_member m
           WHERE (m.partition_no,m.transaction_id)=(NEW.partition_no,NEW.transaction_id)) THEN
    RAISE EXCEPTION 'Invalid initial Semantic Source owner' USING ERRCODE='23514';
   END IF;
   -- Each reverse key names this exact version. A role has a separate,
   -- database-allocated address even when it occupies the same physical row.
   SELECT array_agg(ROW(u.unit_key,u.source_key,u.subject_id,u.candidate_id,u.field,u.language,
                        nextval('semantic.erasure_record_key'))::semantic.initial_source_member ORDER BY u.ordinality)
     INTO initial FROM unnest(NEW.initial_sources) WITH ORDINALITY u
    WHERE u.erasure_key IS NULL AND u.subject_id=first_id AND (
     (u.candidate_id IS NULL AND u.field IN ('labels','descriptions','aliases')
      AND u.language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$'
      AND u.unit_key=format('["terms","%s","%s",%s]',first_id,u.field,to_json(u.language))
      AND u.source_key=format('["terms","%s",1,"%s",%s]',first_id,u.field,to_json(u.language))) OR
     (u.candidate_id IS NOT NULL AND u.field IS NULL AND u.language IS NULL
      AND u.unit_key=format('["contribution","%s","%s",null]',first_id,u.candidate_id)
      AND u.source_key=format('["contribution","%s","%s",1,null]',first_id,u.candidate_id)
      AND NOT EXISTS (SELECT FROM semantic.candidate c WHERE c.route=NEW.partition_no*16+
          (get_byte(uuid_send(first_id),11)%16) AND c.subject_id=first_id AND c.candidate_id=u.candidate_id AND c.revision=1)))
   HAVING count(*)=cardinality(NEW.initial_sources) AND count(DISTINCT u.unit_key)=count(*);
   IF initial IS NULL THEN RAISE EXCEPTION 'Invalid initial Semantic Source membership' USING ERRCODE='23514'; END IF;
   NEW.initial_sources:=initial;
  END IF;
  IF TG_OP='UPDATE' AND (OLD.sealed OR OLD.native_xid<>pg_current_xact_id()::text
    OR (NEW.partition_no,NEW.transaction_id,NEW.revision,NEW.native_xid,NEW.erasure_key)
      IS DISTINCT FROM (OLD.partition_no,OLD.transaction_id,OLD.revision,OLD.native_xid,OLD.erasure_key)) THEN
   RAISE EXCEPTION 'Immutable Semantic record source set';
  END IF;
 ELSE
  SELECT * INTO STRICT owner FROM semantic.record_source_set
    WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id;
  IF TG_OP<>'INSERT' OR owner.sealed OR owner.initial_sources IS NOT NULL OR owner.native_xid<>pg_current_xact_id()::text THEN
   RAISE EXCEPTION 'Immutable Semantic record source set membership';
  END IF;
  NEW.source_hash:=sha256(convert_to(NEW.source_key,'UTF8'));
 END IF;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.require_record_source_member() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set; v_revision integer; v_candidate uuid; v_kind text; v_field text; v_language text;
BEGIN
 SELECT * INTO owner FROM semantic.record_source_set
 WHERE partition_no=NEW.route/16 AND native_xid=pg_current_xact_id()::text;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='candidate' THEN
  v_revision:=NEW.revision; v_candidate:=NEW.candidate_id; v_kind:='contribution';
 ELSE
  IF NEW.operation='expand' THEN RETURN NEW; END IF;
  SELECT r.revision INTO v_revision FROM semantic.revision r WHERE r.route=NEW.route
   AND r.subject_id=NEW.subject_id AND r.recorded_transaction_id=NEW.recorded_transaction_id;
  v_candidate:=NEW.statement_id; v_language:=NEW.language;
  v_kind:=CASE WHEN NEW.kind='statement' THEN 'contribution' ELSE 'terms' END;
  v_field:=CASE NEW.kind WHEN 'label' THEN 'labels' WHEN 'description' THEN 'descriptions' WHEN 'alias' THEN 'aliases' END;
 END IF;
 IF owner.initial_sources IS NOT NULL THEN
  IF TG_TABLE_NAME<>'fact' THEN
   RAISE EXCEPTION 'An initial Semantic Source cannot admit a later candidate' USING ERRCODE='23514';
  ELSIF v_revision=1 AND NEW.recorded_transaction_id=owner.transaction_id AND EXISTS(
    SELECT FROM unnest(owner.initial_sources) m
      WHERE m.subject_id=NEW.subject_id AND m.candidate_id IS NOT DISTINCT FROM v_candidate
        AND ((v_kind='contribution' AND m.candidate_id IS NOT NULL)
          OR (v_kind='terms' AND m.field=v_field AND m.language=v_language))) THEN
   RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Semantic record source set omitted an actual native source unit' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM semantic.record_source_set_member m WHERE m.partition_no=owner.partition_no
  AND m.transaction_id=owner.transaction_id AND m.kind=v_kind AND m.subject_id=NEW.subject_id
  AND m.source_revision=v_revision AND m.candidate_id IS NOT DISTINCT FROM v_candidate
  AND ((v_kind='contribution' AND m.document_id IS NULL) OR (v_kind='terms' AND m.field=v_field AND m.language=v_language))) THEN
  RAISE EXCEPTION 'Semantic record source set omitted an actual native source unit' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.seal_record_source_set(p_home integer, p_tx uuid, p_revision integer) RETURNS void
    LANGUAGE plpgsql
    AS $_$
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
  UNION ALL
  SELECT m.unit_key COLLATE "C",m.source_key COLLATE "C",
    CASE WHEN m.candidate_id IS NULL THEN 'terms' ELSE 'contribution' END,m.subject_id,m.candidate_id,
    1,m.field,m.language,NULL::uuid
  FROM unnest(owner.initial_sources) m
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

CREATE OR REPLACE FUNCTION semantic.capture_original_roles() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  p_home integer:=NEW.partition_no;
  p_tx uuid:=NEW.transaction_id;
  xid_now text := pg_current_xact_id()::text;
  origin record;
  home_route integer;
  head record;
  items semantic.original_role_image[];
  basis_key bigint;
  installed_key bigint;
  part semantic.erasure_original;
BEGIN
  IF NEW.continuation IS NOT NULL THEN
    RAISE EXCEPTION 'A Semantic original continuation must be derived at capture' USING ERRCODE='23514';
  END IF;
  -- The native transaction fixes the only possible Subject address. Keep
  -- each witness on its primary key, including when the planner first
  -- encounters a newly populated home.
  SELECT c.position,c.epoch,
         (SELECT b.principal_id FROM editorial.write_basis b
          WHERE (b.partition_no,b.transaction_id)=(p_home,p_tx)
            AND (b.epoch,b.position)=(c.epoch,c.position)
            AND b.principal_kind='account' AND b.requested_by IS NULL
            AND b.principal_id NOT IN ('00000000-0000-0000-0000-000000000000','00000000-0000-8000-8000-000000000001')
            AND b.xmin::text=xid_now) AS actor,
         (SELECT ss.erasure_key FROM semantic.record_source_set ss
          WHERE (ss.partition_no,ss.transaction_id)=(p_home,p_tx)
            AND ss.sealed AND ss.native_xid=xid_now AND ss.members<=6) AS set_key,
         (SELECT o.subject::uuid FROM core.outbox o
          WHERE (o.partition_no,o.position,o.event_seq)=(p_home,c.position,0)
            AND (o.epoch,o.type,o.payload_state)=(c.epoch,'com.rezics.subject.created.v1','present')
            AND o.xmin::text=xid_now) AS item
    INTO origin
    FROM semantic.erasure_source_commit c
   WHERE (c.partition_no,c.transaction_id)=(p_home,p_tx) AND c.xmin::text=xid_now
     AND EXISTS (SELECT FROM core.partition h WHERE (h.partition_no,h.epoch,h.position)=(p_home,c.epoch,c.position)
                   AND h.write_state='active' AND h.xmin::text=xid_now);
  IF NOT FOUND OR origin.actor IS NULL OR origin.set_key IS NULL OR origin.item IS NULL
    THEN RETURN NULL; END IF;
  home_route:=get_byte(uuid_send(origin.item),10)*256+get_byte(uuid_send(origin.item),11);
  IF home_route/16<>p_home
     OR NOT EXISTS (SELECT FROM core.receipt r
                    WHERE (r.partition_no,r.principal_kind,r.principal_id,r.command_kind,r.idempotency_key)=
                      (p_home,'account',origin.actor,'subject.create',current_setting('semantic.birth_receipt',true))
                      AND (r.transaction_id,r.epoch,r.position,r.payload_state)=(p_tx,origin.epoch,origin.position,'present')
                      AND r.xmin::text=xid_now)
     OR EXISTS (SELECT FROM semantic.erasure_source_seal WHERE partition_no=p_home AND account_id=origin.actor)
     OR EXISTS (SELECT FROM semantic.erasure_home WHERE partition_no=p_home AND account_id=origin.actor)
    THEN RETURN NULL; END IF;
  SELECT origin.actor, origin.item, home_route AS route, origin.position, origin.set_key,
         r.erasure_key AS revision_key, r.release,
         (SELECT s.erasure_key FROM semantic.subject s
          WHERE (s.route,s.subject_id)=(home_route,origin.item) AND s.recorded_transaction_id=p_tx
            AND s.xmin::text=xid_now) AS subject_key,
         m.terminal,m.epoch AS identity_epoch,m.erasure_key AS mapping_key,
         (SELECT g.erasure_key FROM semantic.identity_epoch_home_gate g
          WHERE (g.route,g.destination,g.original)=(home_route,origin.item,origin.item)
            AND g.recorded_transaction_id=p_tx AND g.xmin::text=xid_now
            AND g.terminal=origin.item AND m.epoch=g.epoch) AS gate_key
    INTO head
    FROM semantic.revision r, semantic.identity_epoch_mapping m
   WHERE (r.route,r.subject_id,r.revision)=(home_route,origin.item,1)
     AND r.recorded_transaction_id=p_tx AND r.kind='create' AND r.xmin::text=xid_now
     AND (m.route,m.original)=(home_route,origin.item)
     AND m.recorded_transaction_id=p_tx AND m.terminal=origin.item AND m.xmin::text=xid_now;
  IF NOT FOUND OR head.subject_key IS NULL OR head.gate_key IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM semantic.erasure_source_role
      WHERE (partition_no,transaction_id,account_id,role)=(p_home,p_tx,head.actor,'operator') AND xmin::text=xid_now)
     OR EXISTS (SELECT FROM semantic.erasure_source_role WHERE partition_no=p_home AND transaction_id=p_tx
                AND (account_id,role)<>(head.actor,'operator')) THEN RETURN NULL; END IF;

  -- The immutable Source image uses the candidate's coordinates when one
  -- exists. On an original with no candidate, an asserted statement keeps
  -- just its statement id. This is the native capture's SELECT INTO miss.
  WITH artifacts AS (
    SELECT * FROM (VALUES
      ('subject',head.subject_key,NULL::uuid,NULL::uuid,NULL::text),
      ('revision',head.revision_key,NULL,NULL,head.release),
      ('identity_epoch_mapping',head.mapping_key,NULL,NULL,NULL),
      ('identity_epoch_home_gate',head.gate_key,NULL,NULL,NULL),
      ('record_source_set',head.set_key,NULL,NULL,NULL)
    ) AS fixed(store,record_key,slot_id,candidate_id,release)
    UNION ALL
    SELECT 'fact',f.erasure_key,CASE WHEN f.statement_id IS NULL THEN f.slot_id END,
           f.statement_id,CASE WHEN f.statement_id IS NULL THEN f.release END
      FROM semantic.fact f WHERE (f.route,f.subject_id)=(head.route,head.item)
        AND f.recorded_transaction_id=p_tx AND f.xmin::text=xid_now
    UNION ALL
    SELECT 'record_source_set_member',a.erasure_key,NULL,a.candidate_id,NULL
      FROM semantic.record_source_set_member a WHERE (a.partition_no,a.transaction_id)=(p_home,p_tx)
        AND a.subject_id=head.item AND a.source_revision=1 AND a.xmin::text=xid_now
    UNION ALL
    SELECT 'record_source_set_member',a.erasure_key,NULL,a.candidate_id,NULL
      FROM semantic.record_source_set s CROSS JOIN LATERAL unnest(s.initial_sources) a
      WHERE (s.partition_no,s.transaction_id)=(p_home,p_tx)
        AND s.erasure_key=head.set_key AND s.native_xid=xid_now AND s.sealed AND a.subject_id=head.item
    LIMIT 18
  )
  SELECT array_agg(ROW(a.store,a.record_key,a.slot_id,a.candidate_id,NULL,a.release)::semantic.original_role_image)
    INTO items FROM artifacts a;
  IF cardinality(items)>17
     OR EXISTS (SELECT FROM semantic.candidate c WHERE (c.route,c.subject_id)=(head.route,head.item))
     OR EXISTS (SELECT FROM unnest(items) f JOIN semantic.erasure_copy_role r
                ON (r.partition_no,r.store,r.record_key,r.transaction_id)=(p_home,f.store,f.record_key,p_tx))
     THEN RETURN NULL; END IF;

  -- Leave room for the sole basis in the primary twelve. The eighteenth
  -- non-basis image above is an overflow sentinel, never an omitted role.
  IF cardinality(items)>11 THEN
    NEW.continuation:=items[12:cardinality(items)];
    items:=items[1:11];
  END IF;
  basis_key:=nextval('semantic.erasure_record_key');
  NEW.account_id:=head.actor;
  NEW.position:=head.position;
  NEW.subject_id:=head.item;
  NEW.terminal:=head.terminal;
  NEW.identity_epoch:=head.identity_epoch;
  NEW.images:=array_append(items,ROW('write_basis',basis_key,NULL,NULL,NULL,NULL)::semantic.original_role_image);
  IF NEW.continuation IS NOT NULL THEN
    -- A refusal must leave the ordinary scalar path free to claim the basis.
    part:=NEW;
    part.continuation:=NULL;
    IF NOT EXISTS (SELECT FROM semantic.original_expansion_cost(NEW,part)) THEN RETURN NULL; END IF;
    part.images:=NEW.continuation;
    IF NOT EXISTS (SELECT FROM semantic.original_expansion_cost(NEW,part)) THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO semantic.erasure_provenance(partition_no,transaction_id,record_key) VALUES (p_home,p_tx,basis_key)
    ON CONFLICT DO NOTHING RETURNING record_key INTO installed_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF installed_key IS DISTINCT FROM basis_key THEN
    RAISE EXCEPTION 'Native Semantic original basis changed during capture' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.capture_record_source_set_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source_row record; role_row record; native_route integer;
BEGIN
 IF TG_OP='UPDATE' THEN
  -- These are first-version Facts of a new Subject. Candidate sources,
  -- earlier versions and inherited attribution use the scalar path below.
  FOR source_row IN SELECT * FROM unnest(NEW.initial_sources) LOOP
   PERFORM semantic.capture_erasure_roles(NEW.partition_no,'record_source_set_member',source_row.erasure_key,NEW.transaction_id);
  END LOOP;
  RETURN NULL;
 END IF;
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id);
 IF TG_TABLE_NAME='record_source_set_member' THEN
  native_route:=(get_byte(uuid_send(NEW.subject_id),10)*256+get_byte(uuid_send(NEW.subject_id),11));
  FOR source_row IN
   SELECT 'candidate' store,c.erasure_key,NULL::uuid AS original_tx FROM semantic.candidate c WHERE c.route=native_route
    AND c.subject_id=NEW.subject_id AND c.candidate_id=NEW.candidate_id AND c.revision=NEW.source_revision
   UNION ALL
   SELECT 'fact',f.erasure_key,f.recorded_transaction_id FROM semantic.fact f JOIN semantic.revision r
    ON r.route=f.route AND r.subject_id=f.subject_id AND r.recorded_transaction_id=f.recorded_transaction_id
   WHERE f.route=native_route AND f.subject_id=NEW.subject_id AND r.revision=NEW.source_revision
    AND ((NEW.kind='contribution' AND f.statement_id=NEW.candidate_id) OR
      (NEW.kind='terms' AND f.language=NEW.language AND f.kind=CASE NEW.field
        WHEN 'labels' THEN 'label' WHEN 'descriptions' THEN 'description' ELSE 'alias' END))
  LOOP
   FOR role_row IN SELECT account_id,role FROM semantic.erasure_locator WHERE partition_no=NEW.partition_no
    AND store=source_row.store AND record_key=source_row.erasure_key
    UNION
    SELECT r.account_id,r.role FROM semantic.erasure_original p
       CROSS JOIN LATERAL semantic.original_role_records(p) r
     WHERE source_row.original_tx<>NEW.transaction_id AND p.partition_no=NEW.partition_no
       AND p.transaction_id=source_row.original_tx AND r.store='fact' AND r.record_key=source_row.erasure_key
    LOOP
    PERFORM semantic.record_erasure_locator(NEW.partition_no,role_row.account_id,role_row.role,
      TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id,NULL);
   END LOOP;
  END LOOP;
 END IF;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.capture_erasure_source_record() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE v_present boolean:=false; v_original uuid; v_old_terminal uuid; v_identity_version bigint; v_mapped_terminal uuid;
 v_slot uuid; v_candidate uuid; v_property_id text; v_release_id text; v_context uuid; v_source_name text; v_external_id text; v_field_group text;
BEGIN
 -- Closing an empty native home and admitting a late role serialize on its actual command gate.
 IF EXISTS(SELECT 1 FROM semantic.erasure_source_seal s WHERE s.partition_no=NEW.partition_no AND s.account_id=NEW.account_id) THEN
  RAISE EXCEPTION 'Semantic erased Source role admission is sealed' USING ERRCODE='23514';
 END IF;
 CASE NEW.store
 WHEN 'release_composite' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.release_composite r WHERE r.erasure_key=NEW.record_key AND extension_route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'fact' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,r.statement_id,r.property,r.release,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.fact r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no AND r.route>=NEW.partition_no*16 AND r.route<(NEW.partition_no+1)*16;
 WHEN 'revision' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,r.release,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.revision r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 WHEN 'candidate' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,r.candidate_id,r.property,r.release,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.candidate r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'acceptance' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.acceptance r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'acceptance_current' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,r.candidate_id,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.acceptance_current r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'adoption' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,NULL::uuid,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.adoption r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'retraction' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.retraction r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'hidden_candidate' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.hidden_candidate r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'moderation' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.moderation r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'context' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.context r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'context_extension' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.context_extension r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'context_extension_activation' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.context_extension_activation r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'definition_release' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.definition_release r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'definition_activation' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.definition_activation r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'external_claim' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.external_claim r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'source_candidate' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,r.source,r.external_id,r.field_group INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.source_candidate r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'provider_review_queue_key' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.provider_review_queue_key r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'provider_review_queue_entry' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.provider_review_queue_entry r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'statement_disclosure' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,r.property,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.statement_disclosure r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'subject' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.subject r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 WHEN 'redirect' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.redirect r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'account_agent_subject' THEN SELECT true,r.agent_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.account_agent_subject r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'account_agent_moved_link' THEN SELECT true,r.source_subject_id,NULL::uuid,NULL::uuid,r.statement_id,r.property,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.account_agent_moved_link r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'outbound_link' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,r.statement_id,r.property,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.outbound_link r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'inbound_link' THEN SELECT true,r.source_subject_id,NULL::uuid,NULL::uuid,r.statement_id,r.property,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.inbound_link r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'identity_epoch_job' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_job r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_home_gate' THEN SELECT true,r.original,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_home_gate r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 WHEN 'identity_epoch_mapping' THEN SELECT true,r.original,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_mapping r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 WHEN 'identity_epoch_ack' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_ack r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_admission_attempt' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_admission_attempt r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_admission_plan' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_admission_plan r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_admission_receipt' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_admission_receipt r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_admission_source' THEN SELECT true,r.original,r.terminal,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_admission_source r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_change' THEN SELECT true,r.original,r.previous_terminal,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_change r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_effect_receipt' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_effect_receipt r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_input' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_input r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_step' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_step r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'zone' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM zones.zone r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'write_basis' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.erasure_provenance r WHERE r.record_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_receiving_plan' THEN SELECT true INTO v_present FROM semantic.identity_epoch_receiving_plan WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_receiving_record' THEN SELECT true INTO v_present FROM semantic.identity_epoch_receiving_record WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_receiving_effect' THEN SELECT true INTO v_present FROM semantic.identity_epoch_receiving_effect WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_receiving_custody' THEN SELECT true INTO v_present FROM semantic.identity_epoch_receiving_custody WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_bridge' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_bridge WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_inverse' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_inverse WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_directory' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_directory WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_page' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_page WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_disposition' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_disposition WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_custody' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_custody WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_claim' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_claim WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_decision' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_decision WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'record_source_set' THEN SELECT true INTO v_present FROM semantic.record_source_set WHERE route=NEW.partition_no*16 AND erasure_key=NEW.record_key;
 WHEN 'record_source_set_member' THEN
  SELECT true,subject_id,candidate_id INTO v_present,v_original,v_candidate FROM semantic.record_source_set_member
    WHERE route=NEW.partition_no*16 AND erasure_key=NEW.record_key;
  IF NOT FOUND THEN
   SELECT true,m.subject_id,m.candidate_id INTO v_present,v_original,v_candidate
    FROM semantic.record_source_set s CROSS JOIN LATERAL unnest(s.initial_sources) m
    WHERE s.partition_no=NEW.partition_no AND s.transaction_id=NEW.source_transaction_id
      AND m.erasure_key=NEW.record_key;
  END IF;
 ELSE v_present:=false;
 END CASE;
 IF v_candidate IS NOT NULL AND v_original IS NOT NULL AND
 (get_byte(uuid_send(v_original),10)*256+get_byte(uuid_send(v_original),11))/16=NEW.partition_no THEN
  SELECT coalesce(v_slot,c.slot_id),coalesce(v_property_id,c.property),coalesce(v_release_id,c.release)
  INTO v_slot,v_property_id,v_release_id FROM semantic.candidate c
  WHERE c.route=(get_byte(uuid_send(v_original),10)*256+get_byte(uuid_send(v_original),11)) AND c.subject_id=v_original AND c.candidate_id=v_candidate;
 END IF;
 IF v_original IS NOT NULL AND (get_byte(uuid_send(v_original),10)*256+get_byte(uuid_send(v_original),11))/16=NEW.partition_no THEN
  SELECT m.terminal,m.epoch INTO v_mapped_terminal,v_identity_version
  FROM semantic.identity_epoch_mapping m WHERE m.route=(get_byte(uuid_send(v_original),10)*256+get_byte(uuid_send(v_original),11)) AND m.original=v_original;
  v_old_terminal:=coalesce(v_old_terminal,v_mapped_terminal);
 END IF;
 INSERT INTO semantic.erasure_source_record(partition_no,account_id,role,store,record_key,delivery_position,
 source_transaction_id,source_position,native_present,original,previous_terminal,identity_epoch,
 slot_id,candidate_id,property,release,context_id,source_name,external_id,field_group)
 VALUES(NEW.partition_no,NEW.account_id,NEW.role,NEW.store,NEW.record_key,NEW.delivery_position,
 NEW.source_transaction_id,NEW.source_position,coalesce(v_present,false),v_original,v_old_terminal,v_identity_version,
 v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END; $$;

DROP TRIGGER record_source_set_immutable ON semantic.record_source_set;
CREATE TRIGGER record_source_set_immutable BEFORE INSERT OR DELETE OR UPDATE ON semantic.record_source_set FOR EACH ROW EXECUTE FUNCTION semantic.guard_record_source_set();
CREATE CONSTRAINT TRIGGER record_source_set_initial_erasure AFTER UPDATE OF initial_sources ON semantic.record_source_set DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (((old.initial_sources IS NULL) AND (new.initial_sources IS NOT NULL))) EXECUTE FUNCTION semantic.capture_record_source_set_erasure();

-- migrate:down
-- Never discard live origins or the addresses of their independently retained members.
DO $$
BEGIN
 IF EXISTS (SELECT FROM semantic.record_source_set WHERE initial_sources IS NOT NULL) THEN
  RAISE EXCEPTION 'Initial Semantic Sources are in use';
 END IF;
END $$;

DROP TRIGGER record_source_set_initial_erasure ON semantic.record_source_set;
DROP TRIGGER record_source_set_immutable ON semantic.record_source_set;
CREATE TRIGGER record_source_set_immutable BEFORE DELETE OR UPDATE ON semantic.record_source_set FOR EACH ROW EXECUTE FUNCTION semantic.guard_record_source_set();

CREATE OR REPLACE FUNCTION semantic.capture_erasure_source_record() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE v_present boolean:=false; v_original uuid; v_old_terminal uuid; v_identity_version bigint; v_mapped_terminal uuid;
 v_slot uuid; v_candidate uuid; v_property_id text; v_release_id text; v_context uuid; v_source_name text; v_external_id text; v_field_group text;
BEGIN
 -- Closing an empty native home and admitting a late role serialize on its actual command gate.
 IF EXISTS(SELECT 1 FROM semantic.erasure_source_seal s WHERE s.partition_no=NEW.partition_no AND s.account_id=NEW.account_id) THEN
  RAISE EXCEPTION 'Semantic erased Source role admission is sealed' USING ERRCODE='23514';
 END IF;
 CASE NEW.store
 WHEN 'release_composite' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.release_composite r WHERE r.erasure_key=NEW.record_key AND extension_route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'fact' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,r.statement_id,r.property,r.release,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.fact r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no AND r.route>=NEW.partition_no*16 AND r.route<(NEW.partition_no+1)*16;
 WHEN 'revision' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,r.release,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.revision r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 WHEN 'candidate' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,r.candidate_id,r.property,r.release,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.candidate r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'acceptance' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.acceptance r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'acceptance_current' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,r.candidate_id,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.acceptance_current r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'adoption' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,NULL::uuid,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.adoption r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'retraction' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.retraction r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'hidden_candidate' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.hidden_candidate r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'moderation' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.moderation r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'context' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.context r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'context_extension' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.context_extension r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'context_extension_activation' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.context_extension_activation r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'definition_release' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.definition_release r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'definition_activation' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.definition_activation r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'external_claim' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.external_claim r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'source_candidate' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,r.source,r.external_id,r.field_group INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.source_candidate r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'provider_review_queue_key' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.provider_review_queue_key r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'provider_review_queue_entry' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.provider_review_queue_entry r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'statement_disclosure' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,r.property,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.statement_disclosure r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'subject' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.subject r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 WHEN 'redirect' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.redirect r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'account_agent_subject' THEN SELECT true,r.agent_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.account_agent_subject r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'account_agent_moved_link' THEN SELECT true,r.source_subject_id,NULL::uuid,NULL::uuid,r.statement_id,r.property,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.account_agent_moved_link r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'outbound_link' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,r.statement_id,r.property,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.outbound_link r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'inbound_link' THEN SELECT true,r.source_subject_id,NULL::uuid,NULL::uuid,r.statement_id,r.property,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.inbound_link r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'identity_epoch_job' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_job r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_home_gate' THEN SELECT true,r.original,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_home_gate r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 WHEN 'identity_epoch_mapping' THEN SELECT true,r.original,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_mapping r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 WHEN 'identity_epoch_ack' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_ack r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_admission_attempt' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_admission_attempt r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_admission_plan' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_admission_plan r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_admission_receipt' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_admission_receipt r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_admission_source' THEN SELECT true,r.original,r.terminal,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_admission_source r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_change' THEN SELECT true,r.original,r.previous_terminal,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_change r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_effect_receipt' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_effect_receipt r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_input' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_input r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_step' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_step r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'zone' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM zones.zone r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'write_basis' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.erasure_provenance r WHERE r.record_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_receiving_plan' THEN SELECT true INTO v_present FROM semantic.identity_epoch_receiving_plan WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_receiving_record' THEN SELECT true INTO v_present FROM semantic.identity_epoch_receiving_record WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_receiving_effect' THEN SELECT true INTO v_present FROM semantic.identity_epoch_receiving_effect WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_receiving_custody' THEN SELECT true INTO v_present FROM semantic.identity_epoch_receiving_custody WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_bridge' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_bridge WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_inverse' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_inverse WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_directory' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_directory WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_page' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_page WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_disposition' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_disposition WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_custody' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_custody WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_claim' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_claim WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_prearm_decision' THEN SELECT true INTO v_present FROM semantic.identity_epoch_prearm_decision WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'record_source_set' THEN SELECT true INTO v_present FROM semantic.record_source_set WHERE route=NEW.partition_no*16 AND erasure_key=NEW.record_key;
 WHEN 'record_source_set_member' THEN SELECT true,subject_id,candidate_id INTO v_present,v_original,v_candidate FROM semantic.record_source_set_member WHERE route=NEW.partition_no*16 AND erasure_key=NEW.record_key;
 ELSE v_present:=false;
 END CASE;
 IF v_candidate IS NOT NULL AND v_original IS NOT NULL AND
 (get_byte(uuid_send(v_original),10)*256+get_byte(uuid_send(v_original),11))/16=NEW.partition_no THEN
  SELECT coalesce(v_slot,c.slot_id),coalesce(v_property_id,c.property),coalesce(v_release_id,c.release)
  INTO v_slot,v_property_id,v_release_id FROM semantic.candidate c
  WHERE c.route=(get_byte(uuid_send(v_original),10)*256+get_byte(uuid_send(v_original),11)) AND c.subject_id=v_original AND c.candidate_id=v_candidate;
 END IF;
 IF v_original IS NOT NULL AND (get_byte(uuid_send(v_original),10)*256+get_byte(uuid_send(v_original),11))/16=NEW.partition_no THEN
  SELECT m.terminal,m.epoch INTO v_mapped_terminal,v_identity_version
  FROM semantic.identity_epoch_mapping m WHERE m.route=(get_byte(uuid_send(v_original),10)*256+get_byte(uuid_send(v_original),11)) AND m.original=v_original;
  v_old_terminal:=coalesce(v_old_terminal,v_mapped_terminal);
 END IF;
 INSERT INTO semantic.erasure_source_record(partition_no,account_id,role,store,record_key,delivery_position,
 source_transaction_id,source_position,native_present,original,previous_terminal,identity_epoch,
 slot_id,candidate_id,property,release,context_id,source_name,external_id,field_group)
 VALUES(NEW.partition_no,NEW.account_id,NEW.role,NEW.store,NEW.record_key,NEW.delivery_position,
 NEW.source_transaction_id,NEW.source_position,coalesce(v_present,false),v_original,v_old_terminal,v_identity_version,
 v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.capture_record_source_set_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source_row record; role_row record; native_route integer;
BEGIN
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id);
 IF TG_TABLE_NAME='record_source_set_member' THEN
  native_route:=(get_byte(uuid_send(NEW.subject_id),10)*256+get_byte(uuid_send(NEW.subject_id),11));
  FOR source_row IN
   SELECT 'candidate' store,c.erasure_key,NULL::uuid AS original_tx FROM semantic.candidate c WHERE c.route=native_route
    AND c.subject_id=NEW.subject_id AND c.candidate_id=NEW.candidate_id AND c.revision=NEW.source_revision
   UNION ALL
   SELECT 'fact',f.erasure_key,f.recorded_transaction_id FROM semantic.fact f JOIN semantic.revision r
    ON r.route=f.route AND r.subject_id=f.subject_id AND r.recorded_transaction_id=f.recorded_transaction_id
   WHERE f.route=native_route AND f.subject_id=NEW.subject_id AND r.revision=NEW.source_revision
    AND ((NEW.kind='contribution' AND f.statement_id=NEW.candidate_id) OR
      (NEW.kind='terms' AND f.language=NEW.language AND f.kind=CASE NEW.field
        WHEN 'labels' THEN 'label' WHEN 'descriptions' THEN 'description' ELSE 'alias' END))
  LOOP
   FOR role_row IN SELECT account_id,role FROM semantic.erasure_locator WHERE partition_no=NEW.partition_no
    AND store=source_row.store AND record_key=source_row.erasure_key
    UNION
    SELECT r.account_id,r.role FROM semantic.erasure_original p
       CROSS JOIN LATERAL semantic.original_role_records(p) r
     WHERE source_row.original_tx<>NEW.transaction_id AND p.partition_no=NEW.partition_no
       AND p.transaction_id=source_row.original_tx AND r.store='fact' AND r.record_key=source_row.erasure_key
    LOOP
    PERFORM semantic.record_erasure_locator(NEW.partition_no,role_row.account_id,role_row.role,
      TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id,NULL);
   END LOOP;
  END LOOP;
 END IF;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.capture_original_roles() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  p_home integer:=NEW.partition_no;
  p_tx uuid:=NEW.transaction_id;
  xid_now text := pg_current_xact_id()::text;
  origin record;
  home_route integer;
  head record;
  items semantic.original_role_image[];
  basis_key bigint;
  installed_key bigint;
  part semantic.erasure_original;
BEGIN
  IF NEW.continuation IS NOT NULL THEN
    RAISE EXCEPTION 'A Semantic original continuation must be derived at capture' USING ERRCODE='23514';
  END IF;
  -- The native transaction fixes the only possible Subject address. Keep
  -- each witness on its primary key, including when the planner first
  -- encounters a newly populated home.
  SELECT c.position,c.epoch,
         (SELECT b.principal_id FROM editorial.write_basis b
          WHERE (b.partition_no,b.transaction_id)=(p_home,p_tx)
            AND (b.epoch,b.position)=(c.epoch,c.position)
            AND b.principal_kind='account' AND b.requested_by IS NULL
            AND b.principal_id NOT IN ('00000000-0000-0000-0000-000000000000','00000000-0000-8000-8000-000000000001')
            AND b.xmin::text=xid_now) AS actor,
         (SELECT ss.erasure_key FROM semantic.record_source_set ss
          WHERE (ss.partition_no,ss.transaction_id)=(p_home,p_tx)
            AND ss.sealed AND ss.native_xid=xid_now AND ss.members<=6) AS set_key,
         (SELECT o.subject::uuid FROM core.outbox o
          WHERE (o.partition_no,o.position,o.event_seq)=(p_home,c.position,0)
            AND (o.epoch,o.type,o.payload_state)=(c.epoch,'com.rezics.subject.created.v1','present')
            AND o.xmin::text=xid_now) AS item
    INTO origin
    FROM semantic.erasure_source_commit c
   WHERE (c.partition_no,c.transaction_id)=(p_home,p_tx) AND c.xmin::text=xid_now
     AND EXISTS (SELECT FROM core.partition h WHERE (h.partition_no,h.epoch,h.position)=(p_home,c.epoch,c.position)
                   AND h.write_state='active' AND h.xmin::text=xid_now);
  IF NOT FOUND OR origin.actor IS NULL OR origin.set_key IS NULL OR origin.item IS NULL
    THEN RETURN NULL; END IF;
  home_route:=get_byte(uuid_send(origin.item),10)*256+get_byte(uuid_send(origin.item),11);
  IF home_route/16<>p_home
     OR NOT EXISTS (SELECT FROM core.receipt r
                    WHERE (r.partition_no,r.principal_kind,r.principal_id,r.command_kind,r.idempotency_key)=
                      (p_home,'account',origin.actor,'subject.create',current_setting('semantic.birth_receipt',true))
                      AND (r.transaction_id,r.epoch,r.position,r.payload_state)=(p_tx,origin.epoch,origin.position,'present')
                      AND r.xmin::text=xid_now)
     OR EXISTS (SELECT FROM semantic.erasure_source_seal WHERE partition_no=p_home AND account_id=origin.actor)
     OR EXISTS (SELECT FROM semantic.erasure_home WHERE partition_no=p_home AND account_id=origin.actor)
    THEN RETURN NULL; END IF;
  SELECT origin.actor, origin.item, home_route AS route, origin.position, origin.set_key,
         r.erasure_key AS revision_key, r.release,
         (SELECT s.erasure_key FROM semantic.subject s
          WHERE (s.route,s.subject_id)=(home_route,origin.item) AND s.recorded_transaction_id=p_tx
            AND s.xmin::text=xid_now) AS subject_key,
         m.terminal,m.epoch AS identity_epoch,m.erasure_key AS mapping_key,
         (SELECT g.erasure_key FROM semantic.identity_epoch_home_gate g
          WHERE (g.route,g.destination,g.original)=(home_route,origin.item,origin.item)
            AND g.recorded_transaction_id=p_tx AND g.xmin::text=xid_now
            AND g.terminal=origin.item AND m.epoch=g.epoch) AS gate_key
    INTO head
    FROM semantic.revision r, semantic.identity_epoch_mapping m
   WHERE (r.route,r.subject_id,r.revision)=(home_route,origin.item,1)
     AND r.recorded_transaction_id=p_tx AND r.kind='create' AND r.xmin::text=xid_now
     AND (m.route,m.original)=(home_route,origin.item)
     AND m.recorded_transaction_id=p_tx AND m.terminal=origin.item AND m.xmin::text=xid_now;
  IF NOT FOUND OR head.subject_key IS NULL OR head.gate_key IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM semantic.erasure_source_role
      WHERE (partition_no,transaction_id,account_id,role)=(p_home,p_tx,head.actor,'operator') AND xmin::text=xid_now)
     OR EXISTS (SELECT FROM semantic.erasure_source_role WHERE partition_no=p_home AND transaction_id=p_tx
                AND (account_id,role)<>(head.actor,'operator')) THEN RETURN NULL; END IF;

  -- The immutable Source image uses the candidate's coordinates when one
  -- exists. On an original with no candidate, an asserted statement keeps
  -- just its statement id. This is the native capture's SELECT INTO miss.
  WITH artifacts AS (
    SELECT * FROM (VALUES
      ('subject',head.subject_key,NULL::uuid,NULL::uuid,NULL::text),
      ('revision',head.revision_key,NULL,NULL,head.release),
      ('identity_epoch_mapping',head.mapping_key,NULL,NULL,NULL),
      ('identity_epoch_home_gate',head.gate_key,NULL,NULL,NULL),
      ('record_source_set',head.set_key,NULL,NULL,NULL)
    ) AS fixed(store,record_key,slot_id,candidate_id,release)
    UNION ALL
    SELECT 'fact',f.erasure_key,CASE WHEN f.statement_id IS NULL THEN f.slot_id END,
           f.statement_id,CASE WHEN f.statement_id IS NULL THEN f.release END
      FROM semantic.fact f WHERE (f.route,f.subject_id)=(head.route,head.item)
        AND f.recorded_transaction_id=p_tx AND f.xmin::text=xid_now
    UNION ALL
    SELECT 'record_source_set_member',a.erasure_key,NULL,a.candidate_id,NULL
      FROM semantic.record_source_set_member a WHERE (a.partition_no,a.transaction_id)=(p_home,p_tx)
        AND a.subject_id=head.item AND a.source_revision=1 AND a.xmin::text=xid_now
    LIMIT 18
  )
  SELECT array_agg(ROW(a.store,a.record_key,a.slot_id,a.candidate_id,NULL,a.release)::semantic.original_role_image)
    INTO items FROM artifacts a;
  IF cardinality(items)>17
     OR EXISTS (SELECT FROM semantic.candidate c WHERE (c.route,c.subject_id)=(head.route,head.item))
     OR EXISTS (SELECT FROM unnest(items) f JOIN semantic.erasure_copy_role r
                ON (r.partition_no,r.store,r.record_key,r.transaction_id)=(p_home,f.store,f.record_key,p_tx))
     THEN RETURN NULL; END IF;

  -- Leave room for the sole basis in the primary twelve. The eighteenth
  -- non-basis image above is an overflow sentinel, never an omitted role.
  IF cardinality(items)>11 THEN
    NEW.continuation:=items[12:cardinality(items)];
    items:=items[1:11];
  END IF;
  basis_key:=nextval('semantic.erasure_record_key');
  NEW.account_id:=head.actor;
  NEW.position:=head.position;
  NEW.subject_id:=head.item;
  NEW.terminal:=head.terminal;
  NEW.identity_epoch:=head.identity_epoch;
  NEW.images:=array_append(items,ROW('write_basis',basis_key,NULL,NULL,NULL,NULL)::semantic.original_role_image);
  IF NEW.continuation IS NOT NULL THEN
    -- A refusal must leave the ordinary scalar path free to claim the basis.
    part:=NEW;
    part.continuation:=NULL;
    IF NOT EXISTS (SELECT FROM semantic.original_expansion_cost(NEW,part)) THEN RETURN NULL; END IF;
    part.images:=NEW.continuation;
    IF NOT EXISTS (SELECT FROM semantic.original_expansion_cost(NEW,part)) THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO semantic.erasure_provenance(partition_no,transaction_id,record_key) VALUES (p_home,p_tx,basis_key)
    ON CONFLICT DO NOTHING RETURNING record_key INTO installed_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF installed_key IS DISTINCT FROM basis_key THEN
    RAISE EXCEPTION 'Native Semantic original basis changed during capture' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.seal_record_source_set(p_home integer, p_tx uuid, p_revision integer) RETURNS void
    LANGUAGE plpgsql
    AS $_$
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

CREATE OR REPLACE FUNCTION semantic.require_record_source_member() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set; v_revision integer; v_candidate uuid; v_kind text; v_field text; v_language text;
BEGIN
 SELECT * INTO owner FROM semantic.record_source_set
 WHERE partition_no=NEW.route/16 AND native_xid=pg_current_xact_id()::text;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='candidate' THEN
  v_revision:=NEW.revision; v_candidate:=NEW.candidate_id; v_kind:='contribution';
 ELSE
  IF NEW.operation='expand' THEN RETURN NEW; END IF;
  SELECT r.revision INTO v_revision FROM semantic.revision r WHERE r.route=NEW.route
   AND r.subject_id=NEW.subject_id AND r.recorded_transaction_id=NEW.recorded_transaction_id;
  v_candidate:=NEW.statement_id; v_language:=NEW.language;
  v_kind:=CASE WHEN NEW.kind='statement' THEN 'contribution' ELSE 'terms' END;
  v_field:=CASE NEW.kind WHEN 'label' THEN 'labels' WHEN 'description' THEN 'descriptions' WHEN 'alias' THEN 'aliases' END;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM semantic.record_source_set_member m WHERE m.partition_no=owner.partition_no
  AND m.transaction_id=owner.transaction_id AND m.kind=v_kind AND m.subject_id=NEW.subject_id
  AND m.source_revision=v_revision AND m.candidate_id IS NOT DISTINCT FROM v_candidate
  AND ((v_kind='contribution' AND m.document_id IS NULL) OR (v_kind='terms' AND m.field=v_field AND m.language=v_language))) THEN
  RAISE EXCEPTION 'Semantic record source set omitted an actual native source unit' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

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

CREATE OR REPLACE FUNCTION semantic.write_initial_book_body(p_home integer, p_route integer, p_subject uuid, p_tx uuid, p_revision integer, p_members jsonb, p_facts jsonb, p_routes integer[], p_targets uuid[], p_homes integer[], p_candidates uuid[]) RETURNS TABLE(generation text, readiness text, change_position text, completed_position text, public_effective_at text, evidence text, witnesses jsonb, direct boolean)
    LANGUAGE plpgsql
    AS $$
DECLARE
  previous_subject text;
  counted boolean := false;
  page semantic.subject_page_publication;
BEGIN
  IF p_home IS DISTINCT FROM p_route / 16 OR (p_members IS NULL) <> (p_facts IS NULL)
    OR cardinality(p_targets)>256 OR cardinality(p_candidates)>512
    OR cardinality(p_routes)<>cardinality(p_targets) OR cardinality(p_homes)<>cardinality(p_targets) THEN
    RAISE EXCEPTION 'Invalid initial Book Page inputs' USING ERRCODE='23514';
  END IF;

  -- Documents and non-native writers have already appended their members and facts.
  IF p_facts IS NOT NULL THEN
    IF jsonb_array_length(p_facts) NOT BETWEEN 1 AND 256 THEN
      RAISE EXCEPTION 'Invalid initial Book Fact count' USING ERRCODE='23514';
    END IF;
    PERFORM semantic.append_record_source_set(p_home,p_tx,p_revision,p_members);
    previous_subject := current_setting('semantic.initial_label_subject',true);
    PERFORM set_config('semantic.initial_label_subject',p_subject::text,true);
    INSERT INTO semantic.fact (
      route,subject_id,slot_id,log_seq,operation,kind,language,property,statement_id,body,
      recorded_transaction_id,release,relation
    )
    SELECT p_route,p_subject,f.slot_id,f.log_seq,f.operation,f.kind,f.language,f.property,f.statement_id,
           f.body,p_tx,f.release,coalesce(f.relation,false)
    FROM jsonb_to_recordset(p_facts) AS f(
      slot_id uuid, log_seq integer, operation text, kind text, language text,
      property text, statement_id uuid, body jsonb, release text, relation boolean
    );
    -- Only the verified canonical close consumes the visibility increment.
    counted := current_setting('semantic.initial_label_subject',true)='';
    PERFORM set_config('semantic.initial_label_subject',coalesce(previous_subject,''),true);
  END IF;

  IF NOT counted THEN
    UPDATE semantic.partition_subjects SET visible=visible+1 WHERE partition_no=p_home;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing initial Book home'; END IF;
  END IF;
  INSERT INTO semantic.subject_page_publication (route,subject_id,readiness)
    VALUES (p_route,p_subject,'ready')
    ON CONFLICT (route,subject_id) DO UPDATE SET readiness='ready'
    RETURNING * INTO STRICT page;
  PERFORM semantic.seal_record_source_set(p_home,p_tx,p_revision);

  -- Read after the Fact triggers, including any newly attached Page Source.
  -- Keep direct visibility and redirect checks for every target.
  RETURN QUERY
  SELECT page.generation::text,page.readiness,page.change_position::text,page.completed_position::text,
         page.public_effective_at::text,page.evidence,page.witnesses,
         NOT EXISTS (
           SELECT FROM unnest(p_routes,p_targets,p_homes) AS target(route,id,home)
           LEFT JOIN LATERAL (
             SELECT s.subject_id FROM semantic.subject s
             WHERE (s.route,s.subject_id)=(target.route,target.id)
               AND s.route>=target.home*16 AND s.route<(target.home+1)*16 AND s.visibility='visible'
             LIMIT 1
           ) visible ON true
           LEFT JOIN LATERAL (
             SELECT r.target FROM semantic.redirect r
             WHERE (r.route,r.subject_id)=(target.route,target.id)
               AND r.route>=target.home*16 AND r.route<(target.home+1)*16
             ORDER BY r.sequence DESC LIMIT 1
           ) redirect ON true
           WHERE visible.subject_id IS NULL OR redirect.target IS NOT NULL
         ) AND NOT EXISTS (
           SELECT FROM unnest(p_candidates) AS candidate(id)
           CROSS JOIN LATERAL (
             SELECT FROM semantic.subject_page_source s
             WHERE (s.route,s.subject_id,s.candidate_id)=(p_route,p_subject,candidate.id)
               AND s.route>=p_home*16 AND s.route<(p_home+1)*16
             LIMIT 1
           ) owner
         );
END;
$$;

ALTER TABLE semantic.record_source_set DROP COLUMN initial_sources;
DROP TYPE semantic.initial_source_member;
