-- migrate:up
-- Resolve SQL function bodies after their tables and peer routines are installed.
SET LOCAL check_function_bodies = false;

CREATE SCHEMA semantic;

CREATE TYPE semantic.initial_source_member AS (
	unit_key text,
	source_key text,
	subject_id uuid,
	candidate_id uuid,
	field text,
	language text,
	erasure_key bigint
);

CREATE TYPE semantic.original_role_image AS (
	store text,
	record_key bigint,
	slot_id uuid,
	candidate_id uuid,
	property text,
	release text
);

CREATE FUNCTION semantic.accept_subject_receiver_page_v1(job_id uuid) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE accepted integer;
BEGIN
  UPDATE semantic.public_filter_bootstrap b SET account_after=p.end_home,coverage_after=p.end_home,
    coverage_root=p.root,coverage_sealed=(p.end_home=4096),state=CASE WHEN p.end_home=4096 THEN 'begun' ELSE 'capturing' END
    FROM core.subject_subscription_v1 s JOIN search.subject_receiver_page_v1 p USING(birth)
    WHERE s.job=job_id AND (b.partition_no,b.bootstrap,b.coverage_after,b.coverage_root)=(0,s.bootstrap,p.first_home,p.predecessor)
      AND b.subscription_protocol=1 AND b.state='capturing' AND p.adopted_by<>pg_current_xact_id()
    RETURNING p.end_home-p.first_home INTO accepted;
  RETURN coalesce(accepted,0);
END $$;

CREATE FUNCTION semantic.ack_identity_epoch_empty_bootstrap(p_home integer, p_export uuid, p_received uuid, p_epoch integer, p_position bigint, p_tx uuid) RETURNS TABLE(applied boolean, sealed boolean)
    LANGUAGE plpgsql
    AS $$
DECLARE owner record; saved record;
BEGIN
  SELECT page.*,page.xmin page_xmin INTO saved FROM semantic.identity_epoch_bootstrap_page page
    WHERE partition_no=p_home AND transaction_id=p_export FOR UPDATE;
  IF NOT FOUND OR saved.generation<>1 OR saved.phase<>'member-dirty' OR NOT saved.caught_up
    THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  IF saved.acknowledged THEN RETURN QUERY SELECT false,false; RETURN; END IF;
  PERFORM 1 FROM semantic.identity_epoch_bootstrap_home
    WHERE partition_no=p_home AND generation=1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM semantic.identity_epoch_bootstrap_basis b
    JOIN semantic.identity_epoch_native_commit c ON
      (c.partition_no,c.transaction_id,c.epoch,c.position)=(b.partition_no,b.transaction_id,b.native_epoch,b.native_position)
    JOIN semantic.identity_epoch_bootstrap_custody custody ON custody.partition_no=b.partition_no
      AND custody.source_partition=b.source_partition AND custody.source_generation=b.source_generation AND custody.stage='add'
    JOIN semantic.identity_epoch_native_commit source ON source.partition_no=b.partition_no AND source.transaction_id=b.source_transaction_id
    WHERE b.partition_no=p_home AND b.source_partition=p_home AND b.source_generation=1
      AND b.source_transaction_id=p_export AND b.transaction_id=p_received AND b.native_epoch=p_epoch AND b.native_position=p_position
      AND c.purpose='bootstrap' AND c.xmin=b.xmin AND custody.xmin=b.xmin
      AND custody.native_transaction_id=p_export AND custody.native_epoch=source.epoch AND custody.native_position=source.position
      AND source.purpose='bootstrap' AND source.epoch=p_epoch AND source.xmin=saved.page_xmin
  ) OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_row WHERE partition_no=p_home AND transaction_id=p_export)
    THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  SELECT * INTO owner FROM core.partition WHERE partition_no=p_home AND write_state='active'
    AND epoch=p_epoch AND position>=p_position FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  INSERT INTO semantic.identity_epoch_native_commit(partition_no,transaction_id,epoch,position,purpose)
    VALUES(p_home,p_tx,owner.epoch,owner.position+1,'bootstrap');
  UPDATE semantic.identity_epoch_bootstrap_page SET acknowledged=true
    WHERE partition_no=p_home AND transaction_id=p_export;
  UPDATE semantic.identity_epoch_bootstrap_home SET sealed_generation=1,needs_work=false,
    sealed_transaction_id=p_tx,sealed_epoch=owner.epoch,sealed_position=owner.position+1
    WHERE partition_no=p_home AND owner_epoch=owner.epoch
      AND NOT EXISTS (SELECT 1 FROM semantic.identity_epoch_dirty
        WHERE route BETWEEN p_home*16 AND p_home*16+15 AND pending)
      AND NOT EXISTS (SELECT 1 FROM semantic.identity_epoch_member_dirty
        WHERE route BETWEEN p_home*16 AND p_home*16+15 AND pending);
  RETURN QUERY SELECT true,FOUND;
END; $$;

CREATE FUNCTION semantic.acquire_identity_epoch_admission(p_home integer, p_job uuid, p_epoch bigint, p_scope text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE a semantic.identity_epoch_admission_attempt;h semantic.identity_epoch_admission_handoff;
BEGIN
 PERFORM 1 FROM semantic.identity_epoch_control WHERE partition_no=p_home AND prepare_job=p_job AND prepare_epoch=p_epoch FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
 SELECT * INTO a FROM semantic.identity_epoch_admission_attempt WHERE partition_no=p_home AND job_id=p_job FOR UPDATE;
 IF NOT FOUND OR a.state='closed' OR a.job_epoch<>p_epoch OR a.scope_digest<>p_scope THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
 IF a.state='acquired' THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM semantic.identity_epoch_prearm_claim WHERE partition_no=p_home AND job_id=p_job AND job_epoch=p_epoch AND scope_digest=p_scope)
 THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 SELECT * INTO h FROM semantic.identity_epoch_admission_handoff WHERE partition_no=p_home AND job_id=p_job;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(h.inputs) i(terminal uuid,generation uuid,basis_version bigint,owner_epoch integer)
 LEFT JOIN semantic.identity_epoch_prearm_directory d ON d.partition_no=p_home AND d.job_id=p_job AND d.generation=i.generation
  AND d.job_epoch=p_epoch AND d.basis_version=i.basis_version AND d.owner_epoch=i.owner_epoch AND NOT d.released
 LEFT JOIN semantic.identity_epoch_group g ON g.partition_no=p_home AND g.terminal=i.terminal AND g.generation=i.generation
  AND g.version=i.basis_version AND g.owner_epoch=i.owner_epoch
 LEFT JOIN core.partition p ON p.partition_no=p_home AND p.epoch=i.owner_epoch AND p.write_state='active'
 WHERE d.sealed_transaction_id IS NULL OR g.terminal IS NULL OR p.partition_no IS NULL)
 THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
 UPDATE semantic.identity_epoch_admission_attempt SET state='acquired' WHERE partition_no=p_home AND job_id=p_job;
 UPDATE semantic.identity_epoch_group SET pending_job=p_job,pending_epoch=p_epoch WHERE partition_no=p_home
  AND terminal IN (SELECT i.terminal FROM jsonb_to_recordset(h.inputs) i(terminal uuid));
 UPDATE semantic.identity_epoch_control SET pending_job=p_job,pending_epoch=p_epoch WHERE partition_no=p_home;
END; $$;

CREATE FUNCTION semantic.adopt_public_filter_baseline_page(registration_id text, bootstrap_id uuid, definition_id uuid, encoded_consumer text, include_accounts boolean, receipts jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  preparation search.public_filter_coverage_preparation%ROWTYPE;
  home record;
  current_epoch integer;
  change_generation bigint;
  page_roots text[];
  frontier integer;
  page_root text;
BEGIN
  IF receipts IS NULL OR jsonb_array_length(receipts) NOT BETWEEN 1 AND 29 THEN
    RAISE EXCEPTION 'Coverage adoption requires a bounded receipt page' USING ERRCODE='22023';
  END IF;
  SELECT * INTO preparation FROM search.public_filter_coverage_preparation c
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,registration_id,bootstrap_id)
    AND c.definition=definition_id AND c.consumer=encoded_consumer
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coverage adoption lost its original preparation' USING ERRCODE='40001';
  END IF;

  frontier := preparation.after_home;
  page_root := preparation.root;
  page_roots := ARRAY[page_root];
  FOR home IN
    SELECT * FROM jsonb_to_recordset(receipts) AS r(partition integer, receipt text)
    ORDER BY r.partition
  LOOP
    IF frontier IS DISTINCT FROM home.partition OR frontier >= 4096 THEN
      RAISE EXCEPTION 'Coverage adoption lost its contiguous frontier' USING ERRCODE='40001';
    END IF;
    -- Reproduce the retained SHA-256 of the compact JSON tuple. Each root
    -- becomes the predecessor for the next home.
    page_root := encode(sha256(convert_to(format('["%s",%s,"%s"]',
      page_root,home.partition,home.receipt),'UTF8')),'hex');
    page_roots := array_append(page_roots,page_root);
    frontier := frontier+1;
  END LOOP;

  -- Receiver homes require their baseline immediately. The reverse foreign
  -- key to the receiver home is deferred, so the baseline page can go first.
  INSERT INTO search.public_filter_coverage_baseline
    (partition_no,registration,bootstrap,source_home,source_epoch,source_position,creation_position,
     native_enqueue_revision,native_revision,native_claim_revision,receipt,predecessor,root)
  SELECT 0,registration_id,bootstrap_id,r.partition,r.epoch,r.source_position,r.creation_position,
    r.enqueue_revision,CASE WHEN include_accounts THEN r.revision END,
    CASE WHEN include_accounts THEN r.claim_revision END,r.receipt,
    page_roots[r.partition-preparation.after_home+1],page_roots[r.partition-preparation.after_home+2]
  FROM jsonb_to_recordset(receipts) AS r(partition integer, epoch integer,
    source_position bigint, creation_position bigint, enqueue_revision bigint,
    revision bigint, claim_revision bigint, receipt text)
  ORDER BY r.partition;

  FOR home IN
    SELECT * FROM jsonb_to_recordset(receipts) AS r(partition integer, epoch integer,
      source_position bigint, enqueue_revision bigint, revision bigint, claim_revision bigint)
    ORDER BY r.partition
  LOOP
    SELECT h.source_epoch INTO current_epoch FROM search.public_filter_coverage_home h
    WHERE (h.partition_no,h.registration,h.source_home)=(0,registration_id,home.partition) FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO search.public_filter_coverage_home
        (partition_no,registration,source_home,source_epoch,relevant_position,native_enqueue_revision,
         native_revision,native_claim_revision,last_change_generation,behind,baseline_bootstrap)
      VALUES (0,registration_id,home.partition,home.epoch,home.source_position,home.enqueue_revision,
        CASE WHEN include_accounts THEN home.revision END,CASE WHEN include_accounts THEN home.claim_revision END,
        0,true,bootstrap_id);
    ELSIF current_epoch <> home.epoch THEN
      UPDATE search.public_filter_registration SET coverage_generation=coverage_generation+1
      WHERE (partition_no,id)=(0,registration_id) RETURNING coverage_generation INTO change_generation;
      UPDATE search.public_filter_coverage_home SET source_epoch=home.epoch,relevant_position=home.source_position,
        native_enqueue_revision=home.enqueue_revision,native_revision=CASE WHEN include_accounts THEN home.revision END,
        native_claim_revision=CASE WHEN include_accounts THEN home.claim_revision END,
        acknowledged_position=0,acknowledged_native_enqueue=0,acknowledged_native_revision=NULL,
        acknowledged_native_claim_revision=NULL,baseline_bootstrap=bootstrap_id,acknowledged_baseline=NULL,
        last_change_generation=change_generation,behind=true
      WHERE (partition_no,registration,source_home)=(0,registration_id,home.partition);
    ELSE
      -- Each original enrollment still owes repair. Preserve real changes to
      -- the same native epoch, including its current counters and generation.
      UPDATE search.public_filter_coverage_home SET baseline_bootstrap=bootstrap_id,behind=true
      WHERE (partition_no,registration,source_home)=(0,registration_id,home.partition);
    END IF;

    -- Preserve the registration -> preparation -> first receiver home ->
    -- Source bootstrap lock order. Core home 0 is already share locked.
    IF home.partition=preparation.after_home THEN
      PERFORM 1 FROM semantic.public_filter_bootstrap b JOIN core.partition p USING (partition_no)
      WHERE (b.partition_no,b.bootstrap)=(0,bootstrap_id) AND b.state='capturing'
        AND b.account_after=preparation.after_home AND b.coverage_after=preparation.after_home
        AND b.coverage_root=preparation.root
        AND b.coverage_generation=preparation.generation AND b.read_definition=definition_id
        AND p.epoch=b.owner_epoch AND p.write_state='active'
      FOR UPDATE OF b;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Coverage adoption lost its Source frontier' USING ERRCODE='40001';
      END IF;
    END IF;
  END LOOP;

  INSERT INTO semantic.public_filter_bootstrap_account
    (partition_no,bootstrap,account_partition,owner_epoch,revision,claim_revision)
  SELECT 0,bootstrap_id,r.partition,r.epoch,r.revision,r.claim_revision
  FROM jsonb_to_recordset(receipts) AS r(partition integer, epoch integer, revision bigint, claim_revision bigint)
  ORDER BY r.partition;

  UPDATE search.public_filter_coverage_preparation SET after_home=frontier,root=page_root
  WHERE (partition_no,registration,bootstrap)=(0,registration_id,bootstrap_id)
    AND after_home=preparation.after_home AND root=preparation.root;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coverage adoption lost its contiguous frontier' USING ERRCODE='40001';
  END IF;

  UPDATE semantic.public_filter_bootstrap SET account_after=frontier,coverage_after=frontier,
    coverage_root=page_root,coverage_sealed=frontier=4096,
    state=CASE WHEN frontier=4096 THEN 'begun' ELSE 'capturing' END
  WHERE (partition_no,bootstrap)=(0,bootstrap_id) AND state='capturing'
    AND account_after=preparation.after_home AND coverage_after=preparation.after_home
    AND coverage_root=preparation.root AND coverage_generation=preparation.generation
    AND read_definition=definition_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coverage adoption lost its Source frontier' USING ERRCODE='40001';
  END IF;
END $$;

CREATE FUNCTION semantic.advance_identity_structural_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.structural_revision := OLD.structural_revision+1;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.advance_relation_source_erasure_home() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE semantic.relation_source_erasure_home
  SET generation = generation + 1
  WHERE partition_no = NEW.route / 16;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.advance_subject_privacy_fanout_v1(home integer, key text, captured bigint, page_limit integer) RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE pending semantic.public_filter_privacy_pending; f semantic.subject_privacy_fanout_v1;
  native record; member_birth bigint; base bigint; frontier bigint; visited integer:=0; exhausted boolean:=true;
BEGIN
  IF page_limit IS NULL OR page_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid Subject fanout limit'; END IF;
  SELECT * INTO pending FROM semantic.public_filter_privacy_pending p
    WHERE (p.partition_no,p.input_key,p.captured_revision)=(home,key,captured) AND p.live FOR UPDATE;
  IF NOT FOUND THEN RETURN 'pending'; END IF;
  IF NOT pending.captured_shared_v1 THEN RETURN 'pending'; END IF;

  IF core.subject_membership_revision_v1() IS NULL THEN RETURN 'pending'; END IF;
  SELECT * INTO native FROM core.subject_retention_heads_v1(home);
  IF (pending.owner_epoch,pending.captured_epoch) IS DISTINCT FROM (native.epoch,native.epoch)
    OR native.privacy_base<pending.captured_through THEN RETURN 'pending'; END IF;
  SELECT * INTO f FROM semantic.subject_privacy_fanout_v1
    WHERE (partition_no,input_key,enqueue_revision)=(home,key,captured);
  IF NOT FOUND OR f.captured_by=pg_current_xact_id()
    OR (f.owner_epoch,f.home_generation,f.first_position,f.through_position) IS DISTINCT FROM
      (native.epoch,native.generation,pending.first_position,pending.captured_through) THEN RETURN 'pending'; END IF;
  IF f.complete THEN RETURN 'complete'; END IF;

  frontier:=f.after_birth;
  FOR member_birth IN SELECT k.birth FROM core.subject_subscription_key_v1 k
    WHERE k.input_key=key AND k.birth>f.after_birth AND k.birth<=f.membership_revision
    ORDER BY k.birth LIMIT page_limit+1
  LOOP
    visited:=visited+1;
    IF visited>page_limit THEN exhausted:=false; EXIT; END IF;
    base:=semantic.subject_privacy_member_base_v1(f,member_birth);
    IF base IS NULL OR base>native.privacy_base OR (base<f.through_position AND NOT EXISTS (
      SELECT FROM search.subject_privacy_intake_v1 i
      WHERE (i.birth,i.partition_no,i.input_key,i.enqueue_revision,i.privacy_base)=
        (member_birth,f.partition_no,f.input_key,f.enqueue_revision,base)
        AND i.received_by<>pg_current_xact_id()))
    THEN exhausted:=false; EXIT; END IF;
    frontier:=member_birth;
  END LOOP;

  IF exhausted OR frontier>f.after_birth THEN
    UPDATE semantic.subject_privacy_fanout_v1 SET after_birth=frontier,complete=exhausted
      WHERE (partition_no,input_key,enqueue_revision)=(home,key,captured);
  END IF;
  RETURN CASE WHEN exhausted THEN 'complete' WHEN frontier>f.after_birth THEN 'progress' ELSE 'pending' END;
END $$;

CREATE FUNCTION semantic.append_individual_enrollment_key() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (
    SELECT FROM semantic.public_filter_home_enrollment h JOIN semantic.public_filter_enrollment_word w
      ON (w.partition_no,w.input_key,w.generation_block)=(h.partition_no,NEW.input_key,h.key_generation/64)
      AND get_bit(w.members,(h.key_generation%64)::integer)=1
    WHERE (h.partition_no,h.bootstrap,h.registration_partition,h.registration)=
      (NEW.partition_no,NEW.bootstrap,NEW.registration_partition,NEW.registration)
  ) THEN RETURN NULL; END IF;
  INSERT INTO semantic.public_filter_individual_key_enrollment
    (partition_no,input_key,registration_partition,registration,bootstrap,enrollment_generation)
  VALUES (NEW.partition_no,NEW.input_key,NEW.registration_partition,NEW.registration,NEW.bootstrap,NEW.enrollment_generation)
  ON CONFLICT DO NOTHING;
  IF FOUND THEN RETURN NEW; END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION semantic.append_record_source_set(p_home integer, p_tx uuid, p_incarnation uuid, p_input jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set; n integer; revisions integer;
BEGIN
 SELECT * INTO STRICT owner FROM semantic.record_source_set
 WHERE partition_no=p_home AND transaction_id=p_tx AND incarnation=p_incarnation FOR UPDATE;
 IF owner.sealed OR owner.native_xid<>pg_current_xact_id()::text THEN
  RAISE EXCEPTION 'Semantic record source set is not building';
 END IF;
 IF jsonb_array_length(p_input)>512 THEN RAISE EXCEPTION 'Semantic source append exceeds 512 inputs'; END IF;
 -- Preserve first insertion order and deduplication. The next command sees
 -- every accepted member, including entries already present on this set.
 INSERT INTO semantic.record_source_set_member(partition_no,transaction_id,unit_key,source_key,kind,
   subject_id,candidate_id,source_revision,document_id,field,language)
 SELECT p_home,p_tx,entry->>'unit',entry->>'key',entry->>'kind',(entry->>'subject')::uuid,
   (entry->>'candidate')::uuid,(entry->>'revision')::integer,(entry->>'document')::uuid,
   entry->>'field',entry->>'language'
 FROM jsonb_array_elements(p_input) WITH ORDINALITY AS input(entry,ordinal)
 ORDER BY ordinal ON CONFLICT DO NOTHING;
 IF EXISTS (
   SELECT FROM jsonb_array_elements(p_input) AS input(entry)
   WHERE NOT EXISTS (
     SELECT FROM semantic.record_source_set_member m
     WHERE m.partition_no=p_home AND m.transaction_id=p_tx
       AND m.source_hash=sha256(convert_to(entry->>'key','UTF8')) AND m.source_key=entry->>'key'
   )
 ) THEN RAISE EXCEPTION 'Semantic source key collision'; END IF;
 -- Count the same units and their distinct prior/current versions together.
 SELECT count(*),max(versions) INTO n,revisions FROM (
  SELECT count(DISTINCT source_revision) versions FROM semantic.record_source_set_member
  WHERE partition_no=p_home AND transaction_id=p_tx GROUP BY unit_key
 ) counted;
 IF n>512 THEN RAISE EXCEPTION 'Semantic command exceeds the existing 512 source-member bound'; END IF;
 IF revisions>2 THEN RAISE EXCEPTION 'Semantic source unit exceeds an old/current pair'; END IF;
END; $$;

CREATE FUNCTION semantic.apply_identity_epoch_mapping_source(r integer, id uuid, previous uuid, destination uuid, release_digest text, tid uuid, p_job uuid, p_job_epoch bigint, effect_scope text, effect_unit integer, p_decision text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  m semantic.identity_epoch_mapping;
  s semantic.subject;
  revision_no integer;
  sequence_no integer;
  actual uuid;
  claim jsonb;
  decision jsonb;
  intent jsonb;
  verification text;
  revocation text;
BEGIN
  IF r IS DISTINCT FROM get_byte(uuid_send(id),10)*256+get_byte(uuid_send(id),11)
    OR NOT EXISTS (
      SELECT 1 FROM semantic.identity_epoch_mapping_effect e
      JOIN semantic.identity_epoch_mapping_fence f
        ON (f.route,f.destination,f.job_id,f.job_epoch,f.transaction_id)=(r,id,e.job_id,e.job_epoch,e.transaction_id)
      JOIN semantic.identity_epoch_home_gate g
        ON (g.route,g.destination,g.original,g.pending_job,g.pending_epoch,g.recorded_transaction_id)=
           (r,id,id,e.job_id,e.job_epoch,e.transaction_id)
      WHERE (e.partition_no,e.job_id,e.job_epoch,e.unit,e.scope_digest,e.transaction_id)=
            (r/16,p_job,p_job_epoch,effect_unit,effect_scope,tid)
        AND e.plan_digest=encode(sha256(convert_to(p_decision,'UTF8')),'hex')
        AND e.xmin=pg_current_xact_id()::xid AND f.xmin=e.xmin AND g.xmin=e.xmin
    )
  THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
  SELECT * INTO STRICT m FROM semantic.identity_epoch_mapping WHERE route=r AND original=id FOR UPDATE;
  SELECT * INTO STRICT s FROM semantic.subject WHERE route=r AND subject_id=id FOR UPDATE;
  SELECT target,sequence INTO actual,sequence_no FROM semantic.redirect
    WHERE route=r AND subject_id=id ORDER BY sequence DESC LIMIT 1;
  -- The job is on a released home. Use only the exact decision admitted
  -- for this unit, while checking the current local owner and redirect.
  claim:=p_decision::jsonb;
  decision:=claim->'receipt';
  intent:=claim->'intent';
  IF (claim->>'job',claim->>'epoch',claim->>'scope',claim->>'unit',
      claim->>'original',claim->>'previous',claim->>'destination',intent->>'release')
     IS DISTINCT FROM
     (p_job::text,p_job_epoch::text,effect_scope,effect_unit::text,
      id::text,previous::text,destination::text,release_digest)
     OR coalesce(decision->>'kind','') NOT IN ('subject.merge','account-agent.verify','account-agent.unverify')
     OR coalesce(intent->>'kind','') NOT IN ('merge','repoint','unmerge')
  THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
  IF m.terminal IS DISTINCT FROM previous OR coalesce(actual,id) IS DISTINCT FROM previous
    OR NOT EXISTS (
      SELECT 1 FROM core.partition p WHERE p.partition_no=r/16 AND p.epoch=m.owner_epoch AND p.write_state='active'
    )
    OR (s.visibility<>'visible' AND previous=id)
    OR (
      EXISTS(SELECT 1 FROM semantic.account_agent_subject WHERE route=r AND subject_id=id)
      AND decision->>'kind' NOT IN ('account-agent.verify','account-agent.unverify')
    )
  THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
  IF previous=destination THEN RETURN; END IF;
  SELECT revision INTO STRICT revision_no FROM semantic.revision
    WHERE route=r AND subject_id=id ORDER BY revision DESC LIMIT 1;
  IF decision->>'kind'='account-agent.verify' AND intent->>'redirected'=id::text THEN
    IF intent->>'kind' IS DISTINCT FROM 'merge' OR intent->>'survivor' IS DISTINCT FROM destination::text THEN
      RAISE EXCEPTION 'identity_effect_stale';
    END IF;
    verification:=decision->>'receipt';
    DELETE FROM semantic.account_agent_subject
      WHERE route=r AND subject_id=id AND agent_id=id AND account_route=r
        AND account_id=(decision->>'account')::uuid AND NOT verified AND receipt_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
  ELSIF decision->>'kind'='account-agent.unverify' AND intent->>'original'=id::text THEN
    IF intent->>'kind' IS DISTINCT FROM 'unmerge' OR destination<>id OR intent->>'verificationReceipt' IS NULL THEN
      RAISE EXCEPTION 'identity_effect_stale';
    END IF;
    verification:=intent->>'verificationReceipt';
    revocation:=decision->>'receipt';
  END IF;
  INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id,
    verification_receipt_id,revocation_receipt_id,revoked_survivor_id)
    VALUES(r,id,revision_no+1,'merge',release_digest,tid,verification,revocation,
      CASE WHEN revocation IS NOT NULL THEN previous END);
  INSERT INTO semantic.redirect(route,subject_id,sequence,target,recorded_transaction_id)
    VALUES(r,id,coalesce(sequence_no,0)+1,nullif(destination,id),tid);
  UPDATE semantic.subject SET current_release=release_digest,current_revision=current_revision+1,projection_pending=true
    WHERE route=r AND subject_id=id;
  IF s.visibility='visible' AND previous=id THEN
    UPDATE semantic.partition_subjects SET visible=visible-1 WHERE partition_no=r/16;
  ELSIF s.visibility='visible' AND destination=id THEN
    UPDATE semantic.partition_subjects SET visible=visible+1 WHERE partition_no=r/16;
  END IF;
END;
$$;

CREATE FUNCTION semantic.assert_record_purge_source_unheld(r integer, p_kind text, p_owner uuid, p_record uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF EXISTS(SELECT FROM semantic.record_purge_hold h WHERE h.route=r AND h.kind=p_kind
   AND h.owner_id=p_owner AND (p_record IS NULL OR h.record_id=p_record) AND NOT h.released LIMIT 1) THEN
  RAISE EXCEPTION 'record_purge_receiving_hold_outstanding' USING ERRCODE='55P03';
 END IF;
END; $$;

CREATE FUNCTION semantic.attach_discovery_book_pit(text, text, uuid, text[], uuid, text, text, text, integer, text, bigint, text, text, text[] DEFAULT NULL::text[], bigint DEFAULT NULL::bigint) RETURNS TABLE(bootstrap uuid, read_definition text, consumer text, snapshot_kind text, owner_epoch integer, state text, queried text, coverage_publication text, coverage_generation text, withdrawal_digest text, ready_placement boolean, registration_bound boolean, rank_status text, rank_consumer text, rank_cut jsonb)
    LANGUAGE plpgsql
    AS $_$
#variable_conflict use_column
DECLARE
  attachment record;
  ranked record;
  admission text;
BEGIN
  WITH guest AS MATERIALIZED (
    SELECT 1 WHERE semantic.discovery_book_capture_registration_bound($10,$1,$2,$12,$13)
  ), parent AS MATERIALIZED (
    SELECT * FROM semantic.public_filter_mixed_coverage($1,$2,$3,NULL,$12,true)
    WHERE EXISTS (SELECT FROM guest)
  ), attached AS (
    INSERT INTO semantic.public_filter_bootstrap
      (partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
       owner_epoch,source_position,state,coverage_generation,coverage_publication,book_withdrawals)
    SELECT 0,$5,$3,$6::text||':'||parent.job::text,$7,$8,pg_current_snapshot(),
           p.epoch,p.position,'begun',parent.generation,parent.job,NULL::jsonb
    FROM parent JOIN core.partition p ON p.partition_no=0 AND p.write_state='active' AND p.epoch=$9
    WHERE NOT EXISTS (
      SELECT FROM semantic.public_filter_effective_homes(parent.registration,parent.bootstrap,NULL,1)
    ) AND NOT EXISTS (
      SELECT FROM semantic.public_filter_privacy_pending k WHERE k.live AND k.input_key=ANY(parent.coverage_keys || $4::text[])
    ) AND NOT EXISTS (
      SELECT FROM semantic.public_filter_privacy_head h WHERE h.population_fenced
    )
    ON CONFLICT(partition_no,request_key) WHERE state='begun' AND coverage_publication IS NOT NULL
    DO UPDATE SET request_key=EXCLUDED.request_key
    RETURNING bootstrap,read_definition::text,consumer,snapshot_kind,owner_epoch,state,queried,
      coverage_publication::text,coverage_generation::text,
      encode(sha256(convert_to(book_withdrawals::text,'UTF8')),'hex') AS withdrawal_digest
  ), claimed AS (
    INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
    SELECT 0,$10,bootstrap,$11,regexp_replace($1,'(subjects|discovery)-g[1-9][0-9]*$',''),$11 FROM attached
    RETURNING bootstrap
  )
  SELECT b.*,NULL::boolean AS ready_placement,true AS registration_bound INTO attachment FROM attached b JOIN claimed USING(bootstrap)
  UNION ALL SELECT NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,
    (SELECT ready FROM core.partition_coverage WHERE singleton), EXISTS (SELECT FROM guest)
  WHERE NOT EXISTS (SELECT FROM claimed);

  -- Finish attachment (including the registration FK) before taking the grant's
  -- fresh read-committed snapshot. Engine dispatch follows the outer commit.
  IF $14 IS NOT NULL AND attachment.bootstrap=$5
    AND current_setting('transaction_isolation')='read committed' THEN
    SELECT r.consumer,r.cut INTO ranked FROM search.open_ranked_book_pit_claim(
      $10,$5,$7,$15,$12,$2,$14[1]||attachment.coverage_publication||$14[2],true
    ) r;
    admission := CASE WHEN NOT FOUND THEN 'refused'
      WHEN ranked.consumer IS NULL THEN 'pending' ELSE 'granted' END;
    rank_consumer := ranked.consumer;
    rank_cut := ranked.cut;
  END IF;
  RETURN QUERY SELECT attachment.bootstrap,attachment.read_definition,attachment.consumer,attachment.snapshot_kind,
    attachment.owner_epoch,attachment.state,attachment.queried,attachment.coverage_publication,
    attachment.coverage_generation,attachment.withdrawal_digest,attachment.ready_placement,attachment.registration_bound,
    admission,rank_consumer,rank_cut;
END
$_$;

CREATE FUNCTION semantic.attach_discovery_book_request(prefix text, physical_generation bigint, index_uuid text, allocation uuid, route_digest text, meaning_digest text, request_capture text, dependencies jsonb, requested_coverage text[], attempt uuid, deadline bigint) RETURNS TABLE(bootstrap text, read_definition text, consumer text, snapshot_kind text, owner_epoch integer, state text, queried text, coverage_publication text, coverage_generation text, withdrawal_digest text, book_request_capture text, registration text, registered_definition text, source_id text, configuration text, release_digest text, capture text, dependency_keys jsonb)
    LANGUAGE sql
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH parent AS MATERIALIZED (
  SELECT proof.* FROM semantic.discovery_book_request_parent($1,$2,$3,$4,$5,$6,$7,$8,$9) proof
), attached AS (
  INSERT INTO semantic.public_filter_bootstrap(
    partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
    owner_epoch,source_position,state,coverage_generation,coverage_publication,book_request_capture
  )
  SELECT 0,$10,p.definition,'book-request:'||$10::text,p.source_consumer,'pit',pg_current_snapshot(),
    p.owner_epoch,p.source_position,'begun',p.generation,p.bootstrap,$7 FROM parent p
  WHERE $11>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  RETURNING public_filter_bootstrap.*
), claimed AS (
  INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
  SELECT 0,p.registration,a.bootstrap,$11,$1,$11 FROM parent p,attached a
  RETURNING public_filter_pit_claim.bootstrap
)
SELECT a.bootstrap::text,a.read_definition::text,a.consumer,a.snapshot_kind,a.owner_epoch,a.state,a.queried,
  a.coverage_publication::text,a.coverage_generation::text,NULL::text,a.book_request_capture,
  p.registration,p.registered_definition,p.source_id::text,p.configuration::text,p.release_digest,p.capture,p.dependency_keys
FROM attached a JOIN claimed c USING(bootstrap) CROSS JOIN parent p
$_$;

CREATE FUNCTION semantic.bind_identity_source_consumer_terminal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE v_receipt_key text;
BEGIN
 IF NEW.state NOT IN ('transferred','discharged') THEN RETURN NEW; END IF;
 SELECT r.receipt_key INTO v_receipt_key FROM semantic.identity_epoch_source_consumer_custody r
  WHERE r.partition_no=NEW.partition_no AND r.erasure_key=NEW.custody_key;
 UPDATE semantic.identity_epoch_receipt_binding b
  SET consumer_terminal_custody=NEW.custody_key,consumer_terminal_sequence=NEW.sequence
  WHERE b.partition_no=NEW.partition_no AND b.receipt_key=v_receipt_key
   AND b.consumer_terminal_custody IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity_consumer_terminal_binding_changed'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.bind_subject_access_page_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE original jsonb; homes_locked integer;
BEGIN
  IF NEW.first_home IS NULL OR NEW.end_home IS NULL OR NEW.first_home<0 OR NEW.end_home>4096
     OR NEW.end_home-NEW.first_home NOT BETWEEN 1 AND 32 THEN
    RAISE EXCEPTION 'Invalid Subject Access page interval'; END IF;
  PERFORM FROM core.subject_retention_domain WHERE singleton FOR SHARE;
  PERFORM FROM core.subject_subscription_v1 WHERE birth=NEW.birth FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing Subject membership'; END IF;
  IF EXISTS (SELECT FROM core.subject_retention_page_v1 WHERE (birth,first_home)=(NEW.birth,NEW.first_home))
    THEN RAISE EXCEPTION 'Core cut predates Subject Access page'; END IF;
  IF NEW.first_home<>coalesce((SELECT end_home FROM semantic.subject_access_page_v1
    WHERE birth=NEW.birth ORDER BY first_home DESC LIMIT 1),0)
    THEN RAISE EXCEPTION 'Subject Access page gap'; END IF;

  NEW.definition_digest:=semantic.subject_access_definition_v1(NEW.birth);
  IF NEW.definition_digest IS NULL THEN RAISE EXCEPTION 'Missing original Subject definition or membership keys'; END IF;

  -- Once these heads are held, ordinary Account and claim writers cannot
  -- change either revision or enqueue until the Core and Source pages commit.
  PERFORM FROM generate_series(NEW.first_home,NEW.end_home-1) h
    CROSS JOIN LATERAL (SELECT partition_no FROM access.account_discovery_population
      WHERE partition_no=h LIMIT 1 FOR SHARE) a;
  GET DIAGNOSTICS homes_locked = ROW_COUNT;
  IF homes_locked<>NEW.end_home-NEW.first_home THEN RAISE EXCEPTION 'Missing Subject Access population'; END IF;

  original:=core.capture_subject_retention_page_v1(NEW.birth,NEW.first_home,NEW.end_home);
  SELECT jsonb_agg(tuple || jsonb_build_object('receipt',
    encode(sha256(convert_to(jsonb_build_array('subject-access-v1',NEW.birth,NEW.first_home,NEW.end_home,NEW.definition_digest,tuple)::text,
      'UTF8')),'hex')) ORDER BY ordinal) INTO NEW.cuts
  FROM jsonb_array_elements(original) WITH ORDINALITY c(cut,ordinal)
  CROSS JOIN LATERAL semantic.subject_access_heads_v1((cut->>'home')::integer,(cut->>'epoch')::integer) a
  CROSS JOIN LATERAL (SELECT cut || jsonb_build_object('account',a.account_revision::text,
    'claim',a.claim_revision::text,'enqueue',a.enqueue_revision::text) AS tuple) t;
  IF jsonb_array_length(NEW.cuts) IS DISTINCT FROM homes_locked THEN RAISE EXCEPTION 'Stale Subject Access carry'; END IF;
  NEW.captured_xid:=pg_current_xact_id();
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.bind_subject_quiet_range_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.quiet_digest:=NULL;
  IF NEW.first_home%32=0 AND NEW.end_home=NEW.first_home+32
    AND NOT EXISTS (SELECT FROM semantic.subject WHERE route>=16*NEW.first_home AND route<16*NEW.end_home)
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(NEW.cuts) e WHERE (e->>'command')::bigint<>0)
  THEN
    NEW.quiet_digest:=encode(sha256(convert_to(jsonb_build_array(NEW.birth,NEW.first_home,NEW.end_home,
      NEW.definition_digest,NEW.cuts)::text,'UTF8')),'hex');
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.birth_holder_origin(home_no integer, native_id uuid) RETURNS TABLE(source_route integer, holder uuid, epoch integer, original_position bigint, event_id uuid, prop text, statement_key uuid, slot uuid, target uuid, source_order text)
    LANGUAGE sql STABLE STRICT
    AS $$
  WITH original AS MATERIALIZED (
    SELECT o.subject_id AS subject, o.position, d.original_epoch AS epoch, o.images || o.continuation AS images,
           get_byte(uuid_send(o.subject_id),10)*256+get_byte(uuid_send(o.subject_id),11) AS route
    FROM semantic.erasure_original o
    JOIN semantic.erasure_delivery d ON (d.partition_no,d.source_position)=(o.partition_no,o.position)
    WHERE (o.partition_no,o.transaction_id)=(home_no,native_id)
      AND o.xmin=pg_current_xact_id()::xid AND d.xmin=o.xmin AND d.complete
      AND d.original_transaction_id=o.transaction_id AND o.terminal=o.subject_id
      AND EXISTS (SELECT FROM core.partition p
        WHERE (p.partition_no,p.epoch,p.position)=(home_no,d.original_epoch,o.position)
          AND p.write_state='active' AND p.moved_to IS NULL AND p.xmin=o.xmin)
  ), expected AS MATERIALIZED (
    SELECT o.*, b.id AS birth, e.data->'changes'->0 AS edge, p.data->'deltas'->0 AS delta
    FROM original o
    JOIN core.outbox b ON (b.partition_no,b.position,b.event_seq)=(home_no,o.position,0)
    JOIN core.outbox e ON (e.partition_no,e.position,e.event_seq)=(home_no,o.position,1)
    JOIN core.outbox p ON (p.partition_no,p.position,p.event_seq)=(home_no,o.position,2)
    WHERE (b.epoch,e.epoch,p.epoch)=(o.epoch,o.epoch,o.epoch)
      AND (b.event_count,e.event_count,p.event_count)=(3,3,3)
      AND (b.payload_state,e.payload_state,p.payload_state)=('present','present','present')
      AND b.xmin=pg_current_xact_id()::xid AND e.xmin=b.xmin AND p.xmin=b.xmin
      AND (b.subject,e.subject,p.subject)=(o.subject::text,o.subject::text,o.subject::text)
      AND b.type='com.rezics.subject.created.v1' AND b.data->>'id'=b.subject
      AND e.type='com.rezics.semantic.links.changed.v1' AND e.data->>'subject'=b.subject
      AND e.data @> '{"revision":1,"security_revision":0}' AND NOT e.data ? 'context_repair'
      AND jsonb_array_length(e.data->'changes')=1
      AND p.type='com.rezics.semantic.subject_page.dependencies_changed.v1'
      AND jsonb_array_length(p.data->'deltas')=1
  )
  SELECT o.route, o.subject, o.epoch, o.position, o.birth, f.property,
         f.statement_id, f.slot_id, (o.edge->>'target')::uuid, o.edge->>'order_key'
  FROM expected o
  JOIN semantic.subject s ON (s.route,s.subject_id)=(o.route,o.subject)
  JOIN semantic.fact f ON (f.route,f.subject_id,f.slot_id,f.log_seq)=(o.route,o.subject,(o.edge->>'slot_id')::uuid,1)
  WHERE o.route/16=home_no AND s.type='schema:Book' AND s.visibility='visible'
    AND s.security_revision=0 AND NOT s.projection_pending
    AND s.recorded_transaction_id=native_id AND f.recorded_transaction_id=native_id
    AND f.operation='assert' AND f.relation AND f.release IS NOT NULL
    AND f.statement_id::text=o.edge->>'statement' AND f.property=o.edge->>'property'
    AND f.body#>>'{value,content}'=o.edge->>'target'
    AND (get_byte(uuid_send((o.edge->>'target')::uuid),10)*256+
         get_byte(uuid_send((o.edge->>'target')::uuid),11))/16<>home_no
    AND EXISTS (SELECT FROM unnest(o.images) i WHERE (i.store,i.record_key,i.candidate_id)=('fact',f.erasure_key,f.statement_id))
    AND o.edge @> '{"present":true,"project_outbound":true,"relation":true,"value":"value","external":null,"outbound_order":"name","source_type":"schema:Book","filter_value":"00000000-0000-0000-0000-000000000000"}'
    AND NOT o.edge ? 'context_id' AND NOT coalesce((o.edge->>'suppressed')::boolean,false)
    AND coalesce(o.edge->>'source_key_revision','1')='1' AND o.edge->>'order_key' IS NOT NULL
    AND o.delta @> '{"present":true,"sourceVersion":"1","component":{"kind":"relation"},"owner":{"kind":"subject"},"time":{"evidence":"known"}}'
    AND o.delta->>'changeId'=native_id::text AND o.delta#>>'{subject,id}'=o.subject::text
    AND o.delta#>>'{component,key}'=f.statement_id::text AND o.delta#>>'{owner,key}'=o.edge->>'target'
    AND o.delta#>>'{time,effectiveAt}' IS NOT NULL
    AND NOT EXISTS (SELECT FROM semantic.candidate c WHERE (c.route,c.subject_id,c.candidate_id)=(o.route,o.subject,f.statement_id))
    AND EXISTS (SELECT FROM semantic.identity_epoch_group g
                LEFT JOIN semantic.identity_epoch_prearm_bridge b
                  ON (b.partition_no,b.generation)=(g.partition_no,g.generation)
                WHERE (g.partition_no,g.terminal)=(home_no,o.subject)
                  AND g.ready AND g.pending_job IS NULL AND b.job_id IS NULL)
$$;

CREATE TABLE semantic.ordinary_link_delivery (
    partition_no integer NOT NULL,
    origin_epoch integer NOT NULL,
    origin_position bigint NOT NULL,
    envelope_id uuid NOT NULL,
    page_key text NOT NULL,
    receiver_partition integer NOT NULL,
    receiver_epoch integer NOT NULL,
    receiver_position bigint,
    receiver_transaction_id uuid NOT NULL,
    holder_original_v1 uuid,
    holder_through bigint,
    holder_key bigint,
    CONSTRAINT ordinary_link_delivery_kind CHECK ((((receiver_position IS NOT NULL) AND (holder_original_v1 IS NULL) AND (holder_through IS NULL) AND (holder_key IS NULL)) OR ((receiver_position IS NULL) AND (holder_original_v1 IS NOT NULL) AND (holder_through IS NOT NULL) AND (holder_key IS NOT NULL) AND (receiver_partition = partition_no) AND (receiver_epoch = origin_epoch) AND (holder_through >= origin_position) AND (receiver_transaction_id <> holder_original_v1) AND (page_key ~ '^out:[0-9]+:0$'::text)))),
    CONSTRAINT ordinary_link_delivery_origin_epoch_check CHECK ((origin_epoch > 0)),
    CONSTRAINT ordinary_link_delivery_origin_position_check CHECK ((origin_position > 0)),
    CONSTRAINT ordinary_link_delivery_page_key_check CHECK (((page_key = 'complete'::text) OR (page_key ~ '^(in|out):[0-9]+:[0-9]+$'::text))),
    CONSTRAINT ordinary_link_delivery_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT ordinary_link_delivery_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT ordinary_link_delivery_receiver_partition_check CHECK ((receiver_partition BETWEEN 0 AND 4095)),
    CONSTRAINT ordinary_link_delivery_receiver_position_check CHECK ((receiver_position > 0)),
    CONSTRAINT ordinary_link_delivery_pkey PRIMARY KEY (partition_no, origin_epoch, origin_position, page_key)
);

CREATE FUNCTION semantic.birth_link_receipt(receipt_row tid) RETURNS SETOF semantic.ordinary_link_delivery
    LANGUAGE sql STABLE STRICT ROWS 1
    SET enable_seqscan TO 'off'
    AS $$
  SELECT d.* FROM semantic.ordinary_link_delivery d
  WHERE d.ctid=receipt_row AND d.xmin=pg_current_xact_id()::xid
$$;

CREATE FUNCTION semantic.bump_search_canonical_generation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM nextval('semantic.search_canonical_generation');
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.bump_title_input_home_revision(home integer) RETURNS void
    LANGUAGE sql
    AS $$
  SELECT semantic.touch_title_input_home(home,NULL);
$$;

CREATE FUNCTION semantic.bump_title_input_revision_all_homes() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  writer xid8 := pg_current_xact_id();
BEGIN
  -- Truncation also covers a home touched by an earlier insert in this transaction.
  UPDATE semantic.title_input_home_revision
    SET revision=CASE WHEN writer_xid=writer AND xmin=writer::xid THEN revision ELSE revision+1 END,
        writer_xid=writer,initial_subject=NULL,prior_revision=NULL
    WHERE writer_xid IS DISTINCT FROM writer OR xmin<>writer::xid OR initial_subject IS NOT NULL;
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.bump_title_input_revision_identity_mapping() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_source integer;
  old_control integer;
  new_source integer;
  new_control integer;
  home integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    old_source := OLD.route / 16;
    old_control := OLD.control_partition;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_source := NEW.route / 16;
    new_control := NEW.control_partition;
  END IF;
  -- A native self mapping inserts one home. Moves still visit every
  -- distinct old/new source and control in the same lock order.
  IF TG_OP = 'INSERT' AND new_source = new_control THEN
    IF TG_TABLE_SCHEMA='semantic' AND TG_TABLE_NAME='identity_epoch_mapping' THEN
      IF NEW.original=NEW.terminal AND NEW.original=NEW.control_group THEN
        PERFORM semantic.touch_title_input_home(new_source,NEW.original);
        RETURN NEW;
      END IF;
    END IF;
    PERFORM semantic.bump_title_input_home_revision(new_source);
    RETURN NEW;
  END IF;
  FOR home IN
    SELECT DISTINCT affected.home
    FROM unnest(ARRAY[old_source,old_control,new_source,new_control]) AS affected(home)
    WHERE affected.home IS NOT NULL
    ORDER BY affected.home
  LOOP
    PERFORM semantic.bump_title_input_home_revision(home);
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.bump_title_input_revision_native_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  affected_home integer;
  affected_transaction uuid;
  referenced boolean;
BEGIN
  IF coalesce(NEW.purpose, OLD.purpose) = 'identity-generation-reclaim' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_WHEN = 'BEFORE' THEN
    affected_home := OLD.partition_no;
    affected_transaction := OLD.transaction_id;
  ELSE
    affected_home := NEW.partition_no;
    affected_transaction := NEW.transaction_id;
  END IF;
  SELECT EXISTS (
    SELECT 1
    FROM semantic.identity_epoch_original original
    JOIN semantic.identity_epoch_native_commit native
      ON native.partition_no=original.partition_no
     AND native.transaction_id=original.closure_registration_transaction
     AND native.xmin::text=original.closure_registration_xid
    WHERE native.partition_no=affected_home AND native.transaction_id=affected_transaction
  ) INTO referenced;
  IF referenced THEN PERFORM semantic.bump_title_input_home_revision(affected_home); END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.bump_title_input_revision_partition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_home integer;
  new_home integer;
BEGIN
  -- The deployed trigger names this typed column. Do not turn the entire
  -- Subject, Fact or identity row into JSON just to locate its home.
  IF TG_ARGV[0] IS DISTINCT FROM 'partition_no' THEN
    RAISE EXCEPTION 'Unexpected Semantic title input key' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' AND TG_TABLE_SCHEMA='semantic' THEN
    IF TG_TABLE_NAME='identity_epoch_group' THEN
      IF NEW.observed_count=1 THEN
        PERFORM semantic.touch_title_input_home(NEW.partition_no,NEW.terminal);
        RETURN NEW;
      END IF;
    ELSIF TG_TABLE_NAME='identity_epoch_original' THEN
      IF NEW.original=NEW.terminal AND NEW.source_partition=NEW.partition_no THEN
        PERFORM semantic.touch_title_input_home(NEW.partition_no,NEW.original);
        RETURN NEW;
      END IF;
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'identity_epoch_original' AND TG_OP = 'DELETE' THEN
    -- The generation switch already changed the live title input.
    IF EXISTS (
      SELECT 1 FROM semantic.identity_epoch_prearm_bridge d
      WHERE (d.partition_no,d.generation)=(OLD.partition_no,OLD.generation)
        AND d.reclaim_transaction_id IS NOT NULL
    ) THEN RETURN OLD; END IF;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_home := OLD.partition_no;
    PERFORM semantic.bump_title_input_home_revision(old_home);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_home := NEW.partition_no;
    IF new_home IS DISTINCT FROM old_home THEN
      PERFORM semantic.bump_title_input_home_revision(new_home);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.bump_title_input_revision_route() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_home integer;
  new_home integer;
BEGIN
  -- The deployed trigger names this typed column. Do not turn the entire
  -- Subject, Fact or identity row into JSON just to locate its home.
  IF TG_ARGV[0] IS DISTINCT FROM 'route' THEN
    RAISE EXCEPTION 'Unexpected Semantic title input key' USING ERRCODE='23514';
  END IF;
  -- Only these typed, one-original writes can extend a fresh Subject.
  -- Any other change, including a key move within a home, is conservative.
  IF TG_TABLE_SCHEMA='semantic' THEN
    IF TG_OP='INSERT' AND TG_TABLE_NAME IN ('subject','revision','fact','term_head','candidate','record_lifecycle') THEN
      -- A caller supplying an ID cannot assert freshness. Only an actual
      -- native insert establishes the exception, after the route and key
      -- constraints and before any child input. A missing clock or a prior
      -- write in this transaction takes the ordinary path below.
      IF TG_RELID='semantic.subject'::regclass AND TG_WHEN='AFTER' THEN
        UPDATE semantic.title_input_home_revision AS h
           SET revision=h.revision+1,writer_xid=pg_current_xact_id(),
               initial_subject=NEW.subject_id,prior_revision=coalesce(h.prior_revision,h.revision)
         WHERE h.partition_no=NEW.route/16
           AND (h.writer_xid IS DISTINCT FROM pg_current_xact_id() OR h.xmin<>pg_current_xact_id()::xid);
        IF FOUND THEN RETURN NEW; END IF;
      END IF;
      PERFORM semantic.touch_title_input_home(NEW.route/16,NEW.subject_id);
      RETURN NEW;
    ELSIF TG_TABLE_NAME='identity_epoch_dirty' AND TG_OP<>'DELETE' THEN
      IF TG_OP='INSERT' OR (OLD.route,OLD.original)=(NEW.route,NEW.original) THEN
        PERFORM semantic.touch_title_input_home(NEW.route/16,NEW.original);
        RETURN NEW;
      END IF;
    END IF;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    old_home := OLD.route / 16;
    PERFORM semantic.bump_title_input_home_revision(old_home);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_home := NEW.route / 16;
    IF new_home IS DISTINCT FROM old_home THEN
      PERFORM semantic.bump_title_input_home_revision(new_home);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.canonical_subject_name_from_heads(r integer, id uuid) RETURNS text
    LANGUAGE sql STABLE
    AS $$
    SELECT f.body #>> '{}' FROM semantic.term_head h
    CROSS JOIN LATERAL (
      -- Each active head points at one slot with at most 33 log entries.
      SELECT fact.body,fact.language,fact.log_seq FROM semantic.fact
      WHERE fact.route=h.route AND fact.subject_id=h.subject_id AND fact.slot_id=h.slot_id
        AND fact.log_seq>=h.first_seq AND fact.operation='assert' AND fact.kind='label'
        AND jsonb_typeof(fact.body)='string'
      ORDER BY fact.language COLLATE "C",fact.log_seq DESC LIMIT 1
    ) f WHERE h.route=r AND h.subject_id=id AND h.active
    ORDER BY f.language COLLATE "C",h.slot_id DESC,f.log_seq DESC LIMIT 1
$$;

CREATE FUNCTION semantic.capture_acceptance_current_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.revision WHERE route=NEW.route AND subject_id=NEW.subject_id AND revision=NEW.revision);
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'acceptance_current',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_acceptance_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.revision WHERE route=NEW.route AND subject_id=NEW.subject_id AND revision=NEW.revision);
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'acceptance',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_account_agent_moved_link_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'account_agent_moved_link',NEW.erasure_key,native_tx);
 PERFORM semantic.record_erasure_locator(NEW.route/16,NEW.account_id,'subject','account_agent_moved_link',NEW.erasure_key,native_tx,NULL);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_account_agent_subject_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'account_agent_subject',NEW.erasure_key,native_tx);
 PERFORM semantic.record_erasure_locator(NEW.route/16,NEW.account_id,'subject','account_agent_subject',NEW.erasure_key,native_tx,NULL);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_adoption_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.revision WHERE route=NEW.route AND subject_id=NEW.subject_id AND revision=NEW.revision);
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'adoption',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_candidate_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.revision WHERE route=NEW.route AND subject_id=NEW.subject_id AND revision=NEW.revision);
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'candidate',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_canonical_identity_generation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  originals uuid[] := ARRAY[]::uuid[];
  controls integer[] := ARRAY[]::integer[];
  previous_target uuid;
  home integer;
BEGIN
  IF TG_TABLE_NAME='redirect' THEN
    IF TG_OP<>'INSERT' THEN
      originals := originals || ARRAY[OLD.subject_id,OLD.target];
      -- After deletion/update, the newly selected redirect can restore another terminal.
      SELECT target INTO previous_target FROM semantic.redirect
        WHERE route=OLD.route AND subject_id=OLD.subject_id ORDER BY sequence DESC LIMIT 1;
      originals := array_append(originals,previous_target);
    END IF;
    IF TG_OP<>'DELETE' THEN
      originals := originals || ARRAY[NEW.subject_id,NEW.target];
      -- An INSERT has no OLD row: retain the superseded selected target explicitly.
      SELECT target INTO previous_target FROM semantic.redirect
        WHERE route=NEW.route AND subject_id=NEW.subject_id AND sequence<>NEW.sequence
        ORDER BY sequence DESC LIMIT 1;
      originals := array_append(originals,previous_target);
    END IF;
  ELSE
    -- An inserted self mapping is already its own terminal. The row's route
    -- constraint binds the original UUID to the same home as its control.
    IF TG_OP='INSERT' AND NEW.original=NEW.terminal AND NEW.control_partition=NEW.route/16 THEN
      IF NEW.origin='creation' AND NEW.control_group=NEW.original AND current_setting('semantic.book_birth_home',true)=
        NEW.original::text||':'||NEW.recorded_transaction_id::text||':subject' THEN
        PERFORM set_config('semantic.book_birth_home',
          NEW.original::text||':'||NEW.recorded_transaction_id::text||':mapping',true);
        RETURN NULL;
      END IF;
      INSERT INTO semantic.partition_subjects(partition_no,canonical_generation) VALUES(NEW.control_partition,1)
        ON CONFLICT(partition_no) DO UPDATE SET canonical_generation=partition_subjects.canonical_generation+1;
      RETURN NULL;
    END IF;
    IF TG_OP<>'INSERT' THEN
      originals := originals || ARRAY[OLD.original,OLD.terminal];
      controls := array_append(controls,OLD.control_partition);
    END IF;
    IF TG_OP<>'DELETE' THEN
      originals := originals || ARRAY[NEW.original,NEW.terminal];
      controls := array_append(controls,NEW.control_partition);
    END IF;
  END IF;
  -- At most six distinct originals, six keyed terminal lookups and two control homes.
  -- Sorting makes the added home-row locks deterministic. Native command contention retries
  -- retain the original mutation's atomicity; neither generation nor delivery escapes rollback.
  FOR home IN
    WITH ids AS (SELECT DISTINCT id FROM unnest(originals) AS input(id) WHERE id IS NOT NULL),
    affected AS (
      SELECT id FROM ids
      UNION
      SELECT mapping.terminal FROM ids
      JOIN semantic.identity_epoch_mapping AS mapping
        ON mapping.route=get_byte(uuid_send(ids.id),10)*256+get_byte(uuid_send(ids.id),11)
       AND mapping.original=ids.id
    )
    SELECT (get_byte(uuid_send(id),10)*256+get_byte(uuid_send(id),11))/16 FROM affected
    UNION SELECT value FROM unnest(controls) AS input(value) WHERE value IS NOT NULL
    ORDER BY 1
  LOOP
    INSERT INTO semantic.partition_subjects(partition_no,canonical_generation) VALUES(home,1)
      ON CONFLICT(partition_no) DO UPDATE
      SET canonical_generation=partition_subjects.canonical_generation+1;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.capture_canonical_label_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  owner record;
  extra bigint;
  writer_revision bigint;
  initial_label boolean;
  deferred_home boolean;
  seeded_name boolean;
  count_visible boolean;
  edit_tx uuid:=nullif(current_setting('semantic.term_edit',true),'')::uuid;
BEGIN
  FOR owner IN SELECT route,subject_id,count(*) AS changes FROM changed_labels WHERE kind='label'
    GROUP BY route,subject_id ORDER BY route,subject_id
  LOOP
    initial_label:=current_setting('semantic.initial_label_subject',true)=owner.subject_id::text;
    deferred_home:=current_setting('semantic.book_birth_home',true)=
      owner.subject_id::text||':'||current_setting('semantic.erasure_native_transaction',true)||':mapping';
    seeded_name:=TG_TABLE_NAME='term_head' AND TG_OP='INSERT'
      AND current_setting('semantic.canonical_book_birth',true)=owner.subject_id::text
      AND semantic.close_seeded_book_canonical_name(owner.route,owner.subject_id);
    count_visible:=seeded_name AND initial_label AND owner.changes=1;
    IF deferred_home AND seeded_name IS NOT TRUE THEN
      -- A refresh updates the Subject and requires its own population to be present.
      UPDATE semantic.partition_subjects SET canonical_count=canonical_count+1, canonical_generation=canonical_generation+2
        WHERE partition_no=owner.route/16;
      IF NOT FOUND THEN RAISE EXCEPTION 'Deferred Book home is missing'; END IF;
      PERFORM set_config('semantic.book_birth_home','',true);
      deferred_home:=false;
    END IF;
    IF seeded_name THEN
      extra:=owner.changes;
    ELSIF TG_TABLE_NAME='term_head' AND TG_OP IN ('INSERT','UPDATE')
        AND edit_tx IS NOT NULL
        AND EXISTS (
          SELECT FROM semantic.subject s JOIN semantic.revision r USING (route,subject_id)
          WHERE s.route=owner.route AND s.subject_id=owner.subject_id
            AND r.recorded_transaction_id=edit_tx AND r.kind='terms'
            AND (s.current_revision IS NULL OR s.current_revision=r.revision)
            AND r.xmin=pg_current_xact_id()::xid AND s.xmin=r.xmin
            AND s.canonical_name IS NOT DISTINCT FROM semantic.canonical_subject_name_from_heads(s.route,s.subject_id)
        ) THEN
      -- The term writer supplied the final canonical name with the count
      -- and revision. An unchanged count lets that one holder write supply
      -- the first label's witnesses. A mixed upsert fires UPDATE before INSERT.
      extra:=owner.changes;
      IF current_setting('semantic.term_label_witness',true)=edit_tx::text THEN
        extra:=extra-1;
        PERFORM set_config('semantic.term_label_witness','',true);
      END IF;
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
    IF deferred_home OR count_visible THEN
      -- The multi-fact path counts visibility when opening its Page. Only
      -- the native label body delegates that increment to this transition.
      UPDATE semantic.partition_subjects
        SET canonical_count=canonical_count+CASE WHEN deferred_home THEN 1 ELSE 0 END,
            canonical_generation=canonical_generation+2*extra+CASE WHEN deferred_home THEN 2 ELSE 0 END,
            visible=visible+CASE WHEN count_visible THEN 1 ELSE 0 END
        WHERE partition_no=owner.route/16;
      IF FOUND THEN
        IF count_visible THEN PERFORM set_config('semantic.initial_label_subject','',true); END IF;
        IF deferred_home THEN PERFORM set_config('semantic.book_birth_home','',true); END IF;
      END IF;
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

CREATE FUNCTION semantic.capture_canonical_subject_name() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (OLD.route,OLD.subject_id) IS DISTINCT FROM (NEW.route,NEW.subject_id) THEN
    PERFORM semantic.refresh_canonical_subject_name(OLD.route,OLD.subject_id);
  END IF;
  IF NEW.kind<>'label' THEN
    PERFORM semantic.refresh_canonical_subject_name(NEW.route,NEW.subject_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.capture_canonical_subject_population() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' AND NEW.type='schema:Book' AND NEW.canonical_name IS NOT NULL
    AND current_setting('semantic.book_birth_home',true)=
      NEW.subject_id::text||':'||NEW.recorded_transaction_id::text||':offer' THEN
    -- Keep the early row lock and postpone only its counter writes.
    PERFORM 1 FROM semantic.partition_subjects WHERE partition_no=NEW.route/16 FOR NO KEY UPDATE;
    IF FOUND THEN
      PERFORM set_config('semantic.book_birth_home',
        NEW.subject_id::text||':'||NEW.recorded_transaction_id::text||':subject',true);
      RETURN NULL;
    END IF;
  END IF;
  -- Updating a Subject within its home used to remove and re-add its count.
  -- Both generation increments remain visible at commit, with one row write.
  IF TG_OP='UPDATE' AND OLD.route/16=NEW.route/16 THEN
    UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2
      WHERE partition_no=NEW.route/16 AND canonical_count>0;
    IF FOUND THEN RETURN NULL; END IF;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    UPDATE semantic.partition_subjects
      SET canonical_count=canonical_count-1,canonical_generation=canonical_generation+1
      WHERE partition_no=OLD.route/16;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    INSERT INTO semantic.partition_subjects(partition_no,canonical_count,canonical_generation)
      VALUES(NEW.route/16,1,1)
      ON CONFLICT(partition_no) DO UPDATE SET canonical_count=partition_subjects.canonical_count+1,
        canonical_generation=partition_subjects.canonical_generation+1;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.capture_catalogue_origin() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO semantic.catalogue_origin
  SELECT NEW.bootstrap,NEW.registration,NEW.definition,NEW.root,c.generation,a.generation,
    r.restore_generation,core.subject_retention_store_v1()
  FROM core.partition_coverage c JOIN core.publication_authority_epoch a ON a.home_no=0
  JOIN dbos.workflow_writer_fence_domain r ON r.singleton
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,NEW.definition)
  WHERE c.singleton AND c.ready AND '["scope","catalogue-text"]'=ANY(d.coverage_keys)
    AND EXISTS (SELECT FROM jsonb_array_elements(d.dependency_keys) k WHERE k->>'kind'='property');
  RETURN NULL;
END $$;

CREATE FUNCTION semantic.capture_context_directory_entry() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 -- Reject delayed copies after the genuine local participant fence, for every inherited role.
 IF EXISTS(SELECT 1 FROM semantic.erasure_copy_role r
   JOIN semantic.erasure_home h ON h.partition_no=r.partition_no AND h.account_id=r.account_id
   WHERE r.partition_no=0 AND r.store='context_directory_entry' AND r.record_key=NEW.erasure_key
     AND r.transaction_id=NEW.recorded_transaction_id) THEN
   RAISE EXCEPTION 'context_directory_actor_fenced';
 END IF;
 PERFORM semantic.capture_erasure_roles(0,'context_directory_entry',NEW.erasure_key,NEW.recorded_transaction_id);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_context_directory_source_record() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.store='context_directory_entry' THEN
   SELECT true,context_id INTO NEW.native_present,NEW.context_id
     FROM semantic.context_directory_entry WHERE route=NEW.partition_no*16 AND erasure_key=NEW.record_key;
   NEW.native_present:=coalesce(NEW.native_present,false);
 ELSIF NEW.store='context_directory_home' THEN
   SELECT true INTO NEW.native_present FROM semantic.context_directory_home
     WHERE route=NEW.partition_no*16 AND erasure_key=NEW.record_key;
   NEW.native_present:=coalesce(NEW.native_present,false);
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_context_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'context',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_context_extension_activation_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'context_extension_activation',NEW.erasure_key,native_tx);
 SELECT recorded_transaction_id INTO native_tx FROM semantic.context_extension WHERE route=NEW.route AND context_id=NEW.context_id AND digest=NEW.digest;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'context_extension_activation',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_context_extension_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'context_extension',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_copy_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; existing_key bigint;
BEGIN
 -- A different slot cannot inherit the current assertion's erasure key.
 IF TG_TABLE_NAME='outbound_link' AND TG_OP='UPDATE' THEN
  IF OLD.slot_id IS DISTINCT FROM NEW.slot_id THEN
   RAISE EXCEPTION 'Outbound membership cannot change slot' USING ERRCODE='23514';
  END IF;
 END IF;
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 -- Updates already carry the stored key. Deferred capture still checks
 -- the native basis and later inherited roles even without explicit roles.
 IF NEW.erasure_roles='[]'::jsonb THEN RETURN NEW; END IF;
 -- BEFORE INSERT also runs for ON CONFLICT. Use the exact receiving native key, never the discarded sequence value.
 IF TG_OP='INSERT' THEN
  IF TG_TABLE_NAME='inbound_link' THEN
   SELECT erasure_key INTO existing_key FROM semantic.inbound_link x WHERE x.route=NEW.route AND x.subject_id=NEW.subject_id
    AND x.context_id=NEW.context_id AND x.property=NEW.property AND x.source_subject_id=NEW.source_subject_id
    AND x.statement_id=NEW.statement_id AND x.filter_value=NEW.filter_value;
  ELSE
   -- A rename or remapped target keeps the same outbound membership.
   SELECT erasure_key INTO existing_key FROM semantic.outbound_link x WHERE x.route=NEW.route AND x.subject_id=NEW.subject_id
    AND x.context_id=NEW.context_id AND x.property=NEW.property
    AND x.filter_value=NEW.filter_value AND x.statement_id=NEW.statement_id;
  END IF;
  IF existing_key IS NOT NULL THEN NEW.erasure_key:=existing_key; END IF;
 END IF;
 FOR r IN SELECT * FROM jsonb_to_recordset(NEW.erasure_roles) AS x(account_id uuid,role text) LOOP
  INSERT INTO semantic.erasure_copy_role(partition_no,store,record_key,transaction_id,account_id,role) VALUES(NEW.route/16,TG_TABLE_NAME,NEW.erasure_key,NEW.recorded_transaction_id,r.account_id,r.role) ON CONFLICT DO NOTHING;
 END LOOP;
 NEW.erasure_roles:='[]';
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_current_erasure_roles(p_home integer, p_store text, p_key bigint, p_tx uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $_$
DECLARE
  actor uuid;
  native_position bigint;
  roles text[];
  same_account boolean;
  provenance_key bigint;
BEGIN
  IF p_tx IS NULL OR p_store IN ('write_basis', 'outbound_link', 'inbound_link')
     OR nullif(current_setting('semantic.erasure_native_transaction', true), '')::uuid IS DISTINCT FROM p_tx THEN
    RETURN false;
  END IF;

  SELECT b.principal_id, p.position INTO actor, native_position
  FROM core.partition p JOIN editorial.write_basis b ON b.partition_no=p.partition_no AND b.transaction_id=p_tx
  WHERE p.partition_no=p_home AND b.principal_kind='account' AND b.position=p.position
    AND b.principal_id NOT IN ('00000000-0000-0000-0000-000000000000', '00000000-0000-8000-8000-000000000001')
    AND (b.requested_by IS NULL OR b.requested_by !~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$')
    AND NOT EXISTS (SELECT FROM semantic.erasure_source_seal s WHERE s.partition_no=p_home AND s.account_id=b.principal_id)
    AND NOT EXISTS (SELECT FROM semantic.erasure_source_commit c WHERE c.partition_no=p_home AND c.epoch=p.epoch
                    AND c.position=p.position+1 AND c.xmin=pg_current_xact_id()::xid);
  IF NOT FOUND THEN RETURN false; END IF;

  -- Each native receiving role list admits up to eight entries. Larger historical
  -- unions still use the scalar capture without retaining them all in memory.
  SELECT array_agg(r.role), bool_and(r.account_id=actor) INTO roles, same_account FROM (
    SELECT account_id, role FROM semantic.erasure_copy_role
    WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=p_tx
    UNION ALL
    SELECT account_id, role FROM semantic.erasure_source_role WHERE partition_no=p_home AND transaction_id=p_tx
    LIMIT 17
  ) r;
  IF same_account IS FALSE OR cardinality(roles)>16 THEN RETURN false; END IF;
  roles := array_append(coalesce(roles, ARRAY[]::text[]), 'actor');

  SELECT record_key INTO provenance_key FROM semantic.erasure_provenance
  WHERE partition_no=p_home AND transaction_id=p_tx AND xmin=pg_current_xact_id()::xid;
  IF NOT FOUND THEN
    INSERT INTO semantic.erasure_provenance(partition_no,transaction_id) VALUES(p_home,p_tx)
    ON CONFLICT(partition_no,transaction_id) DO UPDATE SET transaction_id=EXCLUDED.transaction_id
    RETURNING record_key INTO provenance_key;
  END IF;

  INSERT INTO semantic.erasure_locator
    (partition_no,account_id,role,store,record_key,source_transaction_id,source_position,delivery_position)
  SELECT p_home,actor,item.role,item.store,item.key,p_tx,native_position,native_position FROM (
    SELECT DISTINCT role, p_store AS store, p_key AS key FROM unnest(roles) AS granted(role)
    UNION ALL
    SELECT 'actor', 'write_basis', provenance_key WHERE NOT EXISTS (
      SELECT FROM semantic.erasure_locator l
      WHERE l.partition_no=p_home AND l.account_id=actor AND l.role='actor' AND l.store='write_basis'
        AND l.record_key=provenance_key AND l.source_transaction_id=p_tx
        AND l.source_position=native_position AND l.delivery_position=native_position
        AND l.xmin=pg_current_xact_id()::xid
    )
  ) item
  ON CONFLICT(partition_no,account_id,role,store,record_key) DO UPDATE SET
    source_transaction_id=EXCLUDED.source_transaction_id, source_position=EXCLUDED.source_position,
    delivery_position=EXCLUDED.delivery_position,
    state=CASE WHEN erasure_locator.delivery_position IS DISTINCT FROM EXCLUDED.delivery_position
               THEN 'pending' ELSE erasure_locator.state END
  WHERE (erasure_locator.source_transaction_id,erasure_locator.source_position,erasure_locator.delivery_position)
     IS DISTINCT FROM (EXCLUDED.source_transaction_id,EXCLUDED.source_position,EXCLUDED.delivery_position);

  -- The normal locator trigger records every changed original. A previously
  -- complete home also reopens on a repeated report of pending work.
  UPDATE semantic.erasure_home h SET state='local'
  WHERE h.partition_no=p_home AND h.account_id=actor AND h.state='complete'
    AND EXISTS (SELECT FROM semantic.erasure_locator l WHERE l.partition_no=p_home AND l.account_id=actor
                AND l.state='pending' AND ((l.store=p_store AND l.record_key=p_key AND l.role=ANY(roles))
                  OR (l.store='write_basis' AND l.record_key=provenance_key AND l.role='actor')));
  RETURN true;
END; $_$;

CREATE FUNCTION semantic.capture_definition_activation_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'definition_activation',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_definition_release_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'definition_release',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_discovery_book_tag_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE old_tag uuid; new_tag uuid; changed record;
BEGIN
  IF TG_OP='TRUNCATE' THEN
    UPDATE semantic.discovery_book_tag_revision SET revision=revision+9,changes='{}';
    PERFORM semantic.rebuild_discovery_book_direct_tags();
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME='subject' THEN
    IF TG_OP<>'INSERT' AND OLD.type='skos:Concept' AND OLD.visibility='visible' THEN old_tag:=OLD.subject_id; END IF;
    IF TG_OP<>'DELETE' AND NEW.type='skos:Concept' AND NEW.visibility='visible' THEN new_tag:=NEW.subject_id; END IF;
  ELSIF TG_TABLE_SCHEMA='access' THEN
    IF TG_OP<>'INSERT' THEN old_tag:=semantic.personal_agent_id(OLD.account_id); END IF;
    IF TG_OP<>'DELETE' THEN new_tag:=semantic.personal_agent_id(NEW.account_id); END IF;
  ELSE
    IF TG_OP<>'INSERT' THEN old_tag:=OLD.subject_id; END IF;
    IF TG_OP<>'DELETE' THEN new_tag:=NEW.subject_id; END IF;
  END IF;
  FOR changed IN
    SELECT DISTINCT id,get_byte(uuid_send(id),11)/16%8 AS lane,
      (TG_TABLE_NAME<>'subject' OR id IS NOT DISTINCT FROM old_tag) AS invalidate
    FROM unnest(ARRAY[old_tag,new_tag]) AS input(id) WHERE id IS NOT NULL ORDER BY lane,id
  LOOP
    IF changed.invalidate THEN
      PERFORM semantic.record_discovery_book_tag_change(ARRAY[changed.id]);
    ELSE
      -- A gain still serializes with a concurrent loss of the same proof.
      UPDATE semantic.discovery_book_tag_revision SET revision=revision WHERE lane=changed.lane;
      IF NOT FOUND THEN RAISE EXCEPTION 'Book tag revision lane is missing'; END IF;
    END IF;
    -- A later statement observes the committed writer after the lane lock.
    PERFORM semantic.refresh_discovery_book_direct_tag(changed.id);
  END LOOP;
  RETURN NULL;
END
$$;

CREATE FUNCTION semantic.capture_erased_search_count() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP<>'INSERT' AND (TG_OP='DELETE' OR (OLD.route,OLD.subject_id)<>(NEW.route,NEW.subject_id)) THEN
    PERFORM semantic.refresh_erased_search_count(OLD.route,OLD.subject_id);
  END IF;
  IF TG_OP<>'DELETE' THEN PERFORM semantic.refresh_erased_search_count(NEW.route,NEW.subject_id); END IF;
  RETURN NULL;
END
$$;

CREATE FUNCTION semantic.capture_erasure_roles(p_home integer, p_store text, p_key bigint, p_tx uuid) RETURNS void
    LANGUAGE plpgsql
    AS $_$
DECLARE
 b record; provenance_key bigint; r record; native_position bigint; acting_human uuid;
 native_tx uuid:=nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid;
 source_tx uuid; previous_account uuid; previous_role text;
 copies bigint:=0; sources bigint:=0; basis_count integer; requested_bytes integer;
 copy_identity text:=repeat('0',64); source_identity text:=repeat('0',64);
 expected_basis_locators integer; expected_basis_bytes integer;
 funded boolean:=current_setting('semantic.identity_receiving_capture',true)='on';
 budget semantic.identity_receiving_capture_pending;
BEGIN
 IF NOT coalesce(funded,false) OR p_store NOT IN ('identity_epoch_receiving_plan','identity_epoch_receiving_record',
    'identity_epoch_receiving_effect','identity_epoch_receiving_custody','identity_epoch_effect_receipt','identity_epoch_step') THEN
  -- Only the original capture trigger can bind a signed receipt to its
  -- actor and native images. The setting nominates a receipt. Match the
  -- actual store and key on this transaction's original before returning.
  IF p_tx=native_tx AND p_store NOT IN ('write_basis','outbound_link','inbound_link')
     AND nullif(current_setting('semantic.birth_receipt',true),'') IS NOT NULL THEN
   IF p_store IN ('subject','record_source_set') THEN
    IF NOT EXISTS(SELECT FROM semantic.erasure_provenance p
                  WHERE p.partition_no=p_home AND p.transaction_id=p_tx) THEN
     INSERT INTO semantic.erasure_original(partition_no,transaction_id) VALUES(p_home,p_tx);
    END IF;
   END IF;
   IF EXISTS (
      SELECT FROM semantic.erasure_original o CROSS JOIN LATERAL unnest(o.images || o.continuation) f
      WHERE o.partition_no=p_home AND o.transaction_id=p_tx AND o.xmin=pg_current_xact_id()::xid
        AND f.store=p_store AND f.record_key=p_key
   ) THEN RETURN; END IF;
  END IF;
  PERFORM semantic.capture_erasure_roles_unfunded(p_home,p_store,p_key,p_tx);
  RETURN;
 END IF;
 IF funded THEN
  -- Consume one actual event in this DB transaction, not a caller-supplied count or cached proof.
  SELECT * INTO budget FROM semantic.identity_receiving_capture_pending
   WHERE transaction_xid=pg_current_xact_id()::text AND partition_no=p_home AND store=p_store AND record_key=p_key
   ORDER BY ordinal LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR NOT budget.armed OR budget.source_transaction_id IS DISTINCT FROM p_tx
     OR budget.native_transaction_id IS DISTINCT FROM native_tx THEN
   RAISE EXCEPTION 'identity_receiving_capture_unfunded_event' USING ERRCODE='23514';
  END IF;
  DELETE FROM semantic.identity_receiving_capture_pending
   WHERE transaction_xid=budget.transaction_xid AND ordinal=budget.ordinal;
 END IF;
 SELECT position INTO native_position FROM core.partition WHERE partition_no=p_home;

 -- Copy and source prefixes use the same two authentic origins. The counter is
 -- their complete aggregate, including repeated account/role pairs in each origin.
 FOREACH source_tx IN ARRAY ARRAY[p_tx,CASE WHEN native_tx IS DISTINCT FROM p_tx THEN native_tx ELSE NULL END] LOOP
  CONTINUE WHEN source_tx IS NULL;
  previous_account:=NULL; previous_role:=NULL;
  LOOP
   IF previous_account IS NULL THEN
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_copy_role
     WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=source_tx
     ORDER BY erasure_copy_role.account_id,erasure_copy_role.role LIMIT 1;
   ELSE
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_copy_role
     WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=source_tx
      AND (account_id,role)>(previous_account,previous_role) ORDER BY erasure_copy_role.account_id,erasure_copy_role.role LIMIT 1;
   END IF;
   EXIT WHEN NOT FOUND;
   copies:=copies+1;
   IF funded AND copies>budget.copy_roles THEN
    RAISE EXCEPTION 'identity_receiving_capture_copy_funding_changed' USING ERRCODE='23514';
   END IF;
   IF r.role IS NULL THEN
    RAISE EXCEPTION 'identity_receiving_capture_original_identity_changed' USING ERRCODE='23514';
   END IF;
   copy_identity:=encode(sha256(convert_to(copy_identity||'|copy|'||source_tx::text||'|'||r.account_id::text||'|'||r.role,'UTF8')),'hex');
   PERFORM semantic.record_erasure_locator(p_home,r.account_id,r.role,p_store,p_key,source_tx,CASE WHEN source_tx=native_tx THEN native_position ELSE semantic.erasure_original_role_position(p_home,source_tx) END);
   previous_account:=r.account_id; previous_role:=r.role;
  END LOOP;
 END LOOP;
 FOREACH source_tx IN ARRAY ARRAY[p_tx,CASE WHEN native_tx IS DISTINCT FROM p_tx THEN native_tx ELSE NULL END] LOOP
  CONTINUE WHEN source_tx IS NULL;
  previous_account:=NULL; previous_role:=NULL;
  LOOP
   IF previous_account IS NULL THEN
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_source_role
     WHERE partition_no=p_home AND transaction_id=source_tx ORDER BY erasure_source_role.account_id,erasure_source_role.role LIMIT 1;
   ELSE
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_source_role
     WHERE partition_no=p_home AND transaction_id=source_tx AND (account_id,role)>(previous_account,previous_role)
     ORDER BY erasure_source_role.account_id,erasure_source_role.role LIMIT 1;
   END IF;
   EXIT WHEN NOT FOUND;
   sources:=sources+1;
   IF funded AND sources>budget.source_roles THEN
    RAISE EXCEPTION 'identity_receiving_capture_source_funding_changed' USING ERRCODE='23514';
   END IF;
   IF r.role IS NULL THEN
    RAISE EXCEPTION 'identity_receiving_capture_original_identity_changed' USING ERRCODE='23514';
   END IF;
   source_identity:=encode(sha256(convert_to(source_identity||'|source|'||source_tx::text||'|'||r.account_id::text||'|'||r.role,'UTF8')),'hex');
   PERFORM semantic.record_erasure_locator(p_home,r.account_id,r.role,p_store,p_key,source_tx,CASE WHEN source_tx=native_tx THEN native_position ELSE semantic.erasure_original_role_position(p_home,source_tx) END);
   previous_account:=r.account_id; previous_role:=r.role;
  END LOOP;
 END LOOP;
 IF funded AND (copies<>budget.copy_roles OR sources<>budget.source_roles) THEN
  RAISE EXCEPTION 'identity_receiving_capture_original_roles_changed' USING ERRCODE='23514';
 END IF;
 IF copy_identity IS DISTINCT FROM budget.copy_identity OR source_identity IS DISTINCT FROM budget.source_identity THEN
  RAISE EXCEPTION 'identity_receiving_capture_original_identity_changed' USING ERRCODE='23514';
 END IF;
 -- Each authentic original/native write basis is read independently. Do not
 -- substitute the job's basis for the native command or return early when the
 -- original basis is absent. A shared transaction is visited exactly once.
 FOREACH source_tx IN ARRAY ARRAY[p_tx,CASE WHEN native_tx IS DISTINCT FROM p_tx THEN native_tx ELSE NULL END] LOOP
  CONTINUE WHEN source_tx IS NULL;
  expected_basis_locators:=CASE WHEN source_tx=p_tx THEN budget.basis_locators ELSE budget.native_basis_locators END;
  expected_basis_bytes:=CASE WHEN source_tx=p_tx THEN budget.basis_bytes ELSE budget.native_basis_bytes END;
  -- The delegation expression can match only this bounded ASCII length.
  SELECT principal_kind,principal_id,position,
   CASE WHEN octet_length(requested_by)=92 THEN requested_by ELSE NULL END AS requested_by
  INTO b FROM editorial.write_basis WHERE partition_no=p_home AND transaction_id=source_tx;
  IF NOT FOUND THEN
   IF expected_basis_locators IS NOT NULL OR expected_basis_bytes IS NOT NULL THEN
    RAISE EXCEPTION 'identity_receiving_capture_basis_changed' USING ERRCODE='23514';
   END IF;
   CONTINUE;
  END IF;
  requested_bytes:=coalesce(octet_length(b.requested_by),0);
  basis_count:=CASE WHEN b.principal_kind='account' THEN 2 ELSE 0 END
   + CASE WHEN b.requested_by ~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$' THEN 3 ELSE 0 END;
  IF expected_basis_locators IS DISTINCT FROM basis_count OR expected_basis_bytes IS DISTINCT FROM requested_bytes THEN
   RAISE EXCEPTION 'identity_receiving_capture_basis_changed' USING ERRCODE='23514';
  END IF;
  INSERT INTO semantic.erasure_provenance(partition_no,transaction_id) VALUES(p_home,source_tx)
   ON CONFLICT(partition_no,transaction_id) DO UPDATE SET transaction_id=EXCLUDED.transaction_id
   RETURNING record_key INTO provenance_key;
  IF b.principal_kind='account' THEN
   PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'actor',p_store,p_key,source_tx,b.position);
   PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'actor','write_basis',provenance_key,source_tx,b.position);
  END IF;
  IF b.requested_by ~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$' THEN
   acting_human:=split_part(b.requested_by,':',4)::uuid;
   PERFORM semantic.record_erasure_locator(p_home,acting_human,'acting-human',p_store,p_key,source_tx,b.position);
   PERFORM semantic.record_erasure_locator(p_home,acting_human,'acting-human','write_basis',provenance_key,source_tx,b.position);
   PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'delegate',p_store,p_key,source_tx,b.position);
  END IF;
 END LOOP;
END; $_$;

CREATE FUNCTION semantic.capture_erasure_roles_unfunded(p_home integer, p_store text, p_key bigint, p_tx uuid) RETURNS void
    LANGUAGE plpgsql
    AS $_$
DECLARE b editorial.write_basis; provenance_key bigint; r record; native_position bigint; acting_human uuid;
 native_tx uuid:=nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid;
BEGIN
 IF semantic.capture_current_erasure_roles(p_home,p_store,p_key,p_tx) THEN RETURN; END IF;
 -- A later delivery must retain the original transaction's outbox address.
 -- Only the current command can use the native position directly.
 SELECT position INTO native_position FROM core.partition WHERE partition_no=p_home;
 FOR r IN SELECT account_id,role FROM semantic.erasure_copy_role
   WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=p_tx LOOP
  PERFORM semantic.record_erasure_locator(p_home,r.account_id,r.role,p_store,p_key,p_tx,
    CASE WHEN p_tx=native_tx THEN native_position ELSE semantic.erasure_original_role_position(p_home,p_tx) END);
 END LOOP;
 FOR r IN SELECT transaction_id,account_id,role FROM semantic.erasure_source_role
   WHERE partition_no=p_home AND transaction_id IN (p_tx,nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid) LOOP
  PERFORM semantic.record_erasure_locator(p_home,r.account_id,r.role,p_store,p_key,r.transaction_id,
    CASE WHEN r.transaction_id=native_tx THEN native_position ELSE semantic.erasure_original_role_position(p_home,r.transaction_id) END);
 END LOOP;
 SELECT * INTO b FROM editorial.write_basis WHERE partition_no=p_home AND transaction_id=p_tx;
 IF NOT FOUND THEN RETURN; END IF;
 -- Every captured record can refer to the same immutable write basis. Its own
 -- transaction already holds the provenance row it just created or locked.
 SELECT record_key INTO provenance_key FROM semantic.erasure_provenance
 WHERE partition_no=p_home AND transaction_id=p_tx AND xmin=pg_current_xact_id()::xid;
 IF NOT FOUND THEN
   INSERT INTO semantic.erasure_provenance(partition_no,transaction_id) VALUES(p_home,p_tx)
   ON CONFLICT(partition_no,transaction_id) DO UPDATE SET transaction_id=EXCLUDED.transaction_id
   RETURNING record_key INTO provenance_key;
 END IF;
 IF b.principal_kind='account' THEN
  PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'actor',p_store,p_key,p_tx,b.position);
  PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'actor','write_basis',provenance_key,p_tx,b.position);
 END IF;
 IF b.requested_by ~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$' THEN
  acting_human:=split_part(b.requested_by,':',4)::uuid;
  PERFORM semantic.record_erasure_locator(p_home,acting_human,'acting-human',p_store,p_key,p_tx,b.position);
  PERFORM semantic.record_erasure_locator(p_home,acting_human,'acting-human','write_basis',provenance_key,p_tx,b.position);
  PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'delegate',p_store,p_key,p_tx,b.position);
 END IF;
END; $_$;

CREATE FUNCTION semantic.capture_erasure_source_record() RETURNS trigger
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
 WHEN 'revision' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,r.release,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.revision r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no AND r.route>=NEW.partition_no*16 AND r.route<(NEW.partition_no+1)*16;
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
 WHEN 'external_claim' THEN SELECT true,coalesce(r.subject_id,r.reviewed_game_id),NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.external_claim r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'source_candidate' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,r.source,r.external_id,r.field_group INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.source_candidate r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'provider_review_queue_key' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.provider_review_queue_key r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'provider_review_queue_entry' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.provider_review_queue_entry r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'statement_disclosure' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,r.candidate_id,r.property,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.statement_disclosure r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'subject' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.subject r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no AND r.route>=NEW.partition_no*16 AND r.route<(NEW.partition_no+1)*16;
 WHEN 'redirect' THEN SELECT true,r.subject_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.redirect r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'account_agent_subject' THEN SELECT true,r.agent_id,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.account_agent_subject r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'account_agent_moved_link' THEN SELECT true,r.source_subject_id,NULL::uuid,NULL::uuid,r.statement_id,r.property,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.account_agent_moved_link r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'outbound_link' THEN SELECT true,r.subject_id,NULL::uuid,r.slot_id,r.statement_id,r.property,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.outbound_link r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'inbound_link' THEN SELECT true,r.source_subject_id,NULL::uuid,NULL::uuid,r.statement_id,r.property,NULL::text,r.context_id,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.inbound_link r WHERE r.erasure_key=NEW.record_key AND route BETWEEN NEW.partition_no*16 AND NEW.partition_no*16+15;
 WHEN 'identity_epoch_job' THEN SELECT true,NULL::uuid,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_job r WHERE r.erasure_key=NEW.record_key AND partition_no=NEW.partition_no;
 WHEN 'identity_epoch_home_gate' THEN SELECT true,r.original,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_home_gate r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 WHEN 'identity_epoch_mapping' THEN SELECT true,r.original,NULL::uuid,NULL::uuid,NULL::uuid,NULL::text,NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text INTO v_present,v_original,v_old_terminal,v_slot,v_candidate,v_property_id,v_release_id,v_context,v_source_name,v_external_id,v_field_group FROM semantic.identity_epoch_mapping r WHERE r.erasure_key=NEW.record_key AND r.route/16=NEW.partition_no;
 -- These stores retain their own command proof. They are technical identity
 -- state, not additional Subject observations on a different route.
 WHEN 'identity_epoch_mapping_fence' THEN SELECT true INTO v_present FROM semantic.identity_epoch_mapping_fence
  WHERE route/16=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_mapping_generation' THEN
  -- A final allocation release can update and delete the last slot in one
  -- command. Only that command's own removal receipt covers the deleted row.
  SELECT EXISTS(SELECT FROM semantic.identity_epoch_mapping_generation
   WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key)
   OR EXISTS(SELECT FROM semantic.erasure_source_disposition d
    JOIN semantic.erasure_source_commit c USING(partition_no,transaction_id)
    WHERE (d.partition_no,d.store,d.record_key,d.disposition)=(NEW.partition_no,NEW.store,NEW.record_key,'removed')
     AND d.xmin=pg_current_xact_id()::xid AND c.xmin=d.xmin)
  INTO v_present;
 WHEN 'identity_epoch_mapping_head' THEN SELECT true INTO v_present FROM semantic.identity_epoch_mapping_head
  WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_mapping_plan' THEN SELECT true INTO v_present FROM semantic.identity_epoch_mapping_plan
  WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_mapping_effect' THEN SELECT true INTO v_present FROM semantic.identity_epoch_mapping_effect
  WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_mapping_payload' THEN SELECT true INTO v_present FROM semantic.identity_epoch_mapping_payload
  WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_mapping_point_custody' THEN SELECT true INTO v_present FROM semantic.identity_epoch_mapping_point_custody
  WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_mapping_undo' THEN SELECT true INTO v_present FROM semantic.identity_epoch_mapping_undo
  WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_mapping_withdrawal' THEN SELECT true INTO v_present FROM semantic.identity_epoch_mapping_withdrawal
  WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_source_consumer_custody' THEN SELECT true INTO v_present FROM semantic.identity_epoch_source_consumer_custody
  WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
 WHEN 'identity_epoch_source_consumer_terminal' THEN SELECT true INTO v_present FROM semantic.identity_epoch_source_consumer_terminal
  WHERE partition_no=NEW.partition_no AND erasure_key=NEW.record_key;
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

CREATE FUNCTION semantic.capture_erasure_source_removal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
 native_home integer;
 native_tx uuid;
 source_store text := coalesce(TG_ARGV[0],TG_TABLE_NAME);
BEGIN
 IF source_store='release_composite' THEN native_home:=OLD.extension_route/16;
 ELSIF source_store LIKE 'identity_epoch_%' AND source_store NOT IN ('identity_epoch_mapping','identity_epoch_home_gate','identity_epoch_mapping_fence') THEN native_home:=OLD.partition_no;
 ELSE native_home:=OLD.route/16;
 END IF;
 SELECT b.transaction_id INTO native_tx FROM core.partition p JOIN editorial.write_basis b
 ON b.partition_no=p.partition_no AND b.position=p.position
 WHERE p.partition_no=native_home AND b.xmin=pg_current_xact_id()::xid;
 IF native_tx IS NULL THEN
  SELECT n.transaction_id INTO native_tx FROM core.partition p JOIN semantic.identity_epoch_native_commit n
  ON n.partition_no=p.partition_no AND n.position=p.position
  WHERE p.partition_no=native_home AND n.xmin=pg_current_xact_id()::xid;
 END IF;
 IF native_tx IS NULL THEN
  SELECT c.transaction_id INTO native_tx FROM core.partition p JOIN semantic.erasure_source_commit c
  ON c.partition_no=p.partition_no AND c.position=p.position
  WHERE p.partition_no=native_home AND c.xmin=pg_current_xact_id()::xid;
 END IF;
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN OLD; END IF;
 IF native_tx IS NULL THEN RAISE EXCEPTION 'Semantic source removal requires native command custody' USING ERRCODE='23514'; END IF;
 INSERT INTO semantic.erasure_source_commit(partition_no,transaction_id,epoch,position)
 SELECT native_home,native_tx,epoch,position FROM core.partition WHERE partition_no=native_home
 ON CONFLICT DO NOTHING;
 INSERT INTO semantic.erasure_source_disposition(partition_no,store,record_key,disposition,transaction_id)
 VALUES(native_home,source_store,OLD.erasure_key,'removed',native_tx)
 ON CONFLICT(partition_no,store,record_key) DO UPDATE SET disposition=EXCLUDED.disposition,transaction_id=EXCLUDED.transaction_id,native_xmin=NULL;
 RETURN OLD;
END; $$;

CREATE FUNCTION semantic.capture_external_claim_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'external_claim',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_fact_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'fact',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_hidden_candidate_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.moderation WHERE route=NEW.route AND subject_id=NEW.subject_id AND security_revision=NEW.security_revision);
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'hidden_candidate',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_basis_effect() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_home integer;
  new_home integer;
  old_pending integer := 0;
  new_pending integer := 0;
  changed boolean := true;
BEGIN
  IF TG_TABLE_NAME='identity_epoch_group' AND TG_OP='INSERT' THEN
    IF semantic.identity_basis_birth(NEW) THEN
      UPDATE semantic.identity_home SET birth_revision=birth_revision+1,birth_xid=pg_current_xact_id()
      WHERE partition_no=NEW.partition_no;
      IF NOT FOUND THEN RAISE EXCEPTION 'Missing identity home for certified birth'; END IF;
      RETURN NULL;
    END IF;
  END IF;
  IF TG_TABLE_NAME='redirect' THEN
    old_home := OLD.route/16;
    new_home := NEW.route/16;
  ELSIF TG_TABLE_NAME='identity_epoch_group' THEN
    old_home := OLD.partition_no;
    new_home := NEW.partition_no;
    old_pending := (OLD.pending_job IS NOT NULL)::integer;
    new_pending := (NEW.pending_job IS NOT NULL)::integer;
    changed := (OLD.partition_no,OLD.terminal,OLD.generation,OLD.version,OLD.published_epoch,OLD.owner_epoch,OLD.ready,OLD.observed_count)
      IS DISTINCT FROM (NEW.partition_no,NEW.terminal,NEW.generation,NEW.version,NEW.published_epoch,NEW.owner_epoch,NEW.ready,NEW.observed_count);
  ELSE
    old_home := OLD.partition_no;
    new_home := NEW.partition_no;
    IF old_home IS NOT NULL AND old_home IS DISTINCT FROM new_home THEN
      UPDATE semantic.identity_home SET control_epoch=NULL,control_pending=false WHERE partition_no=old_home;
    END IF;
    IF new_home IS NOT NULL THEN
      UPDATE semantic.identity_home SET control_epoch=NEW.published_epoch,control_pending=NEW.pending_job IS NOT NULL
      WHERE partition_no=new_home;
    END IF;
    RETURN NULL;
  END IF;

  IF changed OR old_pending<>new_pending OR old_home IS DISTINCT FROM new_home THEN
    IF old_home IS NOT NULL AND old_home IS DISTINCT FROM new_home THEN
      UPDATE semantic.identity_home SET generation=generation+1,group_pending=group_pending-old_pending
      WHERE partition_no=old_home;
      old_pending := 0;
    END IF;
    IF new_home IS NOT NULL THEN
      UPDATE semantic.identity_home SET generation=generation+changed::integer,
        group_pending=group_pending+new_pending-old_pending WHERE partition_no=new_home;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.capture_identity_basis_topology() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP<>'INSERT' AND (TG_OP='DELETE' OR OLD.partition_no<>NEW.partition_no) THEN
    UPDATE semantic.identity_home SET epoch=NULL,node=NULL,write_state=NULL,moved_to=NULL WHERE partition_no=OLD.partition_no;
  END IF;
  IF TG_OP<>'DELETE' THEN
    UPDATE semantic.identity_home SET epoch=NEW.epoch,node=NEW.node,write_state=NEW.write_state,moved_to=NEW.moved_to
      WHERE partition_no=NEW.partition_no;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.capture_identity_epoch_ack_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.identity_epoch_job WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id);
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,'identity_epoch_ack',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_admission_attempt_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.identity_epoch_job WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id);
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,'identity_epoch_admission_attempt',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_admission_plan_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.identity_epoch_job WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id);
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,'identity_epoch_admission_plan',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_admission_receipt_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.identity_epoch_job WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id);
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,'identity_epoch_admission_receipt',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_admission_source_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.identity_epoch_job WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id);
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'identity_epoch_admission_source',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_change_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.identity_epoch_job WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id);
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,'identity_epoch_change',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_effect_receipt_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.identity_epoch_job WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id);
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,'identity_epoch_effect_receipt',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_home_gate_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'identity_epoch_home_gate',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_input_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.identity_epoch_job WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id);
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,'identity_epoch_input',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_job_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,'identity_epoch_job',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_key(r integer, id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE owned boolean;
BEGIN
 PERFORM semantic.guard_identity_terminal_closure_key(r,id);
 PERFORM 1 FROM semantic.identity_epoch_dirty WHERE route=r AND original=id FOR UPDATE;
 owned:=semantic.identity_epoch_mapping_owns(r,id);
 IF (EXISTS(SELECT 1 FROM semantic.identity_epoch_admission_source_hold
       WHERE partition_no=r/16 AND route=r AND original=id AND NOT closed)
     OR EXISTS(SELECT 1 FROM semantic.identity_epoch_mapping_fence WHERE route=r AND destination=id)) AND NOT owned
 THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 INSERT INTO semantic.identity_epoch_dirty(route,original) VALUES(r,id)
 ON CONFLICT(route,original) DO UPDATE SET revision=semantic.identity_epoch_dirty.revision+1;
 IF owned THEN
   UPDATE semantic.identity_epoch_dirty SET captured_revision=revision WHERE route=r AND original=id;
   RETURN;
 END IF;
 UPDATE semantic.identity_epoch_bootstrap_home SET needs_work=true,sealed_generation=NULL,
   sealed_transaction_id=NULL,sealed_epoch=NULL,sealed_position=NULL WHERE partition_no=r/16;
 UPDATE semantic.identity_epoch_group SET ready=false,version=version+1
   WHERE partition_no=r/16 AND terminal=id AND pending_job IS NULL;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_mapping_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'identity_epoch_mapping',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;home integer;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid;
 IF native_tx IS NULL THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 IF TG_TABLE_NAME='identity_epoch_mapping_fence' THEN home:=NEW.route/16; ELSE home:=NEW.partition_no; END IF;
 PERFORM semantic.capture_erasure_roles(home,TG_TABLE_NAME,NEW.erasure_key,native_tx);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_TABLE_NAME='merge_member' THEN
    IF TG_OP='UPDATE' AND (OLD.route,OLD.subject_id,OLD.member_id)=(NEW.route,NEW.subject_id,NEW.member_id) THEN RETURN NEW; END IF;
    IF TG_OP IN ('UPDATE','DELETE') THEN
      INSERT INTO semantic.identity_epoch_member_dirty(route,terminal,original) VALUES(OLD.route,OLD.subject_id,OLD.member_id)
      ON CONFLICT(route,terminal,original) DO UPDATE SET revision=semantic.identity_epoch_member_dirty.revision+1;
      PERFORM semantic.capture_identity_epoch_key(OLD.route,OLD.subject_id);
    END IF;
    IF TG_OP IN ('UPDATE','INSERT') THEN
      INSERT INTO semantic.identity_epoch_member_dirty(route,terminal,original) VALUES(NEW.route,NEW.subject_id,NEW.member_id)
      ON CONFLICT(route,terminal,original) DO UPDATE SET revision=semantic.identity_epoch_member_dirty.revision+1;
      PERFORM semantic.capture_identity_epoch_key(NEW.route,NEW.subject_id);
    END IF;
  ELSE
    IF TG_OP IN ('UPDATE','DELETE') THEN PERFORM semantic.capture_identity_epoch_key(OLD.route,OLD.subject_id); END IF;
    IF TG_OP IN ('UPDATE','INSERT') THEN PERFORM semantic.capture_identity_epoch_key(NEW.route,NEW.subject_id); END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_source_image(p_home integer, p_job uuid, p_epoch bigint, p_unit integer, p_scope text, p_frame uuid) RETURNS bytea
    LANGUAGE plpgsql
    AS $$
BEGIN
 RETURN semantic.capture_identity_epoch_source_image(
  p_home,p_job,p_epoch,p_unit,p_scope,p_frame,NULL::uuid,NULL::text);
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_source_image(p_home integer, p_job uuid, p_epoch bigint, p_unit integer, p_scope text, p_frame uuid, p_original uuid, p_action text) RETURNS bytea
    LANGUAGE plpgsql
    AS $$
DECLARE saved record;destinations uuid[];image bytea;
BEGIN
 SELECT e.*,e.xmin::text AS creator_xid INTO saved
 FROM semantic.identity_epoch_mapping_effect e
 WHERE e.partition_no=p_home AND e.job_id=p_job AND e.unit=p_unit FOR UPDATE;
 IF NOT FOUND OR saved.creator_xid IS DISTINCT FROM pg_current_xact_id()::xid::text
  OR saved.job_epoch IS DISTINCT FROM p_epoch OR saved.scope_digest IS DISTINCT FROM p_scope
  OR saved.transaction_id IS DISTINCT FROM p_frame THEN
  RAISE EXCEPTION 'Native source image requires its exact effect frame' USING ERRCODE='23514';
 END IF;
 IF (p_original IS NULL) IS DISTINCT FROM (p_action IS NULL)
  OR (p_action IS NOT NULL AND p_action IS DISTINCT FROM 'source') THEN
  RAISE EXCEPTION 'Native source effect stamp does not match its frame' USING ERRCODE='23514';
 END IF;
 SELECT array_agg(f.destination) INTO destinations FROM (
  SELECT destination FROM semantic.identity_epoch_mapping_fence
  WHERE route/16=p_home AND transaction_id=p_frame AND job_id=p_job AND job_epoch=p_epoch
  ORDER BY route,destination LIMIT 2
 ) f;
 IF destinations IS NULL THEN
  IF p_original IS NOT NULL OR p_action IS NOT NULL THEN
   RAISE EXCEPTION 'Native source effect stamp does not match its frame' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
 END IF;
 IF cardinality(destinations)<>1 THEN
  RAISE EXCEPTION 'Native source image requires one source gate' USING ERRCODE='23514';
 END IF;
 IF p_action IS NOT NULL AND p_original IS DISTINCT FROM destinations[1] THEN
  RAISE EXCEPTION 'Native source effect stamp does not match its frame' USING ERRCODE='23514';
 END IF;
 IF saved.source_image_version IS NOT NULL THEN
  image:=semantic.identity_epoch_source_image_v1(p_home,destinations[1],p_frame);
  IF saved.source_image_version<>1 OR image IS NULL OR image IS DISTINCT FROM saved.source_image_digest
   OR saved.source_original IS DISTINCT FROM p_original OR saved.source_action IS DISTINCT FROM p_action THEN
   RAISE EXCEPTION 'Native source image replay changed' USING ERRCODE='23514';
  END IF;
  RETURN image;
 END IF;
 UPDATE semantic.identity_epoch_mapping_effect
  SET source_image_version=1,source_original=p_original,source_action=p_action
 WHERE partition_no=p_home AND job_id=p_job AND unit=p_unit
 RETURNING source_image_digest INTO image;
 RETURN image;
END; $$;

CREATE FUNCTION semantic.capture_identity_epoch_step_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 IF NEW.step='search-canonical-index' AND NEW.partition_no<>
    (get_byte(uuid_send(NEW.job_id),10)*256+get_byte(uuid_send(NEW.job_id),11))/16 THEN
  -- The foreign receiving command binds the admitted roles to its own native step transaction.
  native_tx:=NEW.transaction_id;
 ELSE
  native_tx:=(SELECT recorded_transaction_id FROM semantic.identity_epoch_job WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id);
 END IF;
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,'identity_epoch_step',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_prearm_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 -- Reclaim changes only the directory's physical deletion cursor and proof.
 IF TG_TABLE_NAME='identity_epoch_prearm_directory' AND TG_OP='UPDATE'
  AND to_jsonb(NEW)-ARRAY['reclaim_after','reclaim_transaction_id','reclaimed']
      = to_jsonb(OLD)-ARRAY['reclaim_after','reclaim_transaction_id','reclaimed']
 THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='identity_epoch_prearm_bridge' AND TG_OP='UPDATE'
  AND to_jsonb(NEW)-'reclaim_transaction_id'=to_jsonb(OLD)-'reclaim_transaction_id'
 THEN RETURN NEW; END IF;
 native_tx:=coalesce((to_jsonb(NEW)->>'transaction_id')::uuid,
   nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid);
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,native_tx);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_public_writer() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE h integer; v bigint; o uuid;
BEGIN
 IF TG_OP='DELETE' THEN h:=OLD.route>>4; o:=OLD.subject_id;
 ELSE h:=NEW.route>>4; o:=NEW.subject_id; END IF;
 INSERT INTO semantic.identity_public_writer(partition_no) VALUES(h)
 ON CONFLICT(partition_no) DO UPDATE SET revision=semantic.identity_public_writer.revision+1
 RETURNING revision INTO v;
 INSERT INTO semantic.identity_public_dirty VALUES(h,o,v)
 ON CONFLICT(partition_no,original) DO UPDATE SET revision=excluded.revision;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;

CREATE FUNCTION semantic.capture_identity_receiving_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_identity_source_consumer_custody_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_inbound_link_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'inbound_link',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_moderation_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'moderation',NEW.erasure_key,native_tx);
 PERFORM semantic.record_erasure_locator(NEW.route/16,NEW.actor,'operator','moderation',NEW.erasure_key,native_tx,NULL);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_original_roles() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  p_home integer:=NEW.partition_no;
  p_tx uuid:=NEW.transaction_id;
  xid_now xid8 := pg_current_xact_id();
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
            AND b.xmin=xid_now::xid) AS actor,
         (SELECT ss.erasure_key FROM semantic.record_source_set ss
          WHERE (ss.partition_no,ss.transaction_id)=(p_home,p_tx)
            AND ss.sealed AND ss.native_xid=xid_now::text AND ss.members<=9) AS set_key,
         (SELECT o.subject::uuid FROM core.outbox o
          WHERE (o.partition_no,o.position,o.event_seq)=(p_home,c.position,0)
            AND (o.epoch,o.type,o.payload_state)=(c.epoch,'com.rezics.subject.created.v1','present')
            AND o.xmin=xid_now::xid) AS item
    INTO origin
    FROM semantic.erasure_source_commit c
   WHERE (c.partition_no,c.transaction_id)=(p_home,p_tx) AND c.xmin=xid_now::xid
     AND EXISTS (SELECT FROM core.partition h WHERE (h.partition_no,h.epoch,h.position)=(p_home,c.epoch,c.position)
                   AND h.write_state='active' AND h.xmin=xid_now::xid);
  IF NOT FOUND OR origin.actor IS NULL OR origin.set_key IS NULL OR origin.item IS NULL
    THEN RETURN NULL; END IF;
  home_route:=get_byte(uuid_send(origin.item),10)*256+get_byte(uuid_send(origin.item),11);
  IF home_route/16<>p_home
     OR NOT EXISTS (SELECT FROM core.receipt r
                    WHERE (r.partition_no,r.principal_kind,r.principal_id,r.command_kind,r.idempotency_key)=
                      (p_home,'account',origin.actor,'subject.create',current_setting('semantic.birth_receipt',true))
                      AND (r.transaction_id,r.epoch,r.position,r.payload_state)=(p_tx,origin.epoch,origin.position,'present')
                      AND r.xmin=xid_now::xid)
     OR EXISTS (SELECT FROM semantic.erasure_source_seal WHERE partition_no=p_home AND account_id=origin.actor)
     OR EXISTS (SELECT FROM semantic.erasure_home WHERE partition_no=p_home AND account_id=origin.actor)
    THEN RETURN NULL; END IF;
  SELECT origin.actor, origin.item, home_route AS route, origin.position, origin.set_key,
         r.erasure_key AS revision_key, r.release,
         (SELECT s.erasure_key FROM semantic.subject s
          WHERE (s.route,s.subject_id)=(home_route,origin.item) AND s.recorded_transaction_id=p_tx
            AND s.xmin=xid_now::xid) AS subject_key,
         m.terminal,m.epoch AS identity_epoch,m.erasure_key AS mapping_key,
         (SELECT g.erasure_key FROM semantic.identity_epoch_home_gate g
          WHERE (g.route,g.destination,g.original)=(home_route,origin.item,origin.item)
            AND g.recorded_transaction_id=p_tx AND g.xmin=xid_now::xid
            AND g.terminal=origin.item AND m.epoch=g.epoch) AS gate_key
    INTO head
    FROM semantic.revision r, semantic.identity_epoch_mapping m
   WHERE (r.route,r.subject_id,r.revision)=(home_route,origin.item,1)
     AND r.recorded_transaction_id=p_tx AND r.kind='create' AND r.xmin=xid_now::xid
     AND (m.route,m.original)=(home_route,origin.item)
     AND m.recorded_transaction_id=p_tx AND m.terminal=origin.item AND m.xmin=xid_now::xid;
  IF NOT FOUND OR head.subject_key IS NULL OR head.gate_key IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM semantic.erasure_source_role
      WHERE (partition_no,transaction_id,account_id,role)=(p_home,p_tx,head.actor,'operator') AND xmin=xid_now::xid)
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
        AND f.recorded_transaction_id=p_tx AND f.xmin=xid_now::xid
    UNION ALL
    SELECT 'record_source_set_member',a.erasure_key,NULL,a.candidate_id,NULL
      FROM semantic.record_source_set_member a WHERE (a.partition_no,a.transaction_id)=(p_home,p_tx)
        AND a.subject_id=head.item AND a.source_revision=1 AND a.xmin=xid_now::xid
    UNION ALL
    SELECT 'record_source_set_member',a.erasure_key,NULL,a.candidate_id,NULL
      FROM semantic.record_source_set s CROSS JOIN LATERAL unnest(s.initial_sources) a
      WHERE (s.partition_no,s.transaction_id)=(p_home,p_tx)
        AND s.erasure_key=head.set_key AND s.native_xid=xid_now::text AND s.sealed AND a.subject_id=head.item
    LIMIT 24
  )
  SELECT array_agg(ROW(a.store,a.record_key,a.slot_id,a.candidate_id,NULL,a.release)::semantic.original_role_image)
    INTO items FROM artifacts a;
  IF cardinality(items)>23
     OR EXISTS (SELECT FROM semantic.candidate c WHERE (c.route,c.subject_id)=(head.route,head.item))
     OR EXISTS (SELECT FROM unnest(items) f JOIN semantic.erasure_copy_role r
                ON (r.partition_no,r.store,r.record_key,r.transaction_id)=(p_home,f.store,f.record_key,p_tx))
     THEN RETURN NULL; END IF;

  -- Reserve one basis in the primary twelve. A continuation contains
  -- two roles per image and fits at most (100 - 4) / (2 * 4) images.
  -- A 24th non-basis image is the overflow witness, never a truncated role.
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

CREATE FUNCTION semantic.capture_outbound_link_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 -- Only a physical row of this exact authenticated birth can take the
 -- existing system-actor disposition. Its separate copy receipt still
 -- has to pass the deferred no-role, no-basis and system seal checks.
 IF TG_OP='INSERT' AND NEW.relation AND NEW.present AND NOT NEW.suppressed
    AND NEW.context_id='00000000-0000-8000-8000-000000000000'
    AND NEW.filter_value='00000000-0000-0000-0000-000000000000'
    AND NEW.source_type='schema:Book' AND NEW.outbound_order='name'
    AND (NEW.source_revision,NEW.source_security_revision,NEW.source_key_revision,NEW.target_revision)=(1,0,1,0)
    AND NEW.value='value' AND NEW.external IS NULL
    AND NEW.recorded_transaction_id<>nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid
    AND EXISTS (
      SELECT FROM semantic.birth_holder_origin(NEW.route/16,
          nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid) o
      JOIN semantic.birth_link_receipt(nullif(current_setting('semantic.birth_receipt_row',true),'')::tid) d
        ON (d.partition_no,d.origin_epoch,d.origin_position,d.page_key)=
        (NEW.route/16,o.epoch,o.original_position,'out:'||NEW.route||':0')
      WHERE (o.source_route,o.holder,o.prop,o.statement_key,o.slot,o.target,o.source_order)=
        (NEW.route,NEW.subject_id,NEW.property,NEW.statement_id,NEW.slot_id,NEW.target_subject_id,NEW.source_order_key)
        AND d.receiver_position IS NULL
        AND (d.receiver_transaction_id,d.envelope_id,d.holder_through,d.holder_key)=
            (NEW.recorded_transaction_id,o.event_id,o.original_position,NEW.erasure_key)
        AND d.holder_original_v1::text=current_setting('semantic.erasure_native_transaction',true)
    ) AND semantic.relation_source_copy_allowed(NEW.subject_id,NEW.statement_id)
 THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'outbound_link',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_provider_review_queue_key() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid; k bigint; p bigint;
BEGIN
  IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
  SELECT r.recorded_transaction_id INTO native_tx FROM semantic.candidate c
    JOIN semantic.revision r USING(route,subject_id,revision)
    WHERE c.route=NEW.route AND c.subject_id=NEW.subject_id AND c.candidate_id=NEW.candidate_id;
  IF native_tx IS NULL THEN RAISE EXCEPTION 'Provider candidate has no native provenance'; END IF;
  SELECT position INTO p FROM core.partition WHERE partition_no=NEW.route/16;
  INSERT INTO semantic.provider_review_queue_key(route,source,subject_id,candidate_id,recorded_transaction_id,captured_position)
    VALUES(NEW.route,NEW.source,NEW.subject_id,NEW.candidate_id,native_tx,p)
    ON CONFLICT(route,source,subject_id,candidate_id) DO NOTHING;
  SELECT erasure_key INTO k FROM semantic.provider_review_queue_key
    WHERE route=NEW.route AND source=NEW.source AND subject_id=NEW.subject_id AND candidate_id=NEW.candidate_id;
  PERFORM semantic.capture_provider_review_queue_roles(NEW.route,k,NEW.subject_id,NEW.candidate_id,native_tx);
  RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_provider_review_queue_roles(p_route integer, p_key bigint, p_subject uuid, p_candidate uuid, p_tx uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE r record; n integer:=0;
BEGIN
  FOR r IN SELECT l.account_id,l.role FROM semantic.candidate c
    JOIN semantic.erasure_locator l ON l.partition_no=p_route/16 AND l.store='candidate' AND l.record_key=c.erasure_key
    WHERE c.route=p_route AND c.subject_id=p_subject AND c.candidate_id=p_candidate
    ORDER BY l.account_id,l.role LIMIT 9 LOOP
    n:=n+1;
    IF n>8 THEN RAISE EXCEPTION 'Provider candidate role bound exceeded'; END IF;
    INSERT INTO semantic.erasure_copy_role(partition_no,store,record_key,transaction_id,account_id,role)
      VALUES(p_route/16,'provider_review_queue_key',p_key,p_tx,r.account_id,r.role) ON CONFLICT DO NOTHING;
  END LOOP;
  PERFORM semantic.capture_erasure_roles(p_route/16,'provider_review_queue_key',p_key,p_tx);
END; $$;

CREATE FUNCTION semantic.capture_record_source_set_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source_row record; role_row record; native_route integer;
BEGIN
 IF TG_OP='UPDATE' THEN
  -- These are first-version Facts of a new Subject. Candidate sources,
  -- earlier versions and inherited attribution use the scalar path below.
  -- Every inline record has its own opaque key. Validate their coverage
  -- as a set on the same live packet, including its continuation. A miss
  -- retains the ordinary per-member receipt and scalar capture.
  IF nullif(current_setting('semantic.birth_receipt',true),'') IS NOT NULL
     AND nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid=NEW.transaction_id
     AND EXISTS (
       SELECT FROM semantic.erasure_original o
       WHERE (o.partition_no,o.transaction_id)=(NEW.partition_no,NEW.transaction_id)
         AND o.xmin=pg_current_xact_id()::xid
         AND ARRAY(SELECT i.record_key FROM unnest(o.images || o.continuation) i
                   WHERE i.store='record_source_set_member')
             @> ARRAY(SELECT m.erasure_key FROM unnest(NEW.initial_sources) m)
     ) THEN RETURN NULL; END IF;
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

CREATE FUNCTION semantic.capture_redirect_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'redirect',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_release_composite_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 SELECT recorded_transaction_id INTO native_tx FROM semantic.context_extension
 WHERE route=NEW.extension_route AND context_id=NEW.extension_context_id AND digest=NEW.extension_digest;
 PERFORM semantic.capture_erasure_roles(NEW.extension_route/16,'release_composite',NEW.erasure_key,native_tx);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_resource_role_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE k bigint;
BEGIN
 IF NEW.subject_kind<>'identity' OR NEW.grant_role NOT IN ('semantic.context.owner','semantic.zone.owner') THEN RETURN NEW; END IF;
 IF NEW.grant_role='semantic.context.owner' THEN
  SELECT erasure_key INTO k FROM semantic.context WHERE route=NEW.route AND context_id=NEW.resource_id;
  IF k IS NOT NULL THEN PERFORM semantic.record_erasure_locator(NEW.route/16,NEW.subject_id,'owner','context',k,NEW.transaction_id,NULL); END IF;
 ELSE
  SELECT erasure_key INTO k FROM zones.zone WHERE route=NEW.route AND zone_id=NEW.resource_id;
  IF k IS NOT NULL THEN PERFORM semantic.record_erasure_locator(NEW.route/16,NEW.subject_id,'owner','zone',k,NEW.transaction_id,NULL); END IF;
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_retraction_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT recorded_transaction_id FROM semantic.revision WHERE route=NEW.route AND subject_id=NEW.subject_id AND revision=NEW.revision);
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'retraction',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_revision_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'revision',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_search_agent_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM semantic.refresh_erased_search_count(NEW.route,semantic.personal_agent_id(NEW.account_id));
  PERFORM nextval('semantic.search_canonical_generation');
  RETURN NULL;
END
$$;

CREATE FUNCTION semantic.capture_source_candidate_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT r.recorded_transaction_id FROM semantic.candidate c JOIN semantic.revision r USING(route,subject_id,revision) WHERE c.route=NEW.route AND c.subject_id=NEW.subject_id AND c.candidate_id=NEW.candidate_id);
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'source_candidate',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_source_update_report_basis() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE basis_key bigint;
BEGIN
  INSERT INTO semantic.erasure_provenance(partition_no, transaction_id)
  VALUES (NEW.partition_no, NEW.id)
  RETURNING record_key INTO basis_key;
  PERFORM semantic.capture_erasure_roles(NEW.partition_no, 'write_basis', basis_key, NEW.id);
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.capture_statement_disclosure_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=(SELECT r.recorded_transaction_id FROM semantic.candidate c JOIN semantic.revision r USING(route,subject_id,revision) WHERE c.route=NEW.route AND c.subject_id=NEW.subject_id AND c.candidate_id=NEW.candidate_id);
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'statement_disclosure',NEW.erasure_key,native_tx);
 PERFORM semantic.record_erasure_locator(NEW.route/16,NEW.account_id,'subject','statement_disclosure',NEW.erasure_key,native_tx,NULL);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_subject_access_page_v1(member_birth bigint, lo integer, hi integer) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE saved semantic.subject_access_page_v1; original jsonb;
BEGIN
  -- Serialize both fresh calls and uncertain-commit retries with Core capture.
  PERFORM FROM core.subject_retention_domain WHERE singleton FOR SHARE;
  PERFORM FROM core.subject_subscription_v1 WHERE birth=member_birth FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing Subject membership'; END IF;
  SELECT * INTO saved FROM semantic.subject_access_page_v1 WHERE (birth,first_home)=(member_birth,lo);
  IF NOT FOUND THEN
    INSERT INTO semantic.subject_access_page_v1(birth,first_home,end_home)
      VALUES(member_birth,lo,hi) RETURNING * INTO saved;
  ELSE
    IF saved.end_home IS DISTINCT FROM hi THEN RAISE EXCEPTION 'Original Subject Access interval mismatch'; END IF;
    IF semantic.subject_access_definition_v1(member_birth) IS DISTINCT FROM saved.definition_digest
      THEN RAISE EXCEPTION 'Original Subject definition or membership keys changed'; END IF;
    -- The domain and membership are locked above. Reopen shared registration,
    -- store and restore lineage once, then compare the two original pages
    -- against the current native owner, privacy head and cleanup of every home.
    SELECT c.cuts INTO STRICT original FROM core.subject_retention_page_v1 c
      JOIN core.subject_subscription_v1 m USING(birth)
      JOIN core.subject_retention_domain d ON d.singleton AND NOT d.fenced AND
        (d.restore_generation,d.registration_generation)=(m.restore_generation,m.registration_generation)
      CROSS JOIN LATERAL core.subject_retention_heads_v1(lo) anchor
      WHERE (c.birth,c.first_home,c.end_home)=(member_birth,lo,hi) AND anchor.restore=m.restore_generation
        AND m.opened_xid<>pg_current_xact_id();
    -- The stamp binds the original comparison. Membership, definition and
    -- store/restore lineage above are still reopened on each receiver call.
    IF semantic.subject_quiet_page_current_v1(saved) THEN RETURN saved.cuts; END IF;
    IF NOT semantic.subject_access_range_current_v1(saved,lo,hi) OR
      (SELECT count(*) FROM jsonb_array_elements(saved.cuts) WITH ORDINALITY s(cut,ordinal)
       CROSS JOIN LATERAL (SELECT lo+ordinal::integer-1 AS home) i
       CROSS JOIN LATERAL (SELECT epoch,position FROM core.partition WHERE partition_no=i.home AND write_state='active' LIMIT 1) h
       CROSS JOIN LATERAL (SELECT generation FROM core.publication_authority_epoch WHERE home_no=i.home LIMIT 1) g
       CROSS JOIN LATERAL (SELECT position FROM semantic.public_filter_privacy_head WHERE partition_no=i.home
         AND owner_epoch=h.epoch AND NOT population_fenced LIMIT 1) n
       LEFT JOIN core.subject_cleanup_v1 permit ON permit.home=i.home
       WHERE cut @> (original->(ordinal::integer-1)) AND
         (cut->>'home',cut->>'epoch',cut->>'generation')=(i.home::text,h.epoch::text,g.generation::text)
         AND (cut->>'command')::bigint<=h.position AND (cut->>'privacy')::bigint<=n.position
         AND (permit.home IS NULL OR ((permit.owner_epoch,permit.home_generation,permit.restore_generation)=
           (h.epoch,g.generation,(SELECT restore_generation FROM core.subject_subscription_v1 WHERE birth=member_birth))
           AND permit.command_through<=(cut->>'command')::bigint AND permit.privacy_through<=(cut->>'privacy')::bigint)))<>hi-lo
      THEN RAISE EXCEPTION 'Original Subject Access authority changed'; END IF;
  END IF;
  RETURN saved.cuts;
END $$;

CREATE FUNCTION semantic.capture_subject_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'subject',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.capture_term_head() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
 batch semantic.fact[];
 edit_tx uuid:=nullif(current_setting('semantic.term_edit',true),'')::uuid;
BEGIN
 -- The correction statement writes its heads alongside the facts. The hint
 -- alone cannot skip capture. Check the native revision and every slot.
 IF edit_tx IS NOT NULL THEN
   IF NOT EXISTS (
     SELECT FROM inserted_facts f
     WHERE f.recorded_transaction_id<>edit_tx OR (f.kind<>'alias' AND f.log_seq<>1)
       OR (SELECT true FROM semantic.term_head h JOIN semantic.revision r USING (route,subject_id)
           WHERE (h.route,h.subject_id,h.kind,h.language)=(f.route,f.subject_id,f.kind,f.language)
             AND h.slot_id=f.slot_id AND h.active AND h.first_seq=1
             AND r.recorded_transaction_id=edit_tx AND r.kind='terms'
             AND r.xmin=pg_current_xact_id()::xid AND h.xmin=r.xmin
           LIMIT 1) IS NOT TRUE
   ) THEN RETURN NULL; END IF;
 END IF;
 FOR batch IN
   WITH arrivals AS (
     SELECT f::semantic.fact AS fact,row_number() OVER () AS position FROM inserted_facts f WHERE kind<>'statement'
   ), heads AS (
     SELECT fact,position,row_number() OVER (
       PARTITION BY (fact).route,(fact).subject_id,(fact).kind,(fact).language ORDER BY position
     ) AS occurrence FROM arrivals
   )
   SELECT array_agg(fact ORDER BY position) FROM heads GROUP BY occurrence ORDER BY occurrence
 LOOP
   INSERT INTO semantic.term_head(route,subject_id,kind,language,slot_id,first_seq,support_transaction_id)
   SELECT f.route,f.subject_id,f.kind,f.language,f.slot_id,CASE WHEN f.kind='alias' THEN 1 ELSE f.log_seq END,
     f.recorded_transaction_id FROM unnest(batch) f
   ON CONFLICT(route,subject_id,kind,language) DO UPDATE
   SET slot_id=EXCLUDED.slot_id,first_seq=EXCLUDED.first_seq,active=true
   WHERE term_head.slot_id=EXCLUDED.slot_id OR EXISTS (
     SELECT 1 FROM semantic.revision r WHERE r.route=EXCLUDED.route AND r.subject_id=EXCLUDED.subject_id
       AND r.recorded_transaction_id=EXCLUDED.support_transaction_id AND r.kind='identity');
 END LOOP;
 RETURN NULL;
END; $$;

CREATE FUNCTION semantic.capture_zone_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  scope jsonb;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN
  -- A terminal owner transition is irreversible. Preserve the admitted branch
  -- before the Zone head loses the account, in this same native command.
  IF TG_OP='UPDATE' AND OLD.owner_id IS NOT NULL AND NEW.owner_id IS NULL THEN
   scope:=OLD.withholding#>'{grants,scope}';
   INSERT INTO semantic.erasure_zone_terminal(partition_no,record_key,job_id,version,at,epoch,
     owner_transaction,owner_revision,owner_lifecycle,deletion_generation,protection_revision,
     terminal_transaction,terminal_position,terminal_revision,terminal_lifecycle)
   SELECT b.partition_no,NEW.erasure_key,w.job_id,e.version,e.at,b.epoch,
     CASE WHEN scope IS NULL THEN OLD.transaction_id ELSE (scope#>>'{terminal,primaryOwner,transactionId}')::uuid END,
     CASE WHEN scope IS NULL THEN OLD.revision ELSE (scope->>'revision')::bigint END,
     CASE WHEN scope IS NULL THEN OLD.lifecycle_revision ELSE (scope->>'lifecycleRevision')::bigint END,
     CASE WHEN scope IS NULL THEN coalesce(OLD.deletion_generation,OLD.transaction_id) ELSE (scope->>'generation')::uuid END,
     CASE WHEN scope IS NULL THEN OLD.lifecycle_revision ELSE (scope->>'protectionRevision')::bigint END,
     b.transaction_id,b.position,NEW.revision,NEW.lifecycle_revision
   FROM access.erasure e
   JOIN semantic.erasure_progress w USING(route,account_id,at)
   JOIN semantic.erasure_home h ON (h.partition_no,h.account_id,h.at)=(NEW.route/16,e.account_id,e.at)
   JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(h.partition_no,NEW.transaction_id)
   JOIN core.partition p ON (p.partition_no,p.epoch,p.position)=(b.partition_no,b.epoch,b.position)
   WHERE (e.route,e.account_id)=(NEW.route,OLD.owner_id)
     AND e.account_id=nullif(current_setting('semantic.erasure_account',true),'')::uuid
     AND b.principal_kind='account' AND b.principal_id='00000000-0000-8000-8000-000000000001'
     AND b.client_id='internal-semantic-erasure' AND b.xmin=pg_current_xact_id()::xid
     AND p.write_state='active' AND NOT OLD.held AND NOT NEW.held AND NEW.write_fenced
     AND NEW.deleted_at IS NULL AND NEW.restore_until IS NULL AND NOT (NEW.withholding ? 'grants')
     AND NEW.revision=OLD.revision+1 AND NEW.lifecycle_revision=OLD.lifecycle_revision+1
     AND (NEW.state='purged' OR (NEW.state='active' AND NEW.visibility='public' AND NEW.public_ever))
     AND (scope IS NULL OR (
       scope->>'kind'='terminal-account-subject' AND scope->>'branch'='terminal-account'
       AND scope#>>'{zone,zoneId}'=NEW.zone_id::text AND scope#>>'{zone,route}'=NEW.route::text
       AND scope#>>'{zone,home,partition}'=p.partition_no::text AND scope#>>'{zone,home,epoch}'=p.epoch::text
       AND scope#>>'{terminal,accountId}'=OLD.owner_id::text
       AND scope#>>'{terminal,barrierVersion}'=e.version::text AND scope#>>'{terminal,barrierAt}'=e.at::text
       AND scope#>>'{terminal,primaryOwner,accountId}'=OLD.owner_id::text
       AND scope#>>'{terminal,primaryOwner,revision}'=scope->>'revision'
       AND scope#>>'{terminal,primaryOwner,lifecycleRevision}'=scope->>'lifecycleRevision'));
   IF NOT FOUND THEN RAISE EXCEPTION 'Missing terminal Zone owner authority' USING ERRCODE='23514'; END IF;
  END IF;
  RETURN NEW;
 END IF;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'zone',NEW.erasure_key,NEW.transaction_id);
 PERFORM semantic.record_erasure_locator(NEW.route/16,NEW.owner_id,'owner','zone',NEW.erasure_key,NEW.transaction_id,NULL);
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.catalogue_origin_current(original uuid) RETURNS boolean
    LANGUAGE sql STABLE STRICT
    AS $$
  SELECT EXISTS (
    SELECT FROM semantic.catalogue_origin o
    JOIN core.partition_coverage c ON c.singleton AND c.ready AND c.generation=o.placement
    JOIN core.publication_authority_epoch a ON a.home_no=0 AND a.generation=o.authority
    JOIN dbos.workflow_writer_fence_domain r ON r.singleton AND r.restore_generation=o.restore
    WHERE o.bootstrap=original AND o.store=core.subject_retention_store_v1()
      AND NOT EXISTS (SELECT FROM semantic.catalogue_target WHERE claimed_by=original AND referenced)
  )
$$;

CREATE FUNCTION semantic.catalogue_property_lineage() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  SELECT core.subject_retention_store_v1() || '/' || r.restore_generation::text
    || '/' || c.generation::text || '/' || a.generation::text
  FROM core.partition_coverage c
  JOIN core.publication_authority_epoch a ON a.home_no=0
  JOIN dbos.workflow_writer_fence_domain r ON r.singleton
  WHERE c.singleton AND c.ready
$$;

CREATE FUNCTION semantic.catalogue_targets(body jsonb) RETURNS SETOF bytea
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  SELECT DISTINCT sha256(uuid_send((v #>> '{}')::uuid))
  FROM jsonb_path_query(body, 'lax $.**.content') v
  WHERE jsonb_typeof(v)='string'
    AND (v #>> '{}') ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
$_$;

CREATE FUNCTION semantic.catalogue_work_valid(admitted bigint[], spent bigint[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
 SELECT array_ndims(admitted)=1 AND array_lower(admitted,1)=1 AND array_length(admitted,1)=8
 AND array_ndims(spent)=1 AND array_lower(spent,1)=1 AND array_length(spent,1)=8
 AND NOT EXISTS (SELECT 1 FROM generate_series(1,8) n
  WHERE admitted[n] IS NULL OR spent[n] IS NULL OR spent[n]<0 OR admitted[n]<spent[n]
   OR admitted[n]>9007199254740991)
$$;

CREATE FUNCTION semantic.change_subject_access_range_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE old_home integer; new_home integer;
BEGIN
  IF TG_OP='TRUNCATE' THEN
    UPDATE semantic.subject_access_range_revision_v1 SET revision=gen_random_uuid();
  ELSE
    IF TG_OP<>'INSERT' THEN old_home:=OLD.partition_no/32*32; END IF;
    IF TG_OP<>'DELETE' THEN new_home:=NEW.partition_no/32*32; END IF;
    UPDATE semantic.subject_access_range_revision_v1 SET revision=gen_random_uuid()
      WHERE first_home IN (old_home,new_home);
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION semantic.close_identity_epoch_admission(p_home integer, p_job uuid, p_epoch bigint, p_scope text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE a semantic.identity_epoch_admission_attempt;
BEGIN
 PERFORM 1 FROM semantic.identity_epoch_control WHERE partition_no=p_home FOR UPDATE;
 SELECT * INTO a FROM semantic.identity_epoch_admission_attempt WHERE partition_no=p_home AND job_id=p_job FOR UPDATE;
 IF FOUND AND (a.job_epoch<>p_epoch OR a.scope_digest<>p_scope) THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
 INSERT INTO semantic.identity_epoch_admission_attempt(partition_no,job_id,job_epoch,scope_digest,state)
 VALUES(p_home,p_job,p_epoch,p_scope,'closed') ON CONFLICT(partition_no,job_id) DO UPDATE SET state='closed';
END; $$;

CREATE FUNCTION semantic.close_seeded_book_canonical_name(r integer, id uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE birth_name text; birth_xid xid:=pg_current_xact_id()::xid;
BEGIN
  -- The transaction-local branch hint is not authority. Match the fresh
  -- native holder, its exact create revision and the original Source fence.
  SELECT s.canonical_name INTO birth_name
  FROM semantic.subject s JOIN semantic.revision rev
    ON (rev.route,rev.subject_id,rev.revision)=(s.route,s.subject_id,1)
  JOIN semantic.erasure_source_commit c
    ON (c.partition_no,c.transaction_id)=(s.route/16,s.recorded_transaction_id)
  WHERE (s.route,s.subject_id)=(r,id) AND s.type='schema:Book' AND s.xmin=birth_xid
    AND rev.kind='create' AND rev.recorded_transaction_id=s.recorded_transaction_id AND rev.xmin=birth_xid
    AND c.xmin=birth_xid AND s.recorded_transaction_id::text=current_setting('semantic.erasure_native_transaction',true);
  IF NOT FOUND OR birth_name IS NULL OR birth_name IS DISTINCT FROM semantic.canonical_subject_name_from_heads(r,id) THEN
    RETURN false;
  END IF;

  -- The same transaction already owns the inserted heap row and its deferred
  -- Source capture. The native purge receiver check still applies at the fact.
  PERFORM semantic.assert_record_purge_source_unheld(r,'contribution',id,NULL);
  PERFORM set_config('semantic.canonical_book_birth','',true);
  RETURN true;
END;
$$;

CREATE FUNCTION semantic.commit_record_source_set() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE saved semantic.record_source_set;
BEGIN
 IF split_part(current_setting('semantic.book_birth_home',true),':',2)=NEW.transaction_id::text THEN
  RAISE EXCEPTION 'Deferred Book home was not counted at label close' USING ERRCODE='23514';
 END IF;
 SELECT * INTO STRICT saved FROM semantic.record_source_set
  WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id AND incarnation=NEW.incarnation;
 IF NOT saved.sealed OR saved.native_xid<>pg_current_xact_id()::text OR NOT EXISTS(
  SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=saved.partition_no AND b.transaction_id=saved.transaction_id
    AND b.xmin=pg_current_xact_id()::xid) THEN
  RAISE EXCEPTION 'Semantic record source set requires a sealed native current command' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.confirm_initial_holder() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  home_no integer := NEW.partition_no;
  attempt_id uuid := NEW.receiver_transaction_id;
BEGIN
  IF NOT EXISTS (
      SELECT FROM core.outbox e
      JOIN semantic.outbound_link l ON l.route=split_part(NEW.page_key,':',2)::integer AND l.subject_id::text=e.subject
      WHERE (e.partition_no,e.epoch,e.position,e.event_seq,e.id) =
            (home_no,NEW.origin_epoch,NEW.origin_position,0,NEW.envelope_id)
        AND l.route/16=home_no AND l.recorded_transaction_id=attempt_id AND l.erasure_key=NEW.holder_key
        AND l.present AND l.relation AND l.source_revision=1 AND l.source_security_revision=0
        AND l.xmin=pg_current_xact_id()::xid
    ) OR (nullif(current_setting('semantic.erasure_native_transaction',true),'') IS NOT NULL AND (
      NEW.holder_original_v1::text IS DISTINCT FROM current_setting('semantic.erasure_native_transaction',true)
      OR NEW.ctid IS DISTINCT FROM nullif(current_setting('semantic.birth_receipt_row',true),'')::tid
      OR NEW.holder_through<>NEW.origin_position
      OR NOT EXISTS (SELECT FROM semantic.erasure_original o
        WHERE (o.partition_no,o.transaction_id,o.position)=(home_no,NEW.holder_original_v1,NEW.origin_position)
          AND o.xmin=pg_current_xact_id()::xid)
    ))
    OR EXISTS (SELECT FROM semantic.erasure_source_commit WHERE (partition_no,transaction_id)=(home_no,attempt_id))
    OR EXISTS (SELECT FROM editorial.write_basis WHERE (partition_no,transaction_id)=(home_no,attempt_id))
    OR EXISTS (SELECT FROM semantic.erasure_source_role WHERE (partition_no,transaction_id)=(home_no,attempt_id))
    OR EXISTS (SELECT FROM semantic.erasure_copy_role WHERE (partition_no,store,record_key)=(home_no,'outbound_link',NEW.holder_key))
    OR EXISTS (SELECT FROM semantic.erasure_locator WHERE (partition_no,store,record_key)=(home_no,'outbound_link',NEW.holder_key))
  THEN RAISE EXCEPTION 'Unproven private holder' USING ERRCODE='23514'; END IF;
  -- Keep the same system actor seal as the ordinary holder. It creates no locator.
  PERFORM semantic.record_erasure_locator(home_no,'00000000-0000-8000-8000-000000000001',
    'actor','outbound_link',NEW.holder_key,attempt_id,NULL);
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.context_directory_dirty() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.labels IS DISTINCT FROM OLD.labels OR NEW.state IS DISTINCT FROM OLD.state)
    AND NEW.security_revision=OLD.security_revision THEN
   NEW.security_revision:=OLD.security_revision+1;
 END IF;
 IF TG_OP='INSERT' OR NEW.labels IS DISTINCT FROM OLD.labels OR NEW.state IS DISTINCT FROM OLD.state
    OR NEW.security_revision IS DISTINCT FROM OLD.security_revision
    OR (NEW.directory_pending AND NOT OLD.directory_pending) THEN
   NEW.directory_pending:=true;
   UPDATE semantic.context_directory_home SET complete=false,after_route=least(after_route,NEW.route),after_key=0
     WHERE route=(NEW.route/16)*16;
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.context_directory_invalidate_home() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.epoch IS DISTINCT FROM OLD.epoch OR NEW.write_state IS DISTINCT FROM OLD.write_state THEN
   UPDATE semantic.context_directory_home SET complete=false,source_epoch=NEW.epoch,
     after_route=NEW.partition_no*16,after_key=0 WHERE route=NEW.partition_no*16;
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.context_directory_owner_dirty() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; id uuid; role text;
BEGIN
 IF TG_OP='DELETE' THEN r:=OLD.route; id:=OLD.resource_id; role:=OLD.grant_role;
 ELSE r:=NEW.route; id:=NEW.resource_id; role:=NEW.grant_role; END IF;
 IF role='semantic.context.owner' THEN
   UPDATE semantic.context SET directory_pending=true,security_revision=security_revision+1 WHERE route=r AND context_id=id;
 END IF;
 RETURN NULL;
END; $$;

CREATE FUNCTION semantic.context_extension_head(p_route integer, p_context_id uuid) RETURNS TABLE(digest text, head integer)
    LANGUAGE sql STABLE
    SET enable_seqscan TO 'off'
    AS $$
  SELECT activation.digest, activation.head
  FROM semantic.context_extension_activation activation
  WHERE activation.route = p_route AND activation.context_id = p_context_id
  ORDER BY activation.head DESC
  LIMIT 1
$$;

CREATE FUNCTION semantic.create_subject_and_revision(p_route integer, p_subject uuid, p_type text, p_tx uuid, p_facts integer, p_release text, p_labels jsonb, p_actor uuid, p_source jsonb, p_source_home integer, OUT denied boolean, OUT source_incarnation uuid) RETURNS record
    LANGUAGE plpgsql
    AS $$
DECLARE
  agent_denied boolean;
  home_offer text;
BEGIN
  IF p_source_home IS NOT NULL THEN
    IF p_source_home<>p_route/16 THEN
      RAISE EXCEPTION 'Book source set does not belong to the Subject home' USING ERRCODE='23514';
    END IF;
    INSERT INTO semantic.record_source_set(partition_no,transaction_id)
      VALUES(p_source_home,p_tx) RETURNING incarnation INTO source_incarnation;
    -- Only a declared native birth with a complete label batch can
    -- settle its Subject and self-mapping counters at the label transition.
    IF p_type='schema:Book' AND p_actor IS NOT NULL AND jsonb_array_length(p_labels)>0
      AND coalesce(current_setting('semantic.book_birth_home',true),'')='' THEN
      home_offer:=p_subject::text||':'||p_tx::text||':offer';
      PERFORM set_config('semantic.book_birth_home',home_offer,true);
    END IF;
  END IF;

  WITH input AS MATERIALIZED (
    SELECT p_route AS route,p_subject AS subject_id,p_type AS type,
      p_tx AS transaction_id,p_facts AS current_facts,
      p_release AS current_release,p_labels AS labels,
      p_actor AS actor
  ), blocked_agent AS MATERIALIZED (
    SELECT EXISTS (
      SELECT FROM input i
      JOIN semantic.subject s ON (s.route,s.subject_id)=(i.route,i.subject_id)
      JOIN semantic.account_agent_subject a ON (a.route,a.subject_id)=(s.route,s.subject_id)
      WHERE i.actor IS NOT NULL AND s.visibility='visible' AND NOT a.verified AND a.account_id<>i.actor
    ) AS denied
  ), prepared AS MATERIALIZED (
    SELECT input.route,input.subject_id,input.type,input.transaction_id,input.current_facts,input.current_release,
      label.name,CASE WHEN label.name IS NOT NULL THEN
        set_config('semantic.canonical_book_birth',input.subject_id::text,true) END AS canonical_birth
    FROM input
    LEFT JOIN LATERAL (
      SELECT l.body #>> '{}' AS name
      FROM jsonb_to_recordset(input.labels) l(language text,slot_id uuid,log_seq integer,body jsonb)
      WHERE input.type='schema:Book' AND jsonb_typeof(l.body)='string'
      ORDER BY l.language COLLATE "C",l.slot_id DESC,l.log_seq DESC LIMIT 1
    ) label ON true
    WHERE NOT (SELECT blocked_agent.denied FROM blocked_agent)
  ), created AS (
    INSERT INTO semantic.subject
      (route, subject_id, type, recorded_transaction_id, current_facts, current_release, current_revision, book_birth_lineage, canonical_name)
    SELECT input.route,input.subject_id,input.type,input.transaction_id,input.current_facts,input.current_release,1,
           CASE WHEN input.type='schema:Book' THEN (
             SELECT core.subject_retention_store_v1()||'/'||restore.restore_generation::text
             FROM dbos.workflow_writer_fence_domain restore WHERE restore.singleton
           ) END,
           CASE WHEN input.canonical_birth IS NOT NULL THEN input.name END
    FROM prepared input
    RETURNING route, subject_id
  ), privacy AS (
    -- A Subject born after generation repair needs a privacy position on its first public read.
    -- Use the same locked Source head as repair, preserving any reduction already recorded for this ID.
    INSERT INTO semantic.public_filter_privacy_subject (partition_no, route, subject_id, owner_epoch, position)
    SELECT h.partition_no, s.route, s.subject_id, h.owner_epoch, h.position
    FROM created s
    JOIN semantic.public_filter_privacy_head h ON h.partition_no = s.route / 16
    JOIN core.partition p ON p.partition_no = h.partition_no AND p.epoch = h.owner_epoch
    WHERE p.write_state = 'active' AND NOT h.population_fenced
    FOR UPDATE OF h
    ON CONFLICT (partition_no, subject_id) DO NOTHING
  )
  SELECT blocked_agent.denied INTO STRICT agent_denied FROM blocked_agent;
  IF home_offer=current_setting('semantic.book_birth_home',true) THEN
    PERFORM set_config('semantic.book_birth_home','',true);
  END IF;

  -- Finish Subject and privacy triggers before the initial revision.
  IF NOT agent_denied THEN
    INSERT INTO semantic.revision (route, subject_id, revision, kind, release, recorded_transaction_id, source)
    VALUES (p_route, p_subject, 1, 'create', p_release, p_tx, p_source);
  END IF;
  denied:=agent_denied;
  RETURN;
END;
$$;

CREATE FUNCTION semantic.discovery_book_bound_request_parent(requested_prefix text, requested_generation bigint, requested_uuid text, requested_incarnation uuid, requested_route_digest text, requested_release text, requested_domain jsonb, requested_predicate jsonb, requested_dependencies jsonb, requested_coverage text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], rank_predicate jsonb, source_consumer text, registered_definition text, source_id uuid, configuration uuid, release_digest text, capture text, dependency_keys jsonb, owner_epoch integer, source_position bigint)
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH requested AS MATERIALIZED (
  SELECT $7::jsonb AS domain,$8::jsonb AS predicate,$9::jsonb AS dependencies,$10::text[] AS coverage
  WHERE $8 IS NOT NULL AND jsonb_typeof($9)='array' AND '["domain","accounts"]'=ANY($10)
)
SELECT proof.job,proof.bootstrap,proof.registration,proof.definition,proof.consumer,proof.generation,
  proof.covered_generation,proof.coverage_root,proof.coverage_keys,request.predicate,proof.source_consumer,
  proof.registered_definition,proof.source_id,proof.configuration,proof.release_digest,proof.capture,
  proof.dependency_keys,proof.owner_epoch,proof.source_position
FROM requested request
JOIN search.discovery_book_view v ON (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation,v.release_digest)
  =(0,$1,$2,$3,$4,$6)
CROSS JOIN LATERAL semantic.discovery_book_original_binding(
  $1||'discovery-g'||$2::text,$3,v.registration,v.definition,v.bootstrap
) proof
WHERE request.predicate IS NOT NULL
  AND coalesce(proof.book_domain,semantic.discovery_read_domain(proof.capture))=request.domain
  AND proof.coverage_keys @> request.coverage
  AND proof.route_digest=$5 AND proof.source_family='global-subject-v1'
  AND NOT EXISTS (
    SELECT value FROM jsonb_array_elements(request.dependencies)
    EXCEPT
    SELECT value FROM jsonb_array_elements(proof.dependency_keys)
  )
  AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
  AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  AND NOT semantic.public_filter_population_is_fenced()
LIMIT 1
$_$;

CREATE FUNCTION semantic.discovery_book_capture_registration_bound(text, text, text, text, text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $_$
  SELECT EXISTS (
    SELECT FROM search.public_filter_registration r
    JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,$2,$3)
    WHERE (r.partition_no,r.id,r.physical_target)=(0,$1,$2)
      AND r.consumer=$4 AND r.definition=$5 AND r.state='active'
      AND NOT EXISTS (SELECT FROM search.public_filter_registration other
        WHERE other.partition_no=0 AND other.physical_target=r.physical_target AND other.state='active'
          AND md5(other.consumer)=md5(r.consumer) AND other.consumer=r.consumer AND other.id<>r.id)
  )
$_$;

CREATE FUNCTION semantic.discovery_book_current_withdrawal_coverage(target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text, receipt jsonb, child_generation bigint, active_owner_epoch integer) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], tag_change_keys integer, legacy_population_clock boolean)
    LANGUAGE sql STABLE STRICT ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
-- The child proof was sealed with the claim. Recheck its exact parent, live
-- controls and paid copy, without decoding the old release or privacy ledger.
WITH point(target,incarnation,definition,bootstrap,consumer,receipt,generation,active_owner_epoch) AS (
  VALUES ($1::text,$2::text,$3::uuid,$4::uuid,$5::text,$6::jsonb,$7::bigint,$8::integer)
), held AS MATERIALIZED (
  SELECT point.*,w.*
  FROM point
  CROSS JOIN LATERAL jsonb_to_record(point.receipt->0)
    w(family text,"releaseHead" integer,tags jsonb,"tagCut" jsonb)
  WHERE jsonb_array_length(point.receipt)=1 AND w.family='discovery-book'
    AND CASE WHEN jsonb_typeof(w.tags)='array' THEN jsonb_array_length(w.tags) BETWEEN 1 AND 64 ELSE false END
)
SELECT b.bootstrap AS job,b.bootstrap,r.id AS registration,d.read_definition AS definition,r.consumer,
  r.coverage_generation AS generation,b.coverage_generation AS covered_generation,b.coverage_root,d.coverage_keys,
  tag_control.tag_change_keys,c.legacy_population_clock
FROM held i
JOIN search.discovery_book_view v ON v.partition_no=0
  AND (v.prefix,v.bootstrap,v.index_uuid,v.release_head)=
      (regexp_replace(i.target,'discovery-g[1-9][0-9]*$',''),i.bootstrap,i.incarnation,i."releaseHead")
  AND v.prefix||'discovery-g'||v.generation::text=i.target
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
  (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
  AND g.state IN ('ready','active','retiring')
JOIN LATERAL (
  SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
) release ON (release.head,release.digest)=(v.release_head,v.release_digest)
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
  AND r.state='active' AND r.physical_target=i.target AND r.coverage_generation=i.generation
  AND r.consumer=CASE WHEN v.definition=i.definition THEN i.consumer
    ELSE semantic.public_filter_mixed_consumer_for_definition(i.consumer,i.definition,v.definition) END
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.release_digest)=(0,v.definition,v.release_digest)
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap,b.read_definition)=(0,v.bootstrap,v.definition)
  AND b.state='adopted' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
  AND b.owner_epoch=i.active_owner_epoch
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND NOT c.ack_retired
  AND (c.definition,c.consumer,c.generation,c.root)=(d.read_definition,r.consumer,b.coverage_generation,b.coverage_root)
JOIN LATERAL (
  SELECT semantic.discovery_book_tag_cut_changes(i."tagCut",i.tags) AS tag_change_keys OFFSET 0
) tag_control ON tag_control.tag_change_keys IS NOT NULL
WHERE semantic.discovery_book_withdrawal_is_current(
  i.receipt->0,r.id,b.bootstrap,v.prefix,v.generation,d.coverage_keys)
$_$;

CREATE FUNCTION semantic.discovery_book_original_binding(target text, index_uuid text, registration_id text, definition_id uuid, parent_id uuid) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], source_consumer text, registered_definition text, source_id uuid, configuration uuid, route_digest text, source_family text, release_digest text, capture text, dependency_keys jsonb, book_domain jsonb, owner_epoch integer, source_position bigint, legacy_population_clock boolean)
    LANGUAGE sql STABLE STRICT ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
SELECT b.bootstrap,b.bootstrap,r.id,d.read_definition,r.consumer,r.coverage_generation,
  b.coverage_generation,b.coverage_root,d.coverage_keys,b.consumer,r.definition,s.source_id,s.configuration,
  s.route_digest,s.family,d.release_digest,d.capture,d.dependency_keys,d.discovery_book_domain,
  p.epoch,p.position,c.legacy_population_clock
FROM search.discovery_book_view v
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
  (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
  AND g.state IN ('active','ready','retiring')
  AND (g.capability->>'physicalTarget',g.capability->>'uuid',g.capability->>'incarnation')=($1,$2,g.incarnation::text)
JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) active
  ON (active.head,active.digest)=(v.release_head,v.release_digest)
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.release_digest)=(0,$4,v.release_digest)
  AND '["domain","accounts"]'=ANY(d.coverage_keys)
JOIN search.public_filter_registration r ON (r.partition_no,r.id,r.physical_target)=(0,$3,$1) AND r.state='active'
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,$1,$2)
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap,b.read_definition)=(0,$5,d.read_definition)
  AND b.state='adopted' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
  AND (g.state='active' OR (b.snapshot_kind='pit' AND d.discovery_book_domain IS NOT NULL))
JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
  AND h.baseline_bootstrap=b.bootstrap AND h.acknowledged_baseline=b.bootstrap
  AND h.acknowledged_observation=b.queried AND NOT h.behind
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
  AND o.registration=r.id AND o.consumer_bootstrap='0:'||b.bootstrap::text AND o.state='open'
JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(0,o.observation,h.acknowledged_execution)
  AND e.repair_settlement IS NOT NULL
JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence OFFSET 0) settled
  ON settled.evidence->>'id'=h.acknowledged_settlement AND settled.evidence->>'execution'=e.id
  AND settled.evidence->>'bootstrap'=o.consumer_bootstrap AND settled.evidence->>'closed'='true'
  AND settled.evidence->'fence'->>'incarnation'=t.incarnation
  AND settled.evidence->'fence'->>'sourceEpoch'=b.owner_epoch::text
  AND settled.evidence->'fence'->>'writeAlias'=r.physical_target||'-write'
JOIN semantic.public_filter_repair_step seal ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,e.id)
  AND seal.complete AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.ack_after=4096
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND p.epoch=s.owner_epoch AND p.write_state='active'
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096
  AND (c.definition,c.consumer,c.generation,c.root)=(d.read_definition,r.consumer,b.coverage_generation,b.coverage_root)
JOIN search.public_filter_coverage_baseline tail
  ON (tail.partition_no,tail.registration,tail.bootstrap,tail.source_home)=(0,r.id,b.bootstrap,4095) AND tail.root=c.root
WHERE $1 ~ 'discovery-g[1-9][0-9]*$'
  AND (v.partition_no,v.prefix,v.index_uuid,v.registration,v.definition,v.bootstrap)
    =(0,regexp_replace($1,'discovery-g[1-9][0-9]*$',''),$2,$3,$4,$5)
  AND v.prefix||'discovery-g'||v.generation::text=$1
LIMIT 1
$_$;

CREATE FUNCTION semantic.discovery_book_original_settlement(target text, index_uuid text, registration_id text, definition_id uuid, parent_id uuid) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE STRICT ROWS 1
    AS $_$
SELECT proof.job,proof.bootstrap,proof.registration,proof.definition,proof.consumer,
  proof.generation,proof.covered_generation,proof.coverage_root,proof.coverage_keys
FROM semantic.discovery_book_original_binding($1,$2,$3,$4,$5) proof
$_$;

CREATE FUNCTION semantic.discovery_book_request_parent(requested_prefix text, requested_generation bigint, requested_uuid text, requested_incarnation uuid, requested_route_digest text, requested_release text, requested_capture text, requested_dependencies jsonb, requested_coverage text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], rank_predicate jsonb, source_consumer text, registered_definition text, source_id uuid, configuration uuid, release_digest text, capture text, dependency_keys jsonb, owner_epoch integer, source_position bigint)
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH requested AS MATERIALIZED (
  SELECT shape.domain,shape.rank_predicate FROM semantic.discovery_book_view_shape($7,true) shape
  WHERE octet_length($7)<=1048576
)
SELECT parent.* FROM requested shape
CROSS JOIN LATERAL semantic.discovery_book_bound_request_parent(
  $1,$2,$3,$4,$5,$6,shape.domain,shape.rank_predicate,$8,$9
) parent
$_$;

CREATE FUNCTION semantic.discovery_book_request_parent_current(target text, index_uuid text, registration text, definition uuid, parent uuid) RETURNS boolean
    LANGUAGE sql STABLE STRICT
    AS $_$
SELECT EXISTS (
  SELECT FROM search.discovery_book_view v
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)
    =(v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
    AND g.state IN ('active','ready','retiring')
  JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) active
    ON (active.head,active.digest)=(v.release_head,v.release_digest)
  WHERE (v.partition_no,v.prefix,v.index_uuid,v.registration,v.definition,v.bootstrap)
    =(0,regexp_replace($1,'discovery-g[1-9][0-9]*$',''),$2,$3,$4,$5)
    AND v.prefix||'discovery-g'||v.generation::text=$1
)
$_$;

CREATE FUNCTION semantic.discovery_book_tag_cut_changes(cut jsonb, tags jsonb) RETURNS integer
    LANGUAGE sql STABLE STRICT
    AS $$
WITH deltas AS MATERIALIZED (
  SELECT r.revision-(cut->'revisions'->>r.lane)::bigint AS distance,r.changes
  FROM semantic.discovery_book_tag_revision r
), bounded AS MATERIALIZED (
  SELECT d.*
  FROM deltas d
  WHERE (SELECT count(distance)=8 AND min(distance)>=0 AND sum(distance)<=8
           AND bool_and(distance<=cardinality(changes)) FROM deltas)
)
-- A returned depth has checked every identity in its bounded suffix.
-- A missing row leaves the cut unproved.
SELECT (SELECT sum(distance)::integer FROM bounded)
WHERE EXISTS (
  SELECT FROM core.partition_coverage p WHERE p.singleton AND p.generation::text=cut->>'placement'
)
  AND jsonb_array_length(cut->'revisions')=8 AND (SELECT count(*)=8 FROM bounded)
  AND NOT EXISTS (
    SELECT FROM bounded b CROSS JOIN LATERAL unnest(b.changes[1:b.distance::integer]) changed(id)
    WHERE tags ? changed.id::text
  )
$$;

CREATE FUNCTION semantic.discovery_book_view_capture(value text) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
SELECT semantic.discovery_book_view_domain(value) IS NOT NULL
$$;

CREATE FUNCTION semantic.discovery_book_view_domain(value text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
SELECT shape.domain FROM semantic.discovery_book_view_shape(value, false) shape
$$;

CREATE FUNCTION semantic.discovery_book_view_shape(value text, include_rank boolean) RETURNS TABLE(domain jsonb, rank_predicate jsonb)
    LANGUAGE sql IMMUTABLE STRICT ROWS 1 PARALLEL SAFE
    AS $_$
WITH capture AS MATERIALIZED (
  SELECT shape.native AS plan,shape.domain
  FROM semantic.discovery_read_shape(value) shape
  WHERE shape.domain->'complete'='true'::jsonb
), operands AS (
  SELECT plan,domain,plan#>'{filterDocument,and}' AS filter,plan->'text' AS title
  FROM capture
  WHERE plan->>'sort'='relevance' AND plan->>'textField' IS NULL AND plan->>'creditQualifiers' IS NULL
    AND plan->'overflowProperties' IN ('["schema:keywords","schema:wordCount"]'::jsonb,
      '["schema:wordCount","schema:keywords"]'::jsonb)
), titles AS (
  SELECT o.plan,o.filter,o.domain
  FROM operands o
  CROSS JOIN LATERAL (
    SELECT count(*) AS width,
      bool_and(jsonb_typeof(term->'value')='string' AND term->>'value'<>''
        AND term=jsonb_build_object('kind','term','value',term->'value')) AS valid,
      jsonb_agg(jsonb_build_object('match',jsonb_build_object('search_text',
        jsonb_build_object('_name','t'||(ordinal-1)::text,'operator','and','query',term->'value')))
        ORDER BY ordinal) AS matches
    FROM jsonb_array_elements(CASE
      WHEN o.title->>'kind'='term' THEN jsonb_build_array(o.title)
      WHEN o.title->>'kind'='and' AND jsonb_typeof(o.title->'children')='array'
        THEN o.title->'children'
      ELSE '[]'::jsonb END) WITH ORDINALITY terms(term,ordinal)
  ) t
  WHERE t.valid AND CASE
    WHEN t.width=1 THEN o.title->>'kind'='term' AND o.plan->'query'=t.matches->0
    WHEN t.width BETWEEN 2 AND 64 THEN o.title=jsonb_build_object('kind','and','children',o.title->'children')
      AND o.plan->'query'=jsonb_build_object('bool',jsonb_build_object('must',t.matches))
    ELSE false END
)
SELECT o.domain,
  CASE WHEN include_rank AND NOT EXISTS (
    SELECT FROM jsonb_array_elements_text(leaves.tags) tag
    WHERE tag !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  ) THEN jsonb_build_object('keywords',leaves.tags,'wordCount',leaves.words) END
  FROM titles o
  CROSS JOIN LATERAL (
    -- An authored condition may group the same leaves in a positive conjunction.
    WITH RECURSIVE conjuncts(leaf) AS (
      SELECT child FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(o.filter)='array' THEN o.filter ELSE '[]'::jsonb END
      ) root(child)
      UNION ALL
      SELECT child FROM conjuncts
      CROSS JOIN LATERAL jsonb_array_elements(CASE
        WHEN jsonb_typeof(leaf->'and')='array' AND leaf=jsonb_build_object('and',leaf->'and')
        THEN leaf->'and' ELSE '[]'::jsonb END
      ) nested(child)
    )
    SELECT count(*) AS count,
      count(*) FILTER (WHERE leaf='{"type":{"in":["schema:Book"]}}'::jsonb) AS book,
      count(*) FILTER (WHERE leaf=jsonb_build_object('statement',
          jsonb_build_object('property','schema:keywords','in',tag))
        AND jsonb_array_length(CASE WHEN jsonb_typeof(tag)='array' THEN tag ELSE '[]'::jsonb END) BETWEEN 1 AND 64
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(tag)='array' THEN tag ELSE '[]'::jsonb END) value
          WHERE jsonb_typeof(value)<>'string' OR value='""'::jsonb)) AS keywords,
      count(*) FILTER (WHERE leaf=jsonb_build_object('statement',
          jsonb_build_object('property','schema:wordCount','range',words))
        AND CASE WHEN jsonb_typeof(words)='object' THEN
          words->'unit'='"1"'::jsonb
          AND (words - ARRAY['unit','gte','lte'])='{}'::jsonb AND words ?| ARRAY['gte','lte']
          AND (NOT words ? 'gte' OR jsonb_typeof(words->'gte')='number')
          AND (NOT words ? 'lte' OR jsonb_typeof(words->'lte')='number')
          AND (NOT words ?& ARRAY['gte','lte'] OR words->'gte'<=words->'lte')
        END) AS word_count,
      (jsonb_agg(tag) FILTER (WHERE include_rank AND leaf#>>'{statement,property}'='schema:keywords'))->0 AS tags,
      (jsonb_agg(words) FILTER (WHERE include_rank AND leaf#>>'{statement,property}'='schema:wordCount'))->0 AS words
    FROM conjuncts
    CROSS JOIN LATERAL (VALUES (leaf#>'{statement,in}',leaf#>'{statement,range}')) statement(tag,words)
    WHERE NOT (leaf ? 'and' AND jsonb_typeof(leaf->'and')='array' AND leaf->'and'<>'[]'::jsonb
      AND leaf=jsonb_build_object('and',leaf->'and'))
  ) leaves
  WHERE o.plan->'filterDocument'=jsonb_build_object('and',o.filter)
    AND leaves.count=3 AND leaves.book=1 AND leaves.keywords=1 AND leaves.word_count=1
$_$;

CREATE FUNCTION semantic.discovery_book_withdrawal_is_current(receipt jsonb, registration text, parent_bootstrap uuid, prefix text, generation bigint, coverage_keys text[]) RETURNS boolean
    LANGUAGE sql STABLE
    AS $_$
SELECT EXISTS (
-- Recheck the exact one-position withdrawal at a later owner observation.
SELECT 1
FROM jsonb_to_record(($1)::jsonb) witness(home integer,epoch integer,"position" bigint,
  route integer,id uuid,visibility text,revision bigint,command bigint)
JOIN search.public_filter_coverage_baseline base
  ON (base.partition_no,base.registration,base.bootstrap,base.source_home,base.source_epoch)=(0,$2::text,$3::uuid,witness.home,witness.epoch)
  AND base.source_position+1=witness.position
JOIN core.partition source ON source.partition_no=witness.home AND source.epoch=witness.epoch AND source.write_state='active'
JOIN semantic.public_filter_privacy_head h ON (h.partition_no,h.owner_epoch,h.position)=(witness.home,witness.epoch,witness.position)
  AND NOT h.population_fenced
JOIN search.discovery_copy copy ON (copy.route,copy.source_id,copy.prefix,copy.generation,copy.kind)=
  (witness.route,witness.id,$4::text,$5::bigint,'schema:Book')
  AND (copy.book_withdrawal_epoch,copy.book_withdrawal_position,copy.book_withdrawal_revision,copy.book_withdrawal_command)=
      (witness.epoch,witness.position,witness.revision,witness.command)
  AND copy.deleted AND copy.settled
JOIN semantic.subject own ON (own.route,own.subject_id,own.security_revision,own.visibility)=(witness.route,witness.id,witness.revision,witness.visibility)
  AND own.type='schema:Book'
WHERE (
    SELECT count(*)=1 AND bool_and(changed.source_home=witness.home AND changed.acknowledged_position=base.source_position
      AND semantic.public_filter_book_withdrawal_covers(changed,$3::uuid,jsonb_build_array(($1)::jsonb)))
    FROM semantic.public_filter_effective_homes($2::text,$3::uuid,NULL,2) changed
  )
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY($6::text[]))
  AND NOT semantic.public_filter_population_is_fenced()
)
$_$;

CREATE FUNCTION semantic.discovery_book_withdrawal_parent(target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(prefix text, physical_generation bigint, job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], release_head integer, withdrawal_generation bigint, settled_withdrawal jsonb, root jsonb)
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH child AS MATERIALIZED (
  SELECT d.*,semantic.public_filter_native_json(d.capture::jsonb)->'filterDocument' AS root,
    semantic.discovery_book_view_domain(d.capture) AS domain
  FROM semantic.public_filter_read_definition d
  WHERE (partition_no,read_definition)=(0,$3)
    AND '["domain","accounts"]'=ANY(coverage_keys)
)
SELECT view.prefix,view.generation AS physical_generation,b.bootstrap AS job,b.bootstrap,r.id AS registration,
  d.read_definition AS definition,r.consumer,r.coverage_generation AS generation,
  b.coverage_generation AS covered_generation,b.coverage_root,d.coverage_keys,view.release_head,
  view.withdrawal_generation,view.settled_withdrawal,ca.root
FROM child ca
JOIN search.discovery_book_view view ON view.partition_no=0 AND view.release_digest=ca.release_digest
  AND view.prefix=regexp_replace($1,'discovery-g[1-9][0-9]*$','')
  AND view.prefix||'discovery-g'||view.generation::text=$1 AND view.index_uuid=$2
  AND ($4::uuid IS NULL OR view.bootstrap=$4)
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
    (view.partition_no,view.prefix,view.generation,view.index_uuid,view.incarnation)
  AND g.state IN ('ready','active','retiring')
  AND (g.capability->>'physicalTarget',g.capability->>'uuid',g.capability->>'incarnation')=($1,$2,g.incarnation::text)
JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)
  active ON (active.head,active.digest)=(view.release_head,view.release_digest)
JOIN semantic.definition_release release ON (release.route,release.digest)=(0,active.digest)
  -- Positive keyword matching reads the exact requested stored value. A
  -- directly visible tag cannot traverse the withdrawn Book, and historical
  -- qualifiers must still be declared with the same datatype in this release.
  AND release.body#>'{properties,schema:keywords,targets}'='["skos:Concept"]'::jsonb
  AND release.body#>>'{properties,schema:keywords,datatype}'='wikibase-item'
  AND NOT EXISTS (
    SELECT FROM jsonb_array_elements_text(coalesce(release.body#>'{properties,schema:keywords,qualifiers}','[]'::jsonb)) qualifier
    WHERE (release.body#>>ARRAY['properties',qualifier,'datatype'] IN ('quantity','string')) IS NOT TRUE
  )
  AND ((release.body#>'{types,schema:Book,bases}') ? 'skos:Concept') IS FALSE
  AND release.body#>>'{properties,schema:wordCount,datatype}'='quantity'
  AND release.body#>'{properties,schema:wordCount,relation}' IS NULL
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,view.definition)
  AND (d.source_id,d.configuration,d.release_digest)=(ca.source_id,ca.configuration,ca.release_digest)
  AND semantic.discovery_book_view_domain(d.capture)=ca.domain
  AND d.coverage_keys @> ca.coverage_keys AND d.dependency_keys @> ca.dependency_keys
  AND NOT EXISTS (SELECT FROM jsonb_array_elements(ca.dependency_keys) k WHERE NOT EXISTS (
    SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,view.registration)
  AND r.state='active' AND r.physical_target=$1 AND r.consumer=CASE WHEN ca.read_definition=d.read_definition THEN $5
    ELSE semantic.public_filter_mixed_consumer_for_definition($5,ca.read_definition,d.read_definition) END
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,$1,$2)
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,view.bootstrap)
  AND b.read_definition=d.read_definition AND b.state='adopted' AND b.snapshot_kind='pit'
  AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
  AND h.baseline_bootstrap=b.bootstrap AND h.acknowledged_baseline=b.bootstrap
  AND h.acknowledged_observation=b.queried
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
  AND o.state='open' AND o.registration=r.id AND o.consumer_bootstrap='0:'||b.bootstrap::text
JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(0,o.observation,h.acknowledged_execution)
JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence OFFSET 0) settled
  ON settled.evidence->>'id'=h.acknowledged_settlement AND settled.evidence->>'execution'=e.id
  AND settled.evidence->>'bootstrap'=o.consumer_bootstrap AND settled.evidence->>'closed'='true'
  AND settled.evidence->'frontier'='null'::jsonb AND settled.evidence->'fence'->>'incarnation'=t.incarnation
  AND settled.evidence->'fence'->>'allocation'=g.incarnation::text
  AND settled.evidence->'fence'->>'sourceEpoch'=b.owner_epoch::text
  AND settled.evidence->'fence'->>'writeAlias'=t.physical_target||'-write'
JOIN semantic.public_filter_repair_step seal ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,e.id)
  AND seal.complete AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.ack_after=4096
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND p.epoch=s.owner_epoch
  AND p.epoch=h.source_epoch AND p.write_state='active'
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND NOT c.ack_retired
  AND (c.definition,c.consumer,c.generation,c.root)=(d.read_definition,r.consumer,b.coverage_generation,b.coverage_root)
JOIN search.public_filter_coverage_baseline tail
  ON (tail.partition_no,tail.registration,tail.bootstrap,tail.source_home)=(0,r.id,b.bootstrap,4095) AND tail.root=c.root
$_$;

CREATE FUNCTION semantic.discovery_read_domain(value text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
SELECT shape.domain FROM semantic.discovery_read_shape(value) shape
$$;

CREATE FUNCTION semantic.discovery_read_shape(value text) RETURNS TABLE(native jsonb, domain jsonb)
    LANGUAGE sql IMMUTABLE STRICT ROWS 1 PARALLEL SAFE
    AS $_$
WITH RECURSIVE encoded AS (
  SELECT value::jsonb AS input
), admitted AS (
  SELECT input FROM encoded
  -- Both scope variants include representation. For a native object, test
  -- scope eligibility before decoding without constructing either scope.
  WHERE CASE WHEN input->>0='object' THEN (
    SELECT mixed AND page_size BETWEEN 1 AND 100 AND width=least(200,2*page_size+1)
    FROM (
      SELECT bool_or(name='representation' AND scalar='discovery-v1') AS mixed,
        max(number) FILTER (WHERE name='size') AS width,
        max(number) FILTER (WHERE name='pageSize') AS page_size
      FROM jsonb_array_elements(input->1) member
      CROSS JOIN LATERAL (SELECT member->>0 AS name,member #>> '{1,1}' AS scalar) field
      CROSS JOIN LATERAL (SELECT CASE WHEN scalar ~ '^[1-9][0-9]{0,2}$'
        AND jsonb_typeof(member #> '{1,1}')='number' THEN scalar::int END AS number) numeric_field
    ) bounds
  ) ELSE semantic.public_filter_mixed_page_scope(value) IS NOT NULL END
), shape AS MATERIALIZED (
  SELECT semantic.public_filter_native_json(input) AS native,
    (SELECT jsonb_object_agg(m->>0,m->1) FROM jsonb_array_elements(input->1) m) AS members
  FROM admitted
), capture AS (
  SELECT *,native->'filter' AS predicate,native->'filterDocument' AS document,
    members->'filterDocument'='["undefined"]'::jsonb AS unfiltered
  FROM shape WHERE native->>'representation'='discovery-v1' AND native->>'comparator'='mixed-public-v1'
    AND native->>'sort' IN ('id','name','relevance') AND native->>'after' IS NULL
    AND (native - ARRAY['size','pageSize','sort','filter','filterDocument','text','query','boost','textField','creditQualifiers',
      'representation','comparator','overflowProperties','populationCoverage'])='{}'::jsonb
    AND (NOT members ? 'populationCoverage' OR members->'populationCoverage'='["value","intrinsic-v1"]'::jsonb)
    AND jsonb_typeof(native->'overflowProperties')='array'
    AND (members->'text'='["undefined"]'::jsonb OR (jsonb_typeof(native->'text')='object' AND jsonb_typeof(native->'query')='object'))
    AND (native->>'textField' IS NULL OR native->>'textField'='credited_creator')
), nodes(node) AS (
  SELECT document FROM capture WHERE NOT unfiltered
  UNION ALL
  SELECT item FROM nodes CROSS JOIN LATERAL jsonb_array_elements(CASE
    WHEN jsonb_typeof(node->'and')='array' THEN node->'and'
    WHEN jsonb_typeof(node->'or')='array' THEN node->'or'
    WHEN node ? 'not' THEN jsonb_build_array(node->'not') ELSE '[]'::jsonb END) item
), checked AS (
  SELECT *,CASE WHEN unfiltered THEN predicate ELSE predicate#>'{bool,filter,0}' END AS base FROM capture
  WHERE unfiltered OR (jsonb_typeof(document)='object' AND jsonb_typeof(predicate#>'{bool,filter,1}')='object'
    AND predicate=jsonb_build_object('bool',jsonb_build_object('filter',
      jsonb_build_array(predicate#>'{bool,filter,0}',predicate#>'{bool,filter,1}'))))
)
SELECT native,jsonb_build_object('kinds',base#>'{terms,kind}','complete',
  (members ? 'textField' AND members->'textField'<>'["undefined"]'::jsonb)
  OR (members ? 'creditQualifiers' AND members->'creditQualifiers'<>'["undefined"]'::jsonb)
  OR EXISTS (SELECT FROM nodes WHERE node ? 'statement'))
FROM checked WHERE jsonb_typeof(base#>'{terms,kind}')='array'
  AND base=jsonb_build_object('terms',jsonb_build_object('kind',base#>'{terms,kind}'))
  AND jsonb_array_length(CASE WHEN jsonb_typeof(base#>'{terms,kind}')='array' THEN base#>'{terms,kind}' END)>0
  AND NOT EXISTS (SELECT FROM jsonb_array_elements(CASE WHEN jsonb_typeof(base#>'{terms,kind}')='array' THEN base#>'{terms,kind}' END) k WHERE jsonb_typeof(k)<>'string')
  AND NOT EXISTS (SELECT FROM nodes WHERE jsonb_typeof(node)<>'object'
    OR (node - ARRAY['and','or','not','kind','type','statement'])<>'{}'::jsonb
    OR (SELECT count(*) FROM jsonb_object_keys(CASE WHEN jsonb_typeof(node)='object' THEN node END))<>1)
$_$;

CREATE FUNCTION semantic.enable_catalogue_withdrawals() RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  LOCK TABLE semantic.fact,semantic.candidate,semantic.redirect,search.public_filter_coverage_preparation
    IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM semantic.fact WHERE kind='statement') OR EXISTS (SELECT FROM semantic.candidate)
    OR EXISTS (SELECT FROM semantic.redirect) OR EXISTS (SELECT FROM search.public_filter_coverage_preparation)
  THEN RAISE EXCEPTION 'Catalogue tracking requires an empty statement and publication store'; END IF;
  ALTER TABLE search.identity_writer ENABLE ALWAYS TRIGGER catalogue_delete;
  ALTER TABLE semantic.fact ENABLE ALWAYS TRIGGER catalogue_fact;
  ALTER TABLE semantic.candidate ENABLE ALWAYS TRIGGER catalogue_candidate;
  ALTER TABLE semantic.redirect ENABLE ALWAYS TRIGGER catalogue_alias;
  ALTER TABLE search.public_filter_coverage_preparation ENABLE ALWAYS TRIGGER catalogue_origin;
END $$;

CREATE FUNCTION semantic.enqueue_account_public_filter(home integer, account_revision bigint, claim_revision bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE owner integer;
BEGIN
  SELECT epoch INTO owner FROM core.partition
    WHERE partition_no=home AND write_state='active';
  IF owner IS NULL THEN RAISE EXCEPTION 'Account public-filter owner is unavailable'; END IF;
  PERFORM 1 FROM semantic.public_filter_privacy_head WHERE partition_no=home FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account public-filter Source head is missing'; END IF;
  INSERT INTO semantic.public_filter_privacy_pending
    (partition_no,input_key,owner_epoch,first_position,through_position,enqueue_revision,
     native_revision,native_claim_revision,native_transaction)
  VALUES (home,'["domain","accounts"]',owner,NULL,NULL,1,
    account_revision,claim_revision,pg_current_xact_id())
  ON CONFLICT (partition_no,input_key) DO UPDATE SET
    owner_epoch=EXCLUDED.owner_epoch,
    enqueue_revision=semantic.public_filter_privacy_pending.enqueue_revision+1,
    native_revision=EXCLUDED.native_revision,
    native_claim_revision=EXCLUDED.native_claim_revision,
    native_transaction=EXCLUDED.native_transaction,
    live=true;
END $$;

CREATE FUNCTION semantic.enqueue_identity_receiving_capture() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF current_setting('semantic.identity_receiving_capture',true) IS DISTINCT FROM 'on'
    OR current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='identity_epoch_step' THEN
  IF NEW.step='search-canonical-index' AND NEW.partition_no<>
     (get_byte(uuid_send(NEW.job_id),10)*256+get_byte(uuid_send(NEW.job_id),11))/16 THEN
   INSERT INTO semantic.identity_receiving_capture_pending(transaction_xid,partition_no,store,record_key,source_transaction_id)
    VALUES(pg_current_xact_id()::text,NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id);
   RETURN NEW;
  END IF;
 END IF;
 IF TG_TABLE_NAME IN ('identity_epoch_effect_receipt','identity_epoch_step') THEN
  INSERT INTO semantic.identity_receiving_capture_pending(transaction_xid,partition_no,store,record_key,job_id)
   VALUES(pg_current_xact_id()::text,NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.job_id);
 ELSE
  INSERT INTO semantic.identity_receiving_capture_pending(transaction_xid,partition_no,store,record_key,source_transaction_id)
   VALUES(pg_current_xact_id()::text,NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id);
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.enroll_context_role_provenance(p_route integer, p_occurrence bigint, p_resource_id uuid, p_original_creator uuid, p_account_id uuid, p_grant_role text, p_valid text, p_side text, p_grant_transaction uuid, p_source_transaction uuid) RETURNS TABLE(state text, context_key bigint)
    LANGUAGE sql
    AS $$
 SELECT * FROM semantic.enroll_context_role_provenance(
  p_route,p_occurrence,p_resource_id,p_original_creator,p_account_id,p_grant_role,p_valid,
  p_side,p_grant_transaction,p_source_transaction,NULL::uuid)
$$;

CREATE FUNCTION semantic.enroll_context_role_provenance(p_route integer, p_occurrence bigint, p_resource_id uuid, p_original_creator uuid, p_account_id uuid, p_grant_role text, p_valid text, p_side text, p_grant_transaction uuid, p_source_transaction uuid, p_command_transaction uuid) RETURNS TABLE(state text, context_key bigint)
    LANGUAGE plpgsql
    AS $$
DECLARE c semantic.context; native_tx uuid; native_epoch integer; native_position bigint; original_position bigint;
 party record; existing semantic.context_role_enrollment; stage_commit boolean:=false;
BEGIN
 IF p_route IS NULL OR p_route NOT BETWEEN 0 AND 65535 OR p_occurrence IS NULL OR p_occurrence<=0
 OR p_resource_id IS NULL OR p_source_transaction IS NULL
 OR (get_byte(uuid_send(p_resource_id),10)*256+get_byte(uuid_send(p_resource_id),11))<>p_route THEN
  RETURN QUERY SELECT 'pending'::text,NULL::bigint; RETURN;
 END IF;
 -- Lock the actual Source key, including deleted-but-retained Contexts. Missing/purged is unresolved.
 SELECT * INTO c FROM semantic.context WHERE route=p_route AND context_id=p_resource_id FOR UPDATE;
 IF NOT FOUND THEN RETURN QUERY SELECT 'pending'::text,NULL::bigint; RETURN; END IF;
 -- Global has an explicit native no-personal-payload policy. Absence never establishes this policy.
 IF c.kind='global' THEN RETURN QUERY SELECT 'not-applicable'::text,NULL::bigint; RETURN; END IF;
 IF p_original_creator IS NULL OR p_account_id IS NULL
 OR p_original_creator IN ('00000000-0000-0000-0000-000000000000','00000000-0000-8000-8000-000000000001')
 OR p_account_id IN ('00000000-0000-0000-0000-000000000000','00000000-0000-8000-8000-000000000001')
 OR NOT coalesce((p_side='creator' AND p_account_id=p_original_creator AND p_grant_role=''
       AND p_grant_transaction IS NULL AND p_valid IS NULL)
    OR (p_side IN ('new','former') AND p_grant_role='semantic.context.owner'
       AND p_grant_transaction IS NOT NULL AND p_valid IS NOT NULL),false) THEN
  RETURN QUERY SELECT 'pending'::text,NULL::bigint; RETURN;
 END IF;
 -- Deferred delivery uses the native basis already written by the executor. Redrive runs
 -- before that fence and may stage a Source commit only after the occurrence is validated.
 SELECT b.transaction_id,b.epoch,b.position INTO native_tx,native_epoch,native_position
 FROM core.partition p JOIN editorial.write_basis b ON b.partition_no=p.partition_no AND b.position=p.position
 WHERE p.partition_no=p_route/16 AND p.write_state='active' AND p.epoch=b.epoch
   AND b.xmin=pg_current_xact_id()::xid FOR UPDATE OF p;
 IF NOT FOUND THEN
  SELECT s.transaction_id,s.epoch,s.position INTO native_tx,native_epoch,native_position
  FROM core.partition p JOIN semantic.erasure_source_commit s ON s.partition_no=p.partition_no
    AND s.epoch=p.epoch AND s.position=p.position+1
  WHERE p.partition_no=p_route/16 AND p.write_state='active'
    AND s.xmin=pg_current_xact_id()::xid FOR UPDATE OF p;
  IF NOT FOUND AND p_command_transaction IS NOT NULL THEN
   SELECT p_command_transaction,p.epoch,p.position+1 INTO native_tx,native_epoch,native_position
   FROM core.partition p WHERE p.partition_no=p_route/16 AND p.write_state='active' FOR UPDATE OF p;
   stage_commit:=FOUND;
  END IF;
 END IF;
 IF p_command_transaction IS NOT NULL AND p_command_transaction IS DISTINCT FROM native_tx THEN
  RETURN QUERY SELECT 'pending'::text,NULL::bigint; RETURN;
 END IF;
 IF native_tx IS NULL OR NOT ((p_source_transaction=native_tx AND NOT stage_commit) OR EXISTS(
   SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=p_route/16 AND b.transaction_id=p_source_transaction))
 OR (p_grant_transaction IS NOT NULL AND (p_grant_transaction<>native_tx OR stage_commit) AND NOT EXISTS(
   SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=p_route/16 AND b.transaction_id=p_grant_transaction)) THEN
  RETURN QUERY SELECT 'pending'::text,NULL::bigint; RETURN;
 END IF;
 SELECT b.position INTO original_position FROM editorial.write_basis b
 WHERE b.partition_no=p_route/16 AND b.transaction_id=p_source_transaction;
 original_position:=coalesce(original_position,native_position);
 SELECT * INTO existing FROM semantic.context_role_enrollment WHERE route=p_route AND occurrence=p_occurrence;
 IF FOUND THEN
  IF existing.context_key=c.erasure_key AND existing.side=p_side
    AND existing.source_transaction=p_source_transaction
    AND existing.grant_transaction IS NOT DISTINCT FROM p_grant_transaction THEN
   RETURN QUERY SELECT 'enrolled'::text,c.erasure_key;
  ELSE RETURN QUERY SELECT 'pending'::text,NULL::bigint;
  END IF;
  RETURN;
 END IF;
 IF stage_commit THEN
  -- The deferred Source constraint matches this stamp to the executor's actual fence.
  INSERT INTO semantic.erasure_source_commit(partition_no,transaction_id,epoch,position)
  VALUES(p_route/16,native_tx,native_epoch,native_position);
 END IF;
 -- The native command gate serializes Source sealing and late admission. Only these exact
 -- parties/keys reopen; the ordinary locator relay owns account-home late-item registration.
 FOR party IN SELECT p_original_creator AS account_id,'author'::text AS role
   UNION SELECT p_account_id,'owner'::text WHERE p_side IN ('new','former') ORDER BY account_id,role LOOP
  DELETE FROM semantic.erasure_source_seal WHERE partition_no=p_route/16 AND account_id=party.account_id;
  PERFORM semantic.record_erasure_locator(p_route/16,party.account_id,party.role,'context',c.erasure_key,
    p_source_transaction,original_position);
  UPDATE semantic.erasure_locator SET state='pending'
   WHERE partition_no=p_route/16 AND account_id=party.account_id AND role=party.role
     AND store='context' AND record_key=c.erasure_key;
  UPDATE semantic.erasure_home SET state='local' WHERE partition_no=p_route/16 AND account_id=party.account_id;
 END LOOP;
 INSERT INTO semantic.context_role_enrollment(route,occurrence,context_key,side,grant_transaction,source_transaction,
   enrollment_transaction,epoch,position)
 VALUES(p_route,p_occurrence,c.erasure_key,p_side,p_grant_transaction,p_source_transaction,native_tx,native_epoch,native_position);
 RETURN QUERY SELECT 'enrolled'::text,c.erasure_key;
END; $$;

CREATE FUNCTION semantic.enroll_original_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  xid_now xid8 := pg_current_xact_id();
  terminal record;
BEGIN
  -- The packet was assembled from these actual native keys and receipt
  -- in this transaction. A mixed delivery must use ordinary admission.
  SELECT p.position,p.account_id,p.transaction_id,p.partition_no,p.images || p.continuation AS images INTO terminal
    FROM semantic.erasure_original p JOIN semantic.erasure_source_commit c USING(partition_no,transaction_id)
    WHERE p.partition_no=NEW.partition_no AND p.transaction_id=NEW.original_transaction_id
      AND c.epoch=NEW.original_epoch AND p.position=NEW.source_position AND p.xmin=xid_now::xid;
  IF FOUND THEN
    IF EXISTS (SELECT FROM semantic.erasure_source_role s WHERE s.partition_no=NEW.partition_no
               AND s.transaction_id=NEW.original_transaction_id AND (s.account_id,s.role)<>(terminal.account_id,'operator'))
       OR EXISTS (SELECT FROM unnest(terminal.images) f JOIN semantic.erasure_copy_role r
           ON (r.partition_no,r.store,r.record_key,r.transaction_id)=
              (NEW.partition_no,f.store,f.record_key,NEW.original_transaction_id))
       THEN RAISE EXCEPTION 'Native Semantic original roles changed during capture' USING ERRCODE='23514'; END IF;
    IF EXISTS (SELECT FROM semantic.erasure_locator l
        WHERE l.partition_no=NEW.partition_no AND l.delivery_position=NEW.source_position)
       OR EXISTS (SELECT FROM semantic.erasure_home h
        WHERE h.partition_no=NEW.partition_no AND h.account_id=terminal.account_id) THEN RETURN NULL; END IF;
    SELECT f.store,f.record_key INTO NEW.after_store,NEW.after_key
      FROM unnest(terminal.images) f ORDER BY f.store DESC,f.record_key DESC LIMIT 1;
    NEW.after_role:=CASE WHEN NEW.after_store='write_basis' THEN 'actor' ELSE 'operator' END;
    NEW.after_account:=terminal.account_id;
    RETURN NEW;
  END IF;

  RETURN NULL;
END; $$;

CREATE FUNCTION semantic.enroll_public_output_consumer() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_WHEN='BEFORE' THEN
  PERFORM 1 FROM semantic.identity_public_output_gate WHERE partition_no=NEW.partition_no
   AND capture_id=NEW.capture_id AND state='open' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'public_output_consumer_fenced'; END IF;
 ELSE
  UPDATE semantic.identity_public_output_gate SET enrolled_count=enrolled_count+1
   WHERE partition_no=NEW.partition_no AND capture_id=NEW.capture_id AND state='open';
  IF NOT FOUND THEN RAISE EXCEPTION 'public_output_consumer_fenced'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.erasure_mutation_allowed(p_store text, p_route integer, p_key bigint) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT current_setting('semantic.erasure_cleanup',true)='on' AND EXISTS (
 SELECT 1 FROM semantic.erasure_locator l JOIN semantic.erasure_home h USING(partition_no,account_id)
 WHERE l.partition_no=p_route/16 AND l.account_id=nullif(current_setting('semantic.erasure_account',true),'')::uuid
 AND l.store=p_store AND l.record_key=p_key AND l.state='pending' AND h.state='local')
$$;

CREATE FUNCTION semantic.erasure_original_role_position(p_home integer, p_tx uuid) RETURNS bigint
    LANGUAGE plpgsql STABLE STRICT
    AS $$
DECLARE original_position bigint;
BEGIN
 SELECT coalesce(
   (SELECT position FROM editorial.write_basis WHERE partition_no=p_home AND transaction_id=p_tx),
   (SELECT position FROM semantic.erasure_source_commit WHERE partition_no=p_home AND transaction_id=p_tx),
   (SELECT position FROM semantic.identity_epoch_native_commit WHERE partition_no=p_home AND transaction_id=p_tx)
 ) INTO original_position;
 IF original_position IS NULL THEN
  RAISE EXCEPTION 'Semantic erased Source role lacks its original transaction position' USING ERRCODE='23514';
 END IF;
 RETURN original_position;
END; $$;

CREATE FUNCTION semantic.erasure_retained_role_position(p_home integer, p_tx uuid, p_recorded bigint, p_delivery bigint) RETURNS bigint
    LANGUAGE sql STABLE STRICT
    AS $$
 WITH original AS MATERIALIZED (SELECT coalesce(
   (SELECT position FROM editorial.write_basis WHERE partition_no=p_home AND transaction_id=p_tx),
   (SELECT position FROM semantic.erasure_source_commit WHERE partition_no=p_home AND transaction_id=p_tx),
   (SELECT position FROM semantic.identity_epoch_native_commit WHERE partition_no=p_home AND transaction_id=p_tx),
   -- Only the write_basis producer captures this key, always from the original basis position.
   (SELECT CASE WHEN r.native_present THEN r.source_position END FROM semantic.erasure_provenance p
     CROSS JOIN LATERAL (
       SELECT account_id,role FROM semantic.erasure_locator
       WHERE partition_no=p_home AND source_transaction_id=p_tx AND store='write_basis' AND record_key=p.record_key
       LIMIT 1
     ) l JOIN semantic.erasure_source_record r ON r.partition_no=p_home AND r.account_id=l.account_id AND r.role=l.role
       AND r.store='write_basis' AND r.record_key=p.record_key AND coalesce(r.source_transaction_id::text,'')=p_tx::text
     WHERE p.partition_no=p_home AND p.transaction_id=p_tx AND p.minimized
     LIMIT 1)
 ) AS position)
 SELECT position FROM original WHERE position=p_recorded OR (p_recorded=p_delivery AND position<p_delivery);
$$;

CREATE FUNCTION semantic.expand_original_roles(p_home integer, p_tx uuid, p_actor uuid) RETURNS TABLE(roles integer, bytes integer)
    LANGUAGE plpgsql
    AS $$
DECLARE
  packet semantic.erasure_original;
  part semantic.erasure_original;
BEGIN
  SELECT * INTO packet FROM semantic.erasure_original
  WHERE partition_no=p_home AND transaction_id=p_tx AND account_id=p_actor FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  part:=packet;
  IF packet.continuation IS NOT NULL THEN
    part.images:=packet.continuation;
    part.continuation:=NULL;
  END IF;
  SELECT c.roles,c.bytes INTO roles,bytes FROM semantic.original_expansion_cost(packet,part) c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Semantic original expansion exceeds native bounds' USING ERRCODE='23514';
  END IF;
  INSERT INTO semantic.erasure_source_record(partition_no,account_id,role,store,record_key,delivery_position,
    source_transaction_id,source_position,native_present,original,previous_terminal,identity_epoch,
    slot_id,candidate_id,property,release)
    SELECT * FROM semantic.original_role_records(part) ON CONFLICT DO NOTHING;
  INSERT INTO semantic.erasure_locator(partition_no,account_id,role,store,record_key,
    source_transaction_id,source_position,delivery_position)
    SELECT partition_no,account_id,role,store,record_key,source_transaction_id,source_position,delivery_position
      FROM semantic.original_role_records(part)
    ON CONFLICT (partition_no,store,record_key,account_id,role) DO NOTHING;
  IF packet.continuation IS NOT NULL THEN
    UPDATE semantic.erasure_original SET continuation=NULL WHERE partition_no=p_home AND transaction_id=p_tx;
  ELSE
    DELETE FROM semantic.erasure_original WHERE partition_no=p_home AND transaction_id=p_tx;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Semantic original retirement failed' USING ERRCODE='23514';
  END IF;
  RETURN NEXT;
END; $$;

CREATE FUNCTION semantic.export_identity_epoch_empty_bootstrap(p_home integer, p_tx uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE owner record;
BEGIN
  IF EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_home WHERE partition_no=p_home)
    OR EXISTS (SELECT 1 FROM semantic.subject WHERE route BETWEEN p_home*16 AND p_home*16+15)
    OR EXISTS (SELECT 1 FROM semantic.revision WHERE route BETWEEN p_home*16 AND p_home*16+15)
    OR EXISTS (SELECT 1 FROM semantic.redirect WHERE route BETWEEN p_home*16 AND p_home*16+15)
    OR EXISTS (SELECT 1 FROM semantic.account_agent_subject WHERE route BETWEEN p_home*16 AND p_home*16+15)
    OR EXISTS (SELECT 1 FROM semantic.merge_member WHERE route BETWEEN p_home*16 AND p_home*16+15)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_dirty WHERE route BETWEEN p_home*16 AND p_home*16+15)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_member_dirty WHERE route BETWEEN p_home*16 AND p_home*16+15)
    THEN RETURN false; END IF;
  SELECT * INTO owner FROM core.partition WHERE partition_no=p_home AND write_state='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  INSERT INTO semantic.identity_epoch_bootstrap_home
    (partition_no,phase,after_route,after_original,after_member,generation,owner_epoch)
    VALUES(p_home,'dirty',p_home*16-1,'00000000-0000-0000-0000-000000000000',
      '00000000-0000-0000-0000-000000000000',1,owner.epoch) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO semantic.identity_epoch_native_commit(partition_no,transaction_id,epoch,position,purpose)
    VALUES(p_home,p_tx,owner.epoch,owner.position+1,'bootstrap');
  INSERT INTO semantic.identity_epoch_bootstrap_page(partition_no,transaction_id,generation,phase,caught_up)
    VALUES(p_home,p_tx,1,'member-dirty',true);
  RETURN true;
END; $$;

CREATE FUNCTION semantic.fence_kind_type_anchor() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    INSERT INTO semantic.kind_type_anchor_fence(route, subject_id, version)
      VALUES (OLD.route, OLD.subject_id, 1)
      ON CONFLICT (route, subject_id) DO UPDATE
      SET version = semantic.kind_type_anchor_fence.version + 1;
  END IF;
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND
      (NEW.route, NEW.subject_id) IS DISTINCT FROM (OLD.route, OLD.subject_id)) THEN
    INSERT INTO semantic.kind_type_anchor_fence(route, subject_id, version)
      VALUES (NEW.route, NEW.subject_id, 1)
      ON CONFLICT (route, subject_id) DO UPDATE
      SET version = semantic.kind_type_anchor_fence.version + 1;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.fence_public_filter_population() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.epoch,NEW.write_state) IS DISTINCT FROM (OLD.epoch,OLD.write_state) THEN
    UPDATE semantic.public_filter_privacy_head SET population_fenced=true
      WHERE partition_no=OLD.partition_no;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.guard_identity_epoch_birth() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM semantic.revision r
    JOIN semantic.subject s ON (s.route,s.subject_id)=(r.route,r.subject_id)
    JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=(r.route,r.subject_id)
    JOIN semantic.identity_epoch_home_gate g ON (g.route,g.destination,g.original)=(r.route,r.subject_id,r.subject_id)
    JOIN core.partition p ON p.partition_no=r.route/16
    WHERE r.route=NEW.route AND r.subject_id=NEW.subject_id AND r.revision=1 AND r.kind='create'
      AND r.xmin=pg_current_xact_id()::xid AND s.xmin=pg_current_xact_id()::xid
      AND m.xmin=pg_current_xact_id()::xid AND g.xmin=pg_current_xact_id()::xid
      AND r.recorded_transaction_id=NEW.recorded_transaction_id
      AND m.recorded_transaction_id=r.recorded_transaction_id AND g.recorded_transaction_id=r.recorded_transaction_id
      AND m.origin='creation' AND m.terminal=r.subject_id AND m.control_group=r.subject_id
      AND m.control_partition=r.route/16 AND m.owner_epoch=p.epoch AND p.write_state='active'
      AND m.epoch>0 AND g.epoch=m.epoch AND g.terminal=r.subject_id
      AND g.pending_job IS NULL AND g.pending_epoch IS NULL
  ) THEN RAISE EXCEPTION 'identity_epoch_birth_custody_required'; END IF;
  RETURN NEW;
END; $$;

CREATE FUNCTION semantic.guard_identity_epoch_mapping_links() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; id uuid;
BEGIN
 IF TG_OP='DELETE' THEN r:=OLD.route;id:=OLD.subject_id; ELSE r:=NEW.route;id:=NEW.subject_id; END IF;
 -- The subject lock orders a writer predating the fence with the first fence.
 PERFORM 1 FROM semantic.subject WHERE route=r AND subject_id=id FOR UPDATE;
 IF EXISTS (
   SELECT 1 FROM semantic.identity_epoch_mapping_fence f
   WHERE (f.route,f.destination)=(r,id)
     AND NOT semantic.identity_epoch_mapping_owns(r,id)
     AND (EXISTS (
       SELECT 1 FROM semantic.identity_epoch_admission_source_hold h
       WHERE (h.partition_no,h.route,h.original)=(r/16,r,id) AND NOT h.closed
     ) OR NOT EXISTS (
       -- The retained point still serializes future jobs. Ordinary link writes
       -- resume only after this exact native effect reached its published job.
       SELECT 1 FROM semantic.identity_epoch_mapping_effect e
       JOIN semantic.identity_epoch_native_commit n
         ON (n.partition_no,n.transaction_id)=(e.partition_no,e.transaction_id)
         AND n.xmin=e.xmin AND n.purpose='mapping'
       JOIN core.partition local_owner ON local_owner.partition_no=n.partition_no
         AND local_owner.epoch=n.epoch AND local_owner.position>=n.position
         AND local_owner.write_state='active' AND local_owner.moved_to IS NULL
       JOIN semantic.identity_epoch_job j
         ON j.partition_no=(get_byte(uuid_send(f.job_id),10)*256+get_byte(uuid_send(f.job_id),11))/16
         AND (j.job_id,j.epoch,j.scope_digest)=(e.job_id,e.job_epoch,e.scope_digest) AND j.state='published'
       JOIN semantic.identity_epoch_native_commit a
         ON (a.partition_no,a.transaction_id)=(j.partition_no,j.recorded_transaction_id) AND a.purpose='admission'
       JOIN core.partition control_owner ON control_owner.partition_no=a.partition_no
         AND control_owner.epoch=a.epoch AND control_owner.position>=a.position
         AND control_owner.write_state='active' AND control_owner.moved_to IS NULL
       JOIN semantic.identity_epoch_effect_receipt receipt
         ON (receipt.partition_no,receipt.job_id,receipt.step,receipt.effect_key)=(j.partition_no,j.job_id,'mapping',e.unit::text)
         AND (receipt.native_partition,receipt.native_epoch,receipt.native_position,receipt.native_transaction_id)=
             (n.partition_no,n.epoch,n.position,n.transaction_id)
       WHERE (e.partition_no,e.job_id,e.job_epoch,e.transaction_id)=(r/16,f.job_id,f.job_epoch,f.transaction_id)
         AND e.xmin=f.xmin
     ))
 )
 THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END; $$;

CREATE FUNCTION semantic.guard_identity_epoch_mapping_source_image() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE creator text;destinations uuid[];image bytea;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.source_image_version IS NOT NULL OR NEW.source_image_digest IS NOT NULL
   OR NEW.source_original IS NOT NULL OR NEW.source_action IS NOT NULL THEN
   RAISE EXCEPTION 'Native source image must be captured after source writes' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF TG_OP<>'UPDATE' THEN
  RAISE EXCEPTION 'Identity mapping effects are immutable' USING ERRCODE='23514';
 END IF;
 IF OLD.source_image_version IS NOT NULL OR OLD.source_image_digest IS NOT NULL
  OR NEW.source_image_version IS DISTINCT FROM 1::smallint OR NEW.source_image_digest IS NOT NULL
  OR OLD.source_original IS NOT NULL OR OLD.source_action IS NOT NULL
  OR (NEW.source_original IS NULL) IS DISTINCT FROM (NEW.source_action IS NULL)
  OR (NEW.source_action IS NOT NULL AND NEW.source_action IS DISTINCT FROM 'source')
  OR (to_jsonb(NEW)-ARRAY['source_image_version','source_image_digest','source_original','source_action'])
    IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['source_image_version','source_image_digest','source_original','source_action']) THEN
  RAISE EXCEPTION 'Identity mapping effects are immutable' USING ERRCODE='23514';
 END IF;
 SELECT e.xmin::text INTO creator FROM semantic.identity_epoch_mapping_effect e
  WHERE e.partition_no=OLD.partition_no AND e.job_id=OLD.job_id AND e.unit=OLD.unit;
 IF creator IS DISTINCT FROM pg_current_xact_id()::xid::text THEN
  RAISE EXCEPTION 'Native source image requires its original frame' USING ERRCODE='23514';
 END IF;
 SELECT array_agg(f.destination) INTO destinations FROM (
  SELECT destination FROM semantic.identity_epoch_mapping_fence
  WHERE route/16=OLD.partition_no AND transaction_id=OLD.transaction_id
   AND job_id=OLD.job_id AND job_epoch=OLD.job_epoch
  ORDER BY route,destination LIMIT 2
 ) f;
 IF cardinality(destinations) IS DISTINCT FROM 1 THEN
  RAISE EXCEPTION 'Native source image requires one source gate' USING ERRCODE='23514';
 END IF;
 IF NEW.source_action IS NOT NULL AND (
  NEW.source_original IS DISTINCT FROM destinations[1] OR NOT EXISTS (
   SELECT 1 FROM semantic.identity_epoch_mapping_payload payload
   WHERE (payload.partition_no,payload.job_id,payload.unit)=(OLD.partition_no,OLD.job_id,OLD.unit)
    AND payload.xmin::text=creator AND payload.result->>'action'='source'
    AND payload.result->'change'->>'original'=NEW.source_original::text
  )
 ) THEN
  RAISE EXCEPTION 'Native source effect stamp does not match its frame' USING ERRCODE='23514';
 END IF;
 image:=semantic.identity_epoch_source_image_v1(OLD.partition_no,destinations[1],OLD.transaction_id);
 IF image IS NULL THEN
  RAISE EXCEPTION 'Native source image frame is unavailable' USING ERRCODE='23514';
 END IF;
 NEW.source_image_digest:=image;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.guard_identity_prearm_group() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE b semantic.identity_epoch_prearm_bridge;
BEGIN
 SELECT * INTO b FROM semantic.identity_epoch_prearm_bridge WHERE partition_no=OLD.partition_no AND generation=OLD.generation FOR UPDATE;
 IF FOUND AND b.job_id IS NOT NULL AND (TG_OP='DELETE' OR
 (NEW.partition_no,NEW.terminal,NEW.generation,NEW.version,NEW.owner_epoch,NEW.observed_count) IS DISTINCT FROM
 (OLD.partition_no,OLD.terminal,OLD.generation,OLD.version,OLD.owner_epoch,OLD.observed_count))
 AND NOT EXISTS(SELECT 1 FROM semantic.identity_epoch_admission_attempt a WHERE a.partition_no=OLD.partition_no
 AND a.job_id=b.job_id AND a.job_epoch=b.job_epoch AND a.state='acquired'
 AND current_setting('semantic.identity_prearm_effect_job',true)=b.job_id::text)
 THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.guard_identity_prearm_inverse() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE b semantic.identity_epoch_prearm_bridge;
BEGIN
 SELECT * INTO b FROM semantic.identity_epoch_prearm_bridge
 WHERE partition_no=coalesce(NEW.partition_no,OLD.partition_no) AND generation=coalesce(NEW.generation,OLD.generation) FOR UPDATE;
 IF NOT FOUND OR b.job_id IS NOT NULL THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM semantic.identity_epoch_original m
 JOIN semantic.identity_epoch_group g ON g.partition_no=m.partition_no AND g.generation=m.generation
 JOIN core.partition p ON p.partition_no=g.partition_no AND p.epoch=g.owner_epoch AND p.write_state='active'
 WHERE m.partition_no=NEW.partition_no AND m.generation=NEW.generation AND m.original=NEW.original
 AND g.terminal=b.terminal AND g.version=b.basis_version AND g.pending_job IS NULL)
 THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.guard_identity_prearm_membership() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE b semantic.identity_epoch_prearm_bridge;g uuid;h integer;
BEGIN
 g:=coalesce(NEW.generation,OLD.generation);h:=coalesce(NEW.partition_no,OLD.partition_no);
 SELECT * INTO b FROM semantic.identity_epoch_prearm_bridge WHERE partition_no=h AND generation=g FOR UPDATE;
 IF FOUND AND b.job_id IS NOT NULL
 THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 -- The bridge is also the fence for retired generation keysets.
 IF FOUND AND TG_OP<>'DELETE' AND b.reclaim_transaction_id IS NOT NULL THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
 IF TG_OP='UPDATE' AND (NEW.partition_no,NEW.generation) IS DISTINCT FROM (OLD.partition_no,OLD.generation) THEN
  SELECT * INTO b FROM semantic.identity_epoch_prearm_bridge WHERE partition_no=OLD.partition_no AND generation=OLD.generation FOR UPDATE;
  IF FOUND AND b.job_id IS NOT NULL
  THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
  IF FOUND AND b.reclaim_transaction_id IS NOT NULL
  THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.guard_identity_prearm_owner() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.node,NEW.epoch,NEW.write_state,NEW.moved_to)
   IS NOT DISTINCT FROM (OLD.node,OLD.epoch,OLD.write_state,OLD.moved_to) THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM semantic.identity_epoch_control WHERE partition_no=OLD.partition_no AND prepare_job IS NOT NULL)
 OR EXISTS(SELECT 1 FROM semantic.identity_epoch_admission_source_hold WHERE partition_no=OLD.partition_no AND NOT closed)
 OR EXISTS(SELECT 1 FROM semantic.identity_epoch_bootstrap_row WHERE partition_no=OLD.partition_no)
 OR EXISTS(SELECT 1 FROM semantic.identity_epoch_mapping WHERE route BETWEEN OLD.partition_no*16 AND OLD.partition_no*16+15
   AND (closure_state<>'legacy' OR closure_successor_ticket IS NOT NULL))
 OR EXISTS(SELECT 1 FROM semantic.identity_epoch_group WHERE partition_no=OLD.partition_no AND closure_claim IS NOT NULL)
 THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.guard_identity_prearm_page() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND semantic.erasure_mutation_allowed(TG_TABLE_NAME,OLD.partition_no*16,OLD.erasure_key)
 AND NEW.scope='{}'::jsonb AND NEW.capture_id='' AND
 (to_jsonb(NEW)-ARRAY['scope','capture_id'])=(to_jsonb(OLD)-ARRAY['scope','capture_id'])
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Immutable identity pre-arm page';
END; $$;

CREATE FUNCTION semantic.guard_identity_scope_claim() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE b semantic.identity_scope_bridge;
BEGIN
 IF NEW.pending_job IS NULL OR (NEW.pending_job,NEW.pending_epoch) IS NOT DISTINCT FROM
 (OLD.pending_job,OLD.pending_epoch) THEN RETURN NEW; END IF;
 INSERT INTO semantic.identity_scope_bridge(partition_no,generation)
 VALUES(NEW.partition_no,'00000000-0000-0000-0000-000000000000') ON CONFLICT DO NOTHING;
 FOR b IN SELECT * FROM semantic.identity_scope_bridge
 WHERE partition_no=NEW.partition_no AND generation IN
 (NEW.generation,'00000000-0000-0000-0000-000000000000'::uuid)
 ORDER BY generation FOR UPDATE LOOP
  -- Advance even an empty prefix: later enrollment cannot miss a committed prior claim
  -- through a SERIALIZABLE snapshot taken before this bridge lock was available.
  UPDATE semantic.identity_scope_bridge SET version=version+1
  WHERE partition_no=b.partition_no AND generation=b.generation;
  IF NOT EXISTS(SELECT 1 FROM semantic.identity_scope_inverse i WHERE i.partition_no=b.partition_no AND i.generation=b.generation LIMIT 1) THEN CONTINUE; END IF;
  IF b.generation=NEW.generation THEN
   -- The delivered admission producer sealed this exact native inverse generation.
   -- Its bounded export already resolved every Source PREPARATION receipt.
   IF NOT EXISTS(SELECT 1 FROM semantic.identity_epoch_prearm_directory d
    JOIN semantic.identity_epoch_prearm_bridge n USING(partition_no,generation)
    JOIN semantic.identity_epoch_native_commit c ON c.partition_no=d.partition_no
     AND c.transaction_id=d.sealed_transaction_id AND c.xmin=d.xmin AND c.purpose='identity-prearm'
    JOIN core.partition p ON p.partition_no=c.partition_no AND p.epoch=c.epoch
     AND p.position>=c.position AND p.write_state='active' AND p.moved_to IS NULL
    WHERE d.partition_no=NEW.partition_no AND d.generation=NEW.generation
     AND d.job_id=NEW.pending_job AND d.job_epoch=NEW.pending_epoch AND NOT d.released
     AND d.exhausted AND d.owner_epoch=NEW.owner_epoch AND d.basis_version=OLD.version
     AND n.job_id=d.job_id AND n.job_epoch=d.job_epoch AND n.scope_digest=d.scope_digest
     AND n.owner_epoch=d.owner_epoch AND n.basis_version=d.basis_version)
   THEN RAISE EXCEPTION 'identity_scope_prearm_required' USING ERRCODE='40001'; END IF;
  ELSIF b.closed_job IS DISTINCT FROM NEW.pending_job OR b.closed_epoch IS DISTINCT FROM NEW.pending_epoch
   OR b.seal_transaction IS NULL THEN
   RAISE EXCEPTION 'identity_scope_prearm_required' USING ERRCODE='40001';
  END IF;
 END LOOP;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.guard_identity_scope_consumer_writer() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; old_key jsonb; new_key jsonb;
BEGIN
 IF TG_OP<>'INSERT' THEN old_key:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN new_key:=to_jsonb(NEW); END IF;
 FOR r IN SELECT DISTINCT (v->>'partition_no')::integer AS partition_no,
   v->>'source_key' AS source_key,v->>'scope_id' AS scope_id
  FROM (VALUES(old_key),(new_key)) keys(v) WHERE v IS NOT NULL
  ORDER BY partition_no,source_key,scope_id LOOP
  PERFORM 1 FROM semantic.identity_scope_summary s
   WHERE (s.partition_no,s.source_key,s.scope_id)=(r.partition_no,r.source_key,r.scope_id) FOR UPDATE;
  IF EXISTS(SELECT 1 FROM semantic.identity_scope_consumer_fence f
   WHERE (f.partition_no,f.source_key,f.scope_id)=(r.partition_no,r.source_key,r.scope_id)) THEN
   RAISE EXCEPTION 'identity_scope_consumer_fenced' USING ERRCODE='55000';
  END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;

CREATE FUNCTION semantic.guard_identity_terminal_closure_key(r integer, id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE m semantic.identity_epoch_mapping;
BEGIN
 SELECT * INTO m FROM semantic.identity_epoch_mapping WHERE route=r AND original=id FOR UPDATE;
 IF NOT FOUND OR m.closure_state='legacy' THEN RETURN; END IF;
 IF m.closure_successor_ticket IS NOT NULL OR
    m.closure_state IN ('exporting','installed','active') OR
    (m.closure_state='withdrawn' AND m.closure_mutation_xid IS DISTINCT FROM pg_current_xact_id()::text)
 THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
END; $$;

CREATE FUNCTION semantic.guard_original_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT FROM semantic.erasure_delivery WHERE partition_no=NEW.partition_no
        AND source_position=NEW.delivery_position AND original_transaction_id IS NOT NULL) THEN
    -- Promotion materializes only a role already retained on that exact
    -- immutable original. No new role or newer position can use this path.
    IF EXISTS (SELECT FROM semantic.erasure_original p
          CROSS JOIN LATERAL semantic.original_role_records(p) r
          WHERE p.partition_no=NEW.partition_no AND p.transaction_id=NEW.source_transaction_id
            AND (r.store,r.record_key,r.account_id,r.role,r.source_position,r.delivery_position)=
                (NEW.store,NEW.record_key,NEW.account_id,NEW.role,NEW.source_position,NEW.delivery_position)) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Cannot extend an enrolled Semantic original' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;

CREATE FUNCTION semantic.guard_pending_originals() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT FROM semantic.erasure_original p
             WHERE p.partition_no=NEW.partition_no AND p.account_id=NEW.account_id)
    THEN RAISE EXCEPTION 'Semantic Source has pending originals' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END; $$;

CREATE FUNCTION semantic.guard_public_output_fresh_write() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE a record; p semantic.identity_public_output_progress;
BEGIN
 SELECT partition_no,capture_id,scope_key,hold_id INTO STRICT a FROM semantic.identity_public_output_accepted
 WHERE (partition_no,capture_id)=(NEW.partition_no,NEW.capture_id);
 IF EXISTS(SELECT 1 FROM semantic.identity_public_output_fence f
 WHERE (f.partition_no,f.capture_id)=(NEW.partition_no,NEW.capture_id)) OR NOT EXISTS(
 SELECT 1 FROM semantic.identity_scope_summary s WHERE s.partition_no=a.partition_no AND s.source_key=a.scope_key
 AND s.scope_id=a.capture_id::text AND s.registration=a.hold_id AND s.capture_id=a.capture_id
 AND s.revision=1 AND s.active=0 AND s.state IN ('capturing','ready'))
 THEN RAISE EXCEPTION 'public_output_capture_not_fresh' USING ERRCODE='23514'; END IF;
 SELECT * INTO STRICT p FROM semantic.identity_public_output_progress
 WHERE (partition_no,capture_id)=(NEW.partition_no,NEW.capture_id);
 IF TG_TABLE_NAME='identity_public_output_seal' THEN
  IF NOT p.exhausted OR p.pending IS NOT NULL OR
  (NEW.version,NEW.manifest_digest,NEW.raw_count,NEW.canonical_count)
  IS DISTINCT FROM (p.version,p.manifest_digest,p.raw_count,p.canonical_count)
  THEN RAISE EXCEPTION 'public_output_seal_not_exhausted_manifest' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='identity_public_output_page' THEN
  IF p.exhausted OR p.pending IS NULL OR NEW.version<>p.version+1 OR NEW.predecessor<>p.manifest_digest
  OR (NEW.body-'receipts')<>p.pending OR jsonb_array_length(NEW.body->'rows')>8
  OR jsonb_array_length(NEW.body->'cuts')>16
  OR jsonb_array_length(NEW.body->'cuts')<>jsonb_array_length(NEW.body->'receipts')
  THEN RAISE EXCEPTION 'public_output_page_not_exact_plan' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.guard_public_output_gate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' OR (NEW.partition_no,NEW.capture_id,NEW.original_epoch) IS DISTINCT FROM
   (OLD.partition_no,OLD.capture_id,OLD.original_epoch) OR OLD.state<>'open'
   OR (NEW.state='open' AND NEW.enrolled_count<>OLD.enrolled_count+1)
   OR (NEW.state<>'open' AND NEW.enrolled_count<>OLD.enrolled_count)
 THEN RAISE EXCEPTION 'public_output_enrollment_cannot_reopen'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.guard_public_output_progress() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' OR (NEW.partition_no,NEW.capture_id) IS DISTINCT FROM (OLD.partition_no,OLD.capture_id)
 OR NEW.version<OLD.version OR NEW.version>OLD.version+1 OR NEW.raw_count<OLD.raw_count
 OR NEW.canonical_count<OLD.canonical_count OR (OLD.exhausted AND NOT NEW.exhausted)
 OR NEW.closure_after<OLD.closure_after OR NEW.closure_after>NEW.version+(CASE WHEN NEW.pending IS NULL THEN 0 ELSE 1 END)
 OR (NEW.closure_after>OLD.closure_after AND NEW.closure_after<>OLD.closure_after+1)
 THEN RAISE EXCEPTION 'public_output_progress_cannot_reset' USING ERRCODE='23514'; END IF;
 IF (NEW.version,NEW.after_key,NEW.exhausted,NEW.manifest_digest,NEW.raw_count,NEW.canonical_count,NEW.pending)
 IS DISTINCT FROM (OLD.version,OLD.after_key,OLD.exhausted,OLD.manifest_digest,OLD.raw_count,OLD.canonical_count,OLD.pending)
 AND EXISTS(SELECT 1 FROM semantic.identity_public_output_fence f
 WHERE (f.partition_no,f.capture_id)=(NEW.partition_no,NEW.capture_id))
 THEN RAISE EXCEPTION 'public_output_capture_fenced' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.guard_public_output_slot() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' OR (NEW.partition_no,NEW.capture_partition,NEW.capture_id,NEW.original,NEW.generation,NEW.terminal)
 IS DISTINCT FROM (OLD.partition_no,OLD.capture_partition,OLD.capture_id,OLD.original,OLD.generation,OLD.terminal)
 OR (OLD.released AND NOT NEW.released)
 THEN RAISE EXCEPTION 'public_output_subject_send_cannot_reopen' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.guard_record_source_set() RETURNS trigger
    LANGUAGE plpgsql
    SET plan_cache_mode TO 'force_generic_plan'
    AS $_$
DECLARE owner semantic.record_source_set; first_id uuid; initial semantic.initial_source_member[];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Immutable Semantic record source set'; END IF;
 IF TG_TABLE_NAME='record_source_set' THEN
  IF TG_OP='INSERT' THEN
   -- Only the native insert can issue an incarnation, even after a rollback.
   IF NEW.incarnation IS NOT NULL THEN
    RAISE EXCEPTION 'Semantic record source set incarnation is generated' USING ERRCODE='23514';
   END IF;
   NEW.incarnation:=gen_random_uuid();
   IF NEW.initial_sources IS NOT NULL THEN
    RAISE EXCEPTION 'An initial Source must belong to the current original' USING ERRCODE='23514';
   END IF;
   RETURN NEW;
  END IF;
  IF OLD.sealed OR OLD.native_xid<>pg_current_xact_id()::text
    OR (NEW.partition_no,NEW.transaction_id,NEW.incarnation,NEW.native_xid,NEW.erasure_key)
      IS DISTINCT FROM (OLD.partition_no,OLD.transaction_id,OLD.incarnation,OLD.native_xid,OLD.erasure_key) THEN
   RAISE EXCEPTION 'Immutable Semantic record source set';
  END IF;
  IF NEW.initial_sources IS DISTINCT FROM OLD.initial_sources THEN
   first_id:=(NEW.initial_sources[1]).subject_id;
   IF OLD.initial_sources IS NOT NULL OR NEW.sealed OR cardinality(NEW.initial_sources) NOT BETWEEN 1 AND 6
       OR array_ndims(NEW.initial_sources)<>1 OR array_lower(NEW.initial_sources,1)<>1
       OR first_id IS NULL OR pg_column_size(NEW.initial_sources)>4096
       OR NOT EXISTS (
         SELECT FROM semantic.revision r WHERE r.route=get_byte(uuid_send(first_id),10)*256+get_byte(uuid_send(first_id),11)
           AND r.route/16=NEW.partition_no AND r.subject_id=first_id AND r.revision=1 AND r.kind='create'
           AND r.recorded_transaction_id=NEW.transaction_id AND r.xmin=pg_current_xact_id()::xid)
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
 ELSE
  SELECT * INTO STRICT owner FROM semantic.record_source_set
    WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id;
  IF TG_OP<>'INSERT' OR owner.sealed OR owner.initial_sources IS NOT NULL OR owner.native_xid<>pg_current_xact_id()::text THEN
   RAISE EXCEPTION 'Immutable Semantic record source set membership';
  END IF;
  NEW.source_hash:=sha256(convert_to(NEW.source_key,'UTF8'));
 END IF;
 RETURN NEW;
END; $_$;

CREATE FUNCTION semantic.guard_subject_page_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT FROM semantic.subject_page_initial_changes(NEW.route,NEW.subject_id) c
             WHERE c.position=NEW.position OR c.change_id=NEW.change_id) THEN
    RAISE EXCEPTION 'Conflicting initial Subject Page change' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.guard_subject_page_initial() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE valid boolean;
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.initial_changes IS NOT NULL THEN
    IF TG_OP='DELETE' OR (NEW.route,NEW.subject_id,NEW.initial_changes,NEW.initial_effective_at)
      IS DISTINCT FROM (OLD.route,OLD.subject_id,OLD.initial_changes,OLD.initial_effective_at) THEN
      RAISE EXCEPTION 'Immutable initial Subject Page changes' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.initial_changes IS NULL THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' OR OLD.xmin<>pg_current_xact_id()::xid
    OR OLD.change_position<>0 OR OLD.completed_position<>0 OR OLD.generation<>1
    OR OLD.readiness<>'ready' OR OLD.evidence<>'missing' OR OLD.witnesses<>'[]'::jsonb
    OR (OLD.route,OLD.subject_id)<>(NEW.route,NEW.subject_id)
    OR NEW.generation<>1 OR NEW.readiness<>'ready' OR NEW.evidence<>'known'
    OR NEW.initial_effective_at IS DISTINCT FROM NEW.public_effective_at
    OR jsonb_typeof(NEW.initial_changes)<>'array' OR octet_length(NEW.initial_changes::text)>4096
    OR jsonb_array_length(NEW.initial_changes) NOT BETWEEN 1 AND 8
    OR NEW.change_position<>jsonb_array_length(NEW.initial_changes)
    OR NEW.completed_position<>NEW.change_position THEN
    RAISE EXCEPTION 'Invalid initial Subject Page point' USING ERRCODE='23514';
  END IF;
  SELECT count(DISTINCT (item->>'kind',item->>'key'))=count(*)
    AND count(DISTINCT (item->>'change_id'))=count(*)
    AND NEW.witnesses=coalesce(jsonb_agg(jsonb_build_object('kind',item->>'kind','key',item->>'key')
      ORDER BY ordinal) FILTER (WHERE item->>'kind'<>'label'),'[]'::jsonb)
    AND bool_and((
      item->>'kind' IN ('label','fact','cover','relation')
      AND item->>'key' ~ '^[A-Za-z0-9._:-]{1,96}$' AND item->>'digest' ~ '^[0-9a-f]{64}$'
      AND item=jsonb_build_object('kind',item->>'kind','key',item->>'key','shown',true,
        'digest',item->>'digest','position',ordinal,
        'change_id',nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid::text
          ||':'||(item->>'kind')||':'||(item->>'key'))
    ) IS TRUE)
  INTO valid FROM jsonb_array_elements(NEW.initial_changes) WITH ORDINALITY AS items(item,ordinal);
  IF valid IS NOT TRUE THEN RAISE EXCEPTION 'Invalid initial Subject Page changes' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$_$;

CREATE FUNCTION semantic.guard_subject_privacy_intake_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE f semantic.subject_privacy_fanout_v1; base bigint;
BEGIN
  SELECT * INTO STRICT f FROM semantic.subject_privacy_fanout_v1
    WHERE (partition_no,input_key,enqueue_revision)=(NEW.partition_no,NEW.input_key,NEW.enqueue_revision);
  base:=semantic.subject_privacy_member_base_v1(f,NEW.birth);
  IF f.captured_by=pg_current_xact_id() OR base IS NULL OR base IS DISTINCT FROM NEW.privacy_base
    OR base>=f.through_position OR core.subject_membership_revision_v1() IS NULL OR NOT EXISTS (
      SELECT FROM core.subject_retention_heads_v1(f.partition_no) h
      WHERE (h.epoch,h.generation)=(f.owner_epoch,f.home_generation))
  THEN
    RAISE EXCEPTION 'Invalid Subject privacy intake' USING ERRCODE='23514';
  END IF;
  NEW.received_by:=pg_current_xact_id();
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.guard_subject_privacy_pending_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE installed boolean; revision bigint; native record;
BEGIN
  SELECT restore_generation IS NOT NULL INTO STRICT installed
    FROM core.subject_retention_domain WHERE singleton FOR SHARE;
  IF NOT installed THEN RETURN NEW; END IF;

  IF (NEW.partition_no,NEW.input_key,NEW.owner_epoch,NEW.through_position,NEW.enqueue_revision)
    IS DISTINCT FROM (OLD.partition_no,OLD.input_key,OLD.owner_epoch,OLD.through_position,OLD.enqueue_revision)
  THEN RAISE EXCEPTION 'Subject privacy capture changed its native queue' USING ERRCODE='23514'; END IF;

  revision:=core.subject_membership_revision_v1();
  SELECT * INTO native FROM core.subject_retention_heads_v1(OLD.partition_no);
  IF OLD.captured_revision IS NULL AND NEW.captured_revision IS NOT NULL AND OLD.live AND NEW.live THEN
    IF revision IS NULL OR native.epoch IS DISTINCT FROM OLD.owner_epoch THEN RETURN NULL; END IF;
    IF (NEW.captured_epoch,NEW.first_position,NEW.captured_through,NEW.captured_revision)
      IS DISTINCT FROM (OLD.owner_epoch,OLD.first_position,OLD.through_position,OLD.enqueue_revision)
      OR native.privacy_base<OLD.through_position THEN
      RAISE EXCEPTION 'Invalid Subject privacy capture' USING ERRCODE='23514';
    END IF;
    INSERT INTO semantic.subject_privacy_fanout_v1
      (partition_no,input_key,enqueue_revision,owner_epoch,home_generation,first_position,through_position,membership_revision)
      VALUES (OLD.partition_no,OLD.input_key,OLD.enqueue_revision,OLD.owner_epoch,native.generation,
        OLD.first_position,OLD.through_position,revision);
    NEW.captured_shared_v1:=true;
    RETURN NEW;
  END IF;

  IF revision IS NULL OR NOT OLD.live OR OLD.captured_revision IS NULL OR NEW.captured_revision IS NOT NULL
    OR (OLD.owner_epoch,OLD.captured_epoch) IS DISTINCT FROM (native.epoch,native.epoch)
    OR native.privacy_base<OLD.captured_through
    OR NEW.live IS DISTINCT FROM (OLD.enqueue_revision<>OLD.captured_revision)
    OR NEW.first_position IS DISTINCT FROM (CASE WHEN NEW.live THEN OLD.next_first_position ELSE OLD.first_position END)
    OR (OLD.captured_shared_v1 AND NOT EXISTS (
      SELECT FROM semantic.subject_privacy_fanout_v1 f
      WHERE (f.partition_no,f.input_key,f.enqueue_revision)=(OLD.partition_no,OLD.input_key,OLD.captured_revision)
        AND (f.owner_epoch,f.home_generation,f.first_position,f.through_position)=
            (native.epoch,native.generation,OLD.first_position,OLD.captured_through)
        AND f.complete))
  THEN
    RAISE EXCEPTION 'Subject privacy interval has no current disposition' USING ERRCODE='23514';
  END IF;
  -- An interval already captured at activation predates the first birth.
  NEW.captured_shared_v1:=false;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.guard_subject_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Native creation starts at one. Unversioned inputs retain the historical
  -- lookup even if their placeholder current_release happens to match.
  IF TG_TABLE_NAME='revision' THEN
    -- Ordinary writers advance the holder in their own mutation. An
    -- independent history append invalidates the shortcut once. Never
    -- manufacture a release or change the authoritative history.
    UPDATE semantic.subject SET current_revision=NULL
      WHERE route=NEW.route AND subject_id=NEW.subject_id AND current_revision<NEW.revision;
  ELSIF NEW.current_revision IS NOT NULL THEN
    IF TG_OP='INSERT' THEN
      IF NEW.current_revision<>1 THEN
        RAISE EXCEPTION 'Invalid initial Subject revision' USING ERRCODE='23514';
      END IF;
    ELSIF OLD.current_revision IS NULL OR NEW.current_revision<OLD.current_revision
       OR NEW.current_revision::bigint>OLD.current_revision::bigint+1 THEN
      RAISE EXCEPTION 'Invalid Subject revision advance' USING ERRCODE='23514';
    END IF;
    -- Creation and identity changes can write the holder before its history.
    IF NOT EXISTS (SELECT FROM semantic.revision r
                   WHERE (r.route,r.subject_id,r.revision)=(NEW.route,NEW.subject_id,NEW.current_revision)
                     AND r.release=NEW.current_release) THEN
      RAISE EXCEPTION 'Missing Subject revision or mismatched release' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.guard_subject_security() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.security_revision < OLD.security_revision
     OR (NEW.visibility IS DISTINCT FROM OLD.visibility AND NEW.security_revision <= OLD.security_revision) THEN
    RAISE EXCEPTION 'Visibility changes require an increasing security revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.guard_subject_source_cursor_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE saved jsonb; page_end integer;
BEGIN
  IF TG_OP='INSERT' THEN
    IF (NEW.next_home,NEW.next_ordinal) IS DISTINCT FROM (0,0) OR NOT EXISTS (
      SELECT FROM core.subject_subscription_v1 m
      JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap,b.read_definition)=
        (0,m.bootstrap,m.definition) AND b.snapshot_kind='prepared' AND b.state='capturing'
      JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.source_id,d.configuration,
        d.release_digest)=(b.partition_no,b.read_definition,m.source_id,m.configuration,m.meaning)
      JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration,s.owner_epoch)=
        (d.partition_no,d.source_id,d.configuration,b.owner_epoch)
      JOIN core.partition p ON p.partition_no=s.partition_no AND p.epoch=b.owner_epoch AND p.write_state='active'
      WHERE (m.birth,b.partition_no,b.bootstrap)=(NEW.birth,NEW.partition_no,NEW.bootstrap)
        AND b.consumer::jsonb=semantic.subject_source_consumer_v1(m.consumer))
      THEN RAISE EXCEPTION 'Missing original held Subject Source bootstrap' USING ERRCODE='23514'; END IF;
    RETURN NEW;
  END IF;

  IF (NEW.birth,NEW.partition_no,NEW.bootstrap) IS DISTINCT FROM (OLD.birth,OLD.partition_no,OLD.bootstrap)
    THEN RAISE EXCEPTION 'Held Subject Source identity is immutable' USING ERRCODE='23514'; END IF;
  SELECT step.evidence,page.end_home INTO saved,page_end
    FROM semantic.subject_source_step_v1 step JOIN semantic.subject_access_page_v1 page USING(birth,first_home)
    WHERE (step.birth,step.first_home,step.ordinal)=(OLD.birth,OLD.next_home,OLD.next_ordinal);
  IF FOUND AND saved->'ordinal'=to_jsonb(OLD.next_ordinal) THEN
    IF saved->'complete'='true'::jsonb AND saved->'next'='null'::jsonb AND
      (NEW.next_home,NEW.next_ordinal)=(page_end,0) THEN RETURN NEW; END IF;
    IF saved->'complete'='false'::jsonb AND jsonb_typeof(saved->'next')='object' AND
      (NEW.next_home,NEW.next_ordinal::bigint)=(OLD.next_home,OLD.next_ordinal::bigint+1) THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Missing exact held Subject Source successor' USING ERRCODE='23514';
END $$;

CREATE TABLE semantic.identity_epoch_group (
    partition_no integer DEFAULT 0 NOT NULL,
    terminal uuid NOT NULL,
    observed_count bigint NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_epoch integer,
    version bigint DEFAULT 1 NOT NULL,
    ready boolean DEFAULT false NOT NULL,
    published_epoch bigint DEFAULT 1 NOT NULL,
    pending_job uuid,
    pending_epoch bigint,
    closure_incarnation uuid DEFAULT gen_random_uuid() NOT NULL,
    closure_state text DEFAULT 'open'::text NOT NULL,
    closure_claim uuid,
    closure_after uuid,
    closure_close_transaction uuid,
    closure_seal_transaction uuid,
    closure_cleanup_complete boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_epoch_group_closure_state_check CHECK ((closure_state = ANY (ARRAY['open'::text, 'closing'::text, 'drained'::text]))),
    CONSTRAINT identity_epoch_group_observed_count_check CHECK ((observed_count >= 0)),
    CONSTRAINT identity_epoch_group_pkey PRIMARY KEY (partition_no, terminal)
);

CREATE FUNCTION semantic.identity_basis_birth(g semantic.identity_epoch_group) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT g.version=1 AND g.published_epoch=1 AND g.ready AND g.observed_count=1
    AND g.pending_job IS NULL AND g.pending_epoch IS NULL
    AND g.closure_state='open' AND g.closure_claim IS NULL AND g.closure_after IS NULL
    AND g.closure_close_transaction IS NULL AND g.closure_seal_transaction IS NULL AND NOT g.closure_cleanup_complete
    AND EXISTS (
      -- One Subject supplies the physical birth xid and the recorded command.
      -- Each scalar proof has a complete primary key. No missing row can pass.
      SELECT 1 FROM semantic.subject s
      WHERE s.route=get_byte(uuid_send(g.terminal),10)*256+get_byte(uuid_send(g.terminal),11)
        AND s.subject_id=g.terminal AND s.route/16=g.partition_no
        AND s.xmin=pg_current_xact_id()::xid
        AND (SELECT p.write_state='active' AND p.epoch=g.owner_epoch
             FROM core.partition p WHERE p.partition_no=g.partition_no)
        AND (SELECT r.xmin=s.xmin AND r.kind='create' AND r.recorded_transaction_id=s.recorded_transaction_id
             FROM semantic.revision r WHERE (r.route,r.subject_id,r.revision)=(s.route,s.subject_id,1))
        AND (SELECT m.xmin=s.xmin AND m.recorded_transaction_id=s.recorded_transaction_id
               AND m.owner_epoch=g.owner_epoch AND m.epoch=g.published_epoch AND m.origin='creation'
               AND m.terminal=g.terminal AND m.control_group=g.terminal AND m.control_partition=g.partition_no
               AND m.closure_state='legacy'
             FROM semantic.identity_epoch_mapping m WHERE (m.route,m.original)=(s.route,s.subject_id))
        AND (SELECT h.xmin=s.xmin AND h.recorded_transaction_id=s.recorded_transaction_id
               AND h.terminal=g.terminal AND h.epoch=g.published_epoch
               AND h.pending_job IS NULL AND h.pending_epoch IS NULL
             FROM semantic.identity_epoch_home_gate h
             WHERE (h.route,h.destination,h.original)=(s.route,s.subject_id,s.subject_id))
        AND (SELECT o.xmin=s.xmin AND o.present AND o.terminal=g.terminal
               AND o.source_partition=g.partition_no AND o.source_generation=0 AND o.closure_state='legacy'
             FROM semantic.identity_epoch_original o
             WHERE (o.partition_no,o.generation,o.original)=(g.partition_no,g.generation,s.subject_id))
        -- The first competing row invalidates the singleton in this same snapshot.
        AND (SELECT 1 FROM semantic.identity_epoch_original peer
             WHERE peer.partition_no=g.partition_no AND peer.generation=g.generation
               AND peer.original<>g.terminal LIMIT 1) IS NULL
        AND (SELECT 1 FROM semantic.revision later
             WHERE later.route=s.route AND later.subject_id=s.subject_id AND later.revision>1 LIMIT 1) IS NULL
        AND (SELECT 1 FROM semantic.redirect d WHERE (d.route,d.subject_id)=(s.route,s.subject_id) LIMIT 1) IS NULL
    );
$$;

CREATE FUNCTION semantic.identity_epoch_bootstrap_remaining() RETURNS integer
    LANGUAGE sql STABLE
    AS $$
  SELECT CASE
    WHEN (i.mode IS NOT NULL AND NOT i.valid)
      OR (i.mode IS NULL AND EXISTS (
        SELECT 1 FROM semantic.identity_epoch_installation_cut WHERE partition_no=0))
    THEN (SELECT count(*)::integer FROM semantic.identity_epoch_bootstrap_topology_home
          WHERE partition_no=0 AND NOT closed)
    WHEN i.mode='absence' AND i.valid THEN 0
    ELSE t.remaining END
  FROM semantic.identity_epoch_bootstrap_topology t
  LEFT JOIN semantic.read_identity_epoch_installation() i ON true
  WHERE t.partition_no=0;
$$;

CREATE FUNCTION semantic.identity_epoch_group_points(partitions integer[], terminals uuid[], originals uuid[]) RETURNS TABLE(partition_no integer, terminal uuid, published_epoch bigint, owner_epoch integer, generation uuid, closure_state text, closure_incarnation uuid, requested_original uuid, directory_state text, directory_enrollment uuid, directory_incarnation uuid, directory_install uuid, directory_export uuid, directory_revision bigint, directory_owner integer, registration_transaction uuid, redirected boolean, pending_job uuid, pending_epoch bigint)
    LANGUAGE sql STABLE
    SET enable_seqscan TO 'off'
    AS $$
  SELECT g.partition_no,g.terminal,g.published_epoch,g.owner_epoch,g.generation,
    g.closure_state,g.closure_incarnation,requested.original,
    o.closure_state,o.closure_enrollment,o.closure_incarnation,o.closure_install_transaction,
    o.closure_export_transaction,o.closure_source_revision,o.closure_source_epoch,
    n.transaction_id,r.target IS NOT NULL,g.pending_job,g.pending_epoch
  FROM unnest(partitions,terminals,originals) requested(partition_no,terminal,original)
  JOIN LATERAL (
    SELECT g.* FROM semantic.identity_epoch_group g
    WHERE (g.partition_no,g.terminal)=(requested.partition_no,requested.terminal) LIMIT 1
  ) g ON true
  LEFT JOIN LATERAL (
    SELECT o.* FROM semantic.identity_epoch_original o
    WHERE (o.partition_no,o.generation,o.original)=(g.partition_no,g.generation,requested.original) LIMIT 1
  ) o ON true
  LEFT JOIN LATERAL (
    SELECT n.transaction_id FROM semantic.identity_epoch_native_commit n
    WHERE (n.partition_no,n.transaction_id)=(o.partition_no,o.closure_registration_transaction)
      AND n.xmin::text=o.closure_registration_xid LIMIT 1
  ) n ON true
  LEFT JOIN LATERAL (
    SELECT r.target FROM semantic.redirect r
    WHERE r.subject_id=g.terminal
      AND r.route=get_byte(uuid_send(g.terminal),10)*256+get_byte(uuid_send(g.terminal),11)
    ORDER BY r.sequence DESC LIMIT 1
  ) r ON true
$$;

CREATE FUNCTION semantic.identity_epoch_installation_guards() RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT count(*)=5 FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgenabled='O' AND (
    (t.tgrelid='semantic.subject'::regclass AND t.tgname='identity_epoch_birth_custody'
      AND t.tgfoid='semantic.guard_identity_epoch_birth()'::regprocedure AND t.tgdeferrable AND t.tginitdeferred)
    OR (t.tgfoid='semantic.capture_identity_epoch_source()'::regprocedure AND (
      (t.tgrelid='semantic.subject'::regclass AND t.tgname='identity_epoch_capture_subject') OR
      (t.tgrelid='semantic.account_agent_subject'::regclass AND t.tgname='identity_epoch_capture_backlink') OR
      (t.tgrelid='semantic.redirect'::regclass AND t.tgname='identity_epoch_capture_redirect') OR
      (t.tgrelid='semantic.merge_member'::regclass AND t.tgname='identity_epoch_capture_member')))
  );
$$;

CREATE FUNCTION semantic.identity_epoch_mapping_owns(r integer, id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT EXISTS(SELECT 1 FROM semantic.identity_epoch_mapping_fence f
 JOIN semantic.identity_epoch_mapping_effect e ON e.partition_no=r/16
   AND e.job_id=f.job_id AND e.job_epoch=f.job_epoch AND e.transaction_id=f.transaction_id
 WHERE f.route=r AND f.destination=id AND e.xmin=pg_current_xact_id()::xid);
$$;

CREATE SEQUENCE semantic.erasure_record_key
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE semantic.identity_epoch_mapping (
    route integer NOT NULL,
    original uuid NOT NULL,
    terminal uuid NOT NULL,
    epoch bigint NOT NULL,
    origin text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    control_partition integer,
    control_group uuid,
    source_revision bigint DEFAULT 0 NOT NULL,
    owner_epoch integer DEFAULT 1 NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    closure_state text DEFAULT 'legacy'::text NOT NULL,
    closure_enrollment uuid,
    closure_generation uuid,
    closure_incarnation uuid,
    closure_immediate uuid,
    closure_export_transaction uuid,
    closure_hold_transaction uuid,
    closure_hold_xid text,
    closure_registration_transaction uuid,
    closure_install_transaction uuid,
    closure_install_xid text,
    closure_ack_transaction uuid,
    closure_ack_xid text,
    closure_source_reservation uuid,
    closure_claim uuid,
    closure_withdraw_transaction uuid,
    closure_withdraw_xid text,
    closure_successor_ticket uuid,
    closure_successor_original uuid,
    closure_ticket_reservation uuid,
    closure_mutation_xid text,
    closure_cancelled_successor boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_epoch_mapping_check CHECK ((route = ((get_byte(uuid_send(original), 10) * 256) + get_byte(uuid_send(original), 11)))),
    CONSTRAINT identity_epoch_mapping_closure_state_check CHECK ((closure_state = ANY (ARRAY['legacy'::text, 'exporting'::text, 'installed'::text, 'active'::text, 'withdrawn'::text]))),
    CONSTRAINT identity_epoch_mapping_epoch_check CHECK ((epoch >= 0)),
    CONSTRAINT identity_epoch_mapping_origin_check CHECK ((origin = ANY (ARRAY['creation'::text, 'published'::text]))),
    CONSTRAINT identity_epoch_mapping_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT identity_epoch_mapping_pkey PRIMARY KEY (route, original)
);

CREATE FUNCTION semantic.identity_epoch_mapping_sources(originals uuid[], routes integer[]) RETURNS TABLE(subject_id uuid, mapping semantic.identity_epoch_mapping, dirty_revision bigint, captured_revision bigint, current_target uuid)
    LANGUAGE sql STABLE
    SET enable_seqscan TO 'off'
    AS $$
  SELECT s.subject_id,m.mapping,coalesce(d.revision,0),coalesce(d.captured_revision,0),r.target
  FROM unnest(originals,routes) requested(original,route)
  JOIN LATERAL (
    SELECT s.subject_id,s.route FROM semantic.subject s
    WHERE (s.route,s.subject_id)=(requested.route,requested.original) LIMIT 1
  ) s ON true
  LEFT JOIN LATERAL (
    SELECT m AS mapping FROM semantic.identity_epoch_mapping m
    WHERE (m.route,m.original)=(s.route,s.subject_id) LIMIT 1
  ) m ON true
  LEFT JOIN LATERAL (
    SELECT d.revision,d.captured_revision FROM semantic.identity_epoch_dirty d
    WHERE (d.route,d.original)=(s.route,s.subject_id) LIMIT 1
  ) d ON true
  LEFT JOIN LATERAL (
    SELECT r.target FROM semantic.redirect r WHERE (r.route,r.subject_id)=(s.route,s.subject_id)
    ORDER BY r.sequence DESC LIMIT 1
  ) r ON true
$$;

CREATE FUNCTION semantic.identity_epoch_pending_groups(partitions integer[], terminals uuid[]) RETURNS TABLE(partition_no integer, terminal uuid, pending_job uuid, pending_epoch bigint)
    LANGUAGE sql STABLE
    SET enable_seqscan TO 'off'
    AS $$
  SELECT g.partition_no,g.terminal,g.pending_job,g.pending_epoch
  FROM unnest(partitions,terminals) requested(partition_no,terminal)
  JOIN LATERAL (
    SELECT g.partition_no,g.terminal,g.pending_job,g.pending_epoch FROM semantic.identity_epoch_group g
    WHERE (g.partition_no,g.terminal)=(requested.partition_no,requested.terminal) LIMIT 1
  ) g ON true
$$;

CREATE FUNCTION semantic.identity_epoch_source_image_v1(p_home integer, p_original uuid, p_frame uuid) RETURNS bytea
    LANGUAGE sql STABLE STRICT
    AS $$
 WITH frame AS MATERIALIZED (
  SELECT e.*,e.xmin::text AS creator_xid
  FROM semantic.identity_epoch_mapping_effect e
  WHERE e.partition_no=p_home AND e.transaction_id=p_frame
  ORDER BY e.job_id,e.unit LIMIT 2
 ), fences AS MATERIALIZED (
  SELECT f.*,f.xmin::text AS creator_xid
  FROM semantic.identity_epoch_mapping_fence f
  WHERE f.route/16=p_home AND f.transaction_id=p_frame
  ORDER BY f.route,f.destination LIMIT 2
 ), gates AS MATERIALIZED (
  SELECT g.*,g.xmin::text AS creator_xid
  FROM semantic.identity_epoch_home_gate g
  WHERE g.route=(get_byte(uuid_send(p_original),10)*256+get_byte(uuid_send(p_original),11))
   AND g.destination=p_original AND g.recorded_transaction_id=p_frame
  ORDER BY g.original LIMIT 2
 )
 SELECT sha256(convert_to(jsonb_build_array(
  'rezics.semantic.identity-source-image/v1',
  jsonb_build_array(e.partition_no,e.job_id,e.job_epoch,e.unit,e.scope_digest,e.plan_digest,e.transaction_id),
  jsonb_build_array(p.partition_no,p.node,p.epoch,p.write_state,p.moved_to),
  jsonb_build_array(p_original,s.subject_id IS NOT NULL,s.recorded_transaction_id,s.xmin::text),
  jsonb_build_array(d.original IS NOT NULL,coalesce(d.revision,0)::text,coalesce(d.captured_revision,0)::text),
  jsonb_build_array(r.sequence,r.target,r.recorded_transaction_id),
  jsonb_build_array(m.route,m.original,m.terminal,m.epoch,m.origin,m.recorded_transaction_id,
   m.control_partition,m.control_group,m.source_revision,m.owner_epoch),
  jsonb_build_array(m.closure_state,m.closure_enrollment,m.closure_generation,m.closure_incarnation,
   m.closure_immediate,m.closure_export_transaction,m.closure_hold_transaction,m.closure_hold_xid,
   m.closure_registration_transaction,m.closure_install_transaction,m.closure_install_xid,
   m.closure_ack_transaction,m.closure_ack_xid,m.closure_withdraw_transaction,m.closure_withdraw_xid),
  jsonb_build_array(f.route,f.destination,f.job_id,f.job_epoch,f.transaction_id),
  jsonb_build_array(g.route,g.destination,g.original,g.terminal,g.epoch,
   g.pending_job,g.pending_epoch,g.recorded_transaction_id)
 )::text,'UTF8'))
 FROM core.partition p
 JOIN frame e ON e.partition_no=p.partition_no
 JOIN semantic.identity_epoch_native_commit n
  ON n.partition_no=e.partition_no AND n.transaction_id=e.transaction_id
   AND n.purpose='mapping' AND n.epoch=p.epoch AND n.xmin::text=e.creator_xid
 JOIN fences f ON f.job_id=e.job_id AND f.job_epoch=e.job_epoch
  AND f.destination=p_original AND f.creator_xid=e.creator_xid
 JOIN gates g ON g.route=f.route AND g.destination=f.destination
  AND g.pending_job=e.job_id AND g.pending_epoch=e.job_epoch AND g.creator_xid=e.creator_xid
 LEFT JOIN semantic.subject s ON s.route=f.route AND s.subject_id=f.destination
 LEFT JOIN semantic.identity_epoch_mapping m ON m.route=f.route AND m.original=f.destination
 LEFT JOIN semantic.identity_epoch_dirty d ON d.route=f.route AND d.original=f.destination
 LEFT JOIN LATERAL (
  SELECT redirect.sequence,redirect.target,redirect.recorded_transaction_id
  FROM semantic.redirect redirect
  WHERE redirect.route=f.route AND redirect.subject_id=f.destination
  ORDER BY redirect.sequence DESC LIMIT 1
 ) r ON true
 WHERE p.partition_no=p_home AND p_home BETWEEN 0 AND 4095 AND p.write_state='active'
  AND (SELECT count(*) FROM frame)=1 AND (SELECT count(*) FROM fences)=1
  AND (SELECT count(*) FROM gates)=1;
$$;

CREATE FUNCTION semantic.identity_source_consumer_terminal_hook_installed() RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT EXISTS(SELECT 1 FROM pg_trigger WHERE NOT tgisinternal AND tgenabled='O'
  AND tgrelid=to_regclass('semantic.identity_epoch_source_consumer_terminal')
  AND tgname='identity_source_consumer_binding_fence'
  AND tgfoid='semantic.bind_identity_source_consumer_terminal()'::regprocedure);
$$;

CREATE FUNCTION semantic.identity_source_consumer_terminal_matches(p_home integer, p_custody bigint, p_sequence bigint, p_reference jsonb, p_generation jsonb, p_tx uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $_$
DECLARE matched boolean;
BEGIN
 IF NOT semantic.identity_source_consumer_terminal_hook_installed() THEN RETURN false; END IF;
 EXECUTE $q$SELECT EXISTS(
  SELECT 1 FROM semantic.identity_epoch_source_consumer_terminal t
  JOIN semantic.identity_epoch_source_consumer_custody r ON r.partition_no=t.partition_no
   AND r.erasure_key=t.custody_key
  JOIN semantic.erasure_source_commit n ON n.partition_no=t.partition_no
   AND n.transaction_id=t.transaction_id AND n.epoch=t.owner_epoch AND n.xmin=t.xmin
  JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
   AND p.write_state='active' AND p.moved_to IS NULL
   AND (p.position>=n.position OR (n.transaction_id=$6 AND n.position=p.position+1))
  WHERE t.partition_no=$1 AND t.custody_key=$2 AND t.sequence=$3 AND t.state=CASE WHEN $4->>'erasedRole'='subject' THEN 'discharged' ELSE 'transferred' END
   AND r.receipt_key::jsonb=jsonb_build_array($4#>>'{receipt,kind}',$4#>>'{receipt,account}',$4#>>'{receipt,receipt}')
   AND r.source_digest=$4->>'sourceDigest' AND r.source_epoch::text=$4#>>'{source,epoch}'
   AND r.source_position::text=$4#>>'{source,position}' AND r.source_transaction_id::text=$4#>>'{source,transactionId}'
   AND r.job_id::text=$4#>>'{job,jobId}' AND r.job_epoch::text=$4#>>'{job,epoch}'
   AND r.barrier_account_id::text=$4#>>'{barrier,accountId}'
   AND r.barrier_account_route::text=$4#>>'{barrier,accountRoute}'
   AND r.barrier_version::text=$4#>>'{barrier,version}' AND r.barrier_at=($4#>>'{barrier,at}')::timestamptz
   AND r.erased_role=$4->>'erasedRole' AND r.binding_generation=t.replay_generation
   AND t.replay_generation::text=$5->>'replayGeneration'
   AND t.undo_generation::text=$5->>'undoGeneration' AND t.restore_generation::text=$5->>'restoreGeneration'
 )$q$ INTO matched USING p_home,p_custody,p_sequence,p_reference,p_generation,p_tx;
 RETURN matched;
END $_$;

CREATE FUNCTION semantic.immutable_kind_type_evidence_body() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Kind Type dependency bodies are immutable';
END;
$$;

CREATE FUNCTION semantic.initialize_identity_birth(subject_route integer, subject uuid) RETURNS TABLE(status text, source_transaction uuid)
    LANGUAGE plpgsql
    AS $$
DECLARE
  home integer := subject_route / 16;
  home_epoch integer;
  previous record;
  group_generation uuid;
  group_epoch bigint;
BEGIN
  SELECT s.recorded_transaction_id INTO source_transaction
  FROM semantic.subject s JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(s.route,s.subject_id,1)
  WHERE (s.route,s.subject_id)=(subject_route,subject) AND r.kind='create'
    AND s.recorded_transaction_id=r.recorded_transaction_id
    AND s.xmin=pg_current_xact_id()::xid AND r.xmin=pg_current_xact_id()::xid
    AND NOT EXISTS(SELECT 1 FROM semantic.revision later
      WHERE (later.route,later.subject_id)=(subject_route,subject) AND later.revision>1)
    AND NOT EXISTS(SELECT 1 FROM semantic.redirect d WHERE (d.route,d.subject_id)=(subject_route,subject));
  IF NOT FOUND THEN status:='missing'; RETURN NEXT; RETURN; END IF;

  SELECT p.epoch INTO home_epoch FROM core.partition p WHERE p.partition_no=home AND p.write_state='active';
  IF NOT FOUND THEN status:='unavailable'; RETURN NEXT; RETURN; END IF;
  SELECT m.terminal,m.owner_epoch,m.epoch,m.origin,m.recorded_transaction_id,
    g.recorded_transaction_id AS gate_transaction,g.pending_job,g.pending_epoch INTO previous
  FROM semantic.identity_epoch_mapping m LEFT JOIN semantic.identity_epoch_home_gate g
    ON (g.route,g.destination,g.original)=(m.route,m.original,m.original)
  WHERE (m.route,m.original)=(subject_route,subject);
  IF FOUND THEN
    status:=CASE WHEN previous.terminal=subject AND previous.owner_epoch=home_epoch AND previous.epoch>0
      AND previous.origin='creation' AND previous.recorded_transaction_id=source_transaction
      AND previous.gate_transaction=source_transaction AND previous.pending_job IS NULL AND previous.pending_epoch IS NULL
      THEN 'existing' ELSE 'conflict' END;
    RETURN NEXT; RETURN;
  END IF;

  group_generation := gen_random_uuid();
  group_epoch := 1;
  INSERT INTO semantic.identity_epoch_mapping
    (route,original,terminal,epoch,origin,recorded_transaction_id,control_partition,control_group,owner_epoch,source_revision)
    VALUES(subject_route,subject,subject,group_epoch,'creation',source_transaction,home,subject,home_epoch,
      (SELECT d.revision FROM semantic.identity_epoch_dirty d WHERE (d.route,d.original)=(subject_route,subject)));
  INSERT INTO semantic.identity_epoch_home_gate(route,destination,original,terminal,epoch,recorded_transaction_id)
    VALUES(subject_route,subject,subject,subject,group_epoch,source_transaction);
  INSERT INTO semantic.identity_epoch_original(partition_no,generation,original,terminal,source_partition,source_generation,present)
    VALUES(home,group_generation,subject,subject,home,0,true);
  UPDATE semantic.identity_epoch_dirty d SET captured_revision=d.revision WHERE (d.route,d.original)=(subject_route,subject);
  INSERT INTO semantic.identity_epoch_group
    (partition_no,terminal,observed_count,generation,ready,owner_epoch,published_epoch)
    VALUES(home,subject,1,group_generation,true,home_epoch,group_epoch);
  IF NOT FOUND THEN status:='unavailable'; RETURN NEXT; RETURN; END IF;
  status:='created'; RETURN NEXT;
END $$;

CREATE FUNCTION semantic.install_initial_holder(home_no integer, home_epoch integer, through_at bigint, attempt_id uuid, payload jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  at_position bigint := (payload->>'position')::bigint;
  events jsonb := payload->'events';
  birth uuid := (events#>>'{0,id}')::uuid;
  holder uuid := (events#>>'{0,data,id}')::uuid;
  holder_route integer := get_byte(uuid_send(holder),10)*256+get_byte(uuid_send(holder),11);
  changes jsonb := events#>'{1,data}';
  edge jsonb := changes#>'{changes,0}';
  target_key uuid := (edge->>'target')::uuid;
  slot uuid := (edge->>'slot_id')::uuid;
  statement_key uuid := (edge->>'statement')::uuid;
  prop text := edge->>'property';
  delta jsonb := events#>'{2,data,deltas,0}';
  native_birth uuid := (delta->>'changeId')::uuid;
  nil uuid := '00000000-0000-0000-0000-000000000000';
  installed bigint;
BEGIN
  IF ((payload->>'epoch')::integer=home_epoch AND at_position<=through_at AND holder_route/16=home_no
      AND jsonb_array_length(events)=3 AND events#>>'{0,type}'='com.rezics.subject.created.v1'
      AND events#>>'{1,type}'='com.rezics.semantic.links.changed.v1'
      AND events#>>'{2,type}'='com.rezics.semantic.subject_page.dependencies_changed.v1'
      AND changes->>'subject'=holder::text AND changes->>'revision'='1' AND changes->>'security_revision'='0'
      AND jsonb_array_length(changes->'changes')=1 AND NOT changes ? 'context_repair'
      AND edge @> '{"present":true,"project_outbound":true,"relation":true,"value":"value","external":null,"outbound_order":"name"}'
      AND NOT edge ? 'context_id' AND NOT coalesce((edge->>'suppressed')::boolean,false)
      AND coalesce(edge->>'source_key_revision','1')='1' AND edge->>'filter_value'=nil::text
      AND (get_byte(uuid_send(target_key),10)*256+get_byte(uuid_send(target_key),11))/16<>home_no
      AND get_byte(uuid_send(slot),10)*256+get_byte(uuid_send(slot),11)=holder_route
      AND get_byte(uuid_send(statement_key),10)*256+get_byte(uuid_send(statement_key),11)=holder_route
      AND edge->>'source_type'<>'schema:Quotation' AND edge->>'order_key' IS NOT NULL
      AND jsonb_array_length(events#>'{2,data,deltas}')=1
      AND delta @> '{"present":true,"sourceVersion":"1","component":{"kind":"relation"},"owner":{"kind":"subject"},"time":{"evidence":"known"}}'
      AND delta#>>'{subject,id}'=holder::text AND delta#>>'{component,key}'=statement_key::text
      AND delta#>>'{owner,key}'=target_key::text AND delta#>>'{time,effectiveAt}' IS NOT NULL
      AND payload->>'order' IS NOT NULL AND payload->>'type' IS NOT NULL
      AND native_birth<>attempt_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Not an initial named holder' USING ERRCODE='PBR01';
  END IF;

  PERFORM 1 FROM core.consumer_checkpoint c
  WHERE (c.partition_no,c.consumer,c.position)=(home_no,'semantic_links',at_position-1)
    AND (c.epoch=home_epoch OR (c.epoch IS NULL AND at_position=1 AND home_epoch=1))
  FOR SHARE OF c NOWAIT;
  IF NOT FOUND OR 3<>(SELECT count(*) FROM (
      SELECT 1 FROM core.outbox e
      WHERE (e.partition_no,e.epoch,e.position)=(home_no,home_epoch,at_position)
        AND e.event_count=3 AND e.payload_state='present' AND e.subject=holder::text
        AND e.id=(events->e.event_seq->>'id')::uuid AND e.type=events->e.event_seq->>'type'
        AND e.data=events->e.event_seq->'data'
      FOR SHARE OF e NOWAIT
    ) slots) THEN
    RAISE EXCEPTION 'Initial holder no longer at original cut' USING ERRCODE='PBR01';
  END IF;

  -- Only an actual compact assertion without a candidate can have this
  -- empty role vector. The terminal original alone cannot establish it.
  PERFORM 1 FROM semantic.subject s
  WHERE (s.route,s.subject_id,s.recorded_transaction_id)=(holder_route,holder,native_birth)
    AND s.visibility='visible' AND NOT s.projection_pending AND s.security_revision=0 AND s.type=edge->>'source_type'
    AND (SELECT (r.revision,r.kind,r.recorded_transaction_id)=(1,'create',native_birth)
         FROM semantic.revision r WHERE (r.route,r.subject_id)=(holder_route,holder)
         ORDER BY r.revision DESC LIMIT 1)
    AND (SELECT f.operation='assert' AND f.relation AND f.log_seq=1 AND f.release IS NOT NULL
              AND (f.statement_id,f.property,f.recorded_transaction_id)=(statement_key,prop,native_birth)
              AND f.body#>>'{value,content}'=target_key::text
         FROM semantic.fact f WHERE (f.route,f.subject_id,f.slot_id)=(holder_route,holder,slot)
         ORDER BY f.log_seq DESC LIMIT 1)
    AND (SELECT (c.epoch,c.position)=(home_epoch,at_position) FROM semantic.erasure_source_commit c
         WHERE (c.partition_no,c.transaction_id)=(home_no,native_birth))
    AND (SELECT d.complete AND (d.original_epoch,d.original_transaction_id)=(home_epoch,native_birth)
         FROM semantic.erasure_delivery d WHERE (d.partition_no,d.source_position)=(home_no,at_position))
    AND (SELECT m.terminal=holder AND m.origin='creation' AND m.recorded_transaction_id=native_birth
              AND m.owner_epoch=home_epoch FROM semantic.identity_epoch_mapping m
         WHERE (m.route,m.original)=(holder_route,holder))
    AND (SELECT g.ready AND g.pending_job IS NULL AND bridge.job_id IS NULL
         FROM semantic.identity_epoch_group g LEFT JOIN semantic.identity_epoch_prearm_bridge bridge
           ON (bridge.partition_no,bridge.generation)=(g.partition_no,g.generation)
         WHERE (g.partition_no,g.terminal)=(home_no,holder))
    AND NOT EXISTS (SELECT FROM semantic.redirect r WHERE (r.route,r.subject_id)=(holder_route,holder))
    AND NOT EXISTS (SELECT FROM semantic.candidate c
                    WHERE (c.route,c.subject_id,c.candidate_id)=(holder_route,holder,statement_key))
    AND NOT EXISTS (SELECT FROM semantic.outbound_link l
                    WHERE (l.route,l.subject_id,l.context_id,l.property,l.filter_value,l.statement_id)
                        = (holder_route,holder,nil,prop,nil,statement_key))
  FOR UPDATE OF s NOWAIT;
  IF NOT FOUND OR NOT semantic.relation_source_copy_allowed(holder,statement_key) THEN
    RAISE EXCEPTION 'Initial holder requires ordinary receiving' USING ERRCODE='PBR01';
  END IF;

  -- No replacement, revival or change of key can take this path.
  INSERT INTO semantic.outbound_link (
    route,subject_id,property,filter_value,order_key,target_subject_id,statement_id,slot_id,
    relation,source_type,source_order_key,outbound_order,source_revision,source_key_revision,
    target_type,value,present,recorded_transaction_id
  ) VALUES (
    holder_route,holder,prop,nil,payload->>'order',target_key,statement_key,slot,
    true,edge->>'source_type',edge->>'order_key','name',1,1,payload->>'type','value',true,attempt_id
  ) ON CONFLICT DO NOTHING RETURNING erasure_key INTO installed;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Initial holder already installed' USING ERRCODE='PBR01';
  END IF;
  INSERT INTO semantic.outbound_link_count(route,subject_id,property,filter_value,value)
    VALUES (holder_route,holder,prop,nil,1) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Initial holder counter already installed' USING ERRCODE='PBR01';
  END IF;
  INSERT INTO semantic.ordinary_link_delivery (
    partition_no,origin_epoch,origin_position,envelope_id,page_key,receiver_partition,receiver_epoch,
    receiver_transaction_id,holder_original_v1,holder_through,holder_key
  ) VALUES (
    home_no,home_epoch,at_position,birth,'out:'||holder_route||':0',home_no,home_epoch,
    attempt_id,native_birth,through_at,installed
  ) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Initial holder already claimed' USING ERRCODE='PBR01';
  END IF;
END $$;

CREATE FUNCTION semantic.invalidate_identity_home_birth_inventory() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE semantic.identity_basis_shard SET read_lineage=gen_random_uuid();
  RETURN NULL;
END $$;

CREATE FUNCTION semantic.invalidate_identity_prearm_release() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN
  UPDATE semantic.identity_epoch_prearm_directory SET released=released
   WHERE partition_no=OLD.partition_no AND job_id=OLD.job_id AND generation=OLD.generation AND released;
 END IF;
 IF TG_OP='INSERT' OR (TG_OP='UPDATE' AND
  (NEW.partition_no,NEW.job_id,NEW.generation) IS DISTINCT FROM (OLD.partition_no,OLD.job_id,OLD.generation)) THEN
  UPDATE semantic.identity_epoch_prearm_directory SET released=released
   WHERE partition_no=NEW.partition_no AND job_id=NEW.job_id AND generation=NEW.generation AND released;
 END IF;
 RETURN NULL;
END; $$;

CREATE FUNCTION semantic.invalidate_subject_cut_range_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE lo integer; hi integer;
BEGIN
  IF TG_OP='TRUNCATE' THEN
    UPDATE semantic.subject_access_range_revision_v1 SET revision=gen_random_uuid();
  ELSE
    IF TG_OP<>'INSERT' THEN lo:=(to_jsonb(OLD)->>TG_ARGV[0])::integer/32*32; END IF;
    IF TG_OP<>'DELETE' THEN hi:=(to_jsonb(NEW)->>TG_ARGV[0])::integer/32*32; END IF;
    UPDATE semantic.subject_access_range_revision_v1 SET revision=gen_random_uuid() WHERE first_home IN (lo,hi);
  END IF;
  IF TG_TABLE_NAME <> 'subject_cleanup_v1' THEN
    PERFORM search.advance_public_filter_repair_authority('@ack-retention',coalesce(lo,hi,0)/32);
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION semantic.keep_identity_epoch_accepted_binding() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE unchanged boolean; native_terminal boolean;
BEGIN
 unchanged := (to_jsonb(NEW)-ARRAY['consumer_undo_generation','consumer_undo_transaction_id',
  'consumer_terminal_custody','consumer_terminal_sequence']) =
  (to_jsonb(OLD)-ARRAY['consumer_undo_generation','consumer_undo_transaction_id',
  'consumer_terminal_custody','consumer_terminal_sequence']);
 IF OLD.state='accepted' AND NEW IS DISTINCT FROM OLD THEN
  IF NOT unchanged THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
  IF (NEW.consumer_undo_generation,NEW.consumer_undo_transaction_id) IS DISTINCT FROM
     (OLD.consumer_undo_generation,OLD.consumer_undo_transaction_id) THEN
   IF OLD.consumer_terminal_custody IS NOT NULL OR OLD.consumer_undo_generation IS NULL
    OR NEW.consumer_undo_generation IS DISTINCT FROM OLD.consumer_undo_generation+1
    OR NEW.consumer_undo_transaction_id IS NOT DISTINCT FROM OLD.consumer_undo_transaction_id
    OR (NEW.consumer_terminal_custody,NEW.consumer_terminal_sequence) IS DISTINCT FROM
       (OLD.consumer_terminal_custody,OLD.consumer_terminal_sequence)
    OR NOT EXISTS(
      SELECT 1 FROM semantic.identity_epoch_receipt_claim c
      JOIN semantic.identity_epoch_native_commit n ON n.partition_no=c.partition_no
       AND n.transaction_id=c.transaction_id AND n.purpose='admission' AND n.xmin=c.xmin
      JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
       AND p.write_state='active' AND p.moved_to IS NULL AND n.position=p.position+1
      WHERE c.partition_no=OLD.partition_no AND c.transaction_id=NEW.consumer_undo_transaction_id AND NOT c.imported
       AND c.xmin=pg_current_xact_id()::xid AND c.receipt->>'kind'='account-agent.unverify'
       AND c.receipt->>'account'=OLD.account_id::text AND c.intent->>'kind'='unmerge'
       AND c.intent->'undoJob'->>'jobId'=OLD.accepted_job::text
       AND c.intent->'undoJob'->>'epoch'=OLD.accepted_epoch::text
       AND OLD.receipt_key::jsonb=jsonb_build_array('account-agent.verify',OLD.account_id::text,
         c.intent->>'verificationReceipt')
    ) THEN RAISE EXCEPTION 'identity_consumer_undo_not_native'; END IF;
  ELSE
   IF OLD.consumer_terminal_custody IS NOT NULL OR NEW.consumer_terminal_custody IS NULL
    OR to_regclass('semantic.identity_epoch_source_consumer_terminal') IS NULL THEN
    RAISE EXCEPTION 'identity_consumer_terminal_not_native';
   END IF;
   EXECUTE $q$SELECT EXISTS(
    SELECT 1 FROM semantic.identity_epoch_source_consumer_terminal t
    JOIN semantic.identity_epoch_source_consumer_custody r ON r.partition_no=t.partition_no
     AND r.erasure_key=t.custody_key
    JOIN semantic.erasure_source_commit n ON n.partition_no=t.partition_no
     AND n.transaction_id=t.transaction_id AND n.epoch=t.owner_epoch AND n.xmin=t.xmin
    JOIN semantic.identity_epoch_receipt_claim_commit k ON k.partition_no=r.partition_no
     AND k.receipt_key=r.receipt_key AND k.generation=r.binding_generation
     AND k.transaction_id=r.binding_transaction_id
    JOIN semantic.identity_epoch_native_commit original ON original.partition_no=k.partition_no
     AND original.transaction_id=k.transaction_id AND original.purpose='admission' AND original.xmin=k.xmin
    JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
     AND p.write_state='active' AND p.moved_to IS NULL AND n.position=p.position+1
    WHERE t.partition_no=$1 AND t.custody_key=$2 AND t.sequence=$3
     AND t.state IN ('transferred','discharged') AND t.xmin=pg_current_xact_id()::xid
     AND r.receipt_key=$4 AND r.binding_generation=$5 AND r.source_digest=$6
     AND r.job_id=$7 AND r.job_epoch=$8 AND t.replay_generation=$5
     AND t.undo_generation=$9 AND t.restore_generation=original.epoch
   )$q$ INTO native_terminal USING OLD.partition_no,NEW.consumer_terminal_custody,
    NEW.consumer_terminal_sequence,OLD.receipt_key,OLD.generation,OLD.intent_digest,
    OLD.accepted_job,OLD.accepted_epoch,OLD.consumer_undo_generation;
   IF NOT native_terminal THEN RAISE EXCEPTION 'identity_consumer_terminal_not_native'; END IF;
  END IF;
 END IF;
 IF (OLD.partition_no,OLD.receipt_key,OLD.account_id,OLD.intent_digest) IS DISTINCT FROM
    (NEW.partition_no,NEW.receipt_key,NEW.account_id,NEW.intent_digest) THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
 RETURN NEW;
END $_$;

CREATE FUNCTION semantic.lock_identity_source_history_handoff(p_reference jsonb, p_expected jsonb DEFAULT NULL::jsonb) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE authority jsonb;
BEGIN
 -- The receiving owner is home zero. There is no cross-home atomic bridge here.
 IF p_reference IS NULL OR octet_length(p_reference::text)>2048
  OR octet_length(p_expected::text)>4096
  OR p_reference#>>'{source,partition}' IS DISTINCT FROM '0'
  OR (p_reference#>>'{barrier,accountRoute}')::integer/16 IS DISTINCT FROM 0 THEN RETURN NULL; END IF;

 SELECT jsonb_build_object(
   'kind','identity-source-history-guard/v1',
   'custody',r.erasure_key::text,'sequence',t.sequence::text,
   -- Reconstruct the closed address from ORIGINAL native fields. Extra caller
   -- JSON must never become persisted payload in a later History consumer.
   'reference',jsonb_build_object(
     'receipt',c.receipt,'sourceDigest',r.source_digest,'erasedRole',r.erased_role,
     'source',jsonb_build_object('partition',r.partition_no,'epoch',r.source_epoch,
       'position',r.source_position::text,'transactionId',r.source_transaction_id),
     'job',jsonb_build_object('jobId',r.job_id,'epoch',r.job_epoch::text),
     'barrier',jsonb_build_object('accountId',r.barrier_account_id,
       'accountRoute',r.barrier_account_route,'version',r.barrier_version,'at',r.barrier_at::text)),
   'generation',jsonb_build_object('replayGeneration',t.replay_generation::text,
     'undoGeneration',t.undo_generation::text,'restoreGeneration',t.restore_generation::text),
   'disposition',t.state,
   'terminal',jsonb_build_object('partition',t.partition_no,'epoch',t.owner_epoch,
     'position',terminal_commit.position::text,'transactionId',t.transaction_id),
   'receiving',CASE WHEN t.state='transferred' THEN jsonb_build_object(
     'partition',t.receiving_partition,'epoch',t.receiving_epoch,
     'position',t.receiving_position::text,'transactionId',t.receiving_transaction_id) ELSE NULL END
 ) INTO authority
 FROM semantic.identity_epoch_receipt_binding b
 JOIN semantic.identity_epoch_source_consumer_custody r ON r.partition_no=b.partition_no
  AND r.erasure_key=b.consumer_terminal_custody AND r.receipt_key=b.receipt_key
  AND r.binding_generation=b.generation AND r.source_digest=b.intent_digest
  AND r.job_id=b.accepted_job AND r.job_epoch=b.accepted_epoch
 JOIN semantic.identity_epoch_source_consumer_terminal t ON t.partition_no=r.partition_no
  AND t.custody_key=r.erasure_key AND t.sequence=b.consumer_terminal_sequence
  AND t.replay_generation=b.generation AND t.undo_generation=b.consumer_undo_generation
 JOIN semantic.identity_epoch_receipt_claim c ON c.partition_no=b.partition_no
  AND c.receipt_key=b.receipt_key AND c.generation=b.generation
  AND c.intent_digest=b.intent_digest AND c.scope_digest=r.scope_digest
  AND c.job_id=r.job_id AND c.job_epoch=r.job_epoch AND NOT c.imported
 JOIN semantic.identity_epoch_receipt_claim_commit k ON k.partition_no=c.partition_no
  AND k.receipt_key=c.receipt_key AND k.generation=c.generation
  AND k.transaction_id=r.binding_transaction_id AND k.transaction_id=c.transaction_id AND k.xmin=c.xmin
 JOIN semantic.identity_epoch_native_commit admission ON admission.partition_no=k.partition_no
  AND admission.transaction_id=k.transaction_id AND admission.purpose='admission' AND admission.xmin=k.xmin
 JOIN semantic.identity_epoch_native_commit undo ON undo.partition_no=b.partition_no
  AND undo.transaction_id=b.consumer_undo_transaction_id AND undo.purpose='admission'
 JOIN semantic.erasure_source_commit retained ON retained.partition_no=r.partition_no
  AND retained.transaction_id=r.transaction_id AND retained.epoch=r.owner_epoch AND retained.xmin=r.xmin
 JOIN semantic.erasure_source_commit terminal_commit ON terminal_commit.partition_no=t.partition_no
  AND terminal_commit.transaction_id=t.transaction_id AND terminal_commit.epoch=t.owner_epoch
  AND terminal_commit.xmin=t.xmin
 JOIN core.partition p ON p.partition_no=b.partition_no AND p.write_state='active' AND p.moved_to IS NULL
  AND p.epoch=r.source_epoch AND p.epoch=r.owner_epoch AND p.epoch=t.owner_epoch
  AND p.epoch=admission.epoch AND p.epoch=undo.epoch AND p.epoch=t.restore_generation
  AND p.position>=r.source_position AND p.position>=admission.position AND p.position>=undo.position
  AND p.position>=retained.position AND p.position>=terminal_commit.position
 JOIN semantic.erasure_source_role retained_role ON retained_role.partition_no=r.partition_no
  AND retained_role.transaction_id=r.transaction_id AND retained_role.account_id=r.barrier_account_id
  AND retained_role.role=CASE r.erased_role WHEN 'subject' THEN 'subject' WHEN 'requester' THEN 'actor' ELSE 'editor' END
 JOIN semantic.erasure_source_role terminal_role ON terminal_role.partition_no=t.partition_no
  AND terminal_role.transaction_id=t.transaction_id AND terminal_role.account_id=r.barrier_account_id
  AND terminal_role.role=retained_role.role
 JOIN semantic.erasure_locator retained_locator ON retained_locator.partition_no=r.partition_no
  AND retained_locator.account_id=r.barrier_account_id AND retained_locator.role=retained_role.role
  AND retained_locator.store='identity_epoch_source_consumer_custody' AND retained_locator.record_key=r.erasure_key
  AND retained_locator.source_transaction_id=r.transaction_id
 JOIN semantic.erasure_locator terminal_locator ON terminal_locator.partition_no=t.partition_no
  AND terminal_locator.account_id=r.barrier_account_id AND terminal_locator.role=terminal_role.role
  AND terminal_locator.store='identity_epoch_source_consumer_terminal' AND terminal_locator.record_key=t.erasure_key
  AND terminal_locator.source_transaction_id=t.transaction_id
 JOIN pg_catalog.pg_trigger hook ON hook.tgrelid='semantic.identity_epoch_source_consumer_terminal'::regclass
  AND hook.tgname='identity_source_consumer_binding_fence' AND NOT hook.tgisinternal AND hook.tgenabled='O'
  AND hook.tgfoid='semantic.bind_identity_source_consumer_terminal()'::regprocedure
 WHERE b.partition_no=0 AND b.state='accepted'
  AND b.receipt_key=format('[%s,%s,%s]',to_json(p_reference#>>'{receipt,kind}'),
    to_json(p_reference#>>'{receipt,account}'),to_json(p_reference#>>'{receipt,receipt}'))
  AND c.receipt=p_reference->'receipt' AND b.account_id::text=p_reference#>>'{receipt,account}'
  AND r.source_digest=p_reference->>'sourceDigest'
  AND r.source_epoch::text=p_reference#>>'{source,epoch}'
  AND r.source_position::text=p_reference#>>'{source,position}'
  AND r.source_transaction_id::text=p_reference#>>'{source,transactionId}'
  AND r.job_id::text=p_reference#>>'{job,jobId}' AND r.job_epoch::text=p_reference#>>'{job,epoch}'
  AND r.barrier_account_id::text=p_reference#>>'{barrier,accountId}'
  AND r.barrier_account_route::text=p_reference#>>'{barrier,accountRoute}'
  AND r.barrier_version::text=p_reference#>>'{barrier,version}'
  AND r.barrier_at=(p_reference#>>'{barrier,at}')::timestamptz
  AND r.erased_role=p_reference->>'erasedRole'
  AND ((r.erased_role='subject' AND t.state='discharged' AND r.barrier_account_id=b.account_id)
    OR (r.erased_role IN ('requester','decider') AND t.state='transferred'
      AND t.receiving_partition=0 AND t.receiving_epoch=p.epoch
      AND t.receiving_position>0 AND t.receiving_transaction_id IS NOT NULL))
 FOR UPDATE OF b FOR SHARE OF r,t,c,k,admission,undo,retained,terminal_commit,p,
   retained_role,terminal_role,retained_locator,terminal_locator;

 IF p_expected IS NOT NULL AND authority IS DISTINCT FROM p_expected THEN RETURN NULL; END IF;
 RETURN authority;
END $$;

CREATE FUNCTION semantic.mark_identity_rating_repair_later_vote(home integer, voter uuid, question uuid, target uuid) RETURNS integer
    LANGUAGE plpgsql
    AS $$
DECLARE
  marked integer := 0;
BEGIN
  WITH picked AS (
    SELECT obligation_id
      FROM semantic.identity_rating_repair_obligation
     WHERE partition_no = home
       AND voter_id = voter
       AND later_vote = false
       AND state IN ('preparing', 'held', 'bound')
       AND (
         through_question_id IS NULL
         OR (question, target) > (through_question_id, through_target_id)
       )
     ORDER BY obligation_id
     LIMIT 64
  )
  UPDATE semantic.identity_rating_repair_obligation o
     SET later_vote = true
    FROM picked
   WHERE o.partition_no = home
     AND o.obligation_id = picked.obligation_id;
  GET DIAGNOSTICS marked = ROW_COUNT;
  IF marked = 64 THEN
    INSERT INTO semantic.identity_rating_repair_drain_head(partition_no, overflow)
    VALUES (home, true)
    ON CONFLICT (partition_no) DO UPDATE SET overflow = true;
  END IF;
  RETURN marked;
END;
$$;

CREATE TABLE semantic.erasure_original (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    account_id uuid NOT NULL,
    "position" bigint NOT NULL,
    subject_id uuid NOT NULL,
    terminal uuid NOT NULL,
    identity_epoch bigint NOT NULL,
    images semantic.original_role_image[] NOT NULL,
    continuation semantic.original_role_image[],
    CONSTRAINT erasure_original_continuation_check CHECK (((continuation IS NULL) OR ((cardinality(images) = 12) AND (cardinality(continuation) >= 1) AND (cardinality(continuation) <= 12)))),
    CONSTRAINT erasure_original_images_check CHECK ((cardinality(images) BETWEEN 6 AND 12)),
    CONSTRAINT erasure_original_position_check CHECK (("position" > 0)),
    CONSTRAINT erasure_original_pkey PRIMARY KEY (partition_no, transaction_id)
);

CREATE FUNCTION semantic.original_expansion_cost(packet semantic.erasure_original, part semantic.erasure_original) RETURNS TABLE(roles integer, bytes integer)
    LANGUAGE sql STABLE STRICT
    AS $$
  -- The immutable Source and live locator and their retirement proofs
  -- cost four keys per role. Charge the entire locked packet on each turn.
  SELECT count(*)::integer,pg_column_size(packet)+4*sum(pg_column_size(r))::integer
    FROM semantic.original_role_records(part) r
  HAVING count(*)>0 AND 4*count(*)+4<=100
     AND pg_column_size(packet)+4*sum(pg_column_size(r))<=65536
$$;

CREATE FUNCTION semantic.original_role_records(p semantic.erasure_original) RETURNS TABLE(partition_no integer, account_id uuid, role text, store text, record_key bigint, delivery_position bigint, source_transaction_id uuid, source_position bigint, native_present boolean, original uuid, previous_terminal uuid, identity_epoch bigint, slot_id uuid, candidate_id uuid, property text, release text)
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT p.partition_no,p.account_id,r.role,f.store,f.record_key,p.position,p.transaction_id,p.position,
    true, CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.subject_id END,
    CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.terminal END,
    CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.identity_epoch END,
    f.slot_id,f.candidate_id,f.property,f.release
  FROM unnest(p.images || p.continuation) f CROSS JOIN (VALUES ('actor'),('operator')) r(role)
  WHERE f.store<>'write_basis' OR r.role='actor'
$$;

CREATE FUNCTION semantic.personal_agent_id(account uuid) RETURNS uuid
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  WITH seed AS (
    SELECT substring(sha256(uuid_send('fb3a9d35-804c-4d22-b317-260c05382a41'::uuid)
                            || account::text::bytea) FROM 1 FOR 16) AS bytes
  )
  SELECT encode(set_byte(set_byte(set_byte(set_byte(bytes,
    6, (get_byte(bytes,6) & 15) | 128),
    8, (get_byte(bytes,8) & 63) | 128),
    10, get_byte(uuid_send(account),10)),
    11, get_byte(uuid_send(account),11)), 'hex')::uuid FROM seed
$$;

CREATE FUNCTION semantic.prepare_birth_holder(home_no integer, native_id uuid, wanted uuid, target_id uuid, target_order text, target_kind text) RETURNS boolean
    LANGUAGE plpgsql STRICT
    AS $$
DECLARE
  item record;
  attempt uuid:=gen_random_uuid();
  nil uuid:='00000000-0000-0000-0000-000000000000';
  installed bigint;
  receipt_row tid;
BEGIN
  IF native_id::text IS DISTINCT FROM current_setting('semantic.erasure_native_transaction',true)
    OR EXISTS (SELECT FROM semantic.erasure_source_seal
               WHERE partition_no=home_no AND account_id='00000000-0000-8000-8000-000000000001')
    THEN RETURN false; END IF;
  SELECT * INTO item FROM semantic.birth_holder_origin(home_no,native_id);
  IF NOT FOUND OR item.holder<>wanted OR item.target<>target_id THEN RETURN false; END IF;
  BEGIN
    IF NOT semantic.relation_source_copy_allowed(wanted,item.statement_key) THEN RETURN false; END IF;
  EXCEPTION WHEN lock_not_available THEN RETURN false;
  END;

  -- Native constraints have already run. Keep both copy checks live
  -- through COMMIT, including a late inherited role or a newly closed seal.
  SET CONSTRAINTS semantic.outbound_link_erasure_capture, semantic.confirm_initial_holder DEFERRED;
  INSERT INTO semantic.outbound_link (
    route,subject_id,property,filter_value,order_key,target_subject_id,statement_id,slot_id,
    relation,source_type,source_order_key,outbound_order,source_revision,source_key_revision,
    target_type,value,present,recorded_transaction_id
  ) VALUES (
    item.source_route,item.holder,item.prop,nil,target_order,item.target,item.statement_key,item.slot,
    true,'schema:Book',item.source_order,'name',1,1,target_kind,'value',true,attempt
  ) RETURNING erasure_key INTO installed;
  INSERT INTO semantic.outbound_link_count(route,subject_id,property,filter_value,value)
    VALUES (item.source_route,item.holder,item.prop,nil,1);
  INSERT INTO semantic.ordinary_link_delivery (
    partition_no,origin_epoch,origin_position,envelope_id,page_key,receiver_partition,receiver_epoch,
    receiver_transaction_id,holder_original_v1,holder_through,holder_key
  ) VALUES (
    home_no,item.epoch,item.original_position,item.event_id,'out:'||item.source_route||':0',
    home_no,item.epoch,attempt,native_id,item.original_position,installed
  ) RETURNING ctid INTO STRICT receipt_row;
  -- One original and one outbound page in this transaction. The receipt
  -- cannot be updated. Keep the address only until the deferred checks.
  PERFORM set_config('semantic.birth_receipt_row',receipt_row::text,true);
  RETURN true;
END $$;

CREATE FUNCTION semantic.prepare_identity_epoch_admission(p_home integer, p_job uuid, p_epoch bigint, p_scope text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE a semantic.identity_epoch_admission_attempt;c semantic.identity_epoch_control;h semantic.identity_epoch_admission_handoff;i record;b semantic.identity_epoch_prearm_bridge;
BEGIN
 SELECT * INTO c FROM semantic.identity_epoch_control WHERE partition_no=p_home FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 SELECT * INTO a FROM semantic.identity_epoch_admission_attempt WHERE partition_no=p_home AND job_id=p_job FOR UPDATE;
 IF FOUND THEN
  IF a.state='closed' OR a.job_epoch<>p_epoch OR a.scope_digest<>p_scope THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
  RETURN;
 END IF;
 SELECT * INTO h FROM semantic.identity_epoch_admission_handoff WHERE partition_no=p_home AND job_id=p_job;
 IF NOT FOUND OR h.job_epoch<>p_epoch OR h.scope_digest<>p_scope THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
 IF (c.pending_job IS NOT NULL AND c.pending_job<>p_job) OR (c.prepare_job IS NOT NULL AND c.prepare_job<>p_job)
 THEN RAISE EXCEPTION 'identity_epoch_unavailable'; END IF;
 FOR i IN SELECT * FROM jsonb_to_recordset(h.inputs) r(terminal uuid,generation uuid,basis_version bigint,owner_epoch integer) ORDER BY terminal LOOP
  PERFORM 1 FROM semantic.identity_epoch_group g JOIN core.partition p ON p.partition_no=g.partition_no
   AND p.epoch=g.owner_epoch AND p.write_state='active' WHERE g.partition_no=p_home AND g.terminal=i.terminal
   AND g.generation=i.generation AND g.version=i.basis_version AND g.owner_epoch=i.owner_epoch AND g.pending_job IS NULL FOR UPDATE OF g;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
  INSERT INTO semantic.identity_epoch_prearm_bridge(partition_no,generation,terminal,owner_epoch,basis_version)
   VALUES(p_home,i.generation,i.terminal,i.owner_epoch,i.basis_version) ON CONFLICT DO NOTHING;
  SELECT * INTO b FROM semantic.identity_epoch_prearm_bridge WHERE partition_no=p_home AND generation=i.generation FOR UPDATE;
  IF b.terminal<>i.terminal OR b.owner_epoch<>i.owner_epoch OR b.basis_version<>i.basis_version OR
   (b.job_id IS NOT NULL AND (b.job_id<>p_job OR b.job_epoch<>p_epoch OR b.scope_digest<>p_scope))
  THEN RAISE EXCEPTION 'identity_effect_stale'; END IF;
  UPDATE semantic.identity_epoch_prearm_bridge SET job_id=p_job,job_epoch=p_epoch,scope_digest=p_scope,bridge_version=bridge_version+1
   WHERE partition_no=p_home AND generation=i.generation;
 END LOOP;
 INSERT INTO semantic.identity_epoch_admission_attempt(partition_no,job_id,job_epoch,scope_digest,state)
  VALUES(p_home,p_job,p_epoch,p_scope,'prepared');
 UPDATE semantic.identity_epoch_control SET prepare_job=p_job,prepare_epoch=p_epoch,allocated_epoch=greatest(allocated_epoch,p_epoch) WHERE partition_no=p_home;
END; $$;

CREATE FUNCTION semantic.prepare_identity_epoch_installation() RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE installed record; legacy boolean;
BEGIN
  IF current_setting('transaction_isolation')<>'read committed' THEN
    RAISE EXCEPTION 'identity_epoch_installation_requires_read_committed';
  END IF;
  SELECT * INTO installed FROM semantic.identity_epoch_installation_cut WHERE partition_no=0;
  IF FOUND THEN
    IF NOT semantic.identity_epoch_installation_guards() THEN RAISE EXCEPTION 'identity_epoch_installation_unavailable'; END IF;
    RETURN installed.mode;
  END IF;
  -- Drain old writers and exclude concurrent native/legacy installation or source mutations.
  -- Enabling the deferred birth guard and committing the native proof occur under these locks.
  LOCK TABLE semantic.subject,semantic.revision,semantic.redirect,semantic.merge_member,
    semantic.account_agent_subject,semantic.identity_epoch_mapping,semantic.identity_epoch_home_gate,
    semantic.identity_epoch_dirty,semantic.identity_epoch_member_dirty,semantic.identity_epoch_bootstrap_home,
    semantic.identity_epoch_bootstrap_page IN SHARE ROW EXCLUSIVE MODE;
  SELECT * INTO installed FROM semantic.identity_epoch_installation_cut WHERE partition_no=0;
  IF FOUND THEN
    IF NOT semantic.identity_epoch_installation_guards() THEN RAISE EXCEPTION 'identity_epoch_installation_unavailable'; END IF;
    RETURN installed.mode;
  END IF;
  -- These are complete structural source relations, not a projection/checkpoint or selected homes.
  -- A revision-1 native birth is excluded only with its actual same-transaction self custody.
  SELECT EXISTS (
    SELECT 1 FROM semantic.subject s WHERE NOT EXISTS (
      SELECT 1 FROM semantic.revision r
      JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=(r.route,r.subject_id)
      JOIN semantic.identity_epoch_home_gate g ON (g.route,g.destination,g.original)=(r.route,r.subject_id,r.subject_id)
      JOIN core.partition p ON p.partition_no=r.route/16
      WHERE r.route=s.route AND r.subject_id=s.subject_id AND r.revision=1 AND r.kind='create'
        AND r.recorded_transaction_id=m.recorded_transaction_id AND r.recorded_transaction_id=g.recorded_transaction_id
        AND r.xmin=m.xmin AND r.xmin=g.xmin AND m.origin='creation'
        AND m.terminal=r.subject_id AND m.control_group=r.subject_id AND m.control_partition=r.route/16
        AND m.owner_epoch=p.epoch AND p.write_state='active'
        AND m.epoch>0 AND g.epoch=m.epoch AND g.terminal=r.subject_id AND g.pending_job IS NULL AND g.pending_epoch IS NULL
    )
  ) OR EXISTS (SELECT 1 FROM semantic.revision r WHERE NOT EXISTS (
    SELECT 1 FROM semantic.subject s WHERE (s.route,s.subject_id)=(r.route,r.subject_id)))
    OR EXISTS (SELECT 1 FROM semantic.redirect)
    OR EXISTS (SELECT 1 FROM semantic.merge_member)
    OR EXISTS (SELECT 1 FROM semantic.account_agent_subject a WHERE NOT EXISTS (
      SELECT 1 FROM semantic.subject s WHERE (s.route,s.subject_id)=(a.route,a.subject_id)))
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_dirty WHERE revision<>captured_revision)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_member_dirty)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_home)
    OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_page)
    INTO legacy;
  ALTER TABLE semantic.subject ENABLE TRIGGER identity_epoch_birth_custody;
  IF NOT semantic.identity_epoch_installation_guards() THEN RAISE EXCEPTION 'identity_epoch_installation_unavailable'; END IF;
  INSERT INTO semantic.identity_epoch_installation_cut VALUES
    (0,CASE WHEN legacy THEN 'legacy' ELSE 'absence' END,pg_current_xact_id()::text);
  RETURN CASE WHEN legacy THEN 'legacy' ELSE 'absence' END;
END; $$;

CREATE FUNCTION semantic.preserve_library_pending_scope_claim() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.library_pending_claim_transaction_id IS NOT NULL THEN
    IF (NEW.library_pending_claim_transaction_id,NEW.library_pending_claim_digest)
       IS DISTINCT FROM (OLD.library_pending_claim_transaction_id,OLD.library_pending_claim_digest) THEN
      RAISE EXCEPTION 'identity_scope_pending_claim_immutable' USING ERRCODE='23514';
    END IF;
    NEW.library_pending_claim_xid := COALESCE(OLD.library_pending_claim_xid,OLD.xmin);
  ELSIF NEW.library_pending_claim_transaction_id IS NOT NULL THEN
    NEW.library_pending_claim_xid := pg_current_xact_id()::xid;
  ELSE
    NEW.library_pending_claim_xid := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.prevent_fact_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP IN ('UPDATE','DELETE') AND semantic.erasure_mutation_allowed('fact',OLD.route,OLD.erasure_key) THEN
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.operation='retract' AND NEW.body='{}'::jsonb AND NEW.release IS NULL
   AND (to_jsonb(NEW)-ARRAY['operation','body','release'])=(to_jsonb(OLD)-ARRAY['operation','body','release']) THEN RETURN NEW; END IF;
 END IF;
 IF TG_OP='DELETE' AND OLD.kind='label' AND EXISTS(SELECT 1 FROM semantic.account_agent_subject a
  WHERE a.agent_id=OLD.subject_id AND a.account_route=OLD.route) THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Semantic revisions are immutable' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION semantic.prevent_moderation_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND semantic.erasure_mutation_allowed(TG_TABLE_NAME,OLD.route,OLD.erasure_key)
  AND NEW.body='{}'::jsonb AND NEW.actor IS NULL
  AND (to_jsonb(NEW)-ARRAY['body','actor'])=(to_jsonb(OLD)-ARRAY['body','actor']) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Semantic moderation records are immutable' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION semantic.prevent_redirect_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.target IS NOT NULL THEN RETURN NEW; END IF;
    IF semantic.identity_epoch_mapping_owns(NEW.route,NEW.subject_id) AND EXISTS (
      SELECT 1
      FROM semantic.identity_epoch_mapping_fence f
      JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=(f.route,f.destination)
      JOIN LATERAL (
        SELECT sequence,target FROM semantic.redirect
        WHERE (route,subject_id)=(f.route,f.destination) ORDER BY sequence DESC LIMIT 1
      ) head ON head.sequence+1=NEW.sequence AND head.target=m.terminal AND head.target<>m.original
      JOIN LATERAL (
        SELECT kind,recorded_transaction_id,xmin FROM semantic.revision
        WHERE (route,subject_id)=(f.route,f.destination) ORDER BY revision DESC LIMIT 1
      ) revision ON revision.kind='merge' AND revision.recorded_transaction_id=f.transaction_id
        AND revision.xmin=pg_current_xact_id()::xid
      WHERE (f.route,f.destination,f.transaction_id)=(NEW.route,NEW.subject_id,NEW.recorded_transaction_id)
    ) THEN RETURN NEW; END IF;
  ELSIF TG_OP = 'DELETE' AND OLD.target IS NOT NULL AND EXISTS (
    -- The legacy Accounts writer can remove the exact redirect it revokes in this transaction.
    SELECT 1 FROM (
      SELECT revocation_receipt_id,revoked_survivor_id,xmin FROM semantic.revision
      WHERE (route,subject_id)=(OLD.route,OLD.subject_id) ORDER BY revision DESC LIMIT 1
    ) revision
    WHERE revision.revocation_receipt_id IS NOT NULL AND revision.revoked_survivor_id=OLD.target
      AND revision.xmin=pg_current_xact_id()::xid
      AND NOT EXISTS (
        SELECT 1 FROM semantic.identity_epoch_mapping_fence
        WHERE (route,destination)=(OLD.route,OLD.subject_id)
      )
  ) THEN RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Semantic redirects are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE FUNCTION semantic.prevent_revision_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
  IF TG_OP IN ('UPDATE','DELETE') AND semantic.erasure_mutation_allowed(TG_TABLE_NAME,coalesce((to_jsonb(OLD)->>'route')::integer,(to_jsonb(OLD)->>'partition_no')::integer*16),(to_jsonb(OLD)->>'erasure_key')::bigint) THEN
    IF TG_OP='DELETE' AND TG_TABLE_NAME IN ('external_claim','acceptance') THEN RETURN OLD; END IF;
    IF TG_OP='UPDATE' AND (
      (TG_TABLE_NAME='candidate' AND to_jsonb(NEW)->'statement'='{}'::jsonb AND (to_jsonb(NEW)-ARRAY['statement','erasure_private'])=(to_jsonb(OLD)-ARRAY['statement','erasure_private']) AND to_jsonb(NEW)->'erasure_private'='true'::jsonb)
      OR (TG_TABLE_NAME='revision' AND to_jsonb(NEW)->'source'='null'::jsonb AND to_jsonb(NEW)->'verification_receipt_id'='null'::jsonb AND to_jsonb(NEW)->'revocation_receipt_id'='null'::jsonb AND (to_jsonb(NEW)-ARRAY['source','verification_receipt_id','revocation_receipt_id'])=(to_jsonb(OLD)-ARRAY['source','verification_receipt_id','revocation_receipt_id']))
      OR (TG_TABLE_NAME='retraction' AND to_jsonb(NEW)->'references'='[]'::jsonb AND (to_jsonb(NEW)-'references')=(to_jsonb(OLD)-'references'))
      OR (TG_TABLE_NAME='adoption' AND to_jsonb(NEW)->'selection'='[]'::jsonb AND to_jsonb(NEW)->>'mode'='suppress' AND (to_jsonb(NEW)-ARRAY['selection','mode'])=(to_jsonb(OLD)-ARRAY['selection','mode']))
    ) THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Semantic revisions are immutable' USING ERRCODE = '23514'; END; $$;

CREATE FUNCTION semantic.protect_identity_epoch_job() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND semantic.erasure_mutation_allowed('identity_epoch_job',OLD.partition_no*16,OLD.erasure_key)
   AND NEW.receipt='{"kind":"erased"}'::jsonb AND NEW.receipt_key='erased:'||OLD.job_id::text
   AND NEW.intent=(OLD.intent-'verificationReceipt')
   AND (to_jsonb(NEW)-ARRAY['intent','receipt','receipt_key'])=(to_jsonb(OLD)-ARRAY['intent','receipt','receipt_key']) THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Identity job intent and receipts are immutable' USING ERRCODE='23514'; END IF;
 -- Lifecycle state and prearm/cancellation custody advance in place; intent, receipts and published jobs never change.
 IF OLD.state='published'
   OR (to_jsonb(NEW)-ARRAY['state','prearm_phase','prearm_transaction_id','cancellation_transaction_id'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','prearm_phase','prearm_transaction_id','cancellation_transaction_id']) THEN
  RAISE EXCEPTION 'Identity job intent and receipts are immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.protect_record_retention_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN RAISE EXCEPTION 'record_retention_commit_is_immutable'; END; $$;

CREATE FUNCTION semantic.public_filter_ack_origin(registration_id text, original uuid) RETURNS TABLE(job uuid, observation text, execution text, settlement text, terminal uuid, ack_after integer)
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $$
  -- Each equality group verifies one witness against the retained manifest. Keep the
  -- lookups separate so planning does not enumerate joins across independent proofs.
  SELECT m.job,m.observation,m.execution,m.settlement,m.terminal,t.ack_after
  FROM search.public_filter_ack_manifest m
  JOIN LATERAL (
    SELECT a.repair_settlement FROM search.public_filter_ack_authority a
    WHERE (a.partition_no,a.job,a.registration,a.bootstrap,a.observation,a.execution,a.physical_target,a.incarnation,
     a.owner_epoch,a.generation,a.enrollment_root,a.identity_digest)=
    (m.partition_no,m.job,m.registration,m.bootstrap,m.observation,m.execution,m.physical_target,m.incarnation,
     m.owner_epoch,m.generation,m.enrollment_root,m.identity_digest)
    OFFSET 0
  ) a ON true
  JOIN LATERAL (
    SELECT 1 FROM search.public_filter_repair_verification v
    WHERE (v.partition_no,v.observation,v.execution,v.evidence_revision)=
    (m.partition_no,m.observation,m.execution,m.evidence_revision)
    OFFSET 0
  ) v ON true
  JOIN LATERAL (
    SELECT 1 FROM search.public_filter_ack_range r
    WHERE (r.revision,r.digest,r.job,r.partition_no,r.registration,r.bootstrap,r.binding,r.identity_digest,
     r.first_home,r.width,r.enrollment_root)=
    (m.root_revision,m.root_digest,m.job,m.partition_no,m.registration,m.bootstrap,m.binding,m.identity_digest,
     0,4096,m.enrollment_root)
    OFFSET 0
  ) r ON true
  JOIN LATERAL (
    SELECT t.ack_after,t.complete,t.verified_next FROM semantic.public_filter_repair_step t
    WHERE (t.partition_no,t.bootstrap,t.execution,t.step,t.verified_binding,t.verified_root,t.verified_ordinal)=
    (m.partition_no,m.bootstrap,m.execution,m.terminal,m.binding,m.terminal_root,m.ordinal)
    OFFSET 0
  ) t ON true
  JOIN LATERAL (
    SELECT k.incarnation,k.continuity FROM search.public_filter_ack_home_clock k
    WHERE (k.partition_no,k.registration,k.bootstrap,k.first_home,k.width)=(m.partition_no,m.registration,m.bootstrap,0,4096)
    OFFSET 0
  ) k ON true
  WHERE (m.partition_no,m.registration,m.bootstrap)=(0,registration_id,original)
    AND m.version=1 AND m.committed_by IS DISTINCT FROM pg_current_xact_id_if_assigned()
    AND t.complete AND t.verified_next IS NULL
    AND search.public_filter_ack_settlement_digest(a.repair_settlement::jsonb->1)=m.settlement_digest
    AND m.continuity=(SELECT sha256(uuid_send(k.incarnation)||int8send(k.continuity)||
      sha256(convert_to(jsonb_agg(jsonb_build_array(w.physical_target,w.lane,w.revision)
        ORDER BY w.physical_target,w.lane)::text,'UTF8')))
      FROM search.public_filter_repair_authority w WHERE w.physical_target IN ('','@ack-retention') HAVING count(*)=8)
$$;

CREATE FUNCTION semantic.public_filter_book_dirty_homes(registration_id text) RETURNS SETOF search.public_filter_coverage_home
    LANGUAGE plpgsql STABLE ROWS 9
    AS $$
BEGIN
  IF EXISTS (SELECT FROM search.public_filter_coverage_preparation c
      WHERE (c.partition_no,c.registration)=(0,registration_id) AND c.subscription_protocol=1 AND NOT c.ack_retired) THEN
    RAISE EXCEPTION 'A manifest ACK requires its original bootstrap' USING ERRCODE='40001';
  END IF;
  RETURN QUERY SELECT * FROM semantic.public_filter_legacy_book_dirty_homes(registration_id);
END $$;

CREATE FUNCTION semantic.public_filter_book_withdrawal_covers(h search.public_filter_coverage_home, original uuid, withdrawals jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT h.baseline_bootstrap=original AND h.acknowledged_baseline=original
    AND h.native_enqueue_revision=h.acknowledged_native_enqueue
    AND h.native_revision IS NOT DISTINCT FROM h.acknowledged_native_revision
    AND h.native_claim_revision IS NOT DISTINCT FROM h.acknowledged_native_claim_revision
    AND withdrawals @> jsonb_build_array(jsonb_build_object(
      'home',h.source_home,'epoch',h.source_epoch,'position',h.relevant_position::text))
$$;

CREATE FUNCTION semantic.public_filter_book_withdrawal_proof(physical_target text, native_incarnation text, child_definition uuid, text_keys text[]) RETURNS TABLE(publication uuid, generation bigint, withdrawals jsonb, pending_key text, witnessed boolean, covered boolean, fenced boolean)
    LANGUAGE sql STABLE ROWS 1
    AS $_$
-- A TypeList reads only the original's type, own label order and ID. A settled
-- physical withdrawal covers that key for a new PIT. It grants no catalogue ACK.
WITH input AS (
  SELECT $1 AS target,$2 AS incarnation,$3 AS definition,
         $4 AS text_keys
), parent AS MATERIALIZED (
  SELECT proof.* FROM input i
  CROSS JOIN LATERAL semantic.public_filter_published_coverage(
    i.target,i.incarnation,i.definition,NULL,i.text_keys) proof
), pending AS MATERIALIZED (
  SELECT k.input_key FROM parent p CROSS JOIN input i JOIN semantic.public_filter_privacy_pending k
    ON k.live AND k.input_key=ANY(p.coverage_keys || i.text_keys)
  LIMIT 1
), dirty AS MATERIALIZED (
  SELECT h.* FROM parent p
  CROSS JOIN LATERAL semantic.public_filter_effective_homes(p.registration,p.bootstrap) h
), reusable AS MATERIALIZED (
  SELECT prior.book_withdrawals AS withdrawals FROM parent p
  LEFT JOIN LATERAL (
    SELECT cut.book_withdrawals FROM (
      SELECT b.book_withdrawals FROM semantic.public_filter_bootstrap b WHERE b.coverage_publication=p.job
        AND b.coverage_generation=p.generation AND b.book_withdrawals IS NOT NULL LIMIT 1
    ) cut WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(cut.book_withdrawals) w
      LEFT JOIN LATERAL (
        SELECT s.visibility,s.security_revision FROM semantic.subject s
        WHERE (s.route,s.subject_id)=((w->>'route')::integer,(w->>'id')::uuid) LIMIT 1
      ) s ON true
      WHERE s.visibility IS DISTINCT FROM w->>'visibility' OR s.security_revision::text IS DISTINCT FROM w->>'revision')
  ) prior ON true
  WHERE NOT EXISTS (SELECT 1 FROM dirty h WHERE
    semantic.public_filter_book_withdrawal_covers(h::search.public_filter_coverage_home,p.bootstrap,prior.book_withdrawals) IS NOT TRUE)
), homes AS MATERIALIZED (
  SELECT h.source_home,h.source_epoch,b.source_position,h.relevant_position
  FROM dirty h JOIN parent p ON h.baseline_bootstrap=p.bootstrap AND h.acknowledged_baseline=p.bootstrap
  JOIN LATERAL search.public_filter_original_home(0,p.registration,p.bootstrap,h.source_home) b ON true
  JOIN core.partition owner ON owner.partition_no=h.source_home AND owner.write_state='active'
    AND owner.epoch=h.source_epoch AND b.source_epoch=owner.epoch
  JOIN semantic.public_filter_privacy_head n ON n.partition_no=owner.partition_no
    AND n.owner_epoch=owner.epoch AND NOT n.population_fenced AND n.position>=h.relevant_position
  WHERE NOT EXISTS (SELECT 1 FROM reusable) AND h.acknowledged_position=b.source_position AND h.relevant_position>b.source_position
    AND h.native_enqueue_revision=h.acknowledged_native_enqueue
    AND h.native_revision IS NOT DISTINCT FROM h.acknowledged_native_revision
    AND h.native_claim_revision IS NOT DISTINCT FROM h.acknowledged_native_claim_revision
), budget AS MATERIALIZED (
  SELECT sum(relevant_position-source_position)::integer AS steps FROM homes
  HAVING count(*)=(SELECT count(*) FROM dirty)
    AND sum(relevant_position-source_position) BETWEEN 1 AND 8
), reductions AS MATERIALIZED (
  SELECT h.source_home,h.source_epoch,l.position,s.route,s.subject_id,s.visibility,s.security_revision,b.position AS command_position
  FROM budget CROSS JOIN homes h
  CROSS JOIN LATERAL generate_series(h.source_position+1,least(h.relevant_position,h.source_position+8)) step
  JOIN semantic.public_filter_privacy_log l ON (l.partition_no,l.position,l.owner_epoch)=(h.source_home,step,h.source_epoch)
  JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id,b.epoch)=(l.partition_no,l.transaction_id,l.owner_epoch)
  JOIN core.outbox e ON (e.partition_no,e.position,e.event_seq)=(b.partition_no,b.position,0)
    AND e.epoch=b.epoch AND e.type='com.rezics.subject.visibility_changed.v1' AND e.data->>'id'=e.subject
  JOIN semantic.subject s ON (s.route,s.subject_id)=((l.affected->0->>'route')::integer,(l.affected->0->>'subject')::uuid)
    AND s.route/16=h.source_home AND s.subject_id::text=e.subject AND s.visibility IN ('hidden','taken_down')
    AND s.visibility=e.data->>'visibility' AND s.security_revision::text=e.data->>'security_revision'
  WHERE l.cause='subject' AND l.impacts=l.affected AND l.affected=jsonb_build_array(jsonb_build_object(
    'kind','subject','route',s.route,'subject',s.subject_id))
), visible AS MATERIALIZED (
  -- The writer records source_position only after the exact guarded wait_for
  -- bulk result and physical incarnation check. Compare command positions in
  -- the writer's domain, never the privacy-log sequence or a relay checkpoint.
  SELECT r.* FROM reductions r CROSS JOIN input i JOIN search.identity_writer w ON
    (w.partition_no,w.physical_target,w.original_id)=(r.source_home,i.target,r.subject_id)
  WHERE w.incarnation=i.incarnation AND w.owner_epoch=r.source_epoch AND w.writer_token IS NULL
    AND w.closed_job IS NULL AND w.dispatch_state='settled' AND w.source_position>=r.command_position
    AND w.visible_transaction_id=w.settled_transaction_id AND w.visible_position=w.settled_position
), proof AS MATERIALIZED (
  SELECT withdrawals FROM reusable
  UNION ALL
  SELECT (SELECT jsonb_agg(jsonb_build_object('home',source_home,'epoch',source_epoch,'position',position::text,
        'route',route,'id',subject_id,'visibility',visibility,'revision',security_revision::text,
        'command',command_position::text)
      ORDER BY source_home,position) FROM visible) FROM budget WHERE budget.steps=(SELECT count(*) FROM visible)
)
SELECT (SELECT p.job FROM parent p), (SELECT p.generation FROM parent p),
  (SELECT p.withdrawals FROM proof p), (SELECT input_key FROM pending),
  EXISTS(SELECT 1 FROM budget WHERE steps=(SELECT count(*) FROM reductions)),
  EXISTS(SELECT 1 FROM proof), semantic.public_filter_population_is_fenced()
$_$;

CREATE FUNCTION semantic.public_filter_committed_ack(original_bootstrap uuid, original_execution text, original_step uuid, original_binding text) RETURNS boolean
    LANGUAGE sql
    SET join_collapse_limit TO '1'
    AS $$
  SELECT EXISTS (
    SELECT FROM search.public_filter_ack_manifest m
    JOIN search.public_filter_ack_authority a ON (a.partition_no,a.job,a.registration,a.bootstrap,a.observation,a.execution,
      a.owner_epoch,a.physical_target,a.incarnation,a.generation,a.enrollment_root)=
      (m.partition_no,m.job,m.registration,m.bootstrap,m.observation,m.execution,
      m.owner_epoch,m.physical_target,m.incarnation,m.generation,m.enrollment_root)
    JOIN search.public_filter_repair_verification v ON (v.partition_no,v.observation,v.execution,v.evidence_revision)=
      (m.partition_no,m.observation,m.execution,m.evidence_revision)
    JOIN search.public_filter_ack_range r ON (r.revision,r.digest,r.partition_no,r.job,r.registration,r.bootstrap,r.binding,
      r.first_home,r.width,r.enrollment_root)=(m.root_revision,m.root_digest,m.partition_no,m.job,m.registration,m.bootstrap,
      m.binding,0,4096,m.enrollment_root)
    JOIN semantic.public_filter_repair_step t ON (t.partition_no,t.bootstrap,t.execution,t.step,t.verified_binding,
      t.verified_root,t.verified_ordinal)=(m.partition_no,m.bootstrap,m.execution,m.terminal,m.binding,m.terminal_root,m.ordinal)
    WHERE (m.partition_no,m.job,m.bootstrap,m.execution,m.terminal,m.binding)=(0,original_execution::uuid,original_bootstrap,
      original_execution,original_step,original_binding) AND a.identity_digest=m.identity_digest AND r.identity_digest=m.identity_digest AND m.version=1 AND t.complete AND t.verified_next IS NULL
      AND search.public_filter_ack_settlement_digest(a.repair_settlement::jsonb->1)=m.settlement_digest
      AND search.public_filter_ack_field(a.repair_settlement::jsonb->1,'id')#>>'{}'=m.settlement
      AND search.public_filter_ack_field(a.repair_settlement::jsonb->1,'closed')='true'
      AND search.public_filter_ack_field(a.repair_settlement::jsonb->1,'frontier')='null'
      AND search.public_filter_ack_field(search.public_filter_ack_field(a.repair_settlement::jsonb->1,'fence'),'incarnation')#>>'{}'=a.incarnation
      AND m.committed_by<>pg_current_xact_id()
      AND m.continuity=(SELECT sha256(uuid_send(clock.incarnation)||int8send(clock.continuity)||
        search.public_filter_ack_witness(ARRAY['','@ack-retention'])) FROM search.public_filter_ack_home_clock clock
        WHERE (clock.bootstrap,clock.first_home,clock.width)=(a.bootstrap,0,4096) FOR SHARE OF clock)
    FOR SHARE OF a,m,r,v
  )
$$;

CREATE FUNCTION semantic.public_filter_effective_homes(registration_id text, original uuid, point integer DEFAULT NULL::integer, home_limit integer DEFAULT 9) RETURNS SETOF search.public_filter_coverage_home
    LANGUAGE plpgsql STABLE ROWS 9
    AS $$
DECLARE m bigint; original_generation bigint; origin record; h search.public_filter_coverage_home; item record;
BEGIN
  IF home_limit IS NULL OR home_limit NOT BETWEEN 1 AND 9 OR point NOT BETWEEN 0 AND 4095 THEN
    RAISE EXCEPTION 'Invalid effective ACK home range' USING ERRCODE='22023'; END IF;
  SELECT s.birth,c.generation INTO m,original_generation FROM core.subject_subscription_v1 s
    LEFT JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,registration_id,original)
    WHERE s.bootstrap=original AND search.shared_subject_job_v1(s.job);
  IF NOT FOUND THEN
    RETURN QUERY SELECT * FROM semantic.public_filter_legacy_effective_homes(registration_id,original,point,home_limit);
    RETURN;
  END IF;
  h.partition_no:=0; h.registration:=registration_id; h.source_home:=point; h.behind:=true;
  SELECT * INTO origin FROM semantic.public_filter_ack_origin(registration_id,original);
  IF NOT FOUND THEN RETURN NEXT h; RETURN; END IF;
  FOR item IN WITH wanted AS (
    (SELECT d.home FROM search.subject_receiver_dirty_v1 d WHERE point IS NULL AND d.birth=m ORDER BY home LIMIT home_limit)
    UNION ALL SELECT point WHERE point IS NOT NULL
  )
  SELECT w.home,b.cut,d.through_position,d.change_generation FROM wanted w
    LEFT JOIN LATERAL search.subject_receiver_cut_v1(original,w.home) b ON b.registration=registration_id
    LEFT JOIN search.subject_receiver_dirty_v1 d ON (d.birth,d.home)=(m,w.home)
    ORDER BY w.home
  LOOP
    h.source_home:=item.home; h.source_epoch:=(item.cut->>'epoch')::integer;
    h.baseline_bootstrap:=original; h.acknowledged_baseline:=CASE WHEN item.cut IS NOT NULL THEN original END;
    h.acknowledged_position:=(item.cut->>'privacy')::bigint;
    h.acknowledged_native_enqueue:=(item.cut->>'enqueue')::bigint; h.native_enqueue_revision:=h.acknowledged_native_enqueue;
    h.relevant_position:=coalesce(item.through_position,h.acknowledged_position);
    h.acknowledged_observation:=origin.observation; h.acknowledged_execution:=origin.execution;
    h.acknowledged_settlement:=origin.settlement; h.last_change_generation:=coalesce(item.change_generation,original_generation);
    h.behind:=item.cut IS NULL OR item.through_position IS NOT NULL; h.baseline_delta:=h.behind;
    RETURN NEXT h;
  END LOOP;
END $$;

CREATE FUNCTION semantic.public_filter_enrollment_page(home integer, wanted_key text, cutoff bigint, after_generation bigint, after_home integer, after_registration text, after_bootstrap uuid, page_size integer) RETURNS TABLE(enrollment_generation bigint, registration_partition integer, registration text, bootstrap uuid)
    LANGUAGE sql STABLE ROWS 100
    AS $_$
WITH words AS MATERIALIZED (
  SELECT w.generation_block,w.members FROM semantic.public_filter_enrollment_word w
  WHERE (w.partition_no,w.input_key)=($1,$2) AND w.generation_block BETWEEN $4/64 AND $3/64
  ORDER BY w.generation_block LIMIT ($8+2)
), marked AS MATERIALIZED (
  SELECT w.generation_block*64+bit_no AS generation
  FROM words w CROSS JOIN generate_series(0,63) bit_no
  WHERE get_bit(w.members,bit_no)=1 AND w.generation_block*64+bit_no BETWEEN $4 AND $3
  ORDER BY generation LIMIT ($8+1)
), compact AS (
  SELECT h.key_generation,h.registration_partition,h.registration,h.bootstrap
  FROM marked m CROSS JOIN LATERAL (
    SELECT h.key_generation,h.registration_partition,h.registration,h.bootstrap
    FROM semantic.public_filter_home_enrollment h WHERE (h.partition_no,h.key_generation)=($1,m.generation)
    LIMIT 1
  ) h WHERE (h.key_generation,h.registration_partition,h.registration,h.bootstrap)>($4,$5,$6 COLLATE "C",$7)
), individual AS (
  SELECT e.enrollment_generation,e.registration_partition,e.registration,e.bootstrap
  FROM semantic.public_filter_individual_key_enrollment e
  WHERE (e.partition_no,e.input_key)=($1,$2) AND e.enrollment_generation<=$3
    AND (e.enrollment_generation,e.registration_partition,e.registration,e.bootstrap)>($4,$5,$6 COLLATE "C",$7)
  ORDER BY e.enrollment_generation,e.registration_partition,e.registration,e.bootstrap LIMIT $8
)
SELECT all_keys.* FROM (SELECT * FROM individual UNION ALL SELECT * FROM compact) all_keys
ORDER BY all_keys.enrollment_generation,all_keys.registration_partition,all_keys.registration COLLATE "C",all_keys.bootstrap LIMIT $8
$_$;

CREATE FUNCTION semantic.public_filter_exact_scope_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $_$
WITH child AS MATERIALIZED (
  SELECT d.*,semantic.public_filter_mixed_page_scope(d.capture) AS scope
  FROM semantic.public_filter_read_definition d
  WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
), candidates AS MATERIALIZED (
  SELECT child.read_definition,$5 AS consumer FROM child WHERE $4 IS NULL
  UNION ALL
  SELECT compatible.read_definition,semantic.public_filter_mixed_consumer_for_definition($5,$3,compatible.read_definition)
  FROM child CROSS JOIN LATERAL (
    SELECT d.read_definition FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.source_id,d.configuration,d.release_digest)=
        (child.partition_no,child.source_id,child.configuration,child.release_digest)
      AND d.read_definition<>child.read_definition AND '["domain","accounts"]'=ANY(d.coverage_keys)
      AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
      AND md5(semantic.public_filter_mixed_page_scope(d.capture)::text)=md5(child.scope::text)
      AND semantic.public_filter_mixed_page_scope(d.capture)=child.scope
      AND EXISTS (
        SELECT 1 FROM search.public_filter_registration r
        JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(r.partition_no,r.id,0)
        JOIN semantic.public_filter_repair_step seal
          ON (seal.partition_no,seal.bootstrap,seal.execution)=(h.partition_no,h.baseline_bootstrap,h.acknowledged_execution)
        WHERE r.partition_no=d.partition_no AND r.physical_target=$1 AND r.state='active'
          AND md5(r.consumer)=md5(semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition))
          AND r.consumer=semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition)
          AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
          AND seal.complete AND seal.ack_after=4096
      )
    ORDER BY d.read_definition LIMIT 4
  ) compatible WHERE $4 IS NULL
  UNION ALL
  SELECT d.read_definition,CASE WHEN d.read_definition=$3 THEN $5
    ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END
  FROM child JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,$4)
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
  WHERE (d.source_id,d.configuration,d.release_digest)=(child.source_id,child.configuration,child.release_digest)
    AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
    AND (d.read_definition=$3 OR semantic.public_filter_mixed_page_scope(d.capture)=child.scope)
)
SELECT b.bootstrap,b.bootstrap,r.id,d.read_definition,r.consumer,r.coverage_generation,b.coverage_generation,
       b.coverage_root,d.coverage_keys
FROM candidates candidate
JOIN search.public_filter_registration r ON r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
  AND md5(r.consumer)=md5(candidate.consumer) AND r.consumer=candidate.consumer
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  AND t.incarnation=$2
JOIN search.discovery_generation g ON g.partition_no=0 AND g.state IN ('active','ready','retiring')
  AND g.prefix=regexp_replace(r.physical_target,'discovery-g[1-9][0-9]*$','')
  AND g.prefix||'discovery-g'||g.generation::text=r.physical_target AND g.index_uuid=t.incarnation
  AND g.capability->>'physicalTarget'=r.physical_target AND g.capability->>'uuid'=t.incarnation
  AND g.capability->>'incarnation'=g.incarnation::text
JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
  AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,h.baseline_bootstrap)
  AND b.state='adopted' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.account_after=4096 AND b.coverage_after=4096 AND b.coverage_sealed
  AND b.queried=h.acknowledged_observation AND ($4 IS NULL OR b.bootstrap=$4)
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
  AND o.registration=r.id AND o.consumer_bootstrap='0:'||b.bootstrap::text
  AND o.state='open'
JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(0,o.observation,h.acknowledged_execution)
  AND e.repair_settlement IS NOT NULL
JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence OFFSET 0) settled
  ON settled.evidence->>'id'=h.acknowledged_settlement AND settled.evidence->>'execution'=e.id
  AND settled.evidence->>'bootstrap'=o.consumer_bootstrap AND settled.evidence->>'closed'='true'
  AND settled.evidence->'fence'->>'incarnation'=t.incarnation
  AND settled.evidence->'fence'->>'sourceEpoch'=b.owner_epoch::text
  AND settled.evidence->'fence'->>'writeAlias'=r.physical_target||'-write'
JOIN semantic.public_filter_repair_step seal ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,e.id)
  AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.complete AND seal.ack_after=4096
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
  AND d.read_definition=candidate.read_definition AND '["domain","accounts"]'=ANY(d.coverage_keys)
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND s.owner_epoch=p.epoch AND p.write_state='active'
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND c.generation=b.coverage_generation
  AND c.root=b.coverage_root AND c.definition=d.read_definition AND c.consumer=r.consumer
JOIN search.public_filter_coverage_baseline last_home ON
  (last_home.partition_no,last_home.registration,last_home.bootstrap,last_home.source_home)=(0,r.id,b.bootstrap,4095)
  AND last_home.root=c.root
WHERE r.physical_target ~ 'discovery-g[1-9][0-9]*$'
  AND (g.state='active' OR EXISTS (
    SELECT FROM search.discovery_book_view book
    JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation
      WHERE route=0 ORDER BY head DESC LIMIT 1) release
      ON (release.head,release.digest)=(book.release_head,book.release_digest)
    WHERE (book.partition_no,book.prefix,book.generation,book.index_uuid,book.incarnation)=
        (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)
      AND (book.registration,book.definition,book.bootstrap,book.release_digest)=
        (r.id,d.read_definition,b.bootstrap,d.release_digest)
      -- Only the original named Book parent can use this branch.
      AND ($3,$4)=(d.read_definition,b.bootstrap) AND b.snapshot_kind='pit'
      AND d.discovery_book_domain IS NOT NULL
  ))
ORDER BY (d.read_definition=$3) DESC,b.bootstrap LIMIT 1
$_$;

CREATE FUNCTION semantic.public_filter_legacy_book_dirty_homes(registration_id text) RETURNS SETOF search.public_filter_coverage_home
    LANGUAGE plpgsql STABLE ROWS 9
    SET enable_seqscan TO 'off'
    AS $$
BEGIN
  IF EXISTS (SELECT FROM search.public_filter_coverage_home h JOIN search.public_filter_coverage_preparation c
      ON (c.partition_no,c.registration,c.bootstrap)=(h.partition_no,h.registration,h.baseline_bootstrap)
      WHERE (h.partition_no,h.registration,h.source_home)=(0,registration_id,0) AND c.ack_protocol=1) THEN
    RAISE EXCEPTION 'A manifest ACK requires its original bootstrap' USING ERRCODE='40001';
  END IF;
  RETURN QUERY SELECT h.* FROM search.public_filter_coverage_home h
    WHERE h.partition_no=0 AND h.registration=registration_id AND h.behind ORDER BY h.source_home LIMIT 9;
END $$;

CREATE FUNCTION semantic.public_filter_legacy_effective_homes(registration_id text, original uuid, point integer DEFAULT NULL::integer, home_limit integer DEFAULT 9) RETURNS SETOF search.public_filter_coverage_home
    LANGUAGE plpgsql STABLE ROWS 9
    SET enable_seqscan TO 'off'
    AS $$
DECLARE
  protocol smallint;
  origin record;
  h search.public_filter_coverage_home%ROWTYPE;
BEGIN
  IF home_limit IS NULL OR home_limit NOT BETWEEN 1 AND 9 OR point NOT BETWEEN 0 AND 4095 THEN
    RAISE EXCEPTION 'Invalid effective ACK home range' USING ERRCODE='22023';
  END IF;
  SELECT c.ack_protocol INTO protocol FROM search.public_filter_coverage_preparation c
    WHERE (c.partition_no,c.registration,c.bootstrap)=(0,registration_id,original);
  IF protocol=0 THEN
    IF point IS NULL THEN
      -- Select only the ordered keys from public_filter_coverage_behind.
      -- Asking for the full payload up front can instead walk all 4096
      -- primary keys and fetch every heap tuple on a settled registration.
      RETURN QUERY WITH wanted AS MATERIALIZED (
        SELECT raw.source_home FROM search.public_filter_coverage_home raw
        WHERE (raw.partition_no,raw.registration)=(0,registration_id) AND raw.behind
        ORDER BY raw.source_home LIMIT home_limit
      )
      SELECT receipt.* FROM wanted w
      CROSS JOIN LATERAL (
        SELECT raw.* FROM search.public_filter_coverage_home raw
        WHERE (raw.partition_no,raw.registration,raw.source_home)=(0,registration_id,w.source_home)
        OFFSET 0
      ) receipt
      ORDER BY w.source_home;
    ELSE
      RETURN QUERY SELECT raw.* FROM search.public_filter_coverage_home raw
        WHERE (raw.partition_no,raw.registration,raw.source_home)=(0,registration_id,point);
    END IF;
    RETURN;
  END IF;
  SELECT * INTO origin FROM semantic.public_filter_ack_origin(registration_id,original) WHERE protocol=1;
  IF NOT FOUND THEN
    h.partition_no := 0;
    h.registration := registration_id;
    h.source_home := point;
    h.behind := true;
    RETURN NEXT h;
    RETURN;
  END IF;

  FOR h IN
    (SELECT raw.* FROM search.public_filter_coverage_home raw WHERE point IS NULL
       AND (raw.partition_no,raw.registration)=(0,registration_id) AND raw.baseline_delta
       ORDER BY raw.source_home LIMIT home_limit)
    UNION ALL
    SELECT raw.* FROM search.public_filter_coverage_home raw WHERE point IS NOT NULL
      AND (raw.partition_no,raw.registration,raw.source_home)=(0,registration_id,point)
  LOOP
    -- The explicit ACK writer currently proves exactly the enrolled tuple. A
    -- newer raw position has no independent covering receipt on this protocol.
    SELECT b.bootstrap,b.source_position,b.native_enqueue_revision,b.native_revision,b.native_claim_revision,
        origin.observation,origin.execution,origin.settlement
      INTO h.acknowledged_baseline,h.acknowledged_position,h.acknowledged_native_enqueue,h.acknowledged_native_revision,
        h.acknowledged_native_claim_revision,h.acknowledged_observation,h.acknowledged_execution,h.acknowledged_settlement
      FROM search.public_filter_coverage_baseline b
      WHERE (b.partition_no,b.registration,b.bootstrap,b.source_home)=(0,registration_id,original,h.source_home)
        AND b.source_epoch=h.source_epoch AND h.baseline_bootstrap=original AND h.baseline_delta IS NOT NULL;
    h.behind := NOT FOUND OR h.relevant_position>h.acknowledged_position
      OR h.native_enqueue_revision>h.acknowledged_native_enqueue
      OR h.native_revision IS DISTINCT FROM h.acknowledged_native_revision
      OR h.native_claim_revision IS DISTINCT FROM h.acknowledged_native_claim_revision;
    IF point IS NOT NULL OR h.behind THEN RETURN NEXT h; END IF;
  END LOOP;
END $$;

CREATE FUNCTION semantic.public_filter_mixed_consumer_for_definition(value text, child uuid, parent uuid) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  SELECT '["object",['||string_agg(
    CASE WHEN member->>0 IN ('readDefinition','projectionGeneration')
      THEN format('["%s",["scalar","%s"]]',member->>0,parent)
      ELSE member::text END,',' ORDER BY ordinal)||']]'
  FROM json_array_elements(value::json->1) WITH ORDINALITY AS item(member,ordinal)
  HAVING count(*) FILTER (WHERE member->>0 IN ('readDefinition','projectionGeneration')
    AND (member->1)::jsonb=jsonb_build_array('scalar',child::text))=2
$$;

CREATE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE ROWS 1
    AS $_$
  SELECT * FROM semantic.public_filter_mixed_coverage($1,$2,$3,$4,$5,false)
$_$;

CREATE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text, prefer_book_view boolean) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE plpgsql STABLE ROWS 1
    AS $_$
#variable_conflict use_column
DECLARE
  physical_state text;
  physical_incarnation uuid;
  named_only boolean;
BEGIN
  SELECT g.state,g.incarnation INTO physical_state,physical_incarnation
    FROM search.discovery_generation g
    WHERE (g.partition_no,g.prefix,g.generation)=(0,
      regexp_replace($1,'discovery-g[1-9][0-9]*$',''),substring($1 FROM 'discovery-g([1-9][0-9]{0,17})$')::bigint)
      AND g.index_uuid=$2 AND g.state IN ('active','ready','retiring');
  named_only := physical_state IN ('ready','retiring');
  -- Ready and retiring copies require their published Book view. A serving
  -- Book attachment on an active copy can use the same keyed proof when the
  -- view still identifies the current release and physical allocation.
  IF named_only OR ($6 AND physical_state='active') THEN
    RETURN QUERY WITH child AS MATERIALIZED (
      SELECT d.*,d.discovery_book_domain AS domain
      FROM semantic.public_filter_read_definition d
      WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
    ), parent AS MATERIALIZED (
      SELECT v.bootstrap,v.definition,r.id,r.consumer
      FROM child c
      JOIN search.discovery_book_view v ON v.partition_no=0
        AND v.prefix=regexp_replace($1,'discovery-g[1-9][0-9]*$','')
        AND v.prefix||'discovery-g'||v.generation::text=$1 AND v.index_uuid=$2
        AND v.release_digest=c.release_digest AND ($4 IS NULL OR v.bootstrap=$4)
        AND (named_only OR (v.incarnation=physical_incarnation AND (v.release_head,v.release_digest)=(
          SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)))
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
        AND r.physical_target=$1 AND r.consumer=CASE WHEN v.definition=$3 THEN $5
          ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,v.definition) END
      JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,v.definition)
        AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
      WHERE c.domain IS NOT NULL AND coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture))=c.domain AND d.coverage_keys @> c.coverage_keys
        AND d.dependency_keys @> c.dependency_keys
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
          SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
    )
    SELECT proof.* FROM parent p CROSS JOIN LATERAL
      semantic.public_filter_exact_scope_coverage($1,$2,p.definition,p.bootstrap,p.consumer) proof
    WHERE (proof.registration,proof.definition,proof.bootstrap)=(p.id,p.definition,p.bootstrap)
      AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
      AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
      AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
    LIMIT 1;
    IF FOUND OR named_only THEN RETURN; END IF;
  END IF;
  -- A pinned same-definition call already names the original. This also terminates
  -- the recursive lookups made by older native coverage implementations.
  IF $4 IS NOT NULL AND EXISTS (
    SELECT FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap,read_definition)=(0,$4,$3)
  ) THEN
    RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
    RETURN;
  END IF;
  RETURN QUERY WITH child AS MATERIALIZED (
    SELECT d.*,coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture)) AS domain
    FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
  ), candidate_parent(bootstrap,consumer) AS MATERIALIZED (
    -- A retained observation names its original parent. Resolve that one
    -- bootstrap first. The exact scope proof below qualifies its consumer and
    -- receiver against the current target.
    SELECT $4,NULL::text WHERE $4 IS NOT NULL
    UNION ALL
    SELECT h.baseline_bootstrap,r.consumer
    FROM search.public_filter_registration r
    JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
      AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
    WHERE $4 IS NULL AND EXISTS (SELECT FROM child)
      AND r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
  ), parents AS MATERIALIZED (
    SELECT b.bootstrap,d.read_definition,expected.consumer
    FROM child c CROSS JOIN candidate_parent candidate
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,candidate.bootstrap)
      AND b.state='adopted' AND b.coverage_sealed
      AND b.coverage_publication IS NULL AND b.publication_job IS NULL
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
      AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
    CROSS JOIN LATERAL (SELECT coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture)) AS domain OFFSET 0) shape
    CROSS JOIN LATERAL (SELECT CASE WHEN d.read_definition=$3 THEN $5
      ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END AS consumer OFFSET 0) expected
    WHERE shape.domain->'kinds'=c.domain->'kinds'
      AND (shape.domain->'complete'='true'::jsonb OR c.domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> c.coverage_keys AND d.dependency_keys @> c.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
        SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
      AND (candidate.consumer IS NULL OR candidate.consumer=expected.consumer)
    ORDER BY (d.read_definition=$3) DESC,b.bootstrap
  )
  SELECT proof.* FROM parents p CROSS JOIN LATERAL
    semantic.public_filter_exact_scope_coverage($1,$2,p.read_definition,p.bootstrap,p.consumer) proof
  WHERE NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
    AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
    AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  LIMIT 1;
  IF FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
END
$_$;

CREATE FUNCTION semantic.public_filter_mixed_page_scope(value text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
WITH members AS (
  SELECT member,ordinal,member->>0 AS name,member #>> '{1,1}' AS scalar
  FROM jsonb_array_elements(value::jsonb->1) WITH ORDINALITY AS item(member,ordinal)
), shape AS (
  SELECT jsonb_agg(member ORDER BY ordinal) FILTER (WHERE name NOT IN ('size','pageSize')) AS scope,
    jsonb_agg(member ORDER BY ordinal) FILTER (WHERE name NOT IN ('size','pageSize','text','query','boost')) AS term_scope,
    max(CASE WHEN scalar ~ '^[1-9][0-9]{0,2}$' AND jsonb_typeof(member #> '{1,1}')='number'
        THEN scalar::int END) FILTER (WHERE name='size') AS width,
    max(CASE WHEN scalar ~ '^[1-9][0-9]{0,2}$' AND jsonb_typeof(member #> '{1,1}')='number'
        THEN scalar::int END) FILTER (WHERE name='pageSize') AS page_size,
    bool_or(name='representation' AND scalar='discovery-v1') AS mixed,
    bool_or(name IN ('textField','creditQualifiers') AND member->1<>'["undefined"]'::jsonb) AS qualified,
    jsonb_object_agg(name,member->1) FILTER (WHERE name IN ('text','query','boost')) AS parts
  FROM members
), term AS (
  SELECT *,semantic.public_filter_native_json(parts->'text') AS input,
    semantic.public_filter_native_json(parts->'query') AS compiled
  FROM shape WHERE mixed AND page_size BETWEEN 1 AND 100 AND width=least(200,2*page_size+1)
)
SELECT CASE WHEN NOT qualified AND input->>'kind'='term' AND jsonb_typeof(input->'value')='string'
    AND compiled=jsonb_build_object('match',jsonb_build_object('search_text',
        jsonb_build_object('_name','t0','operator','and','query',input->'value')))
    AND (parts->'boost' IS NULL OR parts->'boost'='["undefined"]'::jsonb OR parts->'boost'->1=input->'value')
  THEN term_scope || '[["text",["population-term"]]]'::jsonb
  ELSE scope END FROM term
$_$;

CREATE FUNCTION semantic.public_filter_native_json(value jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE STRICT
    AS $$
DECLARE result jsonb;
BEGIN
  CASE value->>0
    WHEN 'scalar','value','bigint' THEN RETURN value->1;
    WHEN 'undefined' THEN RETURN 'null'::jsonb;
    -- Aggregate each container once. Ordinality retains array order and the last duplicate object key.
    WHEN 'array' THEN
      SELECT coalesce(jsonb_agg(CASE WHEN entry->>0 IN ('scalar','value','bigint') THEN entry->1
        ELSE semantic.public_filter_native_json(entry) END ORDER BY ordinal),'[]'::jsonb)
        INTO result FROM jsonb_array_elements(value->1) WITH ORDINALITY AS items(entry,ordinal);
    WHEN 'object' THEN
      SELECT coalesce(jsonb_object_agg(entry->>0,CASE WHEN entry#>>'{1,0}' IN ('scalar','value','bigint') THEN entry#>'{1,1}'
        ELSE semantic.public_filter_native_json(entry->1) END ORDER BY ordinal),'{}'::jsonb)
        INTO result FROM jsonb_array_elements(value->1) WITH ORDINALITY AS items(entry,ordinal);
    ELSE RAISE EXCEPTION 'Invalid native public-filter encoding';
  END CASE;
  RETURN result;
END $$;

CREATE FUNCTION semantic.public_filter_population_is_fenced() RETURNS boolean
    LANGUAGE sql STABLE
    SET enable_seqscan TO 'off'
    AS $$
  SELECT EXISTS (SELECT 1 FROM semantic.public_filter_privacy_head WHERE population_fenced)
$$;

CREATE FUNCTION semantic.public_filter_published_coverage(physical_target text, incarnation text, child_definition uuid, publication_job uuid, text_keys text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $_$
WITH candidates AS MATERIALIZED (
  SELECT j.* FROM search.generation_publication j
  WHERE j.partition_no=0 AND j.physical_target=$1 AND j.native_incarnation=$2
    AND j.family='subjects' AND j.phase='active' AND j.fence IS NULL
    AND ($4 IS NULL OR j.job=$4)
  LIMIT 2
)
SELECT j.job,b.bootstrap,r.id,d.read_definition,r.consumer,r.coverage_generation,b.coverage_generation,
       b.coverage_root,d.coverage_keys
FROM candidates j
-- Resolve every immutable publication reference by its unique native key.
-- A physical target, release or partition can host many other registrations and cuts.
JOIN LATERAL (
  SELECT b.* FROM semantic.public_filter_bootstrap b WHERE (b.partition_no,b.publication_job)=(0,j.job) LIMIT 1
) b ON j.bootstrap='0:'||b.bootstrap::text AND j.observation=b.publication_observation
  AND j.execution=b.publication_execution AND b.queried=j.observation AND b.state='adopted'
  AND b.snapshot_kind='prepared' AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
JOIN LATERAL (
  SELECT seal.step,seal.complete,seal.ack_after FROM semantic.public_filter_repair_step seal
  WHERE (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,b.publication_execution)
    AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL LIMIT 1
) seal ON seal.complete AND seal.ack_after=4096
JOIN LATERAL (
  SELECT o.* FROM search.public_filter_observation o WHERE (o.partition_no,o.observation)=(0,j.observation) LIMIT 1
) o ON o.consumer_bootstrap=j.bootstrap AND o.prepared_build=j.bootstrap AND o.state='open'
  AND o.expires_at>extract(epoch FROM statement_timestamp())*1000
JOIN LATERAL (
  SELECT r.* FROM search.public_filter_registration r WHERE (r.partition_no,r.id)=(0,o.registration) LIMIT 1
) r ON r.physical_target=j.physical_target AND r.state='active'
JOIN LATERAL (
  SELECT t.incarnation FROM search.public_filter_target t WHERE (t.partition_no,t.physical_target)=(0,r.physical_target) LIMIT 1
) t ON t.incarnation=j.native_incarnation
JOIN LATERAL (
  SELECT d.* FROM semantic.public_filter_read_definition d WHERE (d.partition_no,d.read_definition)=(0,b.read_definition) LIMIT 1
) d ON d.read_definition::text=j.binding->>'readDefinition' AND d.release_digest=j.consumer->>'meaningDigest'
JOIN LATERAL (
  SELECT child.* FROM semantic.public_filter_read_definition child WHERE (child.partition_no,child.read_definition)=(0,$3) LIMIT 1
) child ON (child.source_id,child.configuration,child.release_digest)=(d.source_id,d.configuration,d.release_digest)
  AND child.coverage_keys IS NOT NULL
CROSS JOIN LATERAL (
  SELECT s.owner_epoch FROM semantic.public_filter_source s
  WHERE (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration) LIMIT 1
) s
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND s.owner_epoch=p.epoch AND p.write_state='active'
JOIN LATERAL (
  SELECT c.* FROM search.public_filter_coverage_preparation c
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap) LIMIT 1
) c ON c.population_protocol=1 AND c.after_home=4096 AND c.generation=b.coverage_generation
  AND c.root=b.coverage_root AND c.definition=d.read_definition AND c.consumer=r.consumer
JOIN LATERAL (
  SELECT last_home.root FROM search.public_filter_original_home(0,r.id,b.bootstrap,4095) last_home LIMIT 1
) last_home ON last_home.root=c.root
WHERE (SELECT count(*) FROM candidates)=1
  AND (c.ack_protocol=0 OR EXISTS (
    SELECT FROM semantic.public_filter_ack_origin(r.id,b.bootstrap) m
    WHERE (m.job,m.observation,m.execution,m.terminal,m.ack_after)=(j.job,j.observation,j.execution,seal.step,4096)
  ))
  AND '["scope","catalogue-text"]'=ANY(d.coverage_keys)
  AND NOT EXISTS (
    SELECT FROM semantic.catalogue_origin origin WHERE origin.bootstrap=b.bootstrap
      AND NOT semantic.catalogue_origin_current(origin.bootstrap)
  )
  AND (NOT EXISTS (SELECT FROM semantic.catalogue_withdrawal a WHERE a.bootstrap=b.bootstrap)
    OR EXISTS (SELECT FROM semantic.catalogue_origin o WHERE o.bootstrap=b.bootstrap))
  AND CASE WHEN child.coverage_keys <@ (d.coverage_keys || $5) THEN true
    -- Only a full publication can certify a previously unenrolled property.
    -- The original scan covers all released facets. Any lossy projection or
    -- reduction not strictly before its first snapshot defeats this proof.
    WHEN b.catalogue_xmin IS NOT NULL AND child.dependency_keys @> '[{"kind":"property"}]'::jsonb
      AND b.catalogue_lineage=semantic.catalogue_property_lineage()
    THEN (
      WITH missing AS MATERIALIZED (
        SELECT k FROM unnest(child.coverage_keys) k
        WHERE NOT (k=ANY(d.coverage_keys || $5)) LIMIT 9
      ), admitted AS MATERIALIZED (
        SELECT k FROM missing
        WHERE (SELECT count(*) FROM missing) BETWEEN 1 AND 8
      )
      SELECT coalesce(bool_and(starts_with(k,'["property",')
        AND (
          SELECT 1 FROM semantic.public_filter_catalogue_gap g
          WHERE (g.partition_no,g.bootstrap,g.input_key)=(0,b.bootstrap,k) LIMIT 1
        ) IS NULL AND (
          SELECT 1 FROM semantic.public_filter_privacy_pending p
          WHERE p.input_key=k AND p.property_transaction>=b.catalogue_xmin LIMIT 1
        ) IS NULL),false)
      FROM admitted
    ) ELSE false END
$_$;

CREATE FUNCTION semantic.read_current_subject_terms(subject_route integer, subject_key uuid) RETURNS TABLE(route integer, subject_id uuid, slot_id uuid, log_seq integer, operation text, kind text, language text, property text, statement_id uuid, body jsonb, recorded_transaction_id uuid, release text, relation boolean, erasure_key bigint)
    LANGUAGE sql STABLE PARALLEL SAFE
    AS $$
  SELECT head.route, head.subject_id, current_slot.slot_id, current_slot.log_seq,
         current_slot.operation, current_slot.kind, current_slot.language, current_slot.property,
         current_slot.statement_id, current_slot.body, head.support_transaction_id,
         current_slot.release, current_slot.relation, current_slot.erasure_key
  FROM semantic.term_head AS head
  CROSS JOIN LATERAL (
    -- Seek to the floor on this Subject. All remaining rows of the first slot
    -- tie on its ID. An absent slot can reach the next slot, which is rejected below.
    SELECT fact.*
    FROM semantic.fact AS fact
    WHERE fact.route = head.route AND fact.subject_id = head.subject_id
      AND (fact.slot_id, fact.log_seq) >= (head.slot_id, head.first_seq)
    ORDER BY fact.slot_id FETCH FIRST 1 ROW WITH TIES
  ) AS current_slot
  WHERE head.route = subject_route AND head.subject_id = subject_key AND head.active
    AND current_slot.slot_id = head.slot_id AND current_slot.operation = 'assert'
$$;

CREATE FUNCTION semantic.read_identity_epoch_installation() RETURNS TABLE(mode text, transaction_id uuid, epoch integer, "position" bigint, installation_xid text, valid boolean)
    LANGUAGE sql STABLE
    AS $$
  SELECT i.mode,i.transaction_id,c.epoch,c.position,k.installation_xid,
    coalesce(c.purpose='bootstrap' AND p.write_state='active' AND p.epoch=c.epoch AND p.position>=c.position
      AND i.mode=k.mode AND semantic.identity_epoch_installation_guards(),false)
  FROM semantic.identity_epoch_installation i
  JOIN semantic.identity_epoch_installation_cut k USING(partition_no)
  LEFT JOIN semantic.identity_epoch_native_commit c ON (c.partition_no,c.transaction_id)=(i.partition_no,i.transaction_id)
  LEFT JOIN core.partition p ON p.partition_no=i.partition_no WHERE i.partition_no=0;
$$;

CREATE FUNCTION semantic.rebuild_discovery_book_direct_tags() RETURNS void
    LANGUAGE sql
    AS $$
  DELETE FROM semantic.discovery_book_direct_tag;
  INSERT INTO semantic.discovery_book_direct_tag
  SELECT s.subject_id FROM semantic.search_subject s
  LEFT JOIN LATERAL (
    SELECT r.target FROM semantic.redirect r
    WHERE (r.route,r.subject_id)=(s.route,s.subject_id)
    ORDER BY r.sequence DESC LIMIT 1
  ) redirect ON true
  WHERE s.type='skos:Concept' AND s.visibility='visible' AND redirect.target IS NULL;
$$;

CREATE FUNCTION semantic.receive_identity_epoch_empty_bootstrap(p_home integer, p_export uuid, p_epoch integer, p_position bigint, p_tx uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE owner record;
BEGIN
  PERFORM 1 FROM semantic.identity_epoch_control WHERE partition_no=p_home FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM semantic.identity_epoch_bootstrap_page page
    JOIN semantic.identity_epoch_native_commit c ON (c.partition_no,c.transaction_id)=(page.partition_no,page.transaction_id)
    JOIN core.partition p ON p.partition_no=page.partition_no
    WHERE page.partition_no=p_home AND page.transaction_id=p_export AND page.generation=1
      AND page.phase='member-dirty' AND page.caught_up AND NOT page.acknowledged AND page.xmin=c.xmin
      AND c.purpose='bootstrap' AND c.epoch=p_epoch AND c.position=p_position
      AND p.write_state='active' AND p.epoch=c.epoch AND p.position>=c.position
  ) OR EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_row
      WHERE partition_no=p_home AND transaction_id=p_export)
    THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  -- Recovery of any already-delivered stage uses the existing retained-page protocol.
  IF EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_basis
      WHERE partition_no=p_home AND source_partition=p_home AND source_generation=1)
    THEN RETURN false; END IF;
  SELECT * INTO owner FROM core.partition WHERE partition_no=p_home AND write_state='active' AND epoch=p_epoch FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  INSERT INTO semantic.identity_epoch_bootstrap_custody
    (partition_no,source_partition,source_generation,native_transaction_id,native_epoch,native_position,stage)
    VALUES(p_home,p_home,1,p_export,p_epoch,p_position,'add') ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM semantic.identity_epoch_bootstrap_custody
      WHERE partition_no=p_home AND source_partition=p_home AND source_generation=1 AND stage='add'
        AND native_transaction_id=p_export AND native_epoch=p_epoch AND native_position=p_position)
    THEN RAISE EXCEPTION 'identity_epoch_bootstrap_custody_unavailable'; END IF;
  INSERT INTO semantic.identity_epoch_native_commit(partition_no,transaction_id,epoch,position,purpose)
    VALUES(p_home,p_tx,owner.epoch,owner.position+1,'bootstrap');
  INSERT INTO semantic.identity_epoch_bootstrap_basis
    (partition_no,source_partition,source_generation,source_transaction_id,transaction_id,native_epoch,native_position)
    VALUES(p_home,p_home,1,p_export,p_tx,owner.epoch,owner.position+1);
  RETURN true;
END; $$;

CREATE FUNCTION semantic.record_catalogue_targets() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE body jsonb;
BEGIN
  IF TG_TABLE_NAME='redirect' THEN
    INSERT INTO semantic.catalogue_target AS t
      SELECT sha256(uuid_send(NEW.target)),true,NULL
      WHERE NOT EXISTS (SELECT FROM semantic.catalogue_target
        WHERE fingerprint=sha256(uuid_send(NEW.target)) AND referenced)
      ON CONFLICT (fingerprint) DO UPDATE SET referenced=true WHERE NOT t.referenced;
  ELSE
    IF TG_TABLE_NAME='candidate' THEN body:=NEW.statement; ELSE body:=NEW.body; END IF;
    INSERT INTO semantic.catalogue_target AS t
      SELECT key,true,NULL FROM semantic.catalogue_targets(body) key
      WHERE NOT EXISTS (SELECT FROM semantic.catalogue_target WHERE fingerprint=key AND referenced)
      ORDER BY key
      ON CONFLICT (fingerprint) DO UPDATE SET referenced=true WHERE NOT t.referenced;
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION semantic.record_discovery_book_tag_change(ids uuid[]) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE changed record;
BEGIN
  FOR changed IN
    SELECT DISTINCT get_byte(uuid_send(id),11) / 16 % 8 AS lane,id
    FROM unnest(ids) AS input(id) WHERE id IS NOT NULL ORDER BY lane,id
  LOOP
    UPDATE semantic.discovery_book_tag_revision r
    SET revision=r.revision+1,changes=array_prepend(changed.id,r.changes[1:7])
    WHERE r.lane=changed.lane;
    IF NOT FOUND THEN RAISE EXCEPTION 'Book tag revision lane is missing'; END IF;
  END LOOP;
END
$$;

CREATE FUNCTION semantic.record_erasure_locator(p_home integer, p_account uuid, p_role text, p_store text, p_key bigint, p_tx uuid, p_position bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE delivery bigint; locator_state text; is_global boolean:=false;
BEGIN
 IF EXISTS(SELECT 1 FROM semantic.erasure_source_seal s WHERE s.partition_no=p_home AND s.account_id=p_account) THEN
  -- Re-reporting unchanged provenance of a survivor's existing row creates no new role.
  IF p_position IS NULL THEN
   IF EXISTS(SELECT 1 FROM semantic.erasure_source_record l WHERE l.partition_no=p_home AND l.account_id=p_account
     AND l.role=p_role AND l.store=p_store AND l.record_key=p_key
     AND coalesce(l.source_transaction_id::text,'')=coalesce(p_tx::text,'')) THEN RETURN; END IF;
  ELSE
   IF EXISTS(SELECT 1 FROM semantic.erasure_source_record l WHERE l.partition_no=p_home AND l.account_id=p_account
     AND l.role=p_role AND l.store=p_store AND l.record_key=p_key
     AND coalesce(l.source_transaction_id::text,'')=coalesce(p_tx::text,'') AND l.source_position=p_position) THEN RETURN; END IF;
  END IF;
  RAISE EXCEPTION 'Semantic erased Source role admission is sealed' USING ERRCODE='23514';
 END IF;
 -- A sealed role must still fail above. A nonpersonal actor has no locator
 -- and needs no observation of a future Source commit or projected link.
 IF p_account IS NULL OR p_account='00000000-0000-0000-0000-000000000000' OR p_account='00000000-0000-8000-8000-000000000001' THEN RETURN; END IF;
 -- A command-body Source enrollment has a deferred native fence, never a setting as proof.
 SELECT coalesce((SELECT c.position FROM semantic.erasure_source_commit c
   WHERE c.partition_no=p_home AND c.epoch=p.epoch AND c.position=p.position+1
     AND c.xmin=pg_current_xact_id()::xid),p.position)
 INTO delivery FROM core.partition p WHERE p.partition_no=p_home;
 IF p_position IS NULL THEN SELECT position INTO p_position FROM core.partition WHERE partition_no=p_home; END IF;
 IF p_store='outbound_link' THEN SELECT context_id='00000000-0000-8000-8000-000000000000' INTO is_global FROM semantic.outbound_link WHERE route BETWEEN p_home*16 AND p_home*16+15 AND erasure_key=p_key;
 ELSIF p_store='inbound_link' THEN SELECT context_id='00000000-0000-8000-8000-000000000000' INTO is_global FROM semantic.inbound_link WHERE route BETWEEN p_home*16 AND p_home*16+15 AND erasure_key=p_key; END IF;
 INSERT INTO semantic.erasure_locator(partition_no,account_id,role,store,record_key,source_transaction_id,source_position,delivery_position,projection_global)
 VALUES(p_home,p_account,p_role,p_store,p_key,p_tx,p_position,delivery,coalesce(is_global,false))
 ON CONFLICT(partition_no,account_id,role,store,record_key) DO UPDATE
 SET source_transaction_id=EXCLUDED.source_transaction_id,source_position=EXCLUDED.source_position,delivery_position=EXCLUDED.delivery_position,
 state=CASE WHEN semantic.erasure_locator.delivery_position IS DISTINCT FROM EXCLUDED.delivery_position THEN 'pending' ELSE semantic.erasure_locator.state END
 WHERE (erasure_locator.source_transaction_id,erasure_locator.source_position,erasure_locator.delivery_position)
    IS DISTINCT FROM (EXCLUDED.source_transaction_id,EXCLUDED.source_position,EXCLUDED.delivery_position)
 RETURNING state INTO locator_state;
 -- The writer already owns the locator. A changed row reports its state directly.
 -- An unchanged survivor only needs its state checked when a completed home can reopen.
 IF locator_state='pending' THEN
  UPDATE semantic.erasure_home SET state='local'
  WHERE partition_no=p_home AND account_id=p_account AND state='complete';
 ELSIF locator_state IS NULL THEN
  UPDATE semantic.erasure_home h SET state='local'
  WHERE h.partition_no=p_home AND h.account_id=p_account AND h.state='complete'
    AND EXISTS (SELECT 1 FROM semantic.erasure_locator l WHERE l.partition_no=h.partition_no
      AND l.account_id=h.account_id AND l.role=p_role AND l.store=p_store AND l.record_key=p_key AND l.state='pending');
 END IF;
END; $$;

CREATE FUNCTION semantic.record_first_book_listing() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.first_book_listing_transaction_id := CASE
      WHEN NEW.type = 'schema:Book' AND NEW.visibility = 'visible' THEN NEW.recorded_transaction_id END;
  ELSIF OLD.first_book_listing_transaction_id IS NOT NULL
        OR NEW.type <> 'schema:Book' OR NEW.visibility <> 'visible' THEN
    NEW.first_book_listing_transaction_id := OLD.first_book_listing_transaction_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.record_initial_subject_page_label(p_route integer, p_subject uuid, p_change text, p_language text, p_digest text, p_time timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE
  point record;
  version bigint;
BEGIN
  -- Both publication writes advance the canonical generation through their triggers.
  INSERT INTO semantic.subject_page_publication(route, subject_id, readiness)
  VALUES (p_route, p_subject, 'ready')
  ON CONFLICT (route, subject_id) DO UPDATE SET readiness = 'ready'
  RETURNING generation::text, readiness, change_position::text, completed_position::text,
            public_effective_at::text, evidence, witnesses INTO STRICT point;

  IF point.generation <> '1' OR point.readiness <> 'ready' OR point.change_position <> '0' OR point.completed_position <> '0'
     OR point.public_effective_at IS NOT NULL OR point.evidence <> 'missing' OR point.witnesses <> '[]'::jsonb THEN
    RETURN jsonb_build_object('stage', 'initialized', 'point', to_jsonb(point));
  END IF;

  INSERT INTO semantic.subject_page_change(
    route, subject_id, position, change_id, component_kind, component_key,
    before_state, after_state, effective_at, evidence
  ) VALUES (
    p_route, p_subject, 1, p_change, 'label', p_language,
    '{"shown":false,"digest":null}'::jsonb, jsonb_build_object('shown', true, 'digest', p_digest), p_time, 'known'
  ) ON CONFLICT (route, subject_id, change_id) DO NOTHING;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('stage', 'done');
  END IF;

  INSERT INTO semantic.subject_page_component AS component(
    route, subject_id, component_kind, component_key, generation, shown, digest, effective_at,
    evidence, last_change_position, source_version
  ) VALUES (p_route, p_subject, 'label', p_language, 1, true, p_digest, p_time, 'known', 1, 1)
  ON CONFLICT (route, subject_id, component_kind, component_key) DO UPDATE SET
    generation = EXCLUDED.generation, shown = EXCLUDED.shown, digest = EXCLUDED.digest,
    effective_at = GREATEST(component.effective_at, EXCLUDED.effective_at),
    evidence = CASE WHEN component.effective_at IS NOT NULL OR EXCLUDED.effective_at IS NOT NULL
      THEN 'known' ELSE 'missing' END,
    last_change_position = EXCLUDED.last_change_position, source_version = component.source_version + 1
  WHERE component.last_change_position <= EXCLUDED.last_change_position
  RETURNING source_version INTO version;

  -- The live dependency rows require the owner deltas in the current command's outbox.
  IF FOUND AND EXISTS (
    SELECT FROM semantic.subject_page_dependency
    WHERE present AND route = p_route AND subject_id = p_subject AND component_key = 'label:' || p_language
  ) THEN
    RETURN jsonb_build_object('stage', 'owners', 'version', version::text);
  END IF;

  UPDATE semantic.subject_page_publication
  SET generation = 1, readiness = 'ready', completed_position = 1, change_position = 1,
      public_effective_at = GREATEST(public_effective_at, p_time),
      evidence = CASE WHEN public_effective_at IS NOT NULL OR p_time IS NOT NULL THEN 'known' ELSE 'missing' END,
      witnesses = '[]'::jsonb
  WHERE route = p_route AND subject_id = p_subject;
  RETURN jsonb_build_object('stage', 'done');
END;
$$;

CREATE FUNCTION semantic.record_purge_command_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 UPDATE semantic.record_purge_command c SET epoch=b.epoch,position=b.position FROM editorial.write_basis b
 WHERE c.partition_no=NEW.partition_no AND c.source_key=NEW.source_key AND c.key=NEW.key
 AND b.partition_no=c.partition_no AND b.transaction_id=c.transaction_id AND b.xmin=pg_current_xact_id()::xid;
 IF NOT FOUND THEN
  UPDATE semantic.record_purge_command c SET epoch=r.epoch,position=r.position FROM core.receipt r
  WHERE c.partition_no=NEW.partition_no AND c.source_key=NEW.source_key AND c.key=NEW.key
  AND r.partition_no=c.partition_no AND r.transaction_id=c.transaction_id AND r.xmin=pg_current_xact_id()::xid;
  IF NOT FOUND THEN RAISE EXCEPTION 'record_source_requires_same_native_commit'; END IF;
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.record_purge_hold_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'released') IS DISTINCT FROM (to_jsonb(OLD)-'released')
    OR (OLD.released AND NOT NEW.released) THEN RAISE EXCEPTION 'record_purge_hold_is_immutable'; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.record_purge_receiving_completion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF OLD.completion_transaction_id IS NOT NULL OR NEW.completion_transaction_id IS NULL THEN RETURN NEW; END IF;
 UPDATE semantic.record_purge_receiving r SET completion_position=b.position FROM editorial.write_basis b
 WHERE r.partition_no=NEW.partition_no AND r.hold_id=NEW.hold_id
 AND b.partition_no=r.partition_no AND b.transaction_id=r.completion_transaction_id AND b.epoch=r.receiver_epoch
 AND b.xmin=pg_current_xact_id()::xid;
 IF NOT FOUND THEN RAISE EXCEPTION 'record_purge_completion_requires_same_native_command'; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.record_purge_receiving_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' OR
   (to_jsonb(NEW)-'completion_transaction_id'-'completion_position') IS DISTINCT FROM
   (to_jsonb(OLD)-'completion_transaction_id'-'completion_position') OR
   (OLD.completion_transaction_id IS NOT NULL AND NEW.completion_transaction_id IS DISTINCT FROM OLD.completion_transaction_id) OR
   (OLD.completion_position IS NOT NULL AND NEW.completion_position IS DISTINCT FROM OLD.completion_position)
 THEN RAISE EXCEPTION 'record_purge_receiving_is_immutable'; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.record_purge_resource_writer() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE v_id uuid; v_kind text; v_transaction uuid;
BEGIN
 IF TG_TABLE_NAME='zone' THEN v_id:=NEW.zone_id;v_kind:='zone';v_transaction:=NEW.transaction_id;
 ELSE v_id:=NEW.context_id;v_kind:='context';
  v_transaction:=NEW.recorded_transaction_id;
  IF TG_TABLE_NAME='context' THEN
   IF TG_OP='UPDATE' AND NEW.state='deleted' AND OLD.state='active' THEN
    v_transaction:=NEW.deletion_transaction_id;
   END IF;
  END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=NEW.route/16
   AND b.transaction_id=v_transaction AND b.xmin=pg_current_xact_id()::xid) AND NOT EXISTS (
   SELECT 1 FROM semantic.record_purge_command c JOIN semantic.record_purge_writer w USING(partition_no,source_key)
   WHERE w.route=NEW.route AND w.kind=v_kind AND w.resource_id=v_id AND c.transaction_id=v_transaction
 ) THEN
  UPDATE semantic.record_purge_writer SET enrolled=false,sealed_cut=NULL
   WHERE route=NEW.route AND kind=v_kind AND resource_id=v_id;
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.record_purge_source_gate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; v_kind text; v_owner uuid; id uuid; item jsonb;
BEGIN
 item:=CASE WHEN TG_OP='INSERT' THEN to_jsonb(NEW) ELSE to_jsonb(OLD) END;
 r:=(item->>'route')::integer;
 IF TG_TABLE_NAME IN ('context','context_extension','context_extension_activation') THEN v_kind:='context';v_owner:=(item->>'context_id')::uuid;id:=v_owner;
 ELSIF TG_TABLE_NAME='zone' THEN v_kind:='zone';v_owner:=(item->>'zone_id')::uuid;id:=v_owner;
 ELSE v_kind:='contribution';v_owner:=(item->>'subject_id')::uuid;id:=(item->>'candidate_id')::uuid;
 END IF;
 IF TG_OP='UPDATE' AND to_jsonb(NEW)=to_jsonb(OLD) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME IN ('context_extension','context_extension_activation') THEN
  PERFORM 1 FROM semantic.context WHERE route=r AND context_id=v_owner FOR UPDATE;
  IF EXISTS(SELECT 1 FROM semantic.record_purge_writer WHERE route=r AND kind='context'
    AND resource_id=v_owner AND sealed_cut IS NOT NULL) THEN RAISE EXCEPTION 'record_purge_source_inventory_sealed'; END IF;
 ELSIF TG_TABLE_NAME='hidden_candidate' THEN
  PERFORM 1 FROM semantic.subject WHERE route=r AND subject_id=v_owner FOR UPDATE;
  PERFORM 1 FROM semantic.record_lifecycle WHERE route=r AND subject_id=v_owner AND candidate_id=id FOR UPDATE;
 END IF;
 PERFORM semantic.assert_record_purge_source_unheld(r,v_kind,v_owner,id);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.record_purge_source_home_gate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF (NEW.epoch,NEW.write_state,NEW.moved_to) IS DISTINCT FROM (OLD.epoch,OLD.write_state,OLD.moved_to)
 AND EXISTS(SELECT 1 FROM semantic.record_purge_hold h WHERE h.partition_no=OLD.partition_no AND NOT h.released LIMIT 1)
 THEN RAISE EXCEPTION 'record_purge_source_home_hold_outstanding' USING ERRCODE='55P03'; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.refresh_canonical_subject_name(r integer, id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Read the heads after any concurrent writer of this Subject finishes.
  PERFORM 1 FROM semantic.subject WHERE route=r AND subject_id=id FOR NO KEY UPDATE;
  UPDATE semantic.subject SET canonical_name=semantic.canonical_subject_name_from_heads(r,id)
    WHERE route=r AND subject_id=id;
END;
$$;

CREATE FUNCTION semantic.refresh_discovery_book_direct_tag(tag uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE route_no integer := get_byte(uuid_send(tag),10)*256+get_byte(uuid_send(tag),11);
BEGIN
  IF EXISTS (
    SELECT 1 FROM semantic.search_subject s
    WHERE (s.route,s.subject_id)=(route_no,tag) AND s.type='skos:Concept' AND s.visibility='visible'
      AND (SELECT r.target FROM semantic.redirect r WHERE (r.route,r.subject_id)=(route_no,tag)
           ORDER BY r.sequence DESC LIMIT 1) IS NULL
  ) THEN
    INSERT INTO semantic.discovery_book_direct_tag VALUES (tag) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM semantic.discovery_book_direct_tag WHERE subject_id=tag;
  END IF;
END
$$;

CREATE FUNCTION semantic.refresh_erased_search_count(r integer, id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NOT semantic.search_agent_erased(r,id) THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM semantic.subject s WHERE (s.route,s.subject_id)=(r,id) AND s.visibility='visible')
     AND (SELECT d.target FROM semantic.redirect d WHERE (d.route,d.subject_id)=(r,id)
          ORDER BY d.sequence DESC LIMIT 1) IS NULL THEN
    INSERT INTO semantic.search_erased_visible VALUES(r,id) ON CONFLICT DO NOTHING;
    IF FOUND THEN
      UPDATE semantic.partition_subjects SET erased_visible=erased_visible+1 WHERE partition_no=r/16;
    END IF;
  ELSE
    DELETE FROM semantic.search_erased_visible WHERE (route,subject_id)=(r,id);
    IF FOUND THEN
      UPDATE semantic.partition_subjects SET erased_visible=erased_visible-1 WHERE partition_no=r/16;
    END IF;
  END IF;
END
$$;

CREATE FUNCTION semantic.relation_publication_source_wait(input jsonb, withdrawn uuid[]) RETURNS TABLE(usable boolean, held_candidate uuid)
    LANGUAGE sql STABLE
    AS $$
  SELECT COALESCE(bool_and(candidate.candidate_id IS NOT DISTINCT FROM source.candidate_id
                   AND candidate.slot_id = (input ->> 'slot')::uuid AND candidate.relation
                   AND NOT candidate.erasure_private
                   AND COALESCE(lifecycle.state, 'active') IN ('active', 'deleted')), true),
         (array_agg(source.candidate_id) FILTER (WHERE lifecycle.state = 'deleted' AND NOT EXISTS (
            SELECT FROM semantic.record_retention_commit AS proof
            JOIN core.partition AS home ON home.partition_no = proof.route / 16
            WHERE (proof.route, proof.subject_id, proof.candidate_id, proof.deletion_generation) =
              (candidate.route, holder.subject_id, source.candidate_id, lifecycle.deletion_generation)
              AND proof.transaction_id = lifecycle.deletion_transaction_id
              AND home.write_state='active' AND proof.epoch=home.epoch AND proof.position<=home.position
         )))[1]
  FROM (SELECT (input ->> 'subject')::uuid AS subject_id) AS holder
  CROSS JOIN LATERAL (
    SELECT DISTINCT (change ->> 'statement')::uuid AS candidate_id
    FROM jsonb_array_elements(input -> 'changes') AS change
    WHERE (change ->> 'statement')::uuid <> ALL(withdrawn)
  ) AS source
  LEFT JOIN LATERAL (
    SELECT route, candidate_id, slot_id, relation, erasure_private FROM semantic.candidate
    WHERE route = get_byte(uuid_send(holder.subject_id), 10) * 256 + get_byte(uuid_send(holder.subject_id), 11)
      AND subject_id = holder.subject_id AND candidate_id >= source.candidate_id
    ORDER BY candidate_id LIMIT 1
  ) AS candidate ON true
  LEFT JOIN LATERAL (
    SELECT state,deletion_generation,deletion_transaction_id FROM semantic.record_lifecycle
    WHERE (route, subject_id, candidate_id) = (candidate.route, holder.subject_id, candidate.candidate_id) LIMIT 1
  ) AS lifecycle ON true;
$$;

CREATE FUNCTION semantic.relation_source_copy_allowed(source_subject uuid, statement_id uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE source_route integer;
DECLARE source_private boolean;
DECLARE home_state text;
BEGIN
  source_route := get_byte(uuid_send(source_subject), 10) * 256 + get_byte(uuid_send(source_subject), 11);
  SELECT candidate.erasure_private, home.write_state INTO source_private, home_state
  FROM semantic.candidate AS candidate
  LEFT JOIN LATERAL (
    SELECT topology.write_state FROM semantic.identity_home AS topology
    WHERE topology.partition_no = source_route / 16
    FOR SHARE OF topology NOWAIT
  ) AS home ON true
  WHERE (candidate.route, candidate.subject_id, candidate.candidate_id) = (source_route, source_subject, statement_id)
    AND candidate.relation
  FOR SHARE OF candidate NOWAIT;
  IF NOT FOUND THEN
    PERFORM FROM semantic.relation_source_erasure_home AS erasure
    WHERE erasure.partition_no = source_route / 16 FOR SHARE OF erasure NOWAIT;
    RETURN FOUND;
  END IF;
  IF home_state IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Relation Source home is unavailable' USING ERRCODE = '40001';
  END IF;
  RETURN NOT source_private;
END;
$$;

CREATE FUNCTION semantic.release_ordinary_link_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  DELETE FROM semantic.ordinary_link_delivery AS received
  WHERE received.partition_no = NEW.partition_no
    AND (received.origin_epoch, received.origin_position) > (COALESCE(OLD.epoch, 0), OLD.position)
    AND (received.origin_epoch, received.origin_position) <= (NEW.epoch, NEW.position);
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.require_expanded_original() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE part semantic.erasure_original;
BEGIN
  part:=OLD;
  IF TG_OP='UPDATE' THEN
    -- Clearing the proved continuation is the only permitted mutation.
    part.continuation:=NULL;
    IF OLD.continuation IS NULL OR NEW IS DISTINCT FROM part THEN
      RAISE EXCEPTION 'Invalid Semantic original transition' USING ERRCODE='23514';
    END IF;
    part.images:=OLD.continuation;
  ELSIF OLD.continuation IS NOT NULL THEN
    RAISE EXCEPTION 'Semantic original has an unretired continuation' USING ERRCODE='23514';
  END IF;
  IF EXISTS (
    SELECT FROM semantic.original_role_records(part) r
    LEFT JOIN semantic.erasure_locator l USING(partition_no,account_id,store,record_key,role)
    LEFT JOIN semantic.erasure_source_record d
      ON (d.partition_no,d.account_id,d.store,d.record_key,d.role,d.delivery_position,d.origin_key)=
        (r.partition_no,r.account_id,r.store,r.record_key,r.role,r.delivery_position,
          r.source_transaction_id::text||'/'||r.source_position::text)
    WHERE (l.delivery_position>=r.delivery_position) IS NOT TRUE OR d.native_present IS NOT TRUE
       OR (d.original,d.previous_terminal,d.identity_epoch,d.slot_id,d.candidate_id,d.property,d.release)
          IS DISTINCT FROM (r.original,r.previous_terminal,r.identity_epoch,r.slot_id,r.candidate_id,r.property,r.release)
  ) THEN RAISE EXCEPTION 'Incomplete original Semantic role expansion' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' THEN RETURN NEW; END IF;
  RETURN OLD;
END; $$;

CREATE FUNCTION semantic.require_record_source_member() RETURNS trigger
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

CREATE FUNCTION semantic.resource_record_purge_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE id uuid; generation uuid; v_transaction uuid; version bigint; due timestamptz;
BEGIN
 IF NOT (NEW.state='deleted' AND OLD.state='active') THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='context' THEN
  id:=NEW.context_id;v_transaction:=NEW.deletion_transaction_id;version:=NEW.security_revision;due:=NEW.purge_after;
 ELSE
  id:=NEW.zone_id;v_transaction:=NEW.transaction_id;version:=NEW.revision;due:=NEW.restore_until;
 END IF;
 INSERT INTO semantic.resource_record_purge_commit
 (route,kind,resource_id,deletion_generation,transaction_id,epoch,position,source_version,deleted_at,purge_after)
 SELECT NEW.route,TG_TABLE_NAME,id,NEW.deletion_generation,v_transaction,b.epoch,b.position,version,NEW.deleted_at,due
 FROM editorial.write_basis b WHERE b.partition_no=NEW.route/16 AND b.transaction_id=v_transaction
 AND b.xmin=pg_current_xact_id()::xid;
 IF NOT FOUND THEN RAISE EXCEPTION 'resource_deletion_requires_same_native_commit'; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.resource_record_purge_generation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.state='deleted' AND OLD.state='active' THEN NEW.deletion_generation:=gen_random_uuid(); END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.retain_catalogue_gap() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Only the original bootstrap's foreign-key cascade may remove exclusions.
  IF TG_OP='DELETE' AND NOT EXISTS (
    SELECT FROM semantic.public_filter_bootstrap b
    WHERE (b.partition_no,b.bootstrap)=(OLD.partition_no,OLD.bootstrap)
  ) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Immutable catalogue projection gap' USING ERRCODE='23514';
END;
$$;

CREATE FUNCTION semantic.retain_catalogue_target() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.fingerprint=OLD.fingerprint AND NOT OLD.referenced
    AND NEW.referenced AND NEW.claimed_by=OLD.claimed_by THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Immutable catalogue reference' USING ERRCODE='23514';
END $$;

CREATE FUNCTION semantic.retain_complete_enrollment_keys() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' OR (OLD.partition_no,OLD.key_generation,OLD.bootstrap,OLD.registration_partition,OLD.registration)
    IS DISTINCT FROM (NEW.partition_no,NEW.key_generation,NEW.bootstrap,NEW.registration_partition,NEW.registration) THEN
    RAISE EXCEPTION 'Original Source key enrollment is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_public_filter_baseline_seal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF OLD.coverage_generation IS NOT NULL AND
    NEW.coverage_generation IS DISTINCT FROM OLD.coverage_generation THEN
    RAISE EXCEPTION 'Original covered generation is immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD.coverage_sealed AND
    (NEW.coverage_after,NEW.coverage_root,NEW.coverage_sealed,NEW.account_after)
    IS DISTINCT FROM
    (OLD.coverage_after,OLD.coverage_root,OLD.coverage_sealed,OLD.account_after)
  THEN
    RAISE EXCEPTION 'Original public-filter baseline seal is immutable' USING ERRCODE = '23514';
  END IF;
  IF (NEW.coverage_after,NEW.coverage_root,NEW.coverage_sealed)
    IS DISTINCT FROM (OLD.coverage_after,OLD.coverage_root,OLD.coverage_sealed)
    AND NOT (OLD.coverage_generation IS NULL AND NEW.coverage_after=0 AND NOT NEW.coverage_sealed)
    AND (NEW.coverage_after-OLD.coverage_after NOT BETWEEN 1 AND 29 OR NEW.account_after<>NEW.coverage_after OR NOT EXISTS (
      SELECT 1 FROM search.public_filter_coverage_preparation c
      WHERE c.partition_no=NEW.partition_no AND c.bootstrap=NEW.bootstrap
        AND c.definition=NEW.read_definition AND c.generation=NEW.coverage_generation
        AND c.after_home=NEW.coverage_after AND c.root=NEW.coverage_root
        AND (NEW.coverage_after=OLD.coverage_after+1 OR (
          -- Start at Source's own predecessor and require every corresponding
          -- bootstrap account, even if the Search frontier is already present.
          OLD.account_after=OLD.coverage_after AND search.public_filter_baseline_interval(
            c.partition_no,c.registration,c.bootstrap,OLD.coverage_after,NEW.coverage_after,
            OLD.coverage_root,NEW.coverage_root)
          AND (SELECT count(*) FROM semantic.public_filter_bootstrap_account a
            WHERE (a.partition_no,a.bootstrap)=(OLD.partition_no,OLD.bootstrap)
              AND a.account_partition>=OLD.coverage_after AND a.account_partition<NEW.coverage_after
          )=NEW.coverage_after-OLD.coverage_after))))
  THEN
    RAISE EXCEPTION 'Source seal requires its native contiguous coverage preparation' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_public_filter_creation_checkpoint() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE original semantic.public_filter_home_enrollment;
BEGIN
  IF OLD.consumer !~ '^public_filter_[0-9a-f]{32}$' THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  SELECT * INTO original FROM semantic.public_filter_home_enrollment
    WHERE (partition_no,bootstrap)=
      (OLD.partition_no,substring(OLD.consumer FROM 15)::uuid)
      AND creation_consumer=OLD.consumer;
  IF NOT FOUND THEN
    IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  IF TG_OP='DELETE' OR
    (NEW.partition_no,NEW.consumer,NEW.epoch,NEW.position)
      IS DISTINCT FROM (OLD.partition_no,OLD.consumer,OLD.epoch,OLD.position) THEN
    RAISE EXCEPTION 'Original public-filter creation pin is still retained'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $_$;

CREATE FUNCTION semantic.retain_public_filter_definition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.partition_no,NEW.read_definition,NEW.source_id,NEW.configuration,NEW.release_digest,
      NEW.capture_digest,NEW.capture,NEW.dependency_keys) IS DISTINCT FROM
     (OLD.partition_no,OLD.read_definition,OLD.source_id,OLD.configuration,OLD.release_digest,
      OLD.capture_digest,OLD.capture,OLD.dependency_keys)
     OR (OLD.coverage_keys IS NOT NULL AND NEW.coverage_keys IS DISTINCT FROM OLD.coverage_keys) THEN
    RAISE EXCEPTION 'Original public-filter definitions are immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_public_filter_enrollment_window() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Clearing live only completes delivery to enrolled readers. An unenrolled
  -- property also needs the last reduction, even after that delivery settles.
  IF TG_OP='DELETE' THEN
    IF OLD.property_transaction IS NOT NULL THEN
      RAISE EXCEPTION 'Retained catalogue property reduction' USING ERRCODE='23514';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='UPDATE' AND (NEW.partition_no,NEW.input_key) IS DISTINCT FROM (OLD.partition_no,OLD.input_key) THEN
    RAISE EXCEPTION 'Privacy input identity is immutable' USING ERRCODE='23514';
  END IF;
  IF starts_with(NEW.input_key,'["property",') THEN
    NEW.property_transaction := CASE
      WHEN TG_OP='INSERT' OR (NEW.owner_epoch,NEW.through_position,NEW.enqueue_revision)
          IS DISTINCT FROM (OLD.owner_epoch,OLD.through_position,OLD.enqueue_revision)
        THEN pg_current_xact_id()
      ELSE OLD.property_transaction END;
  ELSE
    NEW.property_transaction := NULL;
  END IF;
  IF TG_OP='INSERT' THEN RETURN NEW; END IF;
  IF OLD.captured_enrollment_generation IS NOT NULL
    AND coalesce(NEW.native_captured_enqueue,NEW.captured_revision) IS NOT NULL
    AND NEW.captured_enrollment_generation IS DISTINCT FROM OLD.captured_enrollment_generation THEN
    RAISE EXCEPTION 'Original Source enrollment window is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_public_filter_home_receipt() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF OLD.receipt IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Original public-filter home receipt is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.receipt IS NOT NULL AND
    (NOT NEW.complete OR NEW.creation_position IS NULL OR NEW.native_enqueue_revision IS NULL OR NEW.key_digest IS NULL)
  THEN
    RAISE EXCEPTION 'Incomplete public-filter home receipt' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_public_filter_key_generation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.enrollment_generation IS DISTINCT FROM OLD.enrollment_generation THEN
    RAISE EXCEPTION 'Original Source key enrollment generation is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_public_filter_population_start() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE observation_state text;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Original population starts are immutable' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  -- Erasure uses the original observation's admission lock. Unknown users,
  -- physical copies or children retain this cut, including expired leases.
  SELECT state INTO observation_state FROM search.public_filter_observation
    WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation) FOR UPDATE;
  IF observation_state IS NULL OR observation_state NOT IN ('closing','closed')
    OR EXISTS(SELECT 1 FROM search.public_filter_reference
      WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation))
    OR EXISTS(SELECT 1 FROM search.public_filter_pit
      WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation))
    OR EXISTS(SELECT 1 FROM search.public_filter_execution
      WHERE (partition_no,observation)=(OLD.partition_no,OLD.observation)) THEN
    RAISE EXCEPTION 'Original population start is still in use' USING ERRCODE='23514';
  END IF;
  RETURN OLD;
END $$;

CREATE FUNCTION semantic.retain_public_filter_publication() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF OLD.publication_job IS NOT NULL THEN
    IF TG_OP='DELETE' THEN
      RAISE EXCEPTION 'Original Source publication requires native retirement' USING ERRCODE='23514';
    END IF;
    IF (NEW.publication_job,NEW.publication_observation,NEW.publication_execution,
        NEW.bootstrap,NEW.read_definition,NEW.consumer,NEW.snapshot_kind,NEW.native_snapshot::text,
        NEW.owner_epoch,NEW.source_position,NEW.coverage_generation,NEW.coverage_root,NEW.coverage_sealed)
      IS DISTINCT FROM
       (OLD.publication_job,OLD.publication_observation,OLD.publication_execution,
        OLD.bootstrap,OLD.read_definition,OLD.consumer,OLD.snapshot_kind,OLD.native_snapshot::text,
        OLD.owner_epoch,OLD.source_position,OLD.coverage_generation,OLD.coverage_root,OLD.coverage_sealed) THEN
      RAISE EXCEPTION 'Original Source publication operands are immutable' USING ERRCODE='23514';
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF NEW.publication_job IS NOT NULL AND
    (NEW.snapshot_kind<>'prepared' OR NOT NEW.coverage_sealed
      OR NEW.state NOT IN ('begun','adopted','aborting','aborted')
      OR (NEW.queried IS NOT NULL AND NEW.queried<>NEW.publication_observation)) THEN
    RAISE EXCEPTION 'Source publication requires its original prepared observation' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_public_filter_publication_coverage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    -- Keep the scalar horizon at capture. A serving check never decodes or
    -- enumerates the original snapshot's active transactions.
    NEW.catalogue_xmin := CASE WHEN NEW.catalogue_lineage IS NOT NULL
      THEN pg_snapshot_xmin(NEW.native_snapshot) END;
    IF NEW.book_rank_predicate IS NOT NULL THEN
      RAISE EXCEPTION 'Book rank predicates must be derived on attachment' USING ERRCODE='23514';
    END IF;
    IF NEW.book_request_capture IS NOT NULL AND octet_length(NEW.book_request_capture)<=1048576 THEN
      SELECT shape.rank_predicate INTO NEW.book_rank_predicate
      FROM semantic.discovery_book_view_shape(NEW.book_request_capture,true) shape
      WHERE pg_column_size(shape.rank_predicate)<=4096;
    END IF;
  ELSIF NEW.coverage_publication IS DISTINCT FROM OLD.coverage_publication
    OR NEW.catalogue_lineage IS DISTINCT FROM OLD.catalogue_lineage
    OR NEW.catalogue_xmin IS DISTINCT FROM OLD.catalogue_xmin
    OR NEW.book_rank_predicate IS DISTINCT FROM OLD.book_rank_predicate
    OR NEW.book_withdrawals IS DISTINCT FROM OLD.book_withdrawals
    OR NEW.book_request_capture IS DISTINCT FROM OLD.book_request_capture THEN
    RAISE EXCEPTION 'Original publication coverage binding is immutable' USING ERRCODE='23514';
  END IF;
  -- A closed attempt keeps its terminal marker without retaining visitor literals.
  IF NEW.state='aborted' THEN
    NEW.book_request_capture := NULL;
    NEW.book_rank_predicate := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_public_filter_repair_ack() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.ack_after IS DISTINCT FROM OLD.ack_after AND EXISTS (
    SELECT FROM search.public_filter_coverage_preparation c WHERE c.bootstrap=OLD.bootstrap AND c.ack_protocol=1
  ) THEN
    IF OLD.ack_after<>0 OR NEW.ack_after<>4096 OR NEW.verified_home IS DISTINCT FROM OLD.verified_home OR
      NOT semantic.public_filter_committed_ack(OLD.bootstrap,OLD.execution,OLD.step,OLD.verified_binding) THEN
      RAISE EXCEPTION 'Source ACK requires the committed original receiver manifest'
        USING ERRCODE='23514', CONSTRAINT='public_filter_repair_ack_manifest';
    END IF;
    RETURN NEW;
  END IF;
  IF (OLD.verified_home IS NOT NULL AND NEW.verified_home IS DISTINCT FROM OLD.verified_home)
    OR NEW.ack_after<OLD.ack_after OR NEW.ack_after>OLD.ack_after+24
    OR (NEW.ack_after<>OLD.ack_after AND
      (NOT OLD.complete OR OLD.verified_root IS NULL OR OLD.verified_next IS NOT NULL)) THEN
    RAISE EXCEPTION 'Original repair window and contiguous ACK progress cannot be replaced'
      USING ERRCODE='23514';
  END IF;
  IF NEW.ack_after>OLD.ack_after AND NOT EXISTS (
    SELECT 1
    FROM semantic.public_filter_bootstrap cut
    JOIN core.partition p ON p.partition_no=cut.partition_no
    JOIN semantic.public_filter_home_enrollment e ON e.bootstrap=cut.bootstrap
    JOIN search.public_filter_coverage_home h
      ON (h.partition_no,h.registration,h.source_home)=(e.registration_partition,e.registration,e.partition_no)
    JOIN search.public_filter_coverage_baseline b
      ON (b.partition_no,b.registration,b.bootstrap,b.source_home)=
         (e.registration_partition,e.registration,e.bootstrap,e.partition_no)
    WHERE (cut.partition_no,cut.bootstrap)=(OLD.partition_no,OLD.bootstrap)
      AND cut.owner_epoch=p.epoch AND p.write_state='active' AND cut.state='adopted'
      AND e.partition_no>=OLD.ack_after AND e.partition_no<NEW.ack_after
      AND e.complete AND e.read_definition=cut.read_definition AND b.receipt=e.receipt
      AND h.source_epoch=e.owner_epoch AND h.baseline_bootstrap=e.bootstrap
      AND h.acknowledged_baseline=e.bootstrap AND h.acknowledged_position>=b.source_position
      AND h.acknowledged_observation=cut.queried AND h.acknowledged_execution=OLD.execution
      AND h.acknowledged_settlement IS NOT NULL
      AND h.acknowledged_native_enqueue>=b.native_enqueue_revision
      AND h.acknowledged_native_revision IS NOT DISTINCT FROM b.native_revision
      AND h.acknowledged_native_claim_revision IS NOT DISTINCT FROM b.native_claim_revision
    HAVING count(*)=NEW.ack_after-OLD.ack_after AND count(DISTINCT h.acknowledged_settlement)=1
  ) THEN
    RAISE EXCEPTION 'Contiguous Source ACK progress requires every original receiver receipt'
      USING ERRCODE='23514', CONSTRAINT='public_filter_repair_ack_receiver_prefix';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_public_filter_repair_verification() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE parent semantic.public_filter_repair_step;
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Original public-filter repair pages are immutable' USING ERRCODE='23514';
  END IF;
  IF (NEW.partition_no,NEW.bootstrap,NEW.execution,NEW.step,NEW.predecessor,NEW.state,
      NEW.complete,NEW.input_limit,NEW.receipt_protocol,NEW.repair_locator_digests)
    IS DISTINCT FROM
     (OLD.partition_no,OLD.bootstrap,OLD.execution,OLD.step,OLD.predecessor,OLD.state,
      OLD.complete,OLD.input_limit,OLD.receipt_protocol,OLD.repair_locator_digests) OR
    (OLD.verified_root IS NOT NULL AND
      (NEW.verified_binding,NEW.verified_root,NEW.verified_ordinal)
      IS DISTINCT FROM (OLD.verified_binding,OLD.verified_root,OLD.verified_ordinal)) OR
    (OLD.verified_next IS NOT NULL AND NEW.verified_next IS DISTINCT FROM OLD.verified_next) OR
    (OLD.complete AND NEW.verified_next IS NOT NULL)
  THEN
    RAISE EXCEPTION 'Original public-filter repair evidence is immutable' USING ERRCODE='23514';
  END IF;
  IF NEW.verified_root IS NOT NULL AND OLD.verified_root IS NULL THEN
    IF NEW.predecessor IS NULL THEN
      IF NEW.verified_ordinal<>1 THEN
        RAISE EXCEPTION 'Repair verification must begin at its original root' USING ERRCODE='23514';
      END IF;
    ELSE
      SELECT complete,verified_root,verified_binding,verified_next,verified_ordinal
      INTO parent.complete,parent.verified_root,parent.verified_binding,parent.verified_next,parent.verified_ordinal
      FROM semantic.public_filter_repair_step
      WHERE (partition_no,bootstrap,execution,step)=
        (NEW.partition_no,NEW.bootstrap,NEW.execution,NEW.predecessor);
      IF NOT FOUND OR parent.complete OR parent.verified_root IS NULL OR
        parent.verified_binding IS DISTINCT FROM NEW.verified_binding OR
        parent.verified_next IS DISTINCT FROM NEW.step OR
        NEW.verified_ordinal<>parent.verified_ordinal+1 THEN
        RAISE EXCEPTION 'Repair verification requires its contiguous original predecessor'
          USING ERRCODE='23514';
      END IF;
    END IF;
  END IF;
  IF NEW.verified_next IS NOT NULL AND OLD.verified_next IS NULL AND NOT EXISTS (
    SELECT 1 FROM semantic.public_filter_repair_step s
    WHERE (s.partition_no,s.bootstrap,s.execution,s.step,s.predecessor)=
      (NEW.partition_no,NEW.bootstrap,NEW.execution,NEW.verified_next,NEW.step)) THEN
    RAISE EXCEPTION 'Repair verification cannot branch or skip an original page' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.retain_revision_source_loss() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
BEGIN
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Revision source loss cannot be supplied' USING ERRCODE = '23514';
  END IF;
  IF NEW.source_unavailable IS DISTINCT FROM OLD.source_unavailable THEN
    RAISE EXCEPTION 'Revision source loss is immutable' USING ERRCODE = '23514';
  END IF;
  -- An agent self-reference is native attribution. An unrecognized source
  -- that loses its payload cannot prove the same origin.
  IF OLD.source->>'subject' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    AND OLD.source = jsonb_build_object('kind','agent','subject',OLD.source->>'subject')
  THEN RETURN NEW; END IF;
  NEW.source_unavailable := true;
  RETURN NEW;
END;
$_$;

CREATE FUNCTION semantic.seal_record_source_set(p_home integer, p_tx uuid, p_incarnation uuid) RETURNS void
    LANGUAGE plpgsql
    SET plan_cache_mode TO 'force_generic_plan'
    AS $_$
DECLARE owner semantic.record_source_set; n integer; calculated text; failure text;
BEGIN
 SELECT * INTO STRICT owner FROM semantic.record_source_set
 WHERE partition_no=p_home AND transaction_id=p_tx AND incarnation=p_incarnation FOR UPDATE;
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

CREATE FUNCTION semantic.search_agent_erased(r integer, id uuid) RETURNS boolean
    LANGUAGE sql STABLE STRICT PARALLEL SAFE
    AS $$
  SELECT CASE WHEN get_byte(uuid_send(id),6)>>4=8 THEN coalesce((
    SELECT true FROM access.erasure e WHERE e.route=r AND semantic.personal_agent_id(e.account_id)=id LIMIT 1
  ),false) ELSE false END
$$;

CREATE TABLE semantic.adoption (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    context_id uuid NOT NULL,
    head integer NOT NULL,
    mode text NOT NULL,
    selection jsonb NOT NULL,
    revision integer NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT adoption_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT adoption_head_check CHECK ((head >= 1)),
    CONSTRAINT adoption_mode_check CHECK ((mode = ANY (ARRAY['inherit'::text, 'replace'::text, 'suppress'::text]))),
    CONSTRAINT adoption_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT adoption_selection_check CHECK ((jsonb_typeof(selection) = 'array'::text)),
    CONSTRAINT adoption_selection_check1 CHECK ((jsonb_array_length(selection) <= 32)),
    CONSTRAINT adoption_selection_check2 CHECK ((NOT jsonb_path_exists(selection, '$[*]?(@."candidate".type() != "string" || @."rank" != "normal" && @."rank" != "preferred")'::jsonpath))),
    CONSTRAINT adoption_selection_check3 CHECK ((NOT jsonb_path_exists(selection, '$[*]?(!(exists (@."candidate")) || !(exists (@."rank")))'::jsonpath))),
    CONSTRAINT adoption_selection_objects_check CHECK ((NOT jsonb_path_exists(selection, 'strict $[*]?(@.type() != "object")'::jsonpath))),
    CONSTRAINT adoption_pkey PRIMARY KEY (route, subject_id, slot_id, context_id, head)
);

CREATE FUNCTION semantic.search_project_adoption(a semantic.adoption) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF a.context_id <> '00000000-0000-8000-8000-000000000000'::uuid THEN RETURN; END IF;
  -- Even an empty Global selection must fence older heads and compact replay.
  INSERT INTO semantic.search_selection_slot (route, subject_id, slot_id, head)
    VALUES (a.route, a.subject_id, a.slot_id, a.head)
    ON CONFLICT (route, subject_id, slot_id) DO UPDATE SET head = EXCLUDED.head
      WHERE semantic.search_selection_slot.head < EXCLUDED.head;
  IF NOT FOUND THEN RETURN; END IF;
  DELETE FROM semantic.search_selected WHERE route = a.route AND subject_id = a.subject_id AND slot_id = a.slot_id;
  IF a.mode <> 'replace' THEN RETURN; END IF;
  INSERT INTO semantic.search_selected
    (route, subject_id, slot_id, candidate_id, property, rank, ordinal, body, release, revision, source,
      relation, compact, active, log_seq)
    SELECT a.route, a.subject_id, a.slot_id, c.candidate_id, c.property, e.body->>'rank', e.ordinal,
      c.statement, c.release, c.revision, r.source, c.relation, false, true, 0
    FROM jsonb_array_elements(a.selection) WITH ORDINALITY AS e(body, ordinal)
    JOIN semantic.candidate c ON c.route = a.route AND c.subject_id = a.subject_id AND c.slot_id = a.slot_id
      AND c.candidate_id = (e.body->>'candidate')::uuid
    JOIN semantic.revision r ON r.route = a.route AND r.subject_id = a.subject_id AND r.revision = c.revision;
END;
$$;

CREATE TABLE semantic.fact (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    log_seq integer NOT NULL,
    operation text NOT NULL,
    kind text NOT NULL,
    language text,
    property text,
    statement_id uuid,
    body jsonb NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    release text,
    relation boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT fact_check CHECK ((((operation = 'expand'::text) AND (kind = 'statement'::text) AND (language IS NULL) AND (property IS NOT NULL) AND (statement_id IS NULL) AND (body = '{}'::jsonb)) OR ((operation <> 'expand'::text) AND (((kind = ANY (ARRAY['label'::text, 'description'::text, 'alias'::text])) AND (language IS NOT NULL) AND (property IS NULL) AND (statement_id IS NULL)) OR ((kind = 'statement'::text) AND (language IS NULL) AND (property IS NOT NULL) AND (statement_id IS NOT NULL)))))),
    CONSTRAINT fact_kind_check CHECK ((kind = ANY (ARRAY['label'::text, 'description'::text, 'alias'::text, 'statement'::text]))),
    CONSTRAINT fact_log_seq_check CHECK (((log_seq BETWEEN 1 AND 33) AND ((log_seq <> 33) OR (operation = 'expand'::text)))),
    CONSTRAINT fact_operation_check CHECK ((operation = ANY (ARRAY['assert'::text, 'retract'::text, 'expand'::text]))),
    CONSTRAINT fact_release_check CHECK ((((kind = 'statement'::text) AND (operation = 'assert'::text)) = (release IS NOT NULL))),
    CONSTRAINT fact_subject_route_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT fact_pkey PRIMARY KEY (route, subject_id, slot_id, log_seq)
);

CREATE FUNCTION semantic.search_project_fact(f semantic.fact) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE r semantic.revision%ROWTYPE;
BEGIN
  IF f.kind <> 'statement' THEN RETURN; END IF;
  IF f.operation = 'expand' THEN
    -- Only expanded slots have rows. Replaying expansion must preserve a later Global head.
    INSERT INTO semantic.search_selection_slot (route, subject_id, slot_id)
      VALUES (f.route, f.subject_id, f.slot_id) ON CONFLICT DO NOTHING;
    DELETE FROM semantic.search_selected WHERE route = f.route AND subject_id = f.subject_id
      AND slot_id = f.slot_id AND compact;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM semantic.search_selection_slot
    WHERE route = f.route AND subject_id = f.subject_id AND slot_id = f.slot_id) THEN RETURN; END IF;
  IF f.operation = 'retract' THEN
    INSERT INTO semantic.search_selection_retraction VALUES (f.route, f.subject_id, f.slot_id, f.statement_id, f.log_seq)
      ON CONFLICT (route, subject_id, slot_id, candidate_id) DO UPDATE
        SET log_seq = greatest(semantic.search_selection_retraction.log_seq, EXCLUDED.log_seq);
    UPDATE semantic.search_selected SET active = false, log_seq = f.log_seq
      WHERE route = f.route AND subject_id = f.subject_id AND slot_id = f.slot_id
        AND candidate_id = f.statement_id AND log_seq < f.log_seq;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM semantic.search_selection_retraction WHERE route = f.route AND subject_id = f.subject_id
    AND slot_id = f.slot_id AND candidate_id = f.statement_id AND log_seq >= f.log_seq) THEN RETURN; END IF;
  IF f.body->>'rank' NOT IN ('normal', 'preferred') THEN
    UPDATE semantic.search_selected SET active = false, log_seq = f.log_seq
      WHERE route = f.route AND subject_id = f.subject_id AND slot_id = f.slot_id
        AND candidate_id = f.statement_id AND log_seq < f.log_seq;
    RETURN;
  END IF;
  SELECT * INTO STRICT r FROM semantic.revision WHERE route = f.route AND subject_id = f.subject_id
    AND recorded_transaction_id = f.recorded_transaction_id;
  INSERT INTO semantic.search_selected
    (route, subject_id, slot_id, candidate_id, property, rank, ordinal, body, release, revision, source,
      relation, compact, active, log_seq)
    VALUES (f.route, f.subject_id, f.slot_id, f.statement_id, f.property, f.body->>'rank', f.log_seq,
      f.body, f.release, r.revision, r.source, f.relation, true, true, f.log_seq)
    ON CONFLICT (route, subject_id, slot_id, candidate_id) DO UPDATE
      SET active = true, log_seq = EXCLUDED.log_seq, body = EXCLUDED.body, rank = EXCLUDED.rank,
          ordinal = EXCLUDED.ordinal, release = EXCLUDED.release, revision = EXCLUDED.revision, source = EXCLUDED.source
      WHERE semantic.search_selected.log_seq < EXCLUDED.log_seq;
END;
$$;

CREATE FUNCTION semantic.search_project_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE f semantic.fact%ROWTYPE; a semantic.adoption%ROWTYPE;
BEGIN
  -- Serialize with the cold fold before reading any slot. New Subjects already have a state row.
  PERFORM 1 FROM semantic.search_selection_state WHERE route = NEW.route AND subject_id = NEW.subject_id FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO semantic.search_selection_state (route, subject_id)
      VALUES (NEW.route, NEW.subject_id) ON CONFLICT DO NOTHING;
    PERFORM 1 FROM semantic.search_selection_state WHERE route = NEW.route AND subject_id = NEW.subject_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'selection state changed during projection' USING ERRCODE = '40001'; END IF;
  END IF;
  IF TG_ARGV[0] = 'fact' THEN f := NEW; PERFORM semantic.search_project_fact(f);
  ELSE a := NEW; PERFORM semantic.search_project_adoption(a); END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.search_project_subject() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO semantic.search_selection_state (route, subject_id, ready, phase)
    VALUES (NEW.route, NEW.subject_id, true, 'done');
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.search_rebuild_one(r integer, s uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE state semantic.search_selection_state%ROWTYPE; f semantic.fact%ROWTYPE; a semantic.adoption%ROWTYPE;
BEGIN
  SELECT * INTO state FROM semantic.search_selection_state WHERE route = r AND subject_id = s FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO semantic.search_selection_state (route, subject_id)
      SELECT r, s FROM semantic.subject WHERE route = r AND subject_id = s ON CONFLICT DO NOTHING;
    SELECT * INTO state FROM semantic.search_selection_state WHERE route = r AND subject_id = s FOR UPDATE;
    IF NOT FOUND THEN RETURN false; END IF;
  END IF;
  IF state.ready THEN RETURN true; END IF;
  IF state.phase = 'facts' THEN
    SELECT * INTO f FROM semantic.fact WHERE route = r AND subject_id = s AND kind = 'statement'
      AND (slot_id, log_seq) > (state.after_slot, state.after_seq) ORDER BY slot_id, log_seq LIMIT 1;
    IF FOUND THEN
      PERFORM semantic.search_project_fact(f);
      UPDATE semantic.search_selection_state SET after_slot = f.slot_id, after_seq = f.log_seq WHERE route = r AND subject_id = s;
      RETURN false;
    END IF;
    UPDATE semantic.search_selection_state SET phase = 'adoptions', after_slot = '00000000-0000-0000-0000-000000000000',
      after_seq = 0 WHERE route = r AND subject_id = s;
    RETURN false;
  END IF;
  SELECT * INTO a FROM semantic.adoption WHERE route = r AND subject_id = s
    AND context_id = '00000000-0000-8000-8000-000000000000'::uuid
    AND (slot_id, head) > (state.after_slot, state.after_seq) ORDER BY slot_id, head LIMIT 1;
  IF FOUND THEN
    PERFORM semantic.search_project_adoption(a);
    UPDATE semantic.search_selection_state SET after_slot = a.slot_id, after_seq = a.head WHERE route = r AND subject_id = s;
    RETURN false;
  END IF;
  UPDATE semantic.search_selection_state SET ready = true, phase = 'done' WHERE route = r AND subject_id = s;
  RETURN true;
END;
$$;

CREATE FUNCTION semantic.selected_candidate_provenance(integer, uuid, uuid, uuid) RETURNS TABLE(source jsonb, revision integer)
    LANGUAGE sql STABLE ROWS 1
    AS $_$
  SELECT COALESCE(proposed.source, recorded.source), COALESCE(proposed.revision, recorded.revision)
  FROM (VALUES (1)) point(present)
  LEFT JOIN LATERAL (
    SELECT NULLIF(r.source, 'null'::jsonb) AS source, r.revision FROM semantic.candidate c
    JOIN semantic.revision r
      ON r.route = c.route AND r.subject_id = c.subject_id AND r.revision = c.revision
    WHERE c.route = $1 AND c.subject_id = $2 AND c.candidate_id = $3
    LIMIT 1
  ) proposed ON true
  LEFT JOIN LATERAL (
    SELECT NULLIF(r.source, 'null'::jsonb) AS source, r.revision FROM (
      (SELECT route, subject_id, recorded_transaction_id FROM semantic.fact
       WHERE proposed.source IS NULL AND $4 IS NOT NULL
         AND route = $1 AND subject_id = $2 AND slot_id = $4
         AND statement_id = $3 AND statement_id IS NOT NULL
         AND kind = 'statement' AND operation = 'assert'
       ORDER BY log_seq DESC LIMIT 1)
      UNION ALL
      (SELECT route, subject_id, recorded_transaction_id FROM semantic.fact
       WHERE proposed.source IS NULL AND $4 IS NULL
         AND route = $1 AND subject_id = $2
         AND statement_id = $3 AND statement_id IS NOT NULL
         AND kind = 'statement' AND operation = 'assert'
       ORDER BY log_seq DESC LIMIT 1)
    ) f
    JOIN LATERAL (
      SELECT r.source, r.revision FROM semantic.revision r
      WHERE r.route = f.route AND r.subject_id = f.subject_id AND r.recorded_transaction_id = f.recorded_transaction_id
      LIMIT 1
    ) r ON true
    LIMIT 1
  ) recorded ON true;
$_$;

CREATE FUNCTION semantic.stamp_subject_access_range_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.access_revisions:=semantic.subject_access_range_revisions_v1(NEW.first_home,NEW.end_home);
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.start_named_discovery_book_page(jsonb, bigint, text, text[], integer, integer, uuid, uuid, integer, text) RETURNS TABLE(proof jsonb)
    LANGUAGE plpgsql
    AS $_$
DECLARE
  member jsonb;
  v_page uuid;
  planned uuid;
BEGIN
  IF $8 IS NOT NULL THEN
    member := $1->0;
    v_page := (member->>'page_id')::uuid;
    IF current_setting('transaction_isolation') <> 'read committed'
       OR $5 IS DISTINCT FROM 1 OR jsonb_array_length($1) IS DISTINCT FROM 1
       OR v_page IS NULL OR v_page IS DISTINCT FROM (member->>'start_id')::uuid
       OR $9 IS NULL OR $10 IS NULL THEN
      RETURN;
    END IF;
    WITH locked AS MATERIALIZED (
      SELECT o.partition_no, o.observation, o.registration, r.definition, r.consumer
      FROM search.public_filter_observation o
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
      JOIN search.public_filter_reference f ON (f.partition_no,f.observation,f.token)=(o.partition_no,o.observation,$8)
      WHERE (o.partition_no,o.observation)=(0,member->>'observation')
        AND o.state='open' AND o.expires_at>$2 AND f.expires_at>$2 AND r.state='active'
        AND NOT EXISTS (
          SELECT 1 FROM search.public_filter_coverage_page p
          WHERE (p.partition_no,p.observation)=(o.partition_no,o.observation)
            AND (p.state IN ('planned','open','sealed') OR p.pending IS NOT NULL)
        )
      FOR UPDATE OF o FOR SHARE OF r,f
    )
    INSERT INTO search.public_filter_coverage_page
      (partition_no,id,observation,registration,definition,consumer,deadline,reference_token,
       boundary,boundary_consumed,boundary_window,ceiling,state,work)
    SELECT partition_no,v_page,observation,registration,definition,consumer,(member->>'deadline')::bigint,$8,
      NULL,0,NULL,$9,'planned',$10 FROM locked
    RETURNING id INTO planned;
    IF planned IS DISTINCT FROM v_page THEN RETURN; END IF;
  END IF;

  RETURN QUERY
  WITH width AS (SELECT $5::integer AS plans,$1::jsonb AS members), input AS MATERIALIZED (
    SELECT m.*,$2::bigint AS now,$3::text AS route_digest,$4::text[] AS catalogue_text_keys
    -- Composed Book pages have their own statement. This role binds exactly one observation.
    FROM width w CROSS JOIN LATERAL jsonb_to_record(w.members->0) m(slot integer,observation text,queried text,consumer text,
      physical_target text,incarnation text,execution_id text,start_id uuid,deadline bigint,page_id uuid,
      publication_job uuid,publication_bootstrap uuid,terminal_step uuid,terminal_root text)
    WHERE w.plans=1 AND jsonb_array_length(w.members)=1
  ),
  binding AS MATERIALIZED (
    SELECT i.slot,i.execution_id,i.start_id AS requested_start,i.deadline,o.partition_no,o.observation,o.registration,o.queried,o.covered,
      attached.consumer,attached.registered_definition AS definition,i.physical_target,attached.generation AS coverage_generation,
      i.incarnation,b.bootstrap,b.book_withdrawals,b.read_definition,b.consumer AS bootstrap_consumer,
      b.snapshot_kind,b.coverage_generation AS covered_generation,attached.coverage_root,
      attached.bootstrap AS coverage_bootstrap,attached.registration AS coverage_registration,

      pending_scope.keys AS pending_keys,
      false AS withdrawal_verified,false AS pending_verified,NULL::integer AS tag_change_keys,
      attached.source_id,attached.configuration,attached.owner_epoch,attached.route_digest,
      attached.release_digest,attached.capture,b.book_request_capture,attached.dependency_keys,attached.coverage_keys,
      -- Paged FINAL validates the tail as part of the ordered page_children.
      CASE WHEN pg.id IS NULL THEN e.execution END AS execution,
      CASE WHEN pg.id IS NULL THEN e.consumer_window END AS consumer_window,
      st.id AS start_id,st.start_generation,st.deadline AS start_deadline,
      pg.id AS page_id,pg.state AS page_state,pg.rounds AS page_rounds,pg.boundary,pg.boundary_consumed,pg.boundary_window,
      pg.charged AS page_charged,pg.ceiling AS page_ceiling,pg.tail AS page_tail,pg.tail_consumed
    -- Each observation names one row at every hop. Resolve those primary keys before evaluating
    -- the independent publication, lease and window witnesses on a fresh backend.
    FROM input i
    JOIN LATERAL (
      SELECT o.* FROM search.public_filter_observation o
      WHERE (o.partition_no,o.observation)=(0,i.observation) LIMIT 1
    ) o ON true
    JOIN LATERAL (
      SELECT b.* FROM semantic.public_filter_bootstrap b
      WHERE b.partition_no=0 AND b.bootstrap=
        CASE WHEN o.consumer_bootstrap ~ '^0:[0-9a-f-]{36}$' THEN substr(o.consumer_bootstrap,3)::uuid END LIMIT 1
    ) b ON true
    -- The original binding proves the same registration, target, Definition,
    -- Source and active owner in this START snapshot.
    JOIN LATERAL semantic.discovery_book_original_binding(
      i.physical_target,i.incarnation,o.registration,b.read_definition,b.coverage_publication
    ) attached ON b.book_request_capture IS NOT NULL
    CROSS JOIN LATERAL (
      SELECT attached.coverage_keys
        || CASE WHEN '["scope","catalogue-text"]'=ANY(attached.coverage_keys)
           THEN i.catalogue_text_keys ELSE '{}'::text[] END AS keys
    ) pending_scope

    LEFT JOIN LATERAL (
      SELECT e.* FROM search.public_filter_execution e
      WHERE (e.partition_no,e.observation,e.id)=(o.partition_no,o.observation,i.execution_id) LIMIT 1
    ) e ON true
    LEFT JOIN LATERAL (
      SELECT st.* FROM semantic.public_filter_population_start st
      WHERE st.partition_no=o.partition_no AND st.id=i.start_id LIMIT 1
    ) st ON true
    LEFT JOIN LATERAL (
      SELECT pg.* FROM search.public_filter_coverage_page pg
      WHERE (pg.partition_no,pg.id)=(o.partition_no,coalesce(i.page_id,e.page_id)) LIMIT 1
    ) pg ON true
    LEFT JOIN LATERAL (
      SELECT f.* FROM search.public_filter_reference f
      WHERE (f.partition_no,f.observation,f.token)=(pg.partition_no,pg.observation,pg.reference_token) AND f.expires_at>i.now LIMIT 1
    ) f ON true
    WHERE ((SELECT plans FROM width)=1 OR (pg.id IS NOT NULL AND pg.deadline=i.deadline AND pg.deadline>i.now
        AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL
        AND semantic.public_filter_native_json(attached.capture::jsonb)->'bookTypeList'='true'::jsonb))
      AND o.state='open' AND o.expires_at>i.now AND o.queried=i.queried
      AND attached.consumer=i.consumer
      AND b.coverage_publication IS NOT NULL AND b.book_withdrawals IS NULL AND b.bootstrap=$7::uuid AND b.snapshot_kind='pit' AND b.state='adopted' AND b.queried=o.observation AND b.owner_epoch=attached.owner_epoch AND b.coverage_generation IS NOT NULL
      AND b.book_request_capture IS NOT NULL AND o.observation='0:'||b.bootstrap::text
      AND attached.job=b.coverage_publication AND attached.generation>=b.coverage_generation
      AND b.coverage_generation>=attached.covered_generation
      AND CASE WHEN EXISTS (SELECT FROM core.subject_subscription_v1 WHERE bootstrap=attached.bootstrap)
        THEN EXISTS (SELECT FROM search.public_filter_original_home(o.partition_no,attached.registration,attached.bootstrap,4095)
          WHERE root=attached.coverage_root)
        ELSE true END
      AND attached.route_digest=i.route_digest AND attached.coverage_keys IS NOT NULL
      AND (EXISTS (SELECT 1 FROM semantic.definition_release WHERE route=0 AND digest=attached.release_digest)
        OR EXISTS (SELECT 1 FROM semantic.release_composite WHERE digest=attached.release_digest))
      AND (
        (i.publication_job IS NULL AND (i.execution_id IS NULL OR
          (e.id IS NOT NULL AND st.id IS NOT NULL
           AND (st.registration,st.observation,st.bootstrap,st.read_definition,st.consumer,
                st.covered_generation,st.owner_epoch)=
               (o.registration,o.observation,b.bootstrap,b.read_definition,attached.consumer,b.coverage_generation,attached.owner_epoch))))
        OR EXISTS (
          SELECT 1 FROM semantic.public_filter_repair_step seal
          WHERE (seal.partition_no,seal.bootstrap,seal.execution,seal.step)=(0,b.bootstrap,e.id,i.terminal_step)
          AND i.publication_job=b.publication_job AND i.publication_bootstrap=b.bootstrap
            AND b.publication_observation=o.observation AND b.publication_execution=e.id
            AND b.snapshot_kind='prepared' AND e.page_id IS NULL AND e.consumer_window IS NULL
            AND seal.complete AND seal.verified_root=i.terminal_root AND seal.verified_next IS NULL AND seal.ack_after=4096
        )
      )
      AND ((pg.id IS NULL AND i.page_id IS NULL AND e.page_id IS NULL)
        OR ((pg.observation,pg.registration,pg.definition,pg.consumer)=
          (o.observation,o.registration,attached.registered_definition,attached.consumer)
          AND f.token IS NOT NULL
          AND ((i.execution_id IS NULL AND pg.id=i.start_id
            AND pg.state='planned' AND pg.deadline=i.deadline AND pg.rounds=0 AND pg.pending IS NULL)
          OR (i.execution_id IS NOT NULL AND pg.id=st.id AND pg.state IN ('sealed','finished')
            AND pg.pending IS NULL AND pg.tail=e.id AND pg.tail_consumed IS NOT NULL AND pg.rounds BETWEEN 1 AND 3))))
  ), scopes AS MATERIALIZED (
    -- Compare the controls resolved from every immutable child. In particular, a
    -- newer covered cut or a different withdrawal proof cannot stand in for an older one.
    SELECT DISTINCT partition_no,coverage_registration,coverage_bootstrap,coverage_root,coverage_generation,owner_epoch,
      covered_generation,start_generation,book_withdrawals,pending_keys,withdrawal_verified,pending_verified,
      least(covered_generation,coalesce(start_generation,covered_generation)) AS since
    FROM binding
  ), population AS MATERIALIZED (
    SELECT scope.* FROM scopes scope WHERE (SELECT count(*) FROM scopes)=1
      AND (SELECT count(*) FROM binding)=(SELECT plans FROM width)
      -- Book PIT plans retain min(600,6*slots+3), whose integer quotient by six is slots.
      AND ((SELECT plans FROM width)=1 OR (SELECT sum(page_ceiling/6) FROM binding)<=$6::integer)
      -- A withdrawn ID can be completely absent from the PIT. Its original home
      -- still participates in the independent start and final owner checks.
      /* semantic.book-withdrawals */
      AND CASE WHEN scope.withdrawal_verified THEN true ELSE NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(scope.book_withdrawals) w(home integer,epoch integer,route integer,id uuid,visibility text,revision text)
        LEFT JOIN core.partition owner ON owner.partition_no=w.home
        LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=w.home
        LEFT JOIN semantic.subject s ON (s.route,s.subject_id)=(w.route,w.id)
        WHERE owner.write_state IS DISTINCT FROM 'active' OR owner.epoch IS DISTINCT FROM w.epoch
          OR n.owner_epoch IS DISTINCT FROM w.epoch OR n.population_fenced IS DISTINCT FROM false
          OR s.visibility IS DISTINCT FROM w.visibility OR s.security_revision::text IS DISTINCT FROM w.revision
      ) END
      /* semantic.end-book-withdrawals */
  ), pending AS MATERIALIZED (
    -- The exact complete compiler closure is persisted by the original definition
    -- writer. LIMIT precedes every receiver-summary or own-row lookup.
    SELECT 1 FROM population scope
    WHERE CASE WHEN scope.pending_verified THEN false ELSE EXISTS (
      SELECT 1 FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(scope.pending_keys)
    ) END
  ), fenced AS MATERIALIZED (
    SELECT 1 WHERE CASE
      WHEN EXISTS(SELECT 1 FROM pending) OR EXISTS(SELECT 1 FROM population WHERE withdrawal_verified) THEN false
      ELSE EXISTS(SELECT 1 FROM semantic.public_filter_privacy_head WHERE population_fenced)
    END
  ), behind AS MATERIALIZED (
    SELECT h.source_home,h.source_epoch FROM (SELECT * FROM population WHERE NOT withdrawal_verified) b
    CROSS JOIN LATERAL (
      SELECT source_home,source_epoch FROM semantic.public_filter_effective_homes(
        b.coverage_registration,b.coverage_bootstrap,NULL,CASE WHEN b.book_withdrawals IS NULL THEN 1 ELSE 9 END) h
      WHERE semantic.public_filter_book_withdrawal_covers(h,b.coverage_bootstrap,b.book_withdrawals) IS NOT TRUE
      ORDER BY source_home LIMIT 1
    ) h WHERE NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
  ), changed AS MATERIALIZED (
    SELECT h.source_home,h.source_epoch FROM population b
    CROSS JOIN LATERAL (
      SELECT source_home,source_epoch FROM search.public_filter_first_change_v1(b.coverage_registration,b.since) h
    ) h WHERE NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
      AND NOT EXISTS(SELECT 1 FROM behind)
  ), heads AS MATERIALIZED (
    SELECT 'pending'::text AS phase,h.source_home,h.source_epoch,
      n.owner_epoch AS current_epoch,n.position::text,n.population_fenced
    FROM behind h LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=h.source_home
    UNION ALL
    SELECT 'changed',h.source_home,h.source_epoch,n.owner_epoch,n.position::text,n.population_fenced
    FROM changed h LEFT JOIN semantic.public_filter_privacy_head n ON n.partition_no=h.source_home
  )
  , checked AS MATERIALIZED (
         SELECT b.*,NOT EXISTS(SELECT 1 FROM pending) AND NOT EXISTS(SELECT 1 FROM fenced)
           AND NOT EXISTS(SELECT 1 FROM heads) AS admitted,'[]'::jsonb AS page_children,
           0 AS own_homes,false AS own_book_baseline_lookup,false AS own_book_baseline_used,
      false AS own_book_head_lookup,0 AS own_book_heads_reused,0 AS own_subjects,0 AS own_births
         FROM binding b WHERE b.execution_id IS NULL AND EXISTS(SELECT 1 FROM population)
       )
  , inserted AS (
    INSERT INTO semantic.public_filter_population_start
      (partition_no,id,registration,observation,bootstrap,read_definition,consumer,
       covered_generation,start_generation,owner_epoch,deadline)
    SELECT partition_no,requested_start,registration,observation,bootstrap,read_definition,consumer,
      covered_generation,coverage_generation,owner_epoch,deadline FROM checked WHERE admitted AND execution_id IS NULL
    RETURNING id
  ), started_page AS (
    UPDATE search.public_filter_coverage_page pg SET state='open',revision=revision+1
    FROM inserted i WHERE (pg.partition_no,pg.id)=(0,i.id) AND pg.state='planned'
    RETURNING pg.id
  ), finished_page AS (
    UPDATE search.public_filter_coverage_page pg SET state='finished',revision=revision+1
    FROM checked b WHERE (pg.partition_no,pg.id)=(b.partition_no,b.page_id)
      AND b.admitted AND b.execution_id IS NOT NULL AND pg.state='sealed'
    RETURNING pg.id
  )
  , receipt AS (
  SELECT b.*,EXISTS(SELECT 1 FROM pending) AS pending,EXISTS(SELECT 1 FROM fenced) AS fenced,
    i.id::text AS inserted_start,s.id::text AS started_page,f.id::text AS finished_page,
    coalesce((SELECT jsonb_agg(to_jsonb(h)) FROM heads h),'[]'::jsonb) AS heads
  FROM checked b LEFT JOIN inserted i ON i.id=b.requested_start
  LEFT JOIN started_page s ON s.id=b.page_id LEFT JOIN finished_page f ON f.id=b.page_id
  ORDER BY b.slot
  )
  SELECT to_jsonb(r) || jsonb_build_object(
    'deadline',r.deadline::text,
    'coverage_generation',r.coverage_generation::text,
    'covered_generation',r.covered_generation::text,
    'start_generation',r.start_generation::text,
    'start_deadline',r.start_deadline::text
  ) FROM receipt r;
END;
$_$;

CREATE FUNCTION semantic.subject_access_cut_v1(wanted_bootstrap uuid, wanted_home integer) RETURNS TABLE(birth bigint, home integer, epoch integer, generation uuid, command_base bigint, privacy_base bigint, account_revision bigint, claim_revision bigint, enqueue_revision bigint, receipt text, command_head bigint, privacy_head bigint)
    LANGUAGE sql STABLE
    AS $$
  SELECT s.birth,h.home,h.epoch,h.generation,(cut->>'command')::bigint,(cut->>'privacy')::bigint,
    (cut->>'account')::bigint,(cut->>'claim')::bigint,(cut->>'enqueue')::bigint,cut->>'receipt',
    h.command_base,h.privacy_base
  FROM core.subject_subscription_v1 s
  JOIN core.subject_retention_domain d ON d.singleton AND NOT d.fenced AND
    (s.registration_generation,s.restore_generation)=(d.registration_generation,d.restore_generation)
  JOIN LATERAL (SELECT * FROM search.generation_publication
    WHERE (partition_no,job,physical_target,consumer)=(0,s.job,s.physical_target,s.consumer) LIMIT 1) j ON (j.physical_target,j.native_incarnation,j.consumer,j.generation)=
    (s.physical_target,s.incarnation,s.consumer,s.generation) AND j.family='subjects' AND j.source_home=0
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,s.physical_target,s.incarnation)
  JOIN semantic.public_filter_source src ON (src.partition_no,src.source_id,src.configuration)=(0,s.source_id,s.configuration)
  JOIN core.partition reg ON reg.partition_no=0 AND reg.write_state='active' AND reg.epoch=src.owner_epoch
  JOIN LATERAL (SELECT * FROM semantic.public_filter_read_definition
    WHERE (partition_no,read_definition)=(0,s.definition) LIMIT 1) def ON (def.source_id,def.configuration,def.release_digest)=
    (s.source_id,s.configuration,s.meaning)
  CROSS JOIN LATERAL (SELECT * FROM semantic.subject_access_page_v1 p
    WHERE p.birth=s.birth AND p.first_home<=wanted_home ORDER BY p.first_home DESC LIMIT 1) page
  JOIN core.subject_retention_page_v1 p ON (p.birth,p.first_home,p.end_home)=(page.birth,page.first_home,page.end_home)
  CROSS JOIN LATERAL (SELECT page.cuts->(wanted_home-page.first_home) AS cut) entry
  CROSS JOIN core.subject_retention_heads_v1(wanted_home) h
  CROSS JOIN LATERAL semantic.subject_access_heads_v1(wanted_home,h.epoch) a
  LEFT JOIN core.subject_cleanup_v1 permit ON permit.home=wanted_home
  WHERE s.bootstrap=wanted_bootstrap AND wanted_home>=0 AND wanted_home<page.end_home
    AND page.captured_xid IS DISTINCT FROM pg_current_xact_id_if_assigned()
    AND j.binding=jsonb_build_object('source',jsonb_build_object('id',src.source_id,'configuration',src.configuration,
      'epoch',src.owner_epoch,'partition',0),'readDefinition',s.definition,'meaning',jsonb_build_object('digest',s.meaning))
    AND cardinality(def.coverage_keys)=s.key_count AND octet_length(def.coverage_keys::text)<=16384
    AND def.coverage_keys=ARRAY(SELECT closure.input_key FROM (
      SELECT k.input_key FROM core.subject_subscription_key_v1 k WHERE k.birth=s.birth LIMIT 65
    ) closure ORDER BY closure.input_key)
    AND page.definition_digest=encode(sha256(convert_to(jsonb_build_array(def.capture_digest,def.coverage_keys)::text,
      'UTF8')),'hex')
    AND cut @> (p.cuts->(wanted_home-page.first_home))
    AND (cut->>'home',cut->>'epoch',cut->>'generation')=(h.home::text,h.epoch::text,h.generation::text)
    AND h.command_base >= (cut->>'command')::bigint AND h.privacy_base >= (cut->>'privacy')::bigint
    AND a.account_revision >= (cut->>'account')::bigint AND a.claim_revision >= (cut->>'claim')::bigint
    AND a.enqueue_revision >= (cut->>'enqueue')::bigint
    AND (a.enqueue_revision > (cut->>'enqueue')::bigint OR (a.account_revision,a.claim_revision)=
      ((cut->>'account')::bigint,(cut->>'claim')::bigint))
    AND (permit.home IS NULL OR ((permit.owner_epoch,permit.home_generation,permit.restore_generation)=
      (h.epoch,h.generation,h.restore) AND permit.command_through <= (cut->>'command')::bigint
      AND permit.privacy_through <= (cut->>'privacy')::bigint))
$$;

CREATE FUNCTION semantic.subject_access_definition_v1(member_birth bigint) RETURNS text
    LANGUAGE sql
    AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(def.capture_digest,def.coverage_keys)::text,'UTF8')),'hex')
  FROM core.subject_subscription_v1 s
  JOIN search.generation_publication j ON (j.partition_no,j.job,j.physical_target,j.native_incarnation,j.consumer,j.generation)=
    (0,s.job,s.physical_target,s.incarnation,s.consumer,s.generation)
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,s.physical_target,s.incarnation)
  JOIN semantic.public_filter_source src ON (src.partition_no,src.source_id,src.configuration)=(0,s.source_id,s.configuration)
  JOIN core.partition reg ON reg.partition_no=0 AND reg.write_state='active' AND reg.epoch=src.owner_epoch
  JOIN semantic.public_filter_read_definition def ON (def.partition_no,def.read_definition,def.source_id,def.configuration,
    def.release_digest)=(0,s.definition,s.source_id,s.configuration,s.meaning)
  WHERE s.birth=member_birth AND j.family='subjects' AND j.source_home=0
    AND cardinality(def.coverage_keys)=s.key_count AND octet_length(def.coverage_keys::text)<=16384
    AND def.coverage_keys=ARRAY(SELECT closure.input_key FROM (
      SELECT k.input_key FROM core.subject_subscription_key_v1 k WHERE k.birth=s.birth LIMIT 65
    ) closure ORDER BY closure.input_key)
    AND j.binding=jsonb_build_object('source',jsonb_build_object('id',src.source_id,'configuration',src.configuration,
      'epoch',src.owner_epoch,'partition',0),'readDefinition',s.definition,'meaning',jsonb_build_object('digest',s.meaning))
  FOR SHARE OF j,t,src,def
$$;

CREATE FUNCTION semantic.subject_access_heads_v1(wanted_home integer, wanted_epoch integer) RETURNS TABLE(account_revision bigint, claim_revision bigint, enqueue_revision bigint)
    LANGUAGE sql STABLE
    AS $$
  SELECT a.revision,a.claim_revision,coalesce(p.enqueue_revision,0)
  FROM (SELECT partition_no,revision,claim_revision FROM access.account_discovery_population
    WHERE partition_no=wanted_home LIMIT 1) a
  LEFT JOIN LATERAL (SELECT partition_no,owner_epoch,native_revision,native_claim_revision,enqueue_revision
    FROM semantic.public_filter_privacy_pending
    WHERE (partition_no,input_key)=(a.partition_no,'["domain","accounts"]') LIMIT 1) p ON true
  WHERE a.revision>0 AND a.claim_revision>0
    AND (p.partition_no IS NULL OR (p.owner_epoch,p.native_revision,p.native_claim_revision)=
      (wanted_epoch,a.revision,a.claim_revision))
$$;

CREATE TABLE semantic.subject_access_page_v1 (
    birth bigint NOT NULL,
    first_home integer NOT NULL,
    end_home integer NOT NULL,
    cuts jsonb NOT NULL,
    definition_digest text NOT NULL,
    captured_xid xid8 NOT NULL,
    access_revisions uuid[],
    quiet_digest text,
    command_repair_stamp boolean DEFAULT true,
    CONSTRAINT subject_access_page_v1_check CHECK (((end_home <= 4096) AND (((end_home - first_home) >= 1) AND ((end_home - first_home) <= 32)))),
    CONSTRAINT subject_access_page_v1_check1 CHECK (((jsonb_typeof(cuts) = 'array'::text) AND (jsonb_array_length(cuts) = (end_home - first_home)))),
    CONSTRAINT subject_access_page_v1_pkey PRIMARY KEY (birth, first_home)
);

CREATE FUNCTION semantic.subject_access_range_current_v1(p semantic.subject_access_page_v1, lo integer, hi integer) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT CASE WHEN lo<p.first_home OR hi>p.end_home OR hi<=lo THEN false
    WHEN p.access_revisions=semantic.subject_access_range_revisions_v1(p.first_home,p.end_home) THEN true
    ELSE (SELECT count(*)=hi-lo FROM generate_series(lo,hi-1) i
      CROSS JOIN LATERAL (SELECT p.cuts->(i-p.first_home) AS cut) x
      CROSS JOIN LATERAL semantic.subject_access_heads_v1(i,(x.cut->>'epoch')::integer) a
      WHERE a.account_revision>=(x.cut->>'account')::bigint AND a.claim_revision>=(x.cut->>'claim')::bigint
        AND (a.enqueue_revision>(x.cut->>'enqueue')::bigint OR
          (a.enqueue_revision,a.account_revision,a.claim_revision)=((x.cut->>'enqueue')::bigint,
            (x.cut->>'account')::bigint,(x.cut->>'claim')::bigint))) END
$$;

CREATE FUNCTION semantic.subject_access_range_revisions_v1(lo integer, hi integer) RETURNS uuid[]
    LANGUAGE sql STABLE
    AS $$
  WITH bounds AS (
    SELECT lo/32*32 AS start_home,(hi-1)/32*32 AS final_home
    WHERE lo BETWEEN 0 AND 4095 AND hi BETWEEN 1 AND 4096 AND hi::bigint-lo BETWEEN 1 AND 32
  )
  SELECT CASE WHEN count(*)=(final_home-start_home)/32+1 THEN array_agg(r.revision ORDER BY h.home) END
  FROM bounds CROSS JOIN LATERAL generate_series(start_home,final_home,32) h(home)
  JOIN LATERAL (
    SELECT first_home,revision FROM semantic.subject_access_range_revision_v1
    WHERE first_home>=h.home ORDER BY first_home LIMIT 1
  ) r ON r.first_home=h.home
  GROUP BY start_home,final_home
$$;

CREATE FUNCTION semantic.subject_page_bootstrap_population() RETURNS trigger
    LANGUAGE plpgsql
    SET enable_seqscan TO 'off'
    AS $$
DECLARE
  original record;
  birth_xid xid;
BEGIN
  -- The first visible row need not be the first physical row. Inspect the
  -- same unfiltered source order as the bootstrap, stopping at a second key.
  IF TG_OP='UPDATE' AND NEW.visible=1 AND NEW.canonical_count=1
     AND nullif(current_setting('semantic.erasure_native_transaction',true),'') IS NOT NULL THEN
    birth_xid:=pg_current_xact_id()::xid;
    SELECT candidate.*,count(*) OVER () AS physical INTO original
    FROM (
      SELECT s.route,s.subject_id,s.recorded_transaction_id,s.visibility,s.xmin AS native_xid
      FROM semantic.subject s
      WHERE s.route>=NEW.partition_no*16 AND s.route<(NEW.partition_no+1)*16
      ORDER BY s.route,s.subject_id LIMIT 2
    ) candidate
    LIMIT 1;
    IF FOUND AND original.physical=1 AND original.native_xid=birth_xid AND original.visibility='visible'
       AND original.recorded_transaction_id::text=current_setting('semantic.erasure_native_transaction',true) THEN
      -- An initial Page is complete only after its components have been
      -- installed. Never rely on the empty ready point or a retained Page.
      PERFORM 1 FROM semantic.revision r, semantic.erasure_source_commit c, semantic.subject_page_publication p
      WHERE (r.route,r.subject_id,r.revision)=(original.route,original.subject_id,1)
        AND r.xmin=birth_xid AND r.kind='create' AND r.recorded_transaction_id=original.recorded_transaction_id
        AND (c.partition_no,c.transaction_id)=(NEW.partition_no,original.recorded_transaction_id)
        AND c.xmin=birth_xid
        AND (p.route,p.subject_id)=(original.route,original.subject_id) AND p.xmin=birth_xid
        AND p.generation=1 AND p.readiness='ready' AND p.change_position>0
        AND p.completed_position=p.change_position AND p.evidence='known';
      IF FOUND THEN RETURN NEW; END IF;
    END IF;
  END IF;
  UPDATE semantic.subject_page_bootstrap
  SET version=version+1, source_key=NULL, state='pending', available_at=now(), worker=NULL, lease_until=NULL
  WHERE partition_no=NEW.partition_no AND state='done';
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.subject_page_initial_changes(r integer, id uuid) RETURNS TABLE("position" bigint, change_id text, component_kind text, component_key text, digest text, effective_at timestamp with time zone)
    LANGUAGE sql STABLE STRICT ROWS 8
    AS $$
  SELECT ordinal,item->>'change_id',item->>'kind',item->>'key',item->>'digest',p.initial_effective_at
  FROM semantic.subject_page_publication p
  CROSS JOIN LATERAL jsonb_array_elements(p.initial_changes) WITH ORDINALITY AS items(item,ordinal)
  WHERE (p.route,p.subject_id)=(r,id)
$$;

CREATE FUNCTION semantic.subject_page_valid_witnesses(value jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT jsonb_typeof(value) = 'array' AND jsonb_array_length(value) <= 8
    AND (SELECT count(*) = count(DISTINCT (entry->>'kind', entry->>'key'))
         AND coalesce(bool_and(coalesce(entry->>'kind' IN ('fact','cover','relation')
             AND jsonb_typeof(entry->'key') = 'string', false)), true)
         FROM jsonb_array_elements(value) entry)
$$;

CREATE FUNCTION semantic.subject_page_work_home_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE home integer; delta integer;
BEGIN
  IF TG_TABLE_NAME='subject_page_bootstrap' THEN home := NEW.partition_no; ELSE home := NEW.route >> 4; END IF;
  delta := CASE WHEN NEW.state<>'done' THEN 1 ELSE 0 END;
  IF TG_OP='UPDATE' THEN delta := delta-CASE WHEN OLD.state<>'done' THEN 1 ELSE 0 END; END IF;
  IF delta<>0 THEN UPDATE semantic.subject_page_work_home SET pending=pending+delta WHERE partition_no=home; END IF;
  RETURN NEW;
END $$;

CREATE TABLE semantic.subject_privacy_fanout_v1 (
    partition_no integer NOT NULL,
    input_key text NOT NULL COLLATE pg_catalog."C",
    enqueue_revision bigint NOT NULL,
    owner_epoch integer NOT NULL,
    home_generation uuid NOT NULL,
    first_position bigint NOT NULL,
    through_position bigint NOT NULL,
    membership_revision bigint NOT NULL,
    after_birth bigint DEFAULT 0 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    captured_by xid8 DEFAULT pg_current_xact_id() NOT NULL,
    CONSTRAINT subject_privacy_fanout_v1_check CHECK ((through_position >= first_position)),
    CONSTRAINT subject_privacy_fanout_v1_check1 CHECK ((after_birth BETWEEN 0 AND membership_revision)),
    CONSTRAINT subject_privacy_fanout_v1_enqueue_revision_check CHECK ((enqueue_revision > 0)),
    CONSTRAINT subject_privacy_fanout_v1_first_position_check CHECK ((first_position > 0)),
    CONSTRAINT subject_privacy_fanout_v1_input_key_check CHECK ((input_key <> '["domain","accounts"]'::text)),
    CONSTRAINT subject_privacy_fanout_v1_membership_revision_check CHECK ((membership_revision >= 0)),
    CONSTRAINT subject_privacy_fanout_v1_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT subject_privacy_fanout_v1_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT subject_privacy_fanout_v1_pkey PRIMARY KEY (partition_no, input_key, enqueue_revision)
);

CREATE FUNCTION semantic.subject_privacy_member_base_v1(f semantic.subject_privacy_fanout_v1, member_birth bigint) RETURNS bigint
    LANGUAGE sql STABLE
    AS $$
  SELECT (cut.doc->>'privacy')::bigint
  FROM core.subject_subscription_v1 s JOIN core.subject_retention_domain d
    ON d.singleton AND (s.registration_generation,s.restore_generation)=(d.registration_generation,d.restore_generation)
  CROSS JOIN LATERAL (
    SELECT p.end_home,p.xmin,p.cuts->(f.partition_no-p.first_home) AS doc
    FROM core.subject_retention_page_v1 p
    WHERE p.birth=s.birth AND p.first_home<=f.partition_no
    ORDER BY p.first_home DESC LIMIT 1
  ) cut
  WHERE s.birth=member_birth AND s.birth<=f.membership_revision AND f.partition_no<cut.end_home
    AND cut.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
    AND (cut.doc->>'home',cut.doc->>'epoch',cut.doc->>'generation')=
        (f.partition_no::text,f.owner_epoch::text,f.home_generation::text)
$$;

CREATE FUNCTION semantic.subject_quiet_page_current_v1(p semantic.subject_access_page_v1) RETURNS boolean
    LANGUAGE sql STABLE STRICT
    AS $$
  WITH stamp AS MATERIALIZED (
    SELECT semantic.subject_access_range_revisions_v1(p.first_home,p.end_home) AS revisions
    WHERE p.quiet_digest IS NOT NULL
  )
  SELECT EXISTS (SELECT FROM stamp WHERE cardinality(revisions)=1 AND
    (p.access_revisions=revisions OR EXISTS (SELECT FROM semantic.subject_quiet_recheck_v1 q
      WHERE (q.birth,q.first_home,q.revision)=(p.birth,p.first_home,revisions[1]))))
$$;

CREATE FUNCTION semantic.subject_repair_page_current_v1(p semantic.subject_access_page_v1) RETURNS boolean
    LANGUAGE sql STABLE STRICT
    AS $$
  WITH stamp AS MATERIALIZED (
    SELECT semantic.subject_access_range_revisions_v1(p.first_home,p.end_home) AS revisions
    WHERE p.first_home%32=0 AND p.end_home=p.first_home+32
  )
  SELECT EXISTS (SELECT FROM stamp WHERE cardinality(revisions)=1 AND
    (((p.quiet_digest IS NOT NULL OR p.command_repair_stamp IS TRUE) AND p.access_revisions=revisions) OR EXISTS (SELECT FROM semantic.subject_quiet_recheck_v1 q
      WHERE (q.birth,q.first_home,q.revision)=(p.birth,p.first_home,revisions[1]))))
$$;

CREATE FUNCTION semantic.subject_source_consumer_v1(value jsonb) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT CASE jsonb_typeof(value) WHEN 'object' THEN
    jsonb_build_array('object',(SELECT coalesce(jsonb_agg(jsonb_build_array(k,
      semantic.subject_source_consumer_v1(v)) ORDER BY k COLLATE "C"),'[]'::jsonb) FROM jsonb_each(value) e(k,v)))
    ELSE jsonb_build_array('value',value) END
$$;

CREATE FUNCTION semantic.touch_identity_rating_repair_obligation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  home integer := (NEW.route / 16);
  marked integer;
BEGIN
  WITH picked AS (
    SELECT obligation_id
      FROM semantic.identity_rating_repair_obligation
     WHERE partition_no = home
       AND later_change = false
       AND state IN ('preparing', 'held', 'bound')
       AND originals ? NEW.original::text
     ORDER BY obligation_id
     LIMIT 64
  )
  UPDATE semantic.identity_rating_repair_obligation o
     SET later_change = true
    FROM picked
   WHERE o.partition_no = home
     AND o.obligation_id = picked.obligation_id;
  GET DIAGNOSTICS marked = ROW_COUNT;
  WITH prepared AS (
    SELECT prepare_id
      FROM semantic.identity_rating_repair_prepare
     WHERE partition_no = home
       AND later_change = false
       AND originals ? NEW.original::text
     ORDER BY prepare_id
     LIMIT 64
  )
  UPDATE semantic.identity_rating_repair_prepare p
     SET later_change = true
    FROM prepared
   WHERE p.partition_no = home
     AND p.prepare_id = prepared.prepare_id;
  IF marked = 64 THEN
    INSERT INTO semantic.identity_rating_repair_drain_head(partition_no, overflow, overflow_original)
    VALUES (home, true, NEW.original)
    ON CONFLICT (partition_no) DO UPDATE
      SET overflow = true, overflow_original = EXCLUDED.overflow_original;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.touch_title_input_home(home integer, member uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  writer xid8 := pg_current_xact_id();
  fresh uuid;
BEGIN
  IF home IS NULL OR home < 0 OR home > 4095 THEN
    RAISE EXCEPTION 'Invalid Semantic title-input home %', home USING ERRCODE='23514';
  END IF;

  -- Only a row owned by this full transaction can continue its initial
  -- Subject. A second key or a general mutation retires the exception
  -- without advancing the full clock twice. Rollback restores both.
  SELECT h.initial_subject INTO fresh FROM semantic.title_input_home_revision h
    WHERE h.partition_no=home AND h.writer_xid=writer AND h.xmin=writer::xid;
  IF FOUND THEN
    IF fresh IS NOT NULL AND fresh IS DISTINCT FROM member THEN
      UPDATE semantic.title_input_home_revision
        SET initial_subject=NULL,prior_revision=NULL WHERE partition_no=home;
    END IF;
    RETURN;
  END IF;

  UPDATE semantic.title_input_home_revision
     SET revision=revision+1,writer_xid=writer,initial_subject=NULL,prior_revision=NULL
   WHERE partition_no=home;
  -- All 4,096 homes are seeded before source writes. Recreating a lost
  -- clock here could make an old observation current again.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Missing Semantic title-input home %', home USING ERRCODE='23514';
  END IF;
END;
$$;

CREATE FUNCTION semantic.truncate_identity_basis_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_TABLE_NAME='partition' THEN
    UPDATE semantic.identity_home SET epoch=NULL,node=NULL,write_state=NULL,moved_to=NULL WHERE epoch IS NOT NULL;
  ELSIF TG_TABLE_NAME='identity_epoch_control' THEN
    UPDATE semantic.identity_home SET control_epoch=NULL,control_pending=false
    WHERE partition_no IN (SELECT partition_no FROM semantic.identity_epoch_control);
  ELSIF TG_TABLE_NAME='identity_epoch_group' THEN
    UPDATE semantic.identity_home SET group_pending=0,generation=generation+1
    WHERE partition_no IN (SELECT partition_no FROM semantic.identity_epoch_group);
  ELSE
    UPDATE semantic.identity_home SET generation=generation+1
    WHERE partition_no IN (SELECT route/16 FROM semantic.redirect);
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.try_original_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE packet record;
BEGIN
  IF nullif(current_setting('semantic.birth_receipt',true),'') IS NOT NULL THEN
    INSERT INTO semantic.erasure_delivery(partition_no,source_position,complete,original_transaction_id,original_epoch)
      SELECT partition_no,position,true,transaction_id,epoch FROM semantic.erasure_source_commit
      WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id
      ON CONFLICT (partition_no,source_position) DO NOTHING;
    IF NOT FOUND THEN
      -- Refused enrollment is still the producer's obligation. Publish all
      -- ordinary scalar roles before commit, including a possible continuation.
      SELECT p.account_id,p.continuation IS NOT NULL AS extra INTO packet
        FROM semantic.erasure_original p WHERE p.partition_no=NEW.partition_no AND p.transaction_id=NEW.transaction_id;
      IF FOUND THEN
        IF packet.extra THEN
          PERFORM semantic.expand_original_roles(NEW.partition_no,NEW.transaction_id,packet.account_id);
        END IF;
        PERFORM semantic.expand_original_roles(NEW.partition_no,NEW.transaction_id,packet.account_id);
        IF NOT FOUND OR EXISTS (SELECT FROM semantic.erasure_original
            WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id) THEN
          RAISE EXCEPTION 'Incomplete Semantic original fallback' USING ERRCODE='23514';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE FUNCTION semantic.update_identity_basis_shard() RETURNS trigger
    LANGUAGE plpgsql
    SET enable_seqscan TO 'off'
    AS $$
DECLARE
  movement boolean := (OLD.epoch,OLD.node,OLD.write_state,OLD.moved_to,OLD.control_epoch,OLD.generation)
    IS DISTINCT FROM (NEW.epoch,NEW.node,NEW.write_state,NEW.moved_to,NEW.control_epoch,NEW.generation);
BEGIN
  IF movement OR OLD.pending<>NEW.pending THEN
    UPDATE semantic.identity_basis_shard
    SET active_homes=active_homes + coalesce((NEW.write_state='active' AND NEW.control_epoch IS NOT NULL)::int,0)
                                  - coalesce((OLD.write_state='active' AND OLD.control_epoch IS NOT NULL)::int,0),
        pending=pending + (NEW.pending-OLD.pending),
        basis=CASE WHEN movement THEN sha256(basis || convert_to(jsonb_build_array(
          NEW.partition_no,NEW.epoch,NEW.node,NEW.write_state,NEW.moved_to,NEW.control_epoch,NEW.generation)::text,'UTF8'))
          ELSE basis END
    WHERE shard=NEW.partition_no % 64;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing identity basis shard'; END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.validate_context_role_enrollment() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM editorial.write_basis b JOIN core.partition p USING(partition_no)
   WHERE b.partition_no=NEW.route/16 AND b.transaction_id=NEW.enrollment_transaction
     AND b.epoch=NEW.epoch AND b.position=NEW.position AND p.epoch=b.epoch
     AND p.position=b.position AND p.write_state='active' AND b.xmin=pg_current_xact_id()::xid)
 OR NOT EXISTS(SELECT 1 FROM editorial.write_basis b
   WHERE b.partition_no=NEW.route/16 AND b.transaction_id=NEW.source_transaction)
 OR (NEW.grant_transaction IS NOT NULL AND NOT EXISTS(SELECT 1 FROM editorial.write_basis b
   WHERE b.partition_no=NEW.route/16 AND b.transaction_id=NEW.grant_transaction)) THEN
  RAISE EXCEPTION 'Context role enrollment lacks native same-home command provenance' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.validate_erasure_source_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 -- A Main projection is bound to the precise Account delivery and
 -- this transaction's actual derived Subject revision. No actor command,
 -- caller-selected Subject, detached role or uncommitted slot can qualify.
 IF NEW.main_source_position IS NOT NULL OR NEW.main_source_slot IS NOT NULL THEN
  IF NEW.agent_event AND NEW.main_source_position < NEW.position
   AND NOT EXISTS (SELECT FROM editorial.write_basis b
     WHERE (b.partition_no,b.transaction_id)=(NEW.partition_no,NEW.transaction_id))
   AND NOT EXISTS (SELECT FROM core.receipt q
     WHERE (q.partition_no,q.transaction_id)=(NEW.partition_no,NEW.transaction_id))
   AND EXISTS (
     SELECT FROM semantic.erasure_source_role r
     JOIN access.account a ON a.account_id=r.account_id AND a.route=
       get_byte(uuid_send(r.account_id),10)*256+get_byte(uuid_send(r.account_id),11)
     JOIN access.main_lifecycle_delivery d ON (d.partition_no,d.position)=(r.partition_no,a.main_source_position)
     JOIN access.main_lifecycle_checkpoint c ON c.partition_no=d.partition_no
       AND (c.source_epoch,c.revision)>=(d.source_epoch,d.revision)
     JOIN core.outbox origin ON (origin.partition_no,origin.position,origin.event_seq)=
       (d.partition_no,d.position,a.main_source_slot)
       AND (origin.epoch,origin.event_count)=(d.epoch,d.event_count)
       AND origin.type IN ('com.rezics.access.account-updated.v1','com.rezics.access.account-tombstoned.v1')
       AND origin.subject=a.account_id::text AND origin.data->>'accountId'=origin.subject
     JOIN semantic.subject s ON (s.route,s.subject_id)=(a.route,semantic.personal_agent_id(a.account_id))
     JOIN semantic.account_agent_subject l ON (l.route,l.subject_id,l.agent_id,l.account_id)=
       (s.route,s.subject_id,s.subject_id,a.account_id) AND NOT l.verified
     JOIN semantic.revision v ON (v.route,v.subject_id,v.revision)=(s.route,s.subject_id,s.current_revision)
       AND v.recorded_transaction_id=r.transaction_id AND v.kind IN ('create','identity')
     JOIN core.outbox o ON (o.partition_no,o.epoch,o.position,o.event_seq)=
       (r.partition_no,NEW.epoch,NEW.position,0)
     WHERE (r.partition_no,r.transaction_id,r.role)=(NEW.partition_no,NEW.transaction_id,'subject')
       AND a.route/16=r.partition_no AND (a.main_source_position,a.main_source_slot)=
         (NEW.main_source_position,NEW.main_source_slot)
       AND r.xmin=pg_current_xact_id()::xid AND v.xmin=r.xmin AND s.xmin=r.xmin AND o.xmin=r.xmin
       AND CASE WHEN a.state='deleted' THEN
         o.type='com.rezics.semantic.erasure.checkpoint.v1'
         AND o.event_count=1 AND o.data='{}'::jsonb AND o.subject IS NULL
       ELSE EXISTS (
         SELECT FROM core.outbox event WHERE (event.partition_no,event.epoch,event.position,event.event_seq)=
           (o.partition_no,o.epoch,o.position,o.event_count-1)
           AND event.xmin=r.xmin AND event.subject=s.subject_id::text AND event.data->>'id'=event.subject
           AND ((event.type='com.rezics.subject.created.v1' AND v.kind='create')
             OR (event.type='com.rezics.subject.revised.v1' AND v.kind='identity'
               AND event.data->>'revision'=v.revision::text))
       ) END
   ) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Invalid Main account agent projection' USING ERRCODE='23514';
 END IF;
 IF NEW.agent_event AND (
   NOT EXISTS (SELECT FROM editorial.write_basis b
     JOIN semantic.erasure_source_role r ON (r.partition_no,r.transaction_id,r.account_id,r.role)=
       (b.partition_no,b.transaction_id,b.principal_id,'subject')
     JOIN core.outbox o ON (o.partition_no,o.epoch,o.position,o.event_seq)=(b.partition_no,b.epoch,b.position,0)
     WHERE (b.partition_no,b.transaction_id,b.epoch,b.position)=(NEW.partition_no,NEW.transaction_id,NEW.epoch,NEW.position)
       AND b.client_id='semantic-account-agent' AND b.principal_kind='account'
       AND b.xmin=pg_current_xact_id()::xid AND r.xmin=b.xmin AND o.xmin=b.xmin)
   OR EXISTS (SELECT FROM core.receipt r WHERE (r.partition_no,r.transaction_id)=(NEW.partition_no,NEW.transaction_id))
 ) THEN RAISE EXCEPTION 'Invalid event-only account agent Source' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM editorial.write_basis b
   WHERE b.partition_no=NEW.partition_no AND b.transaction_id=NEW.transaction_id
     AND b.epoch=NEW.epoch AND b.position=NEW.position AND b.xmin=pg_current_xact_id()::xid) THEN
  RETURN NEW;
 END IF;
 IF EXISTS(SELECT 1 FROM semantic.identity_epoch_native_commit n
   WHERE n.partition_no=NEW.partition_no AND n.transaction_id=NEW.transaction_id
     AND n.epoch=NEW.epoch AND n.position=NEW.position AND n.xmin=pg_current_xact_id()::xid) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Semantic Source receipt lacks same-command native custody' USING ERRCODE='23514';
END; $$;

CREATE FUNCTION semantic.validate_identity_binding_consumer_birth() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.generation=OLD.generation THEN RETURN NEW; END IF;
 IF NEW.consumer_undo_generation IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM semantic.identity_epoch_receipt_claim c
  JOIN semantic.identity_epoch_receipt_claim_commit k USING(partition_no,receipt_key,generation)
  JOIN semantic.identity_epoch_native_commit n ON n.partition_no=k.partition_no
   AND n.transaction_id=k.transaction_id AND n.purpose='admission' AND n.xmin=k.xmin AND n.xmin=c.xmin
  WHERE c.partition_no=NEW.partition_no AND c.receipt_key=NEW.receipt_key AND c.generation=NEW.generation
   AND c.transaction_id=n.transaction_id AND n.transaction_id=NEW.consumer_undo_transaction_id
   AND c.xmin=pg_current_xact_id()::xid AND NEW.consumer_undo_generation=0
 ) THEN RAISE EXCEPTION 'identity_consumer_birth_not_native'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.validate_identity_epoch_source_image_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE destinations uuid[];image bytea;
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM semantic.identity_epoch_native_commit n
  JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
   AND p.write_state='active' AND p.position=n.position
  WHERE n.partition_no=NEW.partition_no AND n.transaction_id=NEW.transaction_id
   AND n.purpose='mapping' AND n.xmin::text=pg_current_xact_id()::xid::text
 ) THEN
  RAISE EXCEPTION 'Native source image lacks its committed command fence' USING ERRCODE='23514';
 END IF;
 SELECT array_agg(f.destination) INTO destinations FROM (
  SELECT destination FROM semantic.identity_epoch_mapping_fence
  WHERE route/16=NEW.partition_no AND transaction_id=NEW.transaction_id
   AND job_id=NEW.job_id AND job_epoch=NEW.job_epoch
  ORDER BY route,destination LIMIT 2
 ) f;
 IF cardinality(destinations) IS DISTINCT FROM 1 THEN
  RAISE EXCEPTION 'Native source image commit frame changed' USING ERRCODE='23514';
 END IF;
 IF (NEW.source_original IS NULL) IS DISTINCT FROM (NEW.source_action IS NULL)
  OR (NEW.source_action IS NOT NULL AND (NEW.source_action IS DISTINCT FROM 'source'
   OR NEW.source_original IS DISTINCT FROM destinations[1])) THEN
  RAISE EXCEPTION 'Native source effect stamp does not match its frame' USING ERRCODE='23514';
 END IF;
 image:=semantic.identity_epoch_source_image_v1(NEW.partition_no,destinations[1],NEW.transaction_id);
 IF NEW.source_image_version IS DISTINCT FROM 1::smallint OR image IS NULL
  OR image IS DISTINCT FROM NEW.source_image_digest THEN
  RAISE EXCEPTION 'Native source image changed before commit' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END; $$;

CREATE FUNCTION semantic.validate_identity_scope_consumer_fence() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM semantic.identity_scope_summary s
  JOIN semantic.identity_scope_attempt a USING(partition_no,source_key,scope_id,registration)
  JOIN semantic.identity_scope_completion c USING(partition_no,source_key,scope_id,registration,job_id,job_epoch)
  JOIN semantic.identity_epoch_native_commit n ON n.partition_no=s.partition_no
   AND n.transaction_id=NEW.transaction_id AND n.epoch=NEW.native_epoch
   AND n.position=NEW.native_position AND n.purpose='identity-scope-finish'
  JOIN semantic.identity_scope_consumer_fence f ON f.partition_no=NEW.partition_no
   AND f.source_key=NEW.source_key AND f.scope_id=NEW.scope_id AND f.registration=NEW.registration
   AND f.job_id=NEW.job_id AND f.job_epoch=NEW.job_epoch AND f.xmin=n.xmin
  JOIN semantic.identity_epoch_native_commit completed ON completed.partition_no=a.partition_no
   AND completed.transaction_id=a.transaction_id AND completed.purpose='identity-scope-finish'
   AND completed.xmin=a.xmin AND completed.xmin=c.xmin
   AND completed.epoch=n.epoch AND completed.position<n.position
  JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
   AND p.position>=n.position AND p.write_state='active' AND p.moved_to IS NULL
  WHERE s.partition_no=NEW.partition_no AND s.source_key=NEW.source_key AND s.scope_id=NEW.scope_id
   AND s.registration=NEW.registration AND s.capture_id=NEW.capture_id
   AND s.source->>'kind'='library' AND s.source->'identity'->>'scope'<>'public_output'
   AND (s.source->'identity'->>'ownerEpoch')::integer=n.epoch
   AND s.capture->>'kind'='library' AND s.scan_complete AND s.frontier->>'driver'='done'
   AND s.active=0 AND s.state IN ('ready','repair') AND a.state='finished' AND c.complete
   AND a.job_id=NEW.job_id AND a.job_epoch=NEW.job_epoch AND a.attempt=NEW.attempt
   AND c.capture_id=NEW.capture_id AND c.attempt=NEW.attempt
   AND c.source_generation=NEW.source_generation AND c.version=NEW.completion_version
   AND c.seal IS NOT NULL
 ) THEN RAISE EXCEPTION 'identity_scope_consumer_fence_not_native' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.validate_public_filter_creation_pin() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.complete AND (TG_OP='INSERT' OR OLD.receipt IS NULL) AND
    (NEW.creation_consumer IS DISTINCT FROM 'public_filter_' || replace(NEW.bootstrap::text,'-','')
      OR NOT EXISTS (
        SELECT 1 FROM core.consumer_checkpoint c
        WHERE c.partition_no=NEW.partition_no AND c.consumer=NEW.creation_consumer
          AND c.position<=NEW.creation_position
          AND (c.epoch IS NULL OR c.epoch=NEW.owner_epoch))) THEN
    RAISE EXCEPTION 'Original public-filter baseline requires its creation retention pin'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.validate_public_filter_repair_advance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.transaction_id IS NULL OR NEW.native_xid IS DISTINCT FROM pg_current_xact_id()
    OR NOT EXISTS (
      SELECT 1 FROM core.partition p
      WHERE p.partition_no = NEW.partition_no AND p.epoch = NEW.owner_epoch
        AND p.position = NEW.position AND p.write_state = 'active'
        AND p.xmin = pg_current_xact_id()::xid
    ) OR NOT EXISTS (
      SELECT 1 FROM core.outbox e
      WHERE e.partition_no = NEW.partition_no AND e.position = NEW.position
        AND e.epoch = NEW.owner_epoch AND e.event_seq = 0 AND e.event_count = 1
        AND e.type = 'com.rezics.semantic.public-source.advanced.v1'
        AND e.subject = NEW.subject_id::text
        AND e.data = jsonb_build_object('id',NEW.subject_id::text,
          'bootstrap',NEW.bootstrap::text,'execution',NEW.execution)
        AND e.xmin = pg_current_xact_id()::xid
    ) THEN
    RAISE EXCEPTION 'Public Source advancement lacks original same-command native custody'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION semantic.validate_public_output_accepted_binding() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM library.native_public_output_binding b
  JOIN semantic.identity_public_output_gate g ON g.partition_no=b.partition_no AND g.capture_id=b.capture_id
  WHERE b.partition_no=NEW.partition_no AND b.capture_id=NEW.capture_id AND b.hold_id=NEW.hold_id
   AND b.payload=NEW.binding AND b.binding_digest=NEW.binding_digest AND b.definition_digest=NEW.definition_digest
   AND b.xmin=pg_current_xact_id()::xid AND b.native_xid=pg_current_xact_id() AND g.xmin=b.xmin
   AND g.original_epoch=b.receiving_epoch AND g.receiving_epoch=b.receiving_epoch AND g.state='open' AND g.enrolled_count=0)
 THEN RAISE EXCEPTION 'public_output_accepted_requires_native_binding_and_gate'; END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION semantic.validate_public_output_gate_close() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.state='open' THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM semantic.identity_public_output_fence f
  JOIN semantic.identity_epoch_native_commit n ON n.partition_no=f.partition_no AND n.transaction_id=f.transaction_id
   AND n.epoch=f.native_epoch AND n.position=f.native_position
  JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch AND p.position=n.position
  JOIN core.outbox o ON o.partition_no=n.partition_no AND o.epoch=n.epoch AND o.position=n.position AND o.event_seq=0
  JOIN semantic.identity_public_output_gate g ON g.partition_no=f.partition_no AND g.capture_id=f.capture_id
  WHERE g.partition_no=NEW.partition_no AND g.capture_id=NEW.capture_id AND g.state=f.kind
   AND g.native_epoch=f.native_epoch AND g.native_position=f.native_position AND g.transaction_id=f.transaction_id
   AND g.xmin=f.xmin AND g.xmin=n.xmin AND n.xmin=o.xmin AND g.native_xid=pg_current_xact_id()
   AND g.receiving_epoch=g.original_epoch+1 AND p.write_state='active' AND p.moved_to IS NULL
   AND n.purpose=CASE f.kind WHEN 'applied' THEN 'identity-public-output-applied' ELSE 'identity-public-output-cancelled' END
   AND o.type='com.rezics.semantic.public-output.capture.v1')
 THEN RAISE EXCEPTION 'public_output_gate_requires_native_fence'; END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION semantic.validate_public_output_gate_origin() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM semantic.identity_public_output_accepted a
  JOIN library.native_public_output_binding b USING(partition_no,capture_id)
  JOIN semantic.identity_public_output_gate g USING(partition_no,capture_id)
  WHERE a.partition_no=NEW.partition_no AND a.capture_id=NEW.capture_id
   AND a.xmin=b.xmin AND a.xmin=g.xmin AND b.native_xid=pg_current_xact_id()
   AND g.state='open' AND g.original_epoch=b.receiving_epoch AND g.receiving_epoch=b.receiving_epoch AND g.enrolled_count=0)
 THEN RAISE EXCEPTION 'public_output_gate_requires_original_acceptance'; END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION semantic.validate_public_output_native() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE expected text;
BEGIN
 expected:=CASE TG_TABLE_NAME WHEN 'identity_public_output_subject_cut' THEN 'identity-scope-enrollment'
  WHEN 'identity_public_output_subject_release' THEN 'identity-scope-directory-release'
  WHEN 'identity_public_output_fence' THEN 'identity-public-output-' || (to_jsonb(NEW)->>'kind')
  WHEN 'identity_public_output_disposition' THEN 'identity-public-output-' || (to_jsonb(NEW)->>'kind')
  WHEN 'identity_public_output_transition' THEN 'identity-public-output-' || (to_jsonb(NEW)->>'kind')
  WHEN 'identity_public_output_stage' THEN 'identity-public-output-' || (to_jsonb(NEW)->>'kind')
  ELSE 'identity-public-output-capture' END;
 IF NOT EXISTS (SELECT 1 FROM semantic.identity_epoch_native_commit n
  JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch AND p.position=n.position
  JOIN core.outbox o ON o.partition_no=n.partition_no AND o.epoch=n.epoch AND o.position=n.position AND o.event_seq=0
  WHERE (n.partition_no,n.transaction_id,n.epoch,n.position)=
   (NEW.partition_no,NEW.transaction_id,NEW.native_epoch,NEW.native_position)
   AND n.purpose=expected AND n.xmin=pg_current_xact_id()::xid AND o.xmin=n.xmin
   AND p.write_state='active' AND p.moved_to IS NULL AND o.type='com.rezics.semantic.public-output.capture.v1')
 THEN RAISE EXCEPTION 'public_output_capture_not_native' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.validate_public_output_transition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM semantic.identity_public_output_stage s
  JOIN semantic.identity_public_output_disposition d USING(partition_no,capture_id,hold_id,binding_digest,kind,native_epoch,native_position,transaction_id)
  JOIN semantic.identity_public_output_transition t USING(partition_no,capture_id,kind,native_epoch,native_position,transaction_id)
  JOIN semantic.identity_public_output_accepted a USING(partition_no,capture_id)
  JOIN semantic.identity_public_output_gate g USING(partition_no,capture_id)
  JOIN library.native_public_output_transition nt ON nt.partition_no=s.partition_no AND nt.capture_id=s.capture_id
   AND nt.hold_id=s.hold_id AND nt.binding_digest=s.binding_digest AND nt.transaction_id=s.transaction_id
   AND nt.epoch=s.native_epoch AND nt.position=s.native_position AND nt.kind=s.kind AND nt.purpose=s.purpose
  JOIN library.native_public_output_hold h ON h.partition_no=s.partition_no AND h.hold_id=s.hold_id
  JOIN library.native_public_output_receiving r ON r.partition_no=s.partition_no AND r.capture_id=s.capture_id
  LEFT JOIN library.native_public_output_hold k ON k.partition_no=s.partition_no AND k.hold_id=s.successor_hold_id
  LEFT JOIN semantic.identity_public_output_seal seal ON seal.partition_no=s.partition_no AND seal.capture_id=s.capture_id
  JOIN semantic.identity_public_output_progress progress ON progress.partition_no=s.partition_no AND progress.capture_id=s.capture_id
  WHERE s.partition_no=NEW.partition_no AND s.capture_id=NEW.capture_id AND s.native_xid=pg_current_xact_id()
   AND s.xmin=d.xmin AND s.xmin=t.xmin AND s.xmin=nt.xmin AND nt.native_xid=s.native_xid
   AND a.hold_id=s.hold_id AND a.binding_digest=s.binding_digest AND a.native_epoch=s.native_epoch
   AND s.original_receiving_epoch=(a.binding->'tuple'->'identity'->>'receivingEpoch')::bigint
   AND g.state=s.kind AND g.enrolled_count=0 AND g.receiving_epoch=s.original_receiving_epoch+1
   AND r.state=s.kind AND r.receiving_epoch=g.receiving_epoch AND r.transaction_id=s.transaction_id
   AND h.role='predecessor' AND h.consumed_by=s.transaction_id AND h.xmin=s.xmin
   AND t.successor_hold_id IS NOT DISTINCT FROM s.successor_hold_id
   AND nt.successor_hold_id IS NOT DISTINCT FROM s.successor_hold_id
   AND d.manifest_digest IS NOT DISTINCT FROM s.manifest_digest AND d.seal_transaction_id IS NOT DISTINCT FROM s.seal_transaction_id
   AND ((s.kind='applied' AND k.role='successor' AND k.capture_id=s.capture_id AND k.consumed_by IS NULL
     AND k.transaction_id=s.transaction_id AND k.native_xid=s.native_xid AND k.xmin=s.xmin
     AND seal.manifest_digest=s.manifest_digest AND seal.transaction_id=s.seal_transaction_id)
    OR (s.kind='cancelled' AND nt.cancellation_epoch=s.cancellation_epoch
      AND s.cancellation_epoch=g.receiving_epoch
      AND progress.closure_after>=progress.version+CASE WHEN progress.pending IS NULL THEN 0 ELSE 1 END)))
 THEN RAISE EXCEPTION 'public_output_disposition_without_atomic_transition' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION semantic.validate_record_deletion_commit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.deletion_generation=OLD.deletion_generation THEN RETURN NEW; END IF;
 INSERT INTO semantic.record_retention_commit(route,subject_id,candidate_id,deletion_generation,
   transaction_id,epoch,position,deleted_at,purge_after)
 SELECT NEW.route,NEW.subject_id,NEW.candidate_id,NEW.deletion_generation,b.transaction_id,b.epoch,b.position,
   NEW.deleted_at,NEW.purge_after FROM editorial.write_basis b WHERE b.partition_no=NEW.route/16
   AND b.transaction_id=NEW.deletion_transaction_id AND b.xmin=pg_current_xact_id()::xid;
 IF NOT FOUND THEN RAISE EXCEPTION 'record_deletion_requires_same_native_commit'; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION semantic.verify_subject_quiet_recheck_v1() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p semantic.subject_access_page_v1;
BEGIN
  SELECT * INTO STRICT p FROM semantic.subject_access_page_v1 WHERE (birth,first_home)=(NEW.birth,NEW.first_home);
  IF p.first_home%32<>0 OR p.end_home<>p.first_home+32 THEN
    RAISE EXCEPTION 'Missing aligned Subject interval'; END IF;
  SELECT revision INTO STRICT NEW.revision
    FROM unnest(semantic.subject_access_range_revisions_v1(p.first_home,p.end_home)) revision;
  IF semantic.capture_subject_access_page_v1(p.birth,p.first_home,p.end_home) IS DISTINCT FROM p.cuts
    THEN RAISE EXCEPTION 'Subject interval changed'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION semantic.wake_relation_publication_scan() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  requires_order boolean;
  affected record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    affected := OLD;
    requires_order := true;
  ELSE
    affected := NEW;
    IF TG_TABLE_NAME = 'candidate' THEN
      IF NOT NEW.erasure_private OR OLD.erasure_private THEN RETURN NULL; END IF;
      requires_order := true;
    ELSE
      IF TG_OP = 'UPDATE' AND OLD.state = NEW.state THEN RETURN NULL; END IF;
      requires_order := NEW.state IN ('purging', 'purged');
    END IF;
  END IF;
  UPDATE semantic.relation_publication_scan_deferred AS deferred
  SET wake_revision = deferred.wake_revision + 1, requires_ordered = deferred.requires_ordered OR requires_order
  FROM semantic.relation_publication AS publication
  WHERE (deferred.partition_no, deferred.holder_id) = (affected.route / 16, affected.subject_id)
    AND (publication.partition_no, publication.origin_epoch, publication.origin_position) =
        (deferred.partition_no, deferred.origin_epoch, deferred.deferred_position)
    AND EXISTS (
      SELECT FROM jsonb_array_elements(publication.origin_input -> 'changes') AS item
      WHERE item ->> 'statement' = affected.candidate_id::text
        AND affected.candidate_id <> ALL(publication.withdrawn_candidates)
    );
  RETURN NULL;
END;
$$;

CREATE FUNCTION semantic.write_initial_book_body(p_home integer, p_route integer, p_subject uuid, p_tx uuid, p_incarnation uuid, p_members jsonb, p_facts jsonb, p_routes integer[], p_targets uuid[], p_homes integer[], p_candidates uuid[]) RETURNS TABLE(generation text, readiness text, change_position text, completed_position text, public_effective_at text, evidence text, witnesses jsonb, direct boolean)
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
        WHERE (s.partition_no,s.transaction_id,s.incarnation)=(p_home,p_tx,p_incarnation)
          AND s.initial_sources IS NULL AND NOT s.sealed AND s.native_xid=pg_current_xact_id()::text
          AND NOT EXISTS(SELECT FROM semantic.record_source_set_member m
                         WHERE (m.partition_no,m.transaction_id)=(p_home,p_tx));
      IF NOT FOUND THEN initial:=NULL; END IF;
    END IF;
    IF initial IS NULL THEN
      PERFORM semantic.append_record_source_set(p_home,p_tx,p_incarnation,p_members);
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
  PERFORM semantic.seal_record_source_set(p_home,p_tx,p_incarnation);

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

CREATE FUNCTION semantic.write_initial_subject_label_body(p_route integer, p_subject uuid, p_tx uuid, p_incarnation uuid, p_members jsonb, p_slot uuid, p_log_seq integer, p_language text, p_body jsonb, p_digest text, p_time timestamp with time zone, p_ordered boolean) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE
  home integer := p_route / 16;
  publication jsonb;
  seeded_book boolean := current_setting('semantic.canonical_book_birth',true)=p_subject::text;
  previous_subject text;
  counted boolean := false;
BEGIN
  PERFORM semantic.append_record_source_set(home, p_tx, p_incarnation, p_members);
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
    IF current_setting('semantic.book_birth_home',true)=p_subject::text||':'||p_tx::text||':mapping' THEN
      UPDATE semantic.partition_subjects
        SET canonical_count=canonical_count+1, canonical_generation=canonical_generation+2, visible=visible+1
        WHERE partition_no=home;
      IF NOT FOUND THEN RAISE EXCEPTION 'Deferred Book home is missing'; END IF;
      PERFORM set_config('semantic.book_birth_home','',true);
    ELSE
      UPDATE semantic.partition_subjects SET visible = visible + 1 WHERE partition_no = home;
    END IF;
  END IF;
  publication := semantic.record_initial_subject_page_label(
    p_route, p_subject, p_tx::text || ':label:' || p_language, p_language, p_digest, p_time
  );
  -- A retained publication point or dependency returns to the Page owner before sealing.
  IF publication->>'stage' = 'done' THEN
    PERFORM semantic.seal_record_source_set(home, p_tx, p_incarnation);
  ELSIF p_ordered AND publication->>'stage' IN ('initialized', 'owners') THEN
    -- The submitted fence cannot include additional Page events. Abort before it can run.
    RAISE EXCEPTION 'Initial label requires the Page owner' USING ERRCODE = 'PBR02';
  END IF;
  RETURN publication;
END;
$$;

CREATE TABLE semantic.public_filter_bootstrap (
    partition_no integer NOT NULL,
    bootstrap uuid NOT NULL,
    read_definition uuid NOT NULL,
    request_key text NOT NULL,
    consumer text NOT NULL,
    snapshot_kind text NOT NULL,
    native_snapshot pg_snapshot NOT NULL,
    owner_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    state text NOT NULL,
    account_after integer DEFAULT 0 NOT NULL,
    queried text,
    coverage_generation bigint,
    coverage_after integer DEFAULT 0 NOT NULL,
    coverage_root text,
    coverage_sealed boolean DEFAULT false NOT NULL,
    publication_job uuid,
    publication_observation text,
    publication_execution text,
    coverage_publication uuid,
    book_withdrawals jsonb,
    subscription_protocol smallint DEFAULT 0 NOT NULL,
    book_request_capture text,
    book_rank_predicate jsonb,
    catalogue_lineage text,
    catalogue_xmin xid8,
    CONSTRAINT public_filter_book_request_capture_check CHECK (((book_request_capture IS NULL) OR ((partition_no = 0) AND (snapshot_kind = 'pit'::text) AND (coverage_publication IS NOT NULL) AND (publication_job IS NULL) AND (book_withdrawals IS NULL) AND (octet_length(book_request_capture) <= 1048576)))),
    CONSTRAINT public_filter_book_withdrawals_check CHECK (((book_withdrawals IS NULL) OR ((coverage_publication IS NOT NULL) AND (snapshot_kind = 'pit'::text) AND (jsonb_typeof(book_withdrawals) = 'array'::text) AND (jsonb_array_length(book_withdrawals) BETWEEN 1 AND 8)))),
    CONSTRAINT public_filter_bootstrap_account_after_check CHECK ((account_after BETWEEN 0 AND 4096)),
    CONSTRAINT public_filter_bootstrap_check CHECK (((subscription_protocol = 0) OR ((subscription_protocol = 1) AND (snapshot_kind = 'prepared'::text) AND (partition_no = 0)))),
    CONSTRAINT public_filter_bootstrap_complete_coverage CHECK (((NOT coverage_sealed) OR ((coverage_after = 4096) AND (coverage_generation IS NOT NULL) AND (coverage_root IS NOT NULL)))),
    CONSTRAINT public_filter_bootstrap_consumer_check CHECK ((octet_length(consumer) <= 16384)),
    CONSTRAINT public_filter_bootstrap_coverage_after_check CHECK ((coverage_after BETWEEN 0 AND 4096)),
    CONSTRAINT public_filter_bootstrap_coverage_generation_check CHECK ((coverage_generation >= 0)),
    CONSTRAINT public_filter_bootstrap_coverage_root_check CHECK ((coverage_root ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT public_filter_bootstrap_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_bootstrap_publication_coverage_check CHECK (((coverage_publication IS NULL) OR ((coverage_generation IS NOT NULL) AND (coverage_after = 0) AND (account_after = 0) AND (NOT coverage_sealed) AND (coverage_root IS NULL) AND (publication_job IS NULL)))),
    CONSTRAINT public_filter_bootstrap_publication_tuple CHECK ((((publication_job IS NULL) AND (publication_observation IS NULL) AND (publication_execution IS NULL)) OR ((publication_job IS NOT NULL) AND (publication_observation IS NOT NULL) AND (publication_execution IS NOT NULL) AND (octet_length(publication_observation) BETWEEN 1 AND 4096) AND (octet_length(publication_execution) BETWEEN 1 AND 4096)))),
    CONSTRAINT public_filter_bootstrap_snapshot_kind_check CHECK ((snapshot_kind = ANY (ARRAY['pit'::text, 'prepared'::text]))),
    CONSTRAINT public_filter_bootstrap_state_check CHECK ((state = ANY (ARRAY['capturing'::text, 'begun'::text, 'adopted'::text, 'aborting'::text, 'aborted'::text]))),
    CONSTRAINT public_filter_bootstrap_pkey PRIMARY KEY (partition_no, bootstrap)
);

CREATE TABLE semantic.public_filter_catalogue_gap (
    partition_no integer NOT NULL,
    bootstrap uuid NOT NULL,
    input_key text COLLATE "C" NOT NULL,
    PRIMARY KEY (partition_no, bootstrap, input_key),
    FOREIGN KEY (partition_no, bootstrap) REFERENCES semantic.public_filter_bootstrap(partition_no, bootstrap) ON DELETE CASCADE
);

CREATE TABLE semantic.public_filter_read_definition (
    partition_no integer NOT NULL,
    read_definition uuid DEFAULT gen_random_uuid() NOT NULL,
    source_id uuid NOT NULL,
    configuration uuid NOT NULL,
    release_digest text NOT NULL,
    capture_digest text NOT NULL,
    capture text NOT NULL,
    dependency_keys jsonb NOT NULL,
    coverage_keys text[],
    discovery_book_domain jsonb GENERATED ALWAYS AS (
CASE
    WHEN ((partition_no = 0) AND ('["domain","accounts"]'::text = ANY (coverage_keys)) AND (capture IS JSON ARRAY)) THEN
    CASE
        WHEN ((((capture)::jsonb ->> 0) = 'object'::text) AND (jsonb_typeof(((capture)::jsonb -> 1)) = 'array'::text)) THEN semantic.discovery_book_view_domain(capture)
        ELSE NULL::jsonb
    END
    ELSE NULL::jsonb
END) STORED,
    CONSTRAINT public_filter_read_definition_capture_check CHECK ((octet_length(capture) <= 1048576)),
    CONSTRAINT public_filter_read_definition_dependency_keys_check CHECK ((jsonb_typeof(dependency_keys) = 'array'::text)),
    CONSTRAINT public_filter_read_definition_pkey PRIMARY KEY (partition_no, read_definition),
    CONSTRAINT public_filter_read_definition_release_capture_key UNIQUE (partition_no, source_id, configuration, release_digest, capture_digest)
);

CREATE TABLE semantic.public_filter_source (
    partition_no integer NOT NULL,
    source_id uuid DEFAULT gen_random_uuid() NOT NULL,
    configuration uuid DEFAULT gen_random_uuid() NOT NULL,
    route_digest text NOT NULL,
    owner_epoch integer NOT NULL,
    family text NOT NULL,
    CONSTRAINT public_filter_source_family_check CHECK ((family = 'global-subject-v1'::text)),
    CONSTRAINT public_filter_source_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_source_partition_no_route_digest_owner_epoch__key UNIQUE (partition_no, route_digest, owner_epoch, family),
    CONSTRAINT public_filter_source_partition_no_source_id_configuration_key UNIQUE (partition_no, source_id, configuration),
    CONSTRAINT public_filter_source_pkey PRIMARY KEY (partition_no, source_id)
);

CREATE TABLE semantic.acceptance (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    context_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    head integer NOT NULL,
    verdict text NOT NULL,
    revision integer NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT acceptance_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT acceptance_head_check CHECK ((head >= 1)),
    CONSTRAINT acceptance_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT acceptance_verdict_check CHECK ((verdict = ANY (ARRAY['accept'::text, 'reject'::text, 'abstain'::text]))),
    CONSTRAINT acceptance_pkey PRIMARY KEY (route, subject_id, context_id, candidate_id, head)
);

CREATE TABLE semantic.acceptance_current (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    context_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    head integer NOT NULL,
    verdict text NOT NULL,
    revision integer NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT acceptance_current_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT acceptance_current_head_check CHECK ((head >= 1)),
    CONSTRAINT acceptance_current_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT acceptance_current_verdict_check CHECK ((verdict = ANY (ARRAY['accept'::text, 'reject'::text, 'abstain'::text]))),
    CONSTRAINT acceptance_current_pkey PRIMARY KEY (route, subject_id, context_id, candidate_id)
);

CREATE TABLE semantic.account_agent_moved_link (
    route integer NOT NULL,
    receipt_id text NOT NULL,
    account_id uuid NOT NULL,
    survivor uuid NOT NULL,
    moved_from uuid NOT NULL,
    statement_id uuid NOT NULL,
    property text NOT NULL,
    source_subject_id uuid NOT NULL,
    filter_value uuid NOT NULL,
    context_id uuid DEFAULT '00000000-0000-8000-8000-000000000000'::uuid NOT NULL,
    source_revision integer,
    source_security_revision bigint,
    source_key_revision integer,
    source_date_version bigint,
    present boolean,
    source_type text,
    order_key text,
    outbound_order text,
    suppressed boolean,
    reversal_prepared boolean DEFAULT false NOT NULL,
    reversed boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT account_agent_moved_link_receipt_check CHECK ((length(receipt_id) BETWEEN 1 AND 255)),
    CONSTRAINT account_agent_moved_link_pkey PRIMARY KEY (route, receipt_id, moved_from, property, source_subject_id, statement_id, filter_value, context_id)
);

CREATE TABLE semantic.account_agent_subject (
    route integer NOT NULL,
    account_route integer NOT NULL,
    subject_id uuid NOT NULL,
    account_id uuid NOT NULL,
    agent_id uuid NOT NULL,
    verified boolean DEFAULT false NOT NULL,
    receipt_id text,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT account_agent_subject_account_route_check CHECK ((account_route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT account_agent_subject_receipt_check CHECK (((verified AND (receipt_id IS NOT NULL) AND (length(receipt_id) BETWEEN 1 AND 255)) OR ((NOT verified) AND (receipt_id IS NULL)))),
    CONSTRAINT account_agent_subject_route_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT account_agent_subject_account_id_key UNIQUE (account_id),
    CONSTRAINT account_agent_subject_agent_id_key UNIQUE (agent_id),
    CONSTRAINT account_agent_subject_pkey PRIMARY KEY (route, subject_id)
);

CREATE TABLE semantic.book_card_publication (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    lineage text NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    published jsonb,
    incarnation uuid DEFAULT gen_random_uuid() NOT NULL,
    publication_release text GENERATED ALWAYS AS ((((published #>> '{release,head}'::text[]) || '/'::text) || (published #>> '{release,digest}'::text[]))) STORED,
    CONSTRAINT book_card_publication_published_check CHECK (((published IS NULL) OR (octet_length((published)::text) <= 524288))),
    CONSTRAINT book_card_publication_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT book_card_publication_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT book_card_publication_pkey PRIMARY KEY (route, subject_id)
);

CREATE TABLE semantic.book_card_publication_account (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    account_id uuid NOT NULL,
    CONSTRAINT book_card_publication_account_pkey PRIMARY KEY (route, subject_id, account_id)
);

CREATE TABLE semantic.book_card_publication_sweep (
    singleton boolean DEFAULT true NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    after_route integer DEFAULT '-1'::integer NOT NULL,
    after_subject uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    CONSTRAINT book_card_publication_sweep_revision_check CHECK ((revision >= 0)),
    CONSTRAINT book_card_publication_sweep_singleton_check CHECK (singleton),
    CONSTRAINT book_card_publication_sweep_pkey PRIMARY KEY (singleton)
);

CREATE TABLE semantic.candidate (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    property text NOT NULL,
    rank text NOT NULL,
    statement jsonb NOT NULL,
    release text NOT NULL,
    revision integer NOT NULL,
    origin text NOT NULL,
    view_order integer DEFAULT 0 NOT NULL,
    relation boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    erasure_private boolean DEFAULT false NOT NULL,
    CONSTRAINT candidate_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT candidate_check1 CHECK ((route = ((get_byte(uuid_send(candidate_id), 10) * 256) + get_byte(uuid_send(candidate_id), 11)))),
    CONSTRAINT candidate_origin_check CHECK ((origin = ANY (ARRAY['compact'::text, 'proposal'::text]))),
    CONSTRAINT candidate_rank_check CHECK ((rank = ANY (ARRAY['normal'::text, 'preferred'::text]))),
    CONSTRAINT candidate_release_check CHECK ((release ~ '^sha256:[0-9a-f]{64}$'::text)),
    CONSTRAINT candidate_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT candidate_statement_check CHECK ((jsonb_typeof(statement) = 'object'::text)),
    CONSTRAINT candidate_view_order_check CHECK ((view_order BETWEEN 0 AND 32)),
    CONSTRAINT candidate_pkey PRIMARY KEY (route, subject_id, candidate_id)
);

CREATE TABLE semantic.catalogue_origin (
    bootstrap uuid NOT NULL,
    registration text NOT NULL COLLATE pg_catalog."C",
    definition uuid NOT NULL,
    initial_root text NOT NULL,
    placement uuid NOT NULL,
    authority uuid NOT NULL,
    restore uuid NOT NULL,
    store text NOT NULL,
    CONSTRAINT catalogue_origin_pkey PRIMARY KEY (bootstrap)
);

CREATE TABLE semantic.catalogue_target (
    fingerprint bytea NOT NULL,
    referenced boolean NOT NULL,
    claimed_by uuid,
    CONSTRAINT catalogue_target_check CHECK ((referenced OR (claimed_by IS NOT NULL))),
    CONSTRAINT catalogue_target_fingerprint_check CHECK ((octet_length(fingerprint) = 32)),
    CONSTRAINT catalogue_target_pkey PRIMARY KEY (fingerprint)
);

CREATE TABLE semantic.catalogue_withdrawal (
    bootstrap uuid NOT NULL,
    home integer NOT NULL,
    epoch integer NOT NULL,
    through_position bigint NOT NULL,
    change_generation bigint NOT NULL,
    target_hash bytea NOT NULL,
    reduction uuid NOT NULL,
    source_position bigint NOT NULL,
    delete_token uuid NOT NULL,
    visible_transaction uuid NOT NULL,
    visible_position bigint NOT NULL,
    CONSTRAINT catalogue_withdrawal_check CHECK (((epoch > 0) AND (source_position > 0) AND (visible_position > source_position))),
    CONSTRAINT catalogue_withdrawal_home_check CHECK ((home BETWEEN 0 AND 4095)),
    CONSTRAINT catalogue_withdrawal_through_position_check CHECK ((through_position > 0)),
    CONSTRAINT catalogue_withdrawal_pkey PRIMARY KEY (bootstrap, home, through_position)
);

CREATE TABLE semantic.context (
    route integer NOT NULL,
    context_id uuid NOT NULL,
    kind text NOT NULL,
    labels jsonb NOT NULL,
    recorded_transaction_id uuid,
    settings_id text,
    settings_release text,
    defaults jsonb DEFAULT '{}'::jsonb NOT NULL,
    state text DEFAULT 'active'::text NOT NULL,
    deleted_at timestamp with time zone,
    purge_after timestamp with time zone,
    security_revision bigint DEFAULT 0 NOT NULL,
    held boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    directory_pending boolean DEFAULT true NOT NULL,
    deletion_generation uuid,
    deletion_transaction_id uuid,
    CONSTRAINT context_check CHECK ((route = ((get_byte(uuid_send(context_id), 10) * 256) + get_byte(uuid_send(context_id), 11)))),
    CONSTRAINT context_defaults_check CHECK (((jsonb_typeof(defaults) = 'object'::text) AND (NOT jsonb_path_exists(defaults, '$.*?(@ != "inherit" && @ != "suppress")'::jsonpath)))),
    CONSTRAINT context_global_active CHECK (((kind <> 'global'::text) OR (state = 'active'::text))),
    CONSTRAINT context_kind_check CHECK ((kind = ANY (ARRAY['global'::text, 'community'::text]))),
    CONSTRAINT context_lifecycle_window CHECK ((((deleted_at IS NULL) AND (purge_after IS NULL) AND (state = 'active'::text)) OR ((deleted_at IS NOT NULL) AND (purge_after IS NOT NULL) AND (purge_after = (deleted_at + '720:00:00'::interval))))),
    CONSTRAINT context_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT context_security_revision_check CHECK ((security_revision >= 0)),
    CONSTRAINT context_settings_id_check CHECK (((settings_id IS NULL) OR (settings_id ~ '^[a-z][a-z0-9-]{0,63}$'::text))),
    CONSTRAINT context_settings_pair_check CHECK (((settings_id IS NULL) = (settings_release IS NULL))),
    CONSTRAINT context_settings_release_check CHECK (((settings_release IS NULL) OR (settings_release ~ '^sha256:[0-9a-f]{64}$'::text))),
    CONSTRAINT context_state_check CHECK ((state = ANY (ARRAY['active'::text, 'deleted'::text, 'purged'::text]))),
    CONSTRAINT context_without_settings_defaults_check CHECK (((settings_id IS NOT NULL) OR (defaults = '{}'::jsonb))),
    CONSTRAINT context_pkey PRIMARY KEY (route, context_id)
);

CREATE TABLE semantic.context_directory_entry (
    route integer DEFAULT 0 NOT NULL,
    context_id uuid NOT NULL,
    language text NOT NULL,
    search_key text NOT NULL COLLATE pg_catalog."C",
    state text NOT NULL,
    source_epoch integer NOT NULL,
    source_version bigint NOT NULL,
    refresh_pending boolean DEFAULT false NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT context_directory_entry_route_check CHECK ((route = 0)),
    CONSTRAINT context_directory_entry_state_check CHECK ((state = ANY (ARRAY['active'::text, 'deleted'::text]))),
    CONSTRAINT context_directory_entry_pkey PRIMARY KEY (route, context_id, language),
    CONSTRAINT context_directory_entry_route_erasure_key_key UNIQUE (route, erasure_key)
);

CREATE TABLE semantic.context_directory_home (
    route integer NOT NULL,
    partition_no integer NOT NULL,
    source_epoch integer NOT NULL,
    after_route integer NOT NULL,
    after_key bigint DEFAULT 0 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT context_directory_home_check CHECK ((route = (partition_no * 16))),
    CONSTRAINT context_directory_home_check1 CHECK (((after_route >= route) AND (after_route <= (route + 16)))),
    CONSTRAINT context_directory_home_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT context_directory_home_pkey PRIMARY KEY (route),
    CONSTRAINT context_directory_home_route_erasure_key_key UNIQUE (route, erasure_key)
);

CREATE TABLE semantic.context_extension (
    route integer NOT NULL,
    context_id uuid NOT NULL,
    digest text NOT NULL,
    body jsonb NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT context_extension_check CHECK ((route = ((get_byte(uuid_send(context_id), 10) * 256) + get_byte(uuid_send(context_id), 11)))),
    CONSTRAINT context_extension_digest_check CHECK ((digest ~ '^sha256:[0-9a-f]{64}$'::text)),
    CONSTRAINT context_extension_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT context_extension_pkey PRIMARY KEY (route, context_id, digest)
);

CREATE TABLE semantic.context_extension_activation (
    route integer NOT NULL,
    context_id uuid NOT NULL,
    head integer NOT NULL,
    digest text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT context_extension_activation_head_check CHECK ((head >= 1)),
    CONSTRAINT context_extension_activation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT context_extension_activation_pkey PRIMARY KEY (route, context_id, head)
);

CREATE TABLE semantic.context_role_enrollment (
    route integer NOT NULL,
    occurrence bigint NOT NULL,
    context_key bigint NOT NULL,
    side text NOT NULL,
    grant_transaction uuid,
    source_transaction uuid NOT NULL,
    enrollment_transaction uuid NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    CONSTRAINT context_role_enrollment_occurrence_check CHECK ((occurrence > 0)),
    CONSTRAINT context_role_enrollment_side_check CHECK ((side = ANY (ARRAY['creator'::text, 'new'::text, 'former'::text]))),
    CONSTRAINT context_role_enrollment_pkey PRIMARY KEY (route, occurrence)
);

CREATE TABLE semantic.contribution_lifecycle (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    state text DEFAULT 'deleted'::text NOT NULL,
    deleted_at timestamp with time zone NOT NULL,
    purge_after timestamp with time zone NOT NULL,
    held boolean DEFAULT false NOT NULL,
    security_revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT contribution_lifecycle_check CHECK ((purge_after = (deleted_at + '720:00:00'::interval))),
    CONSTRAINT contribution_lifecycle_check1 CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT contribution_lifecycle_check2 CHECK ((route = ((get_byte(uuid_send(candidate_id), 10) * 256) + get_byte(uuid_send(candidate_id), 11)))),
    CONSTRAINT contribution_lifecycle_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT contribution_lifecycle_state_check CHECK ((state = ANY (ARRAY['active'::text, 'deleted'::text, 'purged'::text]))),
    CONSTRAINT contribution_lifecycle_pkey PRIMARY KEY (route, subject_id, candidate_id)
);

CREATE TABLE semantic.term_head (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    kind text NOT NULL,
    language text NOT NULL,
    slot_id uuid NOT NULL,
    first_seq integer NOT NULL,
    support_transaction_id uuid NOT NULL,
    active boolean DEFAULT true NOT NULL,
    CONSTRAINT term_head_first_seq_check CHECK ((first_seq >= 1)),
    CONSTRAINT term_head_kind_check CHECK ((kind = ANY (ARRAY['label'::text, 'description'::text, 'alias'::text]))),
    CONSTRAINT term_head_pkey PRIMARY KEY (route, subject_id, kind, language)
);

CREATE VIEW semantic.current_label_fact AS
 SELECT head.route,
    head.subject_id,
    head.language,
    head.slot_id,
    fact.log_seq,
    fact.kind,
    fact.operation,
    fact.property,
    fact.statement_id,
    fact.body,
    head.support_transaction_id AS recorded_transaction_id
   FROM (semantic.term_head head
     CROSS JOIN LATERAL ( SELECT f.log_seq,
            f.kind,
            f.operation,
            f.property,
            f.statement_id,
            f.body
           FROM ( SELECT fact_1.log_seq,
                    fact_1.kind,
                    fact_1.operation,
                    fact_1.language,
                    fact_1.property,
                    fact_1.statement_id,
                    fact_1.body
                   FROM semantic.fact fact_1
                  WHERE ((fact_1.route = head.route) AND (fact_1.subject_id = head.subject_id) AND (fact_1.slot_id = head.slot_id) AND (fact_1.log_seq >= head.first_seq))
                  ORDER BY fact_1.log_seq DESC
                 OFFSET 0) f
          WHERE ((f.kind = 'label'::text) AND (f.language = head.language) AND (f.operation = 'assert'::text))
          ORDER BY f.log_seq DESC
         LIMIT 1) fact)
  WHERE ((head.kind = 'label'::text) AND head.active);

CREATE VIEW semantic.current_term_fact AS
 SELECT f.route,
    f.subject_id,
    f.slot_id,
    f.log_seq,
    f.operation,
    f.kind,
    f.language,
    f.property,
    f.statement_id,
    f.body,
    h.support_transaction_id AS recorded_transaction_id,
    f.release,
    f.relation,
    f.erasure_key
   FROM (semantic.term_head h
     JOIN semantic.fact f ON (((f.route = h.route) AND (f.subject_id = h.subject_id) AND (f.slot_id = h.slot_id) AND (f.log_seq >= h.first_seq))))
  WHERE (h.active AND (f.operation = 'assert'::text));

CREATE TABLE semantic.definition_activation (
    route integer NOT NULL,
    head integer NOT NULL,
    digest text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT definition_activation_head_check CHECK ((head >= 1)),
    CONSTRAINT definition_activation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT definition_activation_pkey PRIMARY KEY (route, head)
);

CREATE TABLE semantic.definition_catalogue_activation (
    route integer NOT NULL,
    root_digest text NOT NULL,
    activation_id uuid NOT NULL,
    previous_root text,
    expected_head integer NOT NULL,
    state text DEFAULT 'ready'::text NOT NULL,
    closed_generation bigint,
    closed_sequence bigint,
    staged_sequence bigint DEFAULT 0 NOT NULL,
    recorded_transaction_id uuid CONSTRAINT definition_catalogue_activatio_recorded_transaction_id_not_null NOT NULL,
    native_position bigint DEFAULT 0 NOT NULL,
    CONSTRAINT definition_catalogue_activation_check CHECK (((previous_root IS NULL) OR (previous_root <> root_digest))),
    CONSTRAINT definition_catalogue_activation_check1 CHECK (((closed_sequence IS NULL) OR ((closed_sequence >= 0) AND (staged_sequence <= closed_sequence)))),
    CONSTRAINT definition_catalogue_activation_check2 CHECK (((state <> ALL (ARRAY['ready'::text, 'closing'::text])) OR (staged_sequence = 0))),
    CONSTRAINT definition_catalogue_activation_check3 CHECK ((((state = ANY (ARRAY['ready'::text, 'closing'::text])) AND (closed_generation IS NULL) AND (closed_sequence IS NULL)) OR ((state = ANY (ARRAY['invalidating'::text, 'active'::text])) AND (closed_generation IS NOT NULL) AND (closed_sequence IS NOT NULL)))),
    CONSTRAINT definition_catalogue_activation_closed_generation_check CHECK (((closed_generation IS NULL) OR (closed_generation >= 0))),
    CONSTRAINT definition_catalogue_activation_expected_head_check CHECK ((expected_head >= 0)),
    CONSTRAINT definition_catalogue_activation_native_position_check CHECK ((native_position >= 0)),
    CONSTRAINT definition_catalogue_activation_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_activation_staged_sequence_check CHECK ((staged_sequence >= 0)),
    CONSTRAINT definition_catalogue_activation_state_check CHECK ((state = ANY (ARRAY['ready'::text, 'closing'::text, 'invalidating'::text, 'active'::text]))),
    CONSTRAINT definition_catalogue_activation_pkey PRIMARY KEY (route, root_digest),
    CONSTRAINT definition_catalogue_activation_route_activation_id_key UNIQUE (route, activation_id)
);

CREATE TABLE semantic.definition_catalogue_artifact (
    route integer NOT NULL,
    digest text NOT NULL,
    kind text NOT NULL,
    bytes bytea NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    CONSTRAINT definition_catalogue_artifact_bytes_check CHECK ((octet_length(bytes) <= 4194304)),
    CONSTRAINT definition_catalogue_artifact_kind_check CHECK ((kind = ANY (ARRAY['root'::text, 'node'::text, 'release'::text, 'declaration'::text]))),
    CONSTRAINT definition_catalogue_artifact_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_artifact_pkey PRIMARY KEY (route, digest)
);

CREATE TABLE semantic.definition_catalogue_build (
    route integer NOT NULL,
    root_digest text NOT NULL,
    pin jsonb NOT NULL,
    state text NOT NULL,
    phase text DEFAULT 'node'::text NOT NULL,
    next_node bigint,
    steps bigint DEFAULT 0 NOT NULL,
    nodes bigint DEFAULT 0 NOT NULL,
    releases bigint DEFAULT 0 NOT NULL,
    declarations bigint DEFAULT 0 NOT NULL,
    indexed_rows bigint DEFAULT 0 NOT NULL,
    examined_bytes bigint DEFAULT 0 NOT NULL,
    missing_digest text,
    error text,
    recorded_transaction_id uuid NOT NULL,
    CONSTRAINT definition_catalogue_build_phase_check CHECK ((phase = ANY (ARRAY['node'::text, 'release'::text, 'declaration'::text]))),
    CONSTRAINT definition_catalogue_build_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_build_state_check CHECK ((state = ANY (ARRAY['building'::text, 'incomplete'::text, 'refused'::text, 'ready'::text]))),
    CONSTRAINT definition_catalogue_build_pkey PRIMARY KEY (route, root_digest)
);

CREATE TABLE semantic.definition_catalogue_checkpoint (
    route integer NOT NULL,
    root_digest text NOT NULL,
    phase text NOT NULL,
    job_id uuid NOT NULL,
    "position" bigint NOT NULL,
    result bytea NOT NULL,
    recorded_transaction_id uuid CONSTRAINT definition_catalogue_checkpoin_recorded_transaction_id_not_null NOT NULL,
    CONSTRAINT definition_catalogue_checkpoint_phase_check CHECK ((phase = ANY (ARRAY['step'::text, 'activation-step'::text]))),
    CONSTRAINT definition_catalogue_checkpoint_position_check CHECK (("position" >= 0)),
    CONSTRAINT definition_catalogue_checkpoint_result_check CHECK ((octet_length(result) BETWEEN 1 AND 65536)),
    CONSTRAINT definition_catalogue_checkpoint_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_checkpoint_pkey PRIMARY KEY (route, root_digest, phase, job_id, "position")
);

CREATE TABLE semantic.definition_catalogue_consumer (
    route integer NOT NULL,
    root_digest text NOT NULL,
    id text NOT NULL,
    sequence bigint NOT NULL,
    enrollment_generation bigint NOT NULL,
    consumer bytea NOT NULL,
    provenance bytea NOT NULL,
    dependency bytea NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    invalidated_generation bigint,
    invalidation_receipt bytea,
    owner_generation text,
    restore_generation text,
    CONSTRAINT definition_catalogue_consumer_check CHECK ((((state = 'invalidated'::text) AND (invalidated_generation IS NOT NULL) AND (invalidation_receipt IS NOT NULL) AND (owner_generation IS NOT NULL) AND (restore_generation IS NOT NULL)) OR ((state <> 'invalidated'::text) AND (invalidated_generation IS NULL) AND (invalidation_receipt IS NULL)))),
    CONSTRAINT definition_catalogue_consumer_consumer_check CHECK ((octet_length(consumer) <= 8192)),
    CONSTRAINT definition_catalogue_consumer_dependency_check CHECK ((octet_length(dependency) BETWEEN 1 AND 65536)),
    CONSTRAINT definition_catalogue_consumer_enrollment_generation_check CHECK ((enrollment_generation > 0)),
    CONSTRAINT definition_catalogue_consumer_invalidation_receipt_check CHECK ((octet_length(invalidation_receipt) BETWEEN 1 AND 8192)),
    CONSTRAINT definition_catalogue_consumer_provenance_check CHECK ((octet_length(provenance) BETWEEN 1 AND 8192)),
    CONSTRAINT definition_catalogue_consumer_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_consumer_sequence_check CHECK ((sequence > 0)),
    CONSTRAINT definition_catalogue_consumer_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'bound'::text, 'negative'::text, 'in_flight'::text, 'uncertain'::text, 'invalidated'::text]))),
    CONSTRAINT definition_catalogue_consumer_pkey PRIMARY KEY (route, root_digest, id),
    CONSTRAINT definition_catalogue_consumer_route_root_digest_sequence_key UNIQUE (route, root_digest, sequence)
);

CREATE TABLE semantic.definition_catalogue_enrollment (
    route integer NOT NULL,
    root_digest text NOT NULL,
    protocol integer NOT NULL,
    state text NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    last_sequence bigint DEFAULT 0 NOT NULL,
    closed_generation bigint,
    closed_sequence bigint,
    recorded_transaction_id uuid CONSTRAINT definition_catalogue_enrollmen_recorded_transaction_id_not_null NOT NULL,
    CONSTRAINT definition_catalogue_enrollment_check CHECK ((((protocol = 0) AND (state = 'unproven'::text)) OR ((protocol = 1) AND (state = ANY (ARRAY['open'::text, 'closed'::text]))))),
    CONSTRAINT definition_catalogue_enrollment_check1 CHECK ((((state = 'closed'::text) AND (closed_generation IS NOT NULL) AND (closed_sequence IS NOT NULL) AND (closed_generation = generation) AND (closed_sequence = last_sequence)) OR ((state <> 'closed'::text) AND (closed_generation IS NULL) AND (closed_sequence IS NULL)))),
    CONSTRAINT definition_catalogue_enrollment_generation_check CHECK ((generation > 0)),
    CONSTRAINT definition_catalogue_enrollment_last_sequence_check CHECK ((last_sequence >= 0)),
    CONSTRAINT definition_catalogue_enrollment_protocol_check CHECK ((protocol = ANY (ARRAY[0, 1]))),
    CONSTRAINT definition_catalogue_enrollment_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_enrollment_state_check CHECK ((state = ANY (ARRAY['unproven'::text, 'open'::text, 'closed'::text]))),
    CONSTRAINT definition_catalogue_enrollme_route_root_digest_closed_gene_key UNIQUE (route, root_digest, closed_generation),
    CONSTRAINT definition_catalogue_enrollment_pkey PRIMARY KEY (route, root_digest)
);

CREATE TABLE semantic.definition_catalogue_frontier (
    route integer NOT NULL,
    root_digest text NOT NULL,
    slot integer NOT NULL,
    consumer_id text NOT NULL,
    sequence bigint NOT NULL,
    closed_generation bigint NOT NULL,
    consumer bytea NOT NULL,
    provenance bytea NOT NULL,
    dependency bytea NOT NULL,
    enrollment_generation bigint NOT NULL,
    consumer_state text NOT NULL,
    consumer_root text NOT NULL,
    CONSTRAINT definition_catalogue_frontier_consumer_check CHECK ((octet_length(consumer) <= 8192)),
    CONSTRAINT definition_catalogue_frontier_consumer_state_check CHECK ((consumer_state = ANY (ARRAY['pending'::text, 'bound'::text, 'negative'::text, 'in_flight'::text, 'uncertain'::text]))),
    CONSTRAINT definition_catalogue_frontier_dependency_check CHECK ((octet_length(dependency) BETWEEN 1 AND 65536)),
    CONSTRAINT definition_catalogue_frontier_enrollment_generation_check CHECK ((enrollment_generation > 0)),
    CONSTRAINT definition_catalogue_frontier_provenance_check CHECK ((octet_length(provenance) BETWEEN 1 AND 8192)),
    CONSTRAINT definition_catalogue_frontier_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_frontier_slot_check CHECK ((slot BETWEEN 1 AND 100)),
    CONSTRAINT definition_catalogue_frontier_pkey PRIMARY KEY (route, root_digest, slot),
    CONSTRAINT definition_catalogue_frontier_route_root_digest_consumer_id_key UNIQUE (route, root_digest, consumer_id)
);

CREATE TABLE semantic.definition_catalogue_head (
    route integer NOT NULL,
    root_digest text,
    head integer DEFAULT 0 NOT NULL,
    recorded_transaction_id uuid,
    CONSTRAINT definition_catalogue_head_head_check CHECK ((head >= 0)),
    CONSTRAINT definition_catalogue_head_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_head_pkey PRIMARY KEY (route)
);

CREATE TABLE semantic.definition_catalogue_identity (
    route integer NOT NULL,
    root_digest text NOT NULL,
    identity_key text NOT NULL,
    identity bytea NOT NULL,
    digest text NOT NULL,
    CONSTRAINT definition_catalogue_identity_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_identity_pkey PRIMARY KEY (route, root_digest, identity_key)
);

CREATE TABLE semantic.definition_catalogue_kind (
    route integer NOT NULL,
    root_digest text NOT NULL,
    id_key text NOT NULL,
    id bytea NOT NULL,
    ordinal bigint NOT NULL,
    declaration_digest text NOT NULL,
    body json NOT NULL,
    exact_type_key text NOT NULL,
    exact_type_id bytea NOT NULL,
    precedence integer NOT NULL,
    eligible boolean NOT NULL,
    CONSTRAINT definition_catalogue_kind_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_kind_pkey PRIMARY KEY (route, root_digest, id_key),
    CONSTRAINT definition_catalogue_kind_route_root_digest_ordinal_key UNIQUE (route, root_digest, ordinal)
);

CREATE TABLE semantic.definition_catalogue_label (
    route integer NOT NULL,
    root_digest text NOT NULL,
    language_key text NOT NULL,
    language text NOT NULL,
    label_sort bytea NOT NULL,
    ordinal bigint NOT NULL,
    id_key text NOT NULL,
    CONSTRAINT definition_catalogue_label_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_label_pkey PRIMARY KEY (route, root_digest, language_key, label_sort, ordinal)
);

CREATE TABLE semantic.definition_catalogue_member (
    route integer NOT NULL,
    root_digest text NOT NULL,
    release_digest text NOT NULL,
    category text NOT NULL,
    id_key text NOT NULL,
    id bytea NOT NULL,
    body json NOT NULL,
    CONSTRAINT definition_catalogue_member_category_check CHECK ((category = ANY (ARRAY['type'::text, 'property'::text, 'profile'::text]))),
    CONSTRAINT definition_catalogue_member_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_member_pkey PRIMARY KEY (route, root_digest, release_digest, category, id_key)
);

CREATE TABLE semantic.definition_catalogue_original (
    route integer NOT NULL,
    original_key text NOT NULL,
    owner text NOT NULL,
    root_digest text NOT NULL,
    phase text NOT NULL,
    origin text NOT NULL,
    input_digest bytea NOT NULL,
    episode uuid NOT NULL,
    deadline_ms bigint NOT NULL,
    admitted bigint[] NOT NULL,
    spent bigint[] DEFAULT ARRAY[(0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint] NOT NULL,
    "position" bigint NOT NULL,
    state text DEFAULT 'admitted'::text NOT NULL,
    dispatch_transaction_id uuid,
    terminal_transaction_id uuid,
    result_digest bytea,
    CONSTRAINT definition_catalogue_original_check CHECK (semantic.catalogue_work_valid(admitted, spent)),
    CONSTRAINT definition_catalogue_original_check1 CHECK (((state = 'admitted'::text) OR (spent = admitted))),
    CONSTRAINT definition_catalogue_original_check2 CHECK (((state = 'admitted'::text) = (dispatch_transaction_id IS NULL))),
    CONSTRAINT definition_catalogue_original_check3 CHECK (((state = 'terminal'::text) = (terminal_transaction_id IS NOT NULL))),
    CONSTRAINT definition_catalogue_original_check4 CHECK (((state = 'terminal'::text) = (result_digest IS NOT NULL))),
    CONSTRAINT definition_catalogue_original_deadline_ms_check CHECK (((deadline_ms > 0) AND (deadline_ms <= '9007199254740991'::bigint))),
    CONSTRAINT definition_catalogue_original_input_digest_check CHECK ((octet_length(input_digest) = 32)),
    CONSTRAINT definition_catalogue_original_origin_check CHECK ((origin = ANY (ARRAY['command'::text, 'build'::text, 'activation'::text]))),
    CONSTRAINT definition_catalogue_original_original_key_check CHECK ((original_key ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT definition_catalogue_original_owner_check CHECK ((owner = 'semantic.catalogue'::text)),
    CONSTRAINT definition_catalogue_original_phase_check CHECK ((phase = ANY (ARRAY['artifact'::text, 'build'::text, 'step'::text, 'activate'::text, 'activation-step'::text]))),
    CONSTRAINT definition_catalogue_original_position_check CHECK (("position" >= 0)),
    CONSTRAINT definition_catalogue_original_result_digest_check CHECK ((octet_length(result_digest) = 32)),
    CONSTRAINT definition_catalogue_original_root_digest_check CHECK ((root_digest ~ '^sha256:[a-f0-9]{64}$'::text)),
    CONSTRAINT definition_catalogue_original_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_original_state_check CHECK ((state = ANY (ARRAY['admitted'::text, 'spent'::text, 'terminal'::text]))),
    CONSTRAINT definition_catalogue_original_pkey PRIMARY KEY (route, original_key)
);

CREATE TABLE semantic.definition_catalogue_position (
    route integer NOT NULL,
    root_digest text NOT NULL,
    phase text NOT NULL,
    native_position bigint NOT NULL,
    original_key text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    CONSTRAINT definition_catalogue_position_native_position_check CHECK ((native_position >= 0)),
    CONSTRAINT definition_catalogue_position_phase_check CHECK ((phase = ANY (ARRAY['build'::text, 'activation'::text]))),
    CONSTRAINT definition_catalogue_position_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_position_pkey PRIMARY KEY (route, root_digest, phase, native_position)
);

CREATE TABLE semantic.definition_catalogue_retirement (
    route integer NOT NULL,
    root_digest text NOT NULL,
    phase text DEFAULT 'captures'::text NOT NULL,
    after_sequence bigint DEFAULT 0 NOT NULL,
    after_original text DEFAULT ''::text NOT NULL,
    recorded_transaction_id uuid CONSTRAINT definition_catalogue_retiremen_recorded_transaction_id_not_null NOT NULL,
    CONSTRAINT definition_catalogue_retirement_after_original_check CHECK ((octet_length(after_original) <= 64)),
    CONSTRAINT definition_catalogue_retirement_after_sequence_check CHECK ((after_sequence >= 0)),
    CONSTRAINT definition_catalogue_retirement_phase_check CHECK ((phase = ANY (ARRAY['captures'::text, 'consumers'::text, 'tickets'::text, 'positions'::text, 'terminal'::text]))),
    CONSTRAINT definition_catalogue_retirement_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_retirement_pkey PRIMARY KEY (route, root_digest)
);

CREATE TABLE semantic.definition_catalogue_task (
    route integer NOT NULL,
    root_digest text NOT NULL,
    task_id bigint NOT NULL,
    kind text NOT NULL,
    digest text NOT NULL,
    entry_key bytea,
    first_key bytea,
    last_key bytea,
    next_node bigint,
    offset_rows integer DEFAULT 0 NOT NULL,
    done boolean DEFAULT false NOT NULL,
    CONSTRAINT definition_catalogue_task_kind_check CHECK ((kind = ANY (ARRAY['node'::text, 'release'::text, 'declaration'::text]))),
    CONSTRAINT definition_catalogue_task_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_task_pkey PRIMARY KEY (route, root_digest, task_id)
);

ALTER TABLE semantic.definition_catalogue_task ALTER COLUMN task_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME semantic.definition_catalogue_task_task_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE semantic.definition_catalogue_ticket (
    route integer NOT NULL,
    original_key text NOT NULL,
    slot integer NOT NULL,
    kind text NOT NULL,
    allowance bigint[] NOT NULL,
    state text DEFAULT 'admitted'::text NOT NULL,
    dispatch_transaction_id uuid,
    CONSTRAINT definition_catalogue_ticket_allowance_check CHECK (semantic.catalogue_work_valid(allowance, ARRAY[(0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint, (0)::bigint])),
    CONSTRAINT definition_catalogue_ticket_check CHECK (((state = 'spent'::text) = (dispatch_transaction_id IS NOT NULL))),
    CONSTRAINT definition_catalogue_ticket_kind_check CHECK ((kind = ANY (ARRAY['bootstrap'::text, 'authorization'::text, 'framework'::text, 'body'::text, 'observations'::text, 'lifecycle'::text, 'cleanup'::text]))),
    CONSTRAINT definition_catalogue_ticket_route_check CHECK ((route = 0)),
    CONSTRAINT definition_catalogue_ticket_slot_check CHECK ((slot BETWEEN 1 AND 7)),
    CONSTRAINT definition_catalogue_ticket_state_check CHECK ((state = ANY (ARRAY['admitted'::text, 'spent'::text]))),
    CONSTRAINT definition_catalogue_ticket_pkey PRIMARY KEY (route, original_key, slot),
    CONSTRAINT definition_catalogue_ticket_route_original_key_kind_key UNIQUE (route, original_key, kind)
);

CREATE TABLE semantic.definition_release (
    route integer NOT NULL,
    digest text NOT NULL,
    body jsonb NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT definition_release_digest_check CHECK ((digest ~ '^sha256:[0-9a-f]{64}$'::text)),
    CONSTRAINT definition_release_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT definition_release_pkey PRIMARY KEY (route, digest)
);

CREATE TABLE semantic.definition_type_build (
    route integer NOT NULL,
    catalogue text NOT NULL,
    after_release text DEFAULT ''::text NOT NULL,
    after_key text DEFAULT ''::text NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT definition_type_build_route_check CHECK ((route = 0)),
    CONSTRAINT definition_type_build_pkey PRIMARY KEY (route, catalogue)
);

CREATE TABLE semantic.definition_type_edge (
    route integer NOT NULL,
    catalogue text NOT NULL,
    locale text NOT NULL,
    parent_key text NOT NULL,
    chunk bytea NOT NULL,
    node_key text NOT NULL,
    entry_key text,
    CONSTRAINT definition_type_edge_chunk_check CHECK ((octet_length(chunk) BETWEEN 1 AND 128)),
    CONSTRAINT definition_type_edge_route_check CHECK ((route = 0)),
    CONSTRAINT definition_type_edge_pkey PRIMARY KEY (route, catalogue, locale, parent_key, chunk),
    CONSTRAINT definition_type_edge_route_catalogue_locale_node_key_key UNIQUE (route, catalogue, locale, node_key)
);

CREATE TABLE semantic.definition_type_entry (
    route integer NOT NULL,
    catalogue text NOT NULL,
    id_key text NOT NULL,
    id json NOT NULL,
    release_digest text NOT NULL,
    body json NOT NULL,
    CONSTRAINT definition_type_entry_route_check CHECK ((route = 0)),
    CONSTRAINT definition_type_entry_pkey PRIMARY KEY (route, catalogue, id_key)
);

CREATE TABLE semantic.definition_type_property (
    route integer NOT NULL,
    release_digest text NOT NULL,
    id_key text NOT NULL,
    id json NOT NULL,
    body json NOT NULL,
    CONSTRAINT definition_type_property_route_check CHECK ((route = 0)),
    CONSTRAINT definition_type_property_pkey PRIMARY KEY (route, release_digest, id_key)
);

CREATE TABLE semantic.discovery_book_direct_tag (
    subject_id uuid NOT NULL,
    CONSTRAINT discovery_book_direct_tag_pkey PRIMARY KEY (subject_id)
);

CREATE TABLE semantic.discovery_book_tag_revision (
    lane integer NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    changes uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT discovery_book_tag_revision_changes_check CHECK ((cardinality(changes) <= 8)),
    CONSTRAINT discovery_book_tag_revision_lane_check CHECK ((lane BETWEEN 0 AND 7)),
    CONSTRAINT discovery_book_tag_revision_revision_check CHECK ((revision >= 0)),
    CONSTRAINT discovery_book_tag_revision_pkey PRIMARY KEY (lane)
);

CREATE TABLE semantic.erasure_copy_role (
    partition_no integer NOT NULL,
    store text NOT NULL,
    record_key bigint NOT NULL,
    transaction_id uuid NOT NULL,
    account_id uuid NOT NULL,
    role text NOT NULL,
    CONSTRAINT erasure_copy_role_pkey PRIMARY KEY (partition_no, store, record_key, transaction_id, account_id, role)
);

CREATE TABLE semantic.erasure_delivery (
    partition_no integer NOT NULL,
    source_position bigint NOT NULL,
    after_store text DEFAULT ''::text NOT NULL,
    after_key bigint DEFAULT 0 NOT NULL,
    after_account uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    after_role text DEFAULT ''::text NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    original_transaction_id uuid,
    original_epoch integer,
    CONSTRAINT erasure_delivery_original CHECK ((((original_transaction_id IS NULL) AND (original_epoch IS NULL)) OR ((original_transaction_id IS NOT NULL) AND (original_epoch IS NOT NULL) AND (original_epoch > 0) AND complete))),
    CONSTRAINT erasure_delivery_pkey PRIMARY KEY (partition_no, source_position)
);

CREATE TABLE semantic.erasure_fence (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    at timestamp with time zone,
    CONSTRAINT erasure_fence_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE semantic.erasure_home (
    partition_no integer NOT NULL,
    account_id uuid NOT NULL,
    at timestamp with time zone NOT NULL,
    state text DEFAULT 'local'::text NOT NULL,
    applied boolean DEFAULT false NOT NULL,
    CONSTRAINT erasure_home_state_check CHECK ((state = ANY (ARRAY['local'::text, 'complete'::text]))),
    CONSTRAINT erasure_home_pkey PRIMARY KEY (partition_no, account_id)
);

CREATE TABLE semantic.erasure_inbox (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    source_partition integer NOT NULL,
    store text NOT NULL,
    record_key bigint NOT NULL,
    role text NOT NULL,
    delivery_position bigint NOT NULL,
    late boolean NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    CONSTRAINT erasure_inbox_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'minimized'::text, 'custody'::text, 'resolved'::text]))),
    CONSTRAINT erasure_inbox_pkey PRIMARY KEY (route, account_id, source_partition, store, record_key, role, delivery_position)
);

CREATE TABLE semantic.erasure_locator (
    partition_no integer NOT NULL,
    account_id uuid NOT NULL,
    role text NOT NULL,
    store text NOT NULL,
    record_key bigint NOT NULL,
    source_transaction_id uuid,
    source_position bigint,
    delivery_position bigint NOT NULL,
    projection_global boolean DEFAULT false NOT NULL,
    priority smallint GENERATED ALWAYS AS (
CASE
    WHEN projection_global THEN 1
    ELSE
    CASE store
        WHEN 'inbound_link'::text THEN 0
        WHEN 'outbound_link'::text THEN 0
        WHEN 'source_candidate'::text THEN 0
        WHEN 'external_claim'::text THEN 0
        WHEN 'acceptance'::text THEN 0
        WHEN 'acceptance_current'::text THEN '-1'::integer
        WHEN 'retraction'::text THEN 0
        WHEN 'statement_disclosure'::text THEN 0
        WHEN 'release_composite'::text THEN 0
        WHEN 'context_extension_activation'::text THEN 0
        WHEN 'context_extension'::text THEN 1
        WHEN 'fact'::text THEN 2
        WHEN 'candidate'::text THEN 3
        WHEN 'account_agent_subject'::text THEN 7
        WHEN 'revision'::text THEN 8
        WHEN 'write_basis'::text THEN 9
        ELSE 4
    END
END) STORED,
    state text DEFAULT 'pending'::text NOT NULL,
    CONSTRAINT erasure_locator_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT erasure_locator_role_check CHECK ((role = ANY (ARRAY['actor'::text, 'author'::text, 'editor'::text, 'acting-human'::text, 'delegate'::text, 'owner'::text, 'subject'::text, 'operator'::text]))),
    CONSTRAINT erasure_locator_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'minimized'::text]))),
    CONSTRAINT erasure_locator_pkey PRIMARY KEY (partition_no, store, record_key, account_id, role)
);

CREATE TABLE semantic.erasure_progress (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    at timestamp with time zone NOT NULL,
    partition_no integer DEFAULT 0 NOT NULL,
    state text DEFAULT 'local'::text NOT NULL,
    applied boolean DEFAULT false NOT NULL,
    job_id uuid DEFAULT gen_random_uuid() NOT NULL,
    custody_complete boolean DEFAULT false NOT NULL,
    workflow_id text,
    source_protocol integer DEFAULT 0 NOT NULL,
    source_version integer,
    CONSTRAINT erasure_progress_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4096)),
    CONSTRAINT erasure_progress_state_check CHECK ((state = ANY (ARRAY['local'::text, 'pending-shared-custody'::text]))),
    CONSTRAINT erasure_progress_pkey PRIMARY KEY (route, account_id)
);

CREATE TABLE semantic.erasure_provenance (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    record_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    minimized boolean DEFAULT false NOT NULL,
    CONSTRAINT erasure_provenance_partition_no_record_key_key UNIQUE (partition_no, record_key),
    CONSTRAINT erasure_provenance_pkey PRIMARY KEY (partition_no, transaction_id)
);

CREATE TABLE semantic.erasure_shared_custody (
    partition_no integer NOT NULL,
    account_id uuid NOT NULL,
    role text NOT NULL,
    transaction_id uuid NOT NULL,
    outbox_position bigint,
    next_event integer DEFAULT 0 NOT NULL,
    event_count integer,
    access_origin boolean DEFAULT false NOT NULL,
    field_origin boolean DEFAULT false NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    CONSTRAINT erasure_shared_custody_next_event_check CHECK (((next_event >= 0) AND (next_event <= 1000))),
    CONSTRAINT erasure_shared_custody_state_check CHECK ((((state = 'pending'::text) AND (((next_event = 0) AND (event_count IS NULL)) OR ((next_event > 0) AND (event_count IS NOT NULL) AND (next_event < event_count) AND (event_count <= 1000)))) OR ((state = 'verified'::text) AND (event_count IS NOT NULL) AND (event_count = next_event) AND (event_count > 0)))),
    CONSTRAINT erasure_shared_custody_origin UNIQUE NULLS NOT DISTINCT (partition_no, account_id, role, transaction_id, outbox_position)
);

CREATE TABLE semantic.erasure_source_commit (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    main_source_position bigint,
    main_source_slot integer,
    agent_event boolean DEFAULT false NOT NULL,
    CONSTRAINT erasure_source_commit_pkey PRIMARY KEY (partition_no, transaction_id)
);

CREATE TABLE semantic.erasure_source_disposition (
    partition_no integer NOT NULL,
    store text NOT NULL,
    record_key bigint NOT NULL,
    disposition text NOT NULL,
    transaction_id uuid NOT NULL,
    native_xmin text,
    CONSTRAINT erasure_source_disposition_disposition_check CHECK ((disposition = ANY (ARRAY['removed'::text, 'retained-nonpersonal'::text]))),
    CONSTRAINT erasure_source_disposition_pkey PRIMARY KEY (partition_no, store, record_key)
);

CREATE TABLE semantic.erasure_source_hold (
    partition_no integer NOT NULL,
    id uuid NOT NULL,
    account_id uuid NOT NULL,
    version integer NOT NULL,
    at timestamp with time zone NOT NULL,
    store text NOT NULL,
    record_key bigint NOT NULL,
    role text NOT NULL,
    delivery_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    original uuid,
    previous_terminal uuid,
    current_terminal uuid,
    source_home integer,
    source_revision integer,
    source_security_revision bigint,
    source_release text,
    slot_id uuid,
    candidate_id uuid,
    property text,
    tuple_route integer,
    source_name text,
    external_id text,
    field_group text,
    disposition text,
    origin_key text,
    CONSTRAINT erasure_source_hold_disposition_check CHECK ((disposition = ANY (ARRAY['remove'::text, 'replace'::text, 'retain_deidentified'::text]))),
    CONSTRAINT erasure_source_hold_pkey PRIMARY KEY (partition_no, id)
);

CREATE TABLE semantic.erasure_source_page (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    version integer NOT NULL,
    at timestamp with time zone NOT NULL,
    id uuid NOT NULL,
    previous_id uuid,
    source_partition integer,
    store text,
    record_key bigint,
    role text,
    delivery_position bigint,
    source_epoch integer,
    source_position bigint,
    source_transaction_id uuid,
    role_epoch integer,
    role_position bigint,
    role_transaction_id uuid,
    transfer_transaction_id uuid,
    original uuid,
    previous_terminal uuid,
    current_terminal uuid,
    source_home integer,
    source_revision integer,
    source_security_revision bigint,
    source_release text,
    slot_id uuid,
    candidate_id uuid,
    property text,
    tuple_route integer,
    source_name text,
    external_id text,
    field_group text,
    disposition text,
    complete boolean NOT NULL,
    consumed boolean DEFAULT false NOT NULL,
    origin_key text,
    numeric_cursor_id uuid,
    CONSTRAINT erasure_source_page_disposition_check CHECK ((disposition = ANY (ARRAY['remove'::text, 'replace'::text, 'retain_deidentified'::text]))),
    CONSTRAINT erasure_source_page_pkey PRIMARY KEY (route, account_id),
    CONSTRAINT erasure_source_page_route_id_key UNIQUE (route, id)
);

CREATE TABLE semantic.erasure_source_record (
    partition_no integer NOT NULL,
    account_id uuid NOT NULL,
    role text NOT NULL,
    store text NOT NULL,
    record_key bigint NOT NULL,
    delivery_position bigint NOT NULL,
    source_transaction_id uuid,
    source_position bigint,
    native_present boolean NOT NULL,
    original uuid,
    previous_terminal uuid,
    identity_epoch bigint,
    slot_id uuid,
    candidate_id uuid,
    property text,
    release text,
    context_id uuid,
    source_name text,
    external_id text,
    field_group text,
    origin_key text GENERATED ALWAYS AS (((COALESCE((source_transaction_id)::text, ''::text) || '/'::text) || COALESCE((source_position)::text, ''::text))) STORED NOT NULL,
    CONSTRAINT erasure_source_record_pkey PRIMARY KEY (partition_no, account_id, store, record_key, role, delivery_position, origin_key)
);

CREATE TABLE semantic.erasure_source_role (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    account_id uuid NOT NULL,
    role text NOT NULL,
    CONSTRAINT erasure_source_role_pkey PRIMARY KEY (partition_no, transaction_id, account_id, role)
);

CREATE TABLE semantic.erasure_source_seal (
    partition_no integer NOT NULL,
    account_id uuid NOT NULL,
    version integer NOT NULL,
    at timestamp with time zone NOT NULL,
    CONSTRAINT erasure_source_seal_pkey PRIMARY KEY (partition_no, account_id)
);

CREATE TABLE semantic.erasure_source_terminal (
    route integer CONSTRAINT erasure_source_page_route_not_null NOT NULL,
    account_id uuid CONSTRAINT erasure_source_page_account_id_not_null NOT NULL,
    version integer CONSTRAINT erasure_source_page_version_not_null NOT NULL,
    at timestamp with time zone CONSTRAINT erasure_source_page_at_not_null NOT NULL,
    id uuid CONSTRAINT erasure_source_page_id_not_null NOT NULL,
    previous_id uuid,
    source_partition integer,
    store text,
    record_key bigint,
    role text,
    delivery_position bigint,
    source_epoch integer,
    source_position bigint,
    source_transaction_id uuid,
    role_epoch integer,
    role_position bigint,
    role_transaction_id uuid,
    transfer_transaction_id uuid,
    original uuid,
    previous_terminal uuid,
    current_terminal uuid,
    source_home integer,
    source_revision integer,
    source_security_revision bigint,
    source_release text,
    slot_id uuid,
    candidate_id uuid,
    property text,
    tuple_route integer,
    source_name text,
    external_id text,
    field_group text,
    disposition text,
    complete boolean CONSTRAINT erasure_source_page_complete_not_null NOT NULL,
    consumed boolean DEFAULT false CONSTRAINT erasure_source_page_consumed_not_null NOT NULL,
    origin_key text,
    numeric_cursor_id uuid,
    CONSTRAINT erasure_source_page_disposition_check CHECK ((disposition = ANY (ARRAY['remove'::text, 'replace'::text, 'retain_deidentified'::text]))),
    CONSTRAINT erasure_source_terminal_pkey PRIMARY KEY (route, account_id),
    CONSTRAINT erasure_source_terminal_route_id_key UNIQUE (route, id)
);

CREATE TABLE semantic.erasure_zone_terminal (
    partition_no integer NOT NULL,
    record_key bigint NOT NULL,
    job_id uuid NOT NULL,
    version integer NOT NULL,
    at timestamp with time zone NOT NULL,
    epoch integer NOT NULL,
    owner_transaction uuid NOT NULL,
    owner_revision bigint NOT NULL,
    owner_lifecycle bigint NOT NULL,
    deletion_generation uuid NOT NULL,
    protection_revision bigint NOT NULL,
    terminal_transaction uuid NOT NULL,
    terminal_position bigint NOT NULL,
    terminal_revision bigint NOT NULL,
    terminal_lifecycle bigint NOT NULL,
    CONSTRAINT erasure_zone_terminal_pkey PRIMARY KEY (partition_no, record_key)
);

CREATE TRIGGER erasure_zone_terminal_immutable BEFORE DELETE OR UPDATE ON semantic.erasure_zone_terminal
    FOR EACH ROW EXECUTE FUNCTION core.history_receiving_proof_immutable();

CREATE TABLE semantic.external_claim (
    route integer NOT NULL,
    source text NOT NULL,
    external_id text NOT NULL,
    subject_id uuid,
    recorded_transaction_id uuid NOT NULL,
    reviewed_game_id uuid,
    reviewed_game_peer text,
    CONSTRAINT external_claim_subject_check CHECK (
        (subject_id IS NOT NULL AND reviewed_game_id IS NULL AND reviewed_game_peer IS NULL)
        OR (subject_id IS NULL AND reviewed_game_id IS NOT NULL AND reviewed_game_peer IS NOT NULL AND (
            (source IN ('bangumi', 'bangumi_cross_media') AND external_id ~ '^[1-9][0-9]{0,15}$'
              AND reviewed_game_peer ~ '^v[1-9][0-9]{0,30}$')
            OR (source IN ('vndb', 'vndb_cross_media') AND external_id ~ '^v[1-9][0-9]{0,30}$'
              AND reviewed_game_peer ~ '^[1-9][0-9]{0,15}$')
        ))
    ),
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT external_claim_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT external_claim_pkey PRIMARY KEY (route, source, external_id)
);

CREATE TABLE semantic.facet_population_frontier (
    partition_no integer NOT NULL,
    frontier uuid NOT NULL,
    predecessor uuid,
    observation text NOT NULL,
    binding text NOT NULL,
    capture text NOT NULL,
    state jsonb NOT NULL,
    subjects jsonb NOT NULL,
    complete boolean NOT NULL,
    expires bigint NOT NULL,
    CONSTRAINT facet_population_frontier_subjects_check CHECK (((jsonb_typeof(subjects) = 'array'::text) AND (jsonb_array_length(subjects) <= 256))),
    CONSTRAINT facet_population_frontier_pkey PRIMARY KEY (partition_no, frontier)
);

CREATE TABLE semantic.hidden_candidate (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    visibility text NOT NULL,
    security_revision bigint NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT hidden_candidate_candidate_route_check CHECK ((route = ((get_byte(uuid_send(candidate_id), 10) * 256) + get_byte(uuid_send(candidate_id), 11)))),
    CONSTRAINT hidden_candidate_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT hidden_candidate_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT hidden_candidate_subject_route_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT hidden_candidate_visibility_check CHECK ((visibility = ANY (ARRAY['hidden'::text, 'taken_down'::text]))),
    CONSTRAINT hidden_candidate_pkey PRIMARY KEY (route, subject_id, candidate_id)
);

CREATE TABLE semantic.identity_basis_shard (
    shard integer NOT NULL,
    active_homes integer NOT NULL,
    pending bigint NOT NULL,
    basis bytea NOT NULL,
    read_lineage uuid DEFAULT gen_random_uuid() NOT NULL,
    structural_revision bigint DEFAULT 0 NOT NULL,
    CONSTRAINT identity_basis_shard_active_homes_check CHECK ((active_homes BETWEEN 0 AND 64)),
    CONSTRAINT identity_basis_shard_basis_check CHECK ((octet_length(basis) = 32)),
    CONSTRAINT identity_basis_shard_pending_check CHECK ((pending >= 0)),
    CONSTRAINT identity_basis_shard_shard_check CHECK ((shard BETWEEN 0 AND 63)),
    CONSTRAINT identity_basis_shard_structural_revision_check CHECK ((structural_revision >= 0)),
    CONSTRAINT identity_basis_shard_pkey PRIMARY KEY (shard)
);

CREATE TABLE semantic.identity_epoch_ack (
    partition_no integer DEFAULT 0 NOT NULL,
    job_id uuid NOT NULL,
    step text NOT NULL,
    version integer NOT NULL,
    scope_digest text NOT NULL,
    progress jsonb NOT NULL,
    native_partition integer NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    native_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_ack_step_check CHECK ((step = ANY (ARRAY['mapping'::text, 'search-canonical-index'::text, 'library-private-follow-counts'::text]))),
    CONSTRAINT identity_epoch_ack_version_check CHECK ((version = 1)),
    CONSTRAINT identity_epoch_ack_pkey PRIMARY KEY (partition_no, job_id, step)
);

CREATE TABLE semantic.identity_epoch_admission_attempt (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    scope_digest text NOT NULL,
    state text NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_admission_attempt_state_check CHECK ((state = ANY (ARRAY['prepared'::text, 'acquired'::text, 'closed'::text]))),
    CONSTRAINT identity_epoch_admission_attempt_pkey PRIMARY KEY (partition_no, job_id)
);

CREATE TABLE semantic.identity_epoch_admission_handoff (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    scope_digest text NOT NULL,
    job_home integer NOT NULL,
    source_transaction_id uuid NOT NULL,
    inputs jsonb NOT NULL,
    CONSTRAINT identity_epoch_admission_handoff_pkey PRIMARY KEY (partition_no, job_id)
);

CREATE TABLE semantic.identity_epoch_admission_plan (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    resource_home integer NOT NULL,
    acquired_transaction_id uuid,
    acquired_epoch integer,
    acquired_position bigint,
    closed_transaction_id uuid,
    closed_epoch integer,
    closed_position bigint,
    waiting boolean DEFAULT true NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    prepared_transaction_id uuid,
    prepared_epoch integer,
    prepared_position bigint,
    released boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_epoch_admission_plan_pkey PRIMARY KEY (partition_no, job_id, resource_home)
);

CREATE TABLE semantic.identity_epoch_admission_receipt (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    scope_digest text NOT NULL,
    stage text NOT NULL,
    version integer NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_admission_receipt_stage_check CHECK ((stage = ANY (ARRAY['prepared'::text, 'acquired'::text, 'closed'::text]))),
    CONSTRAINT identity_epoch_admission_receipt_version_check CHECK ((version = 1)),
    CONSTRAINT identity_epoch_admission_receipt_pkey PRIMARY KEY (partition_no, job_id, stage)
);

CREATE TABLE semantic.identity_epoch_admission_source (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    original uuid NOT NULL,
    route integer NOT NULL,
    control_partition integer NOT NULL,
    terminal uuid NOT NULL,
    generation uuid NOT NULL,
    basis_version bigint NOT NULL,
    source_revision bigint NOT NULL,
    source_transaction_id uuid NOT NULL,
    owner_epoch integer NOT NULL,
    source_owner_epoch integer NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_admission_source_pkey PRIMARY KEY (partition_no, job_id, original)
);

CREATE TABLE semantic.identity_epoch_admission_source_hold (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    original uuid NOT NULL,
    route integer NOT NULL,
    scope_digest text NOT NULL,
    basis jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    closed boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_epoch_admission_source_hold_pkey PRIMARY KEY (partition_no, job_id, original)
);

CREATE TABLE semantic.identity_epoch_admission_validation (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    original uuid NOT NULL,
    source_home integer NOT NULL,
    transaction_id uuid NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    CONSTRAINT identity_epoch_admission_validation_pkey PRIMARY KEY (partition_no, job_id, original)
);

CREATE TABLE semantic.identity_epoch_bootstrap_basis (
    partition_no integer NOT NULL,
    source_partition integer NOT NULL,
    source_generation bigint NOT NULL,
    source_transaction_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    CONSTRAINT identity_epoch_bootstrap_basis_pkey PRIMARY KEY (partition_no, source_partition, source_generation)
);

CREATE TABLE semantic.identity_epoch_bootstrap_custody (
    partition_no integer DEFAULT 0 NOT NULL,
    source_partition integer NOT NULL,
    source_generation bigint NOT NULL,
    native_transaction_id uuid NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    stage text DEFAULT 'add'::text NOT NULL,
    CONSTRAINT identity_epoch_bootstrap_custody_stage_check CHECK ((stage = ANY (ARRAY['withdraw'::text, 'add'::text]))),
    CONSTRAINT identity_epoch_bootstrap_custody_pkey PRIMARY KEY (partition_no, source_partition, source_generation, stage)
);

CREATE TABLE semantic.identity_epoch_bootstrap_home (
    partition_no integer NOT NULL,
    phase text NOT NULL,
    after_route integer NOT NULL,
    after_original uuid NOT NULL,
    after_member uuid NOT NULL,
    generation bigint DEFAULT 0 NOT NULL,
    owner_epoch integer,
    needs_work boolean DEFAULT true NOT NULL,
    sealed_generation bigint,
    sealed_transaction_id uuid,
    sealed_epoch integer,
    sealed_position bigint,
    closure_after_route integer DEFAULT '-1'::integer NOT NULL,
    closure_after_original uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    closure_ticket_after_route integer DEFAULT '-1'::integer CONSTRAINT identity_epoch_bootstrap_ho_closure_ticket_after_route_not_null NOT NULL,
    closure_ticket_after_original uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid CONSTRAINT identity_epoch_bootstrap_ho_closure_ticket_after_origi_not_null NOT NULL,
    closure_cancel_after_route integer DEFAULT '-1'::integer CONSTRAINT identity_epoch_bootstrap_ho_closure_cancel_after_route_not_null NOT NULL,
    closure_cancel_after_original uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid CONSTRAINT identity_epoch_bootstrap_ho_closure_cancel_after_origi_not_null NOT NULL,
    CONSTRAINT identity_epoch_bootstrap_home_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_bootstrap_home_phase_check CHECK ((phase = ANY (ARRAY['subjects'::text, 'members'::text, 'dirty'::text, 'member-dirty'::text]))),
    CONSTRAINT identity_epoch_bootstrap_home_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.identity_epoch_bootstrap_page (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    generation bigint NOT NULL,
    phase text NOT NULL,
    caught_up boolean DEFAULT false NOT NULL,
    acknowledged boolean DEFAULT false NOT NULL,
    closure_page_reservation uuid,
    CONSTRAINT identity_epoch_bootstrap_page_phase_check CHECK ((phase = ANY (ARRAY['subjects'::text, 'members'::text, 'dirty'::text, 'member-dirty'::text]))),
    CONSTRAINT identity_epoch_bootstrap_page_partition_no_generation_key UNIQUE (partition_no, generation),
    CONSTRAINT identity_epoch_bootstrap_page_pkey PRIMARY KEY (partition_no, transaction_id)
);

CREATE TABLE semantic.identity_epoch_bootstrap_row (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    route integer NOT NULL,
    original uuid NOT NULL,
    terminal uuid NOT NULL,
    source_revision bigint NOT NULL,
    present boolean NOT NULL,
    previous_partition integer,
    previous_terminal uuid,
    closure_enrollment uuid DEFAULT gen_random_uuid() NOT NULL,
    closure_complete boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_epoch_bootstrap_row_pkey PRIMARY KEY (partition_no, transaction_id, original, terminal)
);

CREATE TABLE semantic.identity_epoch_bootstrap_topology (
    partition_no integer NOT NULL,
    next_partition integer DEFAULT 0 NOT NULL,
    remaining integer DEFAULT 4096 NOT NULL,
    CONSTRAINT identity_epoch_bootstrap_topology_next_partition_check CHECK ((next_partition BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_bootstrap_topology_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT identity_epoch_bootstrap_topology_remaining_check CHECK ((remaining BETWEEN 0 AND 4096)),
    CONSTRAINT identity_epoch_bootstrap_topology_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.identity_epoch_bootstrap_topology_home (
    source_partition integer CONSTRAINT identity_epoch_bootstrap_topology_hom_source_partition_not_null NOT NULL,
    closed boolean DEFAULT false NOT NULL,
    partition_no integer NOT NULL,
    CONSTRAINT identity_epoch_bootstrap_topology_home_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT identity_epoch_bootstrap_topology_home_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_bootstrap_topology_home_pkey PRIMARY KEY (partition_no, source_partition)
);

CREATE TABLE semantic.identity_epoch_change (
    partition_no integer DEFAULT 0 NOT NULL,
    job_id uuid NOT NULL,
    original uuid NOT NULL,
    previous_terminal uuid NOT NULL,
    terminal uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_change_pkey PRIMARY KEY (partition_no, job_id, original)
);

CREATE TABLE semantic.identity_epoch_control (
    partition_no integer NOT NULL,
    published_epoch bigint NOT NULL,
    pending_job uuid,
    pending_epoch bigint,
    allocated_epoch bigint DEFAULT 1 NOT NULL,
    prepare_job uuid,
    prepare_epoch bigint,
    CONSTRAINT identity_epoch_control_check CHECK (((pending_job IS NULL) = (pending_epoch IS NULL))),
    CONSTRAINT identity_epoch_control_published_epoch_check CHECK ((published_epoch >= 0)),
    CONSTRAINT identity_epoch_control_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.identity_epoch_dirty (
    route integer NOT NULL,
    original uuid NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    captured_revision bigint DEFAULT 0 NOT NULL,
    pending boolean GENERATED ALWAYS AS ((revision > captured_revision)) STORED,
    CONSTRAINT identity_epoch_dirty_check CHECK (((revision >= captured_revision) AND (captured_revision >= 0))),
    CONSTRAINT identity_epoch_dirty_pkey PRIMARY KEY (route, original)
);

CREATE TABLE semantic.identity_epoch_effect_receipt (
    partition_no integer DEFAULT 0 NOT NULL,
    job_id uuid NOT NULL,
    step text NOT NULL,
    effect_key text NOT NULL,
    kind text NOT NULL,
    native_partition integer,
    native_epoch integer,
    native_position bigint,
    native_transaction_id uuid,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_effect_receipt_check CHECK (((native_transaction_id IS NULL) = (native_partition IS NULL))),
    CONSTRAINT identity_epoch_effect_receipt_check1 CHECK (((native_transaction_id IS NULL) = (native_epoch IS NULL))),
    CONSTRAINT identity_epoch_effect_receipt_check2 CHECK (((native_transaction_id IS NULL) = (native_position IS NULL))),
    CONSTRAINT identity_epoch_effect_receipt_kind_check CHECK ((kind = ANY (ARRAY['remove'::text, 'add'::text, 'pending-fence'::text, 'published-fence'::text]))),
    CONSTRAINT identity_epoch_effect_receipt_step_check CHECK ((step = ANY (ARRAY['mapping'::text, 'search-canonical-index'::text, 'library-private-follow-counts'::text]))),
    CONSTRAINT identity_epoch_effect_receipt_pkey PRIMARY KEY (partition_no, job_id, step, effect_key)
);

CREATE TABLE semantic.identity_epoch_home_gate (
    route integer NOT NULL,
    destination uuid NOT NULL,
    original uuid NOT NULL,
    terminal uuid NOT NULL,
    epoch bigint NOT NULL,
    pending_job uuid,
    pending_epoch bigint,
    recorded_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_home_gate_check CHECK ((route = ((get_byte(uuid_send(destination), 10) * 256) + get_byte(uuid_send(destination), 11)))),
    CONSTRAINT identity_epoch_home_gate_check1 CHECK (((pending_job IS NULL) = (pending_epoch IS NULL))),
    CONSTRAINT identity_epoch_home_gate_epoch_check CHECK ((epoch >= 0)),
    CONSTRAINT identity_epoch_home_gate_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT identity_epoch_home_gate_pkey PRIMARY KEY (route, destination, original)
);

CREATE TABLE semantic.identity_epoch_input (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    terminal uuid NOT NULL,
    generation uuid NOT NULL,
    basis_version bigint NOT NULL,
    original_count bigint NOT NULL,
    control_partition integer NOT NULL,
    owner_epoch integer,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    prearm_sequence bigint DEFAULT 0 NOT NULL,
    prearm_transaction_id uuid,
    prearm_epoch integer,
    prearm_position bigint,
    prearm_cancelled_transaction_id uuid,
    CONSTRAINT identity_epoch_input_pkey PRIMARY KEY (partition_no, job_id, terminal)
);

CREATE TABLE semantic.identity_epoch_installation (
    partition_no integer NOT NULL,
    mode text NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_epoch_installation_mode_check CHECK ((mode = ANY (ARRAY['absence'::text, 'legacy'::text]))),
    CONSTRAINT identity_epoch_installation_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT identity_epoch_installation_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.identity_epoch_installation_cut (
    partition_no integer NOT NULL,
    mode text NOT NULL,
    installation_xid text NOT NULL,
    CONSTRAINT identity_epoch_installation_cut_mode_check CHECK ((mode = ANY (ARRAY['absence'::text, 'legacy'::text]))),
    CONSTRAINT identity_epoch_installation_cut_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT identity_epoch_installation_cut_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.identity_epoch_job (
    partition_no integer DEFAULT 0 NOT NULL,
    job_id uuid NOT NULL,
    epoch bigint NOT NULL,
    intent jsonb NOT NULL,
    receipt_key text NOT NULL,
    receipt jsonb NOT NULL,
    scope_digest text NOT NULL,
    state text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    remainder_terminal uuid,
    prearm_phase text DEFAULT 'prearm-open'::text NOT NULL,
    prearm_transaction_id uuid,
    cancellation_transaction_id uuid,
    follows_hold uuid[],
    CONSTRAINT identity_epoch_job_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT identity_epoch_job_follows_hold_check CHECK (((follows_hold IS NULL) OR (cardinality(follows_hold) BETWEEN 1 AND 40))),
    CONSTRAINT identity_epoch_job_prearm_phase_check CHECK ((prearm_phase = ANY (ARRAY['prearm-open'::text, 'prearm-sealed'::text, 'claiming'::text]))),
    CONSTRAINT identity_epoch_job_remainder_check CHECK (((remainder_terminal IS NULL) OR (((intent ->> 'kind'::text) = ANY (ARRAY['repoint'::text, 'unmerge'::text])) AND ((remainder_terminal)::text <> (intent ->> 'original'::text))))),
    CONSTRAINT identity_epoch_job_state_check CHECK ((state = ANY (ARRAY['preparing'::text, 'pending'::text, 'cancelling'::text, 'cancelled'::text, 'published'::text]))),
    CONSTRAINT identity_epoch_job_pkey PRIMARY KEY (partition_no, job_id)
);

CREATE TABLE semantic.identity_epoch_legacy_member (
    partition_no integer DEFAULT 0 NOT NULL,
    terminal uuid NOT NULL,
    original uuid NOT NULL,
    source_partition integer NOT NULL,
    source_generation bigint NOT NULL,
    CONSTRAINT identity_epoch_legacy_member_pkey PRIMARY KEY (partition_no, terminal, original)
);

CREATE TABLE semantic.identity_epoch_mapping_effect (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    unit integer NOT NULL,
    job_epoch bigint NOT NULL,
    scope_digest text NOT NULL,
    plan_digest text NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    source_image_version smallint,
    source_image_digest bytea,
    source_original uuid,
    source_action text,
    CONSTRAINT identity_epoch_mapping_source_effect_stamp CHECK ((((source_original IS NULL) AND (source_action IS NULL)) OR ((NOT (source_action IS DISTINCT FROM 'source'::text)) AND (source_original IS NOT NULL) AND (partition_no = (((get_byte(uuid_send(source_original), 10) * 256) + get_byte(uuid_send(source_original), 11)) / 16))))),
    CONSTRAINT identity_epoch_mapping_source_image_shape CHECK ((((source_image_version IS NULL) AND (source_image_digest IS NULL)) OR ((source_image_version IS NOT NULL) AND (source_image_version = 1) AND (source_image_digest IS NOT NULL) AND (octet_length(source_image_digest) = 32)))),
    CONSTRAINT identity_epoch_mapping_effect_pkey PRIMARY KEY (partition_no, job_id, unit)
);

CREATE TABLE semantic.identity_epoch_mapping_fence (
    route integer NOT NULL,
    destination uuid NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_mapping_fence_check CHECK ((route = ((get_byte(uuid_send(destination), 10) * 256) + get_byte(uuid_send(destination), 11)))),
    CONSTRAINT identity_epoch_mapping_fence_pkey PRIMARY KEY (route, destination)
);

CREATE TABLE semantic.identity_epoch_mapping_generation (
    partition_no integer NOT NULL,
    slot integer NOT NULL,
    job_id uuid,
    generation uuid NOT NULL,
    terminal uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    closure_copies integer DEFAULT 0 NOT NULL,
    closure_source_pool boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_epoch_mapping_generation_closure_copies_check CHECK ((closure_copies BETWEEN 0 AND 4096)),
    CONSTRAINT identity_epoch_mapping_generation_slot_check CHECK ((slot BETWEEN 0 AND 3)),
    CONSTRAINT identity_epoch_mapping_generation_partition_no_generation_key UNIQUE (partition_no, generation),
    CONSTRAINT identity_epoch_mapping_generation_pkey PRIMARY KEY (partition_no, slot)
);

CREATE TABLE semantic.identity_epoch_mapping_head (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    unit integer NOT NULL,
    frontier jsonb NOT NULL,
    change jsonb,
    payload jsonb,
    outputs jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    follow_enrolled_through integer,
    CONSTRAINT identity_epoch_mapping_head_follow_range CHECK (((follow_enrolled_through IS NULL) OR (follow_enrolled_through BETWEEN 0 AND unit))),
    CONSTRAINT identity_epoch_mapping_head_frontier_check CHECK (((jsonb_array_length((frontier -> 'after'::text)) <= 8) AND (octet_length((frontier)::text) <= 2048))),
    CONSTRAINT identity_epoch_mapping_head_outputs_check CHECK ((jsonb_array_length(outputs) <= 2)),
    CONSTRAINT identity_epoch_mapping_head_payload_check CHECK ((octet_length((payload)::text) <= 4096)),
    CONSTRAINT identity_epoch_mapping_head_unit_check CHECK ((unit >= 0)),
    CONSTRAINT identity_epoch_mapping_head_pkey PRIMARY KEY (partition_no, job_id)
);

CREATE TABLE semantic.identity_epoch_mapping_payload (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    unit integer NOT NULL,
    result jsonb NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_mapping_payload_result_check CHECK ((octet_length((result)::text) <= 4096)),
    CONSTRAINT identity_epoch_mapping_payload_pkey PRIMARY KEY (partition_no, job_id, unit)
);

CREATE TABLE semantic.identity_epoch_mapping_plan (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    unit integer NOT NULL,
    plan_digest text NOT NULL,
    home integer NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    follow_classified boolean DEFAULT false NOT NULL,
    follow_original uuid,
    follow_previous_terminal uuid,
    follow_terminal uuid,
    CONSTRAINT identity_epoch_mapping_plan_follow_shape CHECK ((((follow_original IS NULL) AND (follow_previous_terminal IS NULL) AND (follow_terminal IS NULL)) OR (follow_classified AND (follow_original IS NOT NULL) AND (follow_previous_terminal IS NOT NULL) AND (follow_terminal IS NOT NULL) AND (home = (((get_byte(uuid_send(follow_original), 10) * 256) + get_byte(uuid_send(follow_original), 11)) / 16))))),
    CONSTRAINT identity_epoch_mapping_plan_pkey PRIMARY KEY (partition_no, job_id, unit)
);

CREATE TABLE semantic.identity_epoch_mapping_point_custody (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    original uuid NOT NULL,
    job_epoch bigint NOT NULL,
    scope_digest text NOT NULL,
    route integer NOT NULL,
    terminal uuid NOT NULL,
    generation uuid NOT NULL,
    incarnation uuid NOT NULL,
    basis_version bigint NOT NULL,
    owner_epoch integer NOT NULL,
    control_partition integer NOT NULL,
    enrollment uuid NOT NULL,
    source_revision bigint NOT NULL,
    source_epoch integer NOT NULL,
    export_transaction uuid CONSTRAINT identity_epoch_mapping_point_custod_export_transaction_not_null NOT NULL,
    prepared_transaction_id uuid CONSTRAINT identity_epoch_mapping_point_c_prepared_transaction_id_not_null NOT NULL,
    prepared_epoch integer NOT NULL,
    prepared_position bigint NOT NULL,
    acquired_transaction_id uuid CONSTRAINT identity_epoch_mapping_point_c_acquired_transaction_id_not_null NOT NULL,
    acquired_epoch integer NOT NULL,
    acquired_position bigint NOT NULL,
    registration_transaction_id uuid CONSTRAINT identity_epoch_mapping_poin_registration_transaction_i_not_null NOT NULL,
    registration_epoch integer CONSTRAINT identity_epoch_mapping_point_custod_registration_epoch_not_null NOT NULL,
    registration_position bigint CONSTRAINT identity_epoch_mapping_point_cus_registration_position_not_null NOT NULL,
    registration_xid text NOT NULL,
    install_transaction_id uuid CONSTRAINT identity_epoch_mapping_point_cu_install_transaction_id_not_null NOT NULL,
    transaction_id uuid NOT NULL,
    proof_partition integer,
    proof_transaction_id uuid,
    proof_epoch integer,
    proof_position bigint,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_mapping_point_custody_check CHECK ((route = ((get_byte(uuid_send(original), 10) * 256) + get_byte(uuid_send(original), 11)))),
    CONSTRAINT identity_epoch_mapping_point_custody_check1 CHECK ((((partition_no = control_partition) AND (proof_partition IS NULL) AND (proof_transaction_id IS NULL) AND (proof_epoch IS NULL) AND (proof_position IS NULL)) OR ((partition_no <> control_partition) AND (partition_no = (route / 16)) AND (proof_partition = control_partition) AND (proof_transaction_id IS NOT NULL) AND (proof_epoch IS NOT NULL) AND (proof_position IS NOT NULL)))),
    CONSTRAINT identity_epoch_mapping_point_custody_control_partition_check CHECK ((control_partition BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_mapping_point_custody_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_mapping_point_custody_registration_xid_check CHECK ((char_length(registration_xid) > 0)),
    CONSTRAINT identity_epoch_mapping_point_custody_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT identity_epoch_mapping_point_custody_scope_digest_check CHECK ((char_length(scope_digest) = 64)),
    CONSTRAINT identity_epoch_mapping_point_custody_pkey PRIMARY KEY (partition_no, job_id, original)
);

CREATE TABLE semantic.identity_epoch_mapping_undo (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    original uuid NOT NULL,
    previous_terminal uuid NOT NULL,
    terminal uuid NOT NULL,
    unit integer NOT NULL,
    transaction_id uuid NOT NULL,
    fact_revision integer NOT NULL,
    security_revision bigint NOT NULL,
    release text NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    fact_projection_complete boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_epoch_mapping_undo_check CHECK ((partition_no = (((get_byte(uuid_send(original), 10) * 256) + get_byte(uuid_send(original), 11)) / 16))),
    CONSTRAINT identity_epoch_mapping_undo_pkey PRIMARY KEY (partition_no, job_id, original)
);

CREATE TABLE semantic.identity_epoch_mapping_withdrawal (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    original uuid NOT NULL,
    property text NOT NULL,
    target uuid NOT NULL,
    statement uuid NOT NULL,
    filter uuid NOT NULL,
    context uuid NOT NULL,
    unit integer NOT NULL,
    transaction_id uuid NOT NULL,
    "row" jsonb NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_mapping_withdrawal_check CHECK ((partition_no = (((get_byte(uuid_send(original), 10) * 256) + get_byte(uuid_send(original), 11)) / 16))),
    CONSTRAINT identity_epoch_mapping_withdrawal_row_check CHECK ((octet_length(("row")::text) <= 4096)),
    CONSTRAINT identity_epoch_mapping_withdrawal_pkey PRIMARY KEY (partition_no, job_id, original, property, target, statement, filter, context)
);

CREATE TABLE semantic.identity_epoch_member_dirty (
    route integer NOT NULL,
    terminal uuid NOT NULL,
    original uuid NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    captured_revision bigint DEFAULT 0 NOT NULL,
    pending boolean GENERATED ALWAYS AS ((revision > captured_revision)) STORED,
    CONSTRAINT identity_epoch_member_dirty_check CHECK (((revision >= captured_revision) AND (captured_revision >= 0))),
    CONSTRAINT identity_epoch_member_dirty_pkey PRIMARY KEY (route, terminal, original)
);

CREATE TABLE semantic.identity_epoch_native_commit (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    purpose text NOT NULL,
    CONSTRAINT identity_epoch_native_commit_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_native_commit_purpose_check CHECK (((purpose = ANY (ARRAY['bootstrap'::text, 'admission'::text, 'mapping'::text, 'search-canonical-index'::text, 'library-private-follow-counts'::text, 'identity-receiving-plan'::text, 'identity-receiving-record'::text, 'identity-receiving-custody'::text, 'identity-prearm'::text, 'identity-prearm-cancel'::text, 'identity-scope-registration'::text, 'identity-scope-enrollment'::text, 'identity-scope-preparation'::text, 'identity-scope-cancellation'::text, 'identity-public-capture'::text, 'identity-scope-finish'::text, 'identity-scope-retirement'::text, 'identity-scope-directory-release'::text, 'identity-prearm-release'::text])) OR (purpose = 'identity-public-output-capture'::text) OR (purpose = ANY (ARRAY['identity-public-output-applied'::text, 'identity-public-output-cancelled'::text])) OR (purpose = 'identity-platform-native-inverse-removal'::text) OR (purpose = 'identity-generation-reclaim'::text))),
    CONSTRAINT identity_epoch_native_commit_partition_no_transaction_id_ep_key UNIQUE (partition_no, transaction_id, epoch, "position"),
    CONSTRAINT identity_epoch_native_commit_pkey PRIMARY KEY (partition_no, transaction_id)
);

CREATE TABLE semantic.identity_epoch_original (
    partition_no integer DEFAULT 0 NOT NULL,
    original uuid NOT NULL,
    terminal uuid NOT NULL,
    source_partition integer NOT NULL,
    source_generation bigint NOT NULL,
    present boolean NOT NULL,
    generation uuid NOT NULL,
    closure_state text DEFAULT 'legacy'::text NOT NULL,
    closure_enrollment uuid,
    closure_incarnation uuid,
    closure_source_revision bigint,
    closure_source_epoch integer,
    closure_export_transaction uuid,
    closure_registration_transaction uuid,
    closure_registration_xid text,
    closure_install_transaction uuid,
    closure_disposition_transaction uuid,
    closure_release_transaction uuid,
    closure_disposition_epoch integer,
    closure_disposition_position bigint,
    closure_claim uuid,
    closure_reservation uuid,
    CONSTRAINT identity_epoch_original_closure_state_check CHECK ((closure_state = ANY (ARRAY['legacy'::text, 'preparing'::text, 'installed'::text, 'withdrawn'::text]))),
    CONSTRAINT identity_epoch_original_pkey PRIMARY KEY (partition_no, generation, original)
);

CREATE TABLE semantic.identity_epoch_prearm_bridge (
    partition_no integer NOT NULL,
    generation uuid NOT NULL,
    terminal uuid NOT NULL,
    owner_epoch integer NOT NULL,
    basis_version bigint NOT NULL,
    bridge_version bigint DEFAULT 0 NOT NULL,
    job_id uuid,
    job_epoch bigint,
    scope_digest text,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    reclaim_transaction_id uuid,
    CONSTRAINT identity_epoch_prearm_bridge_check CHECK (((job_id IS NULL) = (job_epoch IS NULL))),
    CONSTRAINT identity_epoch_prearm_bridge_reclaim_unclaimed CHECK (((reclaim_transaction_id IS NULL) OR (job_id IS NULL))),
    CONSTRAINT identity_epoch_prearm_bridge_partition_no_erasure_key_key UNIQUE (partition_no, erasure_key),
    CONSTRAINT identity_epoch_prearm_bridge_pkey PRIMARY KEY (partition_no, generation)
);

CREATE TABLE semantic.identity_epoch_prearm_claim (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    scope_digest text NOT NULL,
    seal jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_prearm_claim_partition_no_erasure_key_key UNIQUE (partition_no, erasure_key),
    CONSTRAINT identity_epoch_prearm_claim_pkey PRIMARY KEY (partition_no, job_id)
);

CREATE TABLE semantic.identity_epoch_prearm_custody (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    generation uuid NOT NULL,
    sequence bigint NOT NULL,
    directory_partition integer NOT NULL,
    page_id uuid NOT NULL,
    directory_receipt jsonb NOT NULL,
    source_receipt jsonb,
    empty boolean NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_prearm_custody_partition_no_directory_partit_key UNIQUE (partition_no, directory_partition, page_id),
    CONSTRAINT identity_epoch_prearm_custody_partition_no_erasure_key_key UNIQUE (partition_no, erasure_key),
    CONSTRAINT identity_epoch_prearm_custody_pkey PRIMARY KEY (partition_no, job_id, generation, sequence)
);

CREATE TABLE semantic.identity_epoch_prearm_decision (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    scope_digest text NOT NULL,
    stage text NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_prearm_decision_stage_check CHECK ((stage = ANY (ARRAY['sealed'::text, 'cancelled'::text]))),
    CONSTRAINT identity_epoch_prearm_decision_partition_no_erasure_key_key UNIQUE (partition_no, erasure_key),
    CONSTRAINT identity_epoch_prearm_decision_pkey PRIMARY KEY (partition_no, job_id, stage)
);

CREATE TABLE semantic.identity_epoch_prearm_directory (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    generation uuid NOT NULL,
    terminal uuid NOT NULL,
    basis_version bigint NOT NULL,
    owner_epoch integer NOT NULL,
    scope_digest text NOT NULL,
    attempt_transaction_id uuid NOT NULL,
    sequence bigint DEFAULT 0 NOT NULL,
    after_original uuid,
    after_scope text,
    after_registration text,
    exhausted boolean DEFAULT false NOT NULL,
    sealed_transaction_id uuid,
    released boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    cancel_sequence bigint DEFAULT 0 NOT NULL,
    cancelled_transaction_id uuid,
    release_transaction_id uuid,
    reclaim_after uuid,
    reclaim_transaction_id uuid,
    reclaimed boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_epoch_prearm_directory_reclaim_check CHECK ((((reclaim_transaction_id IS NULL) AND (reclaim_after IS NULL) AND (NOT reclaimed)) OR ((reclaim_transaction_id IS NOT NULL) AND released AND (release_transaction_id IS NOT NULL)))),
    CONSTRAINT identity_epoch_prearm_directory_partition_no_erasure_key_key UNIQUE (partition_no, erasure_key),
    CONSTRAINT identity_epoch_prearm_directory_pkey PRIMARY KEY (partition_no, job_id, generation)
);

CREATE TABLE semantic.identity_epoch_prearm_disposition (
    partition_no integer NOT NULL,
    page_id uuid NOT NULL,
    stage text NOT NULL,
    transaction_id uuid NOT NULL,
    source_receipt jsonb,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_prearm_disposition_stage_check CHECK ((stage = ANY (ARRAY['unsafe'::text, 'cancelled'::text]))),
    CONSTRAINT identity_epoch_prearm_disposition_partition_no_erasure_key_key UNIQUE (partition_no, erasure_key),
    CONSTRAINT identity_epoch_prearm_disposition_pkey PRIMARY KEY (partition_no, page_id, stage)
);

CREATE TABLE semantic.identity_epoch_prearm_inverse (
    partition_no integer NOT NULL,
    generation uuid NOT NULL,
    original uuid NOT NULL,
    scope_key text NOT NULL,
    registration text NOT NULL,
    scope jsonb NOT NULL,
    capture_id text NOT NULL,
    source_partition integer NOT NULL,
    source_owner_epoch integer NOT NULL,
    transaction_id uuid NOT NULL,
    retired boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_prearm_inverse_partition_no_erasure_key_key UNIQUE (partition_no, erasure_key),
    CONSTRAINT identity_epoch_prearm_inverse_pkey PRIMARY KEY (partition_no, generation, original, scope_key, registration)
);

CREATE TABLE semantic.identity_epoch_prearm_page (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    generation uuid NOT NULL,
    sequence bigint NOT NULL,
    page_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    original uuid,
    scope_key text,
    registration text,
    scope jsonb,
    capture_id text,
    source_partition integer,
    source_owner_epoch integer,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_prearm_page_check CHECK (((original IS NULL) = (scope IS NULL))),
    CONSTRAINT identity_epoch_prearm_page_partition_no_erasure_key_key UNIQUE (partition_no, erasure_key),
    CONSTRAINT identity_epoch_prearm_page_partition_no_page_id_key UNIQUE (partition_no, page_id),
    CONSTRAINT identity_epoch_prearm_page_pkey PRIMARY KEY (partition_no, job_id, generation, sequence)
);

CREATE TABLE semantic.identity_epoch_receipt_binding (
    partition_no integer NOT NULL,
    receipt_key text NOT NULL,
    account_id uuid NOT NULL,
    intent_digest text NOT NULL,
    generation bigint NOT NULL,
    state text NOT NULL,
    accepted_job uuid,
    accepted_epoch bigint,
    consumer_undo_generation bigint,
    consumer_undo_transaction_id uuid,
    consumer_terminal_custody bigint,
    consumer_terminal_sequence bigint,
    CONSTRAINT identity_binding_consumer_terminal_pair CHECK (((consumer_terminal_custody IS NULL) = (consumer_terminal_sequence IS NULL))),
    CONSTRAINT identity_binding_consumer_undo_pair CHECK (((consumer_undo_generation IS NULL) = (consumer_undo_transaction_id IS NULL))),
    CONSTRAINT identity_epoch_receipt_binding_check CHECK (((accepted_job IS NULL) = (accepted_epoch IS NULL))),
    CONSTRAINT identity_epoch_receipt_binding_check1 CHECK (((state = 'accepted'::text) = (accepted_job IS NOT NULL))),
    CONSTRAINT identity_epoch_receipt_binding_consumer_terminal_sequence_check CHECK ((consumer_terminal_sequence > 0)),
    CONSTRAINT identity_epoch_receipt_binding_consumer_undo_generation_check CHECK ((consumer_undo_generation >= 0)),
    CONSTRAINT identity_epoch_receipt_binding_generation_check CHECK ((generation > 0)),
    CONSTRAINT identity_epoch_receipt_binding_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_receipt_binding_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'accepted'::text, 'not-applied'::text]))),
    CONSTRAINT identity_epoch_receipt_binding_pkey PRIMARY KEY (partition_no, receipt_key)
);

CREATE TABLE semantic.identity_epoch_receipt_claim (
    partition_no integer NOT NULL,
    receipt_key text NOT NULL,
    generation bigint NOT NULL,
    intent_digest text NOT NULL,
    receipt jsonb NOT NULL,
    intent jsonb NOT NULL,
    job_id uuid NOT NULL,
    job_home integer NOT NULL,
    job_epoch bigint NOT NULL,
    scope_digest text NOT NULL,
    sources jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    imported boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_epoch_receipt_claim_pkey PRIMARY KEY (partition_no, receipt_key, generation)
);

CREATE TABLE semantic.identity_epoch_receipt_claim_commit (
    partition_no integer NOT NULL,
    receipt_key text NOT NULL,
    generation bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_epoch_receipt_claim_commit_pkey PRIMARY KEY (partition_no, receipt_key, generation)
);

CREATE TABLE semantic.identity_epoch_receipt_closure (
    partition_no integer NOT NULL,
    receipt_key text NOT NULL,
    generation bigint NOT NULL,
    resource_home integer NOT NULL,
    transaction_id uuid NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    CONSTRAINT identity_epoch_receipt_closure_pkey PRIMARY KEY (partition_no, receipt_key, generation, resource_home)
);

CREATE TABLE semantic.identity_epoch_receiving_custody (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    effect_key text NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_receiving_custody_pkey PRIMARY KEY (partition_no, job_id, effect_key)
);

CREATE TABLE semantic.identity_epoch_receiving_effect (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    effect_key text NOT NULL,
    transaction_id uuid NOT NULL,
    frontier jsonb NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_receiving_effect_frontier_check CHECK (((octet_length((frontier)::text) <= 2048) AND (jsonb_array_length((frontier -> 'after'::text)) <= 8))),
    CONSTRAINT identity_epoch_receiving_effect_pkey PRIMARY KEY (partition_no, job_id, effect_key)
);

CREATE TABLE semantic.identity_epoch_receiving_gate (
    partition_no integer NOT NULL,
    owner_id uuid NOT NULL,
    original uuid NOT NULL,
    owner_epoch integer NOT NULL,
    pending_job uuid,
    pending_epoch bigint,
    CONSTRAINT identity_epoch_receiving_gate_check CHECK (((pending_job IS NULL) = (pending_epoch IS NULL))),
    CONSTRAINT identity_epoch_receiving_gate_check1 CHECK ((partition_no = (((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11)) / 16))),
    CONSTRAINT identity_epoch_receiving_gate_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_receiving_gate_pkey PRIMARY KEY (partition_no, owner_id, original)
);

CREATE TABLE semantic.identity_epoch_receiving_plan (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    effect_key text NOT NULL,
    binding jsonb NOT NULL,
    binding_digest text NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_receiving_plan_binding_check CHECK ((octet_length((binding)::text) <= 4096)),
    CONSTRAINT identity_epoch_receiving_plan_effect_key_check CHECK ((octet_length(effect_key) BETWEEN 1 AND 256)),
    CONSTRAINT identity_epoch_receiving_plan_job_epoch_check CHECK ((job_epoch > 0)),
    CONSTRAINT identity_epoch_receiving_plan_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_receiving_plan_pkey PRIMARY KEY (partition_no, job_id, effect_key)
);

CREATE TABLE semantic.identity_epoch_receiving_record (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    effect_key text NOT NULL,
    owner_id uuid NOT NULL,
    original uuid NOT NULL,
    owner_epoch integer NOT NULL,
    binding jsonb NOT NULL,
    binding_digest text NOT NULL,
    plan jsonb NOT NULL,
    source_hold jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    native_hold jsonb,
    CONSTRAINT identity_epoch_receiving_native_variant CHECK (COALESCE(((((binding ->> 'step'::text) = 'library-private-follow-counts'::text) AND (native_hold IS NULL)) OR (((binding ->> 'step'::text) = 'search-canonical-index'::text) AND (native_hold IS NOT NULL) AND (jsonb_typeof(native_hold) = 'object'::text) AND (octet_length((native_hold)::text) <= 4096) AND ((native_hold -> 'source'::text) = (binding -> 'source'::text)) AND ((native_hold -> 'locator'::text) = ((binding -> 'source'::text) -> 'locator'::text)) AND ((native_hold ->> 'holdId'::text) IS NOT NULL))), false)),
    CONSTRAINT identity_epoch_receiving_record_binding_check CHECK ((octet_length((binding)::text) <= 4096)),
    CONSTRAINT identity_epoch_receiving_record_effect_key_check CHECK ((octet_length(effect_key) BETWEEN 1 AND 256)),
    CONSTRAINT identity_epoch_receiving_record_job_epoch_check CHECK ((job_epoch > 0)),
    CONSTRAINT identity_epoch_receiving_record_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_receiving_record_pkey PRIMARY KEY (partition_no, job_id, effect_key)
);

CREATE TABLE semantic.identity_epoch_receiving_search_progress (
    partition_no integer NOT NULL,
    job_id uuid NOT NULL,
    effect_key text NOT NULL,
    owner_id uuid NOT NULL,
    original uuid NOT NULL,
    accepted_transaction_id uuid CONSTRAINT identity_epoch_receiving_searc_accepted_transaction_id_not_null NOT NULL,
    binding_digest text CONSTRAINT identity_epoch_receiving_search_progres_binding_digest_not_null NOT NULL,
    applied_transaction_id uuid,
    released_transaction_id uuid,
    revision bigint DEFAULT 0 NOT NULL,
    after_key text,
    state text DEFAULT 'progress'::text NOT NULL,
    CONSTRAINT identity_epoch_receiving_search_progress_after_key_check CHECK ((octet_length(after_key) BETWEEN 1 AND 2048)),
    CONSTRAINT identity_epoch_receiving_search_progress_check CHECK (((state = 'progress'::text) OR (applied_transaction_id IS NOT NULL))),
    CONSTRAINT identity_epoch_receiving_search_progress_check1 CHECK (((state = 'released'::text) = (released_transaction_id IS NOT NULL))),
    CONSTRAINT identity_epoch_receiving_search_progress_revision_check CHECK ((revision >= 0)),
    CONSTRAINT identity_epoch_receiving_search_progress_state_check CHECK ((state = ANY (ARRAY['progress'::text, 'settled'::text, 'released'::text]))),
    CONSTRAINT identity_epoch_receiving_search_progress_pkey PRIMARY KEY (partition_no, job_id, effect_key)
);

CREATE TABLE semantic.identity_epoch_source_consumer_custody (
    partition_no integer NOT NULL,
    receipt_key text NOT NULL,
    source_digest text NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    source_transaction_id uuid CONSTRAINT identity_epoch_source_consumer_c_source_transaction_id_not_null NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    barrier_account_id uuid CONSTRAINT identity_epoch_source_consumer_cust_barrier_account_id_not_null NOT NULL,
    barrier_account_route integer CONSTRAINT identity_epoch_source_consumer_c_barrier_account_route_not_null NOT NULL,
    barrier_version integer NOT NULL,
    barrier_at timestamp with time zone NOT NULL,
    erased_role text NOT NULL,
    binding_generation bigint CONSTRAINT identity_epoch_source_consumer_cust_binding_generation_not_null NOT NULL,
    binding_transaction_id uuid CONSTRAINT identity_epoch_source_consumer__binding_transaction_id_not_null NOT NULL,
    scope_digest text NOT NULL,
    owner_epoch integer NOT NULL,
    transaction_id uuid NOT NULL,
    state text DEFAULT 'retained'::text NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_source_consumer_cust_barrier_account_route_check CHECK ((barrier_account_route BETWEEN 0 AND 65535)),
    CONSTRAINT identity_epoch_source_consumer_custody_barrier_version_check CHECK ((barrier_version > 0)),
    CONSTRAINT identity_epoch_source_consumer_custody_binding_generation_check CHECK ((binding_generation > 0)),
    CONSTRAINT identity_epoch_source_consumer_custody_check CHECK ((barrier_account_route = ((get_byte(uuid_send(barrier_account_id), 10) * 256) + get_byte(uuid_send(barrier_account_id), 11)))),
    CONSTRAINT identity_epoch_source_consumer_custody_erased_role_check CHECK ((erased_role = ANY (ARRAY['subject'::text, 'requester'::text, 'decider'::text]))),
    CONSTRAINT identity_epoch_source_consumer_custody_job_epoch_check CHECK ((job_epoch > 0)),
    CONSTRAINT identity_epoch_source_consumer_custody_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT identity_epoch_source_consumer_custody_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_source_consumer_custody_receipt_key_check CHECK ((octet_length(receipt_key) <= 160)),
    CONSTRAINT identity_epoch_source_consumer_custody_scope_digest_check CHECK ((octet_length(scope_digest) <= 128)),
    CONSTRAINT identity_epoch_source_consumer_custody_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT identity_epoch_source_consumer_custody_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT identity_epoch_source_consumer_custody_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT identity_epoch_source_consumer_custody_state_check CHECK ((state = 'retained'::text)),
    CONSTRAINT identity_epoch_source_consumer_custody_pkey PRIMARY KEY (partition_no, receipt_key, source_digest, barrier_account_id, barrier_version, barrier_at, erased_role, binding_generation)
);

CREATE TABLE semantic.identity_epoch_source_consumer_terminal (
    partition_no integer NOT NULL,
    custody_key bigint NOT NULL,
    sequence bigint NOT NULL,
    previous_sequence bigint,
    state text NOT NULL,
    directory_after jsonb,
    ticket_key text,
    effect_after jsonb,
    seal_digest text,
    scope_partition integer,
    scope_epoch integer,
    scope_position bigint,
    scope_transaction_id uuid,
    replay_generation bigint CONSTRAINT identity_epoch_source_consumer_termi_replay_generation_not_null NOT NULL,
    undo_generation bigint CONSTRAINT identity_epoch_source_consumer_termina_undo_generation_not_null NOT NULL,
    restore_generation bigint CONSTRAINT identity_epoch_source_consumer_term_restore_generation_not_null NOT NULL,
    owner_epoch integer NOT NULL,
    transaction_id uuid NOT NULL,
    receiving_partition integer,
    receiving_epoch integer,
    receiving_position bigint,
    receiving_transaction_id uuid,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_source_consumer_termin_receiving_partition_check CHECK ((receiving_partition BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_source_consumer_termina_receiving_position_check CHECK ((receiving_position > 0)),
    CONSTRAINT identity_epoch_source_consumer_termina_restore_generation_check CHECK ((restore_generation >= 0)),
    CONSTRAINT identity_epoch_source_consumer_terminal_check CHECK ((((sequence = 1) AND (previous_sequence IS NULL)) OR ((sequence > 1) AND (previous_sequence IS NOT NULL) AND (previous_sequence = (sequence - 1))))),
    CONSTRAINT identity_epoch_source_consumer_terminal_check1 CHECK (((COALESCE((jsonb_array_length((directory_after -> 'after'::text)) + 1), 0) +
CASE
    WHEN (effect_after IS NULL) THEN 0
    ELSE 2
END) <= 8)),
    CONSTRAINT identity_epoch_source_consumer_terminal_check2 CHECK ((octet_length((jsonb_build_array(directory_after, effect_after))::text) <= 2048)),
    CONSTRAINT identity_epoch_source_consumer_terminal_check3 CHECK ((((scope_partition IS NULL) AND (scope_epoch IS NULL) AND (scope_position IS NULL) AND (scope_transaction_id IS NULL)) OR ((scope_partition IS NOT NULL) AND (scope_epoch IS NOT NULL) AND (scope_position IS NOT NULL) AND (scope_transaction_id IS NOT NULL)))),
    CONSTRAINT identity_epoch_source_consumer_terminal_check4 CHECK ((((state = 'transferred'::text) AND (receiving_partition = partition_no) AND (receiving_epoch = owner_epoch) AND (receiving_partition IS NOT NULL) AND (receiving_epoch IS NOT NULL) AND (receiving_position IS NOT NULL) AND (receiving_transaction_id IS NOT NULL)) OR ((state <> 'transferred'::text) AND (receiving_partition IS NULL) AND (receiving_epoch IS NULL) AND (receiving_position IS NULL) AND (receiving_transaction_id IS NULL)))),
    CONSTRAINT identity_epoch_source_consumer_terminal_check5 CHECK (((state = 'scope'::text) OR (effect_after IS NULL))),
    CONSTRAINT identity_epoch_source_consumer_terminal_check6 CHECK (((state <> ALL (ARRAY['discharged'::text, 'transferred'::text])) OR (directory_after IS NOT NULL))),
    CONSTRAINT identity_epoch_source_consumer_terminal_check7 CHECK (((scope_transaction_id IS NULL) OR ((ticket_key IS NOT NULL) AND (seal_digest IS NOT NULL)))),
    CONSTRAINT identity_epoch_source_consumer_terminal_directory_after_check CHECK (((directory_after IS NULL) OR ((jsonb_typeof(directory_after) = 'object'::text) AND (jsonb_typeof((directory_after -> 'after'::text)) = 'array'::text) AND (jsonb_array_length((directory_after -> 'after'::text)) <= 8)))),
    CONSTRAINT identity_epoch_source_consumer_terminal_effect_after_check CHECK (((effect_after IS NULL) OR ((jsonb_typeof(effect_after) = 'object'::text) AND (effect_after ? 'effectKey'::text) AND ((effect_after ->> 'disposition'::text) = ANY (ARRAY['OLD'::text, 'NEW'::text, 'first-apply'::text, 'handoff'::text]))))),
    CONSTRAINT identity_epoch_source_consumer_terminal_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT identity_epoch_source_consumer_terminal_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_source_consumer_terminal_receiving_epoch_check CHECK ((receiving_epoch > 0)),
    CONSTRAINT identity_epoch_source_consumer_terminal_replay_generation_check CHECK ((replay_generation >= 0)),
    CONSTRAINT identity_epoch_source_consumer_terminal_scope_epoch_check CHECK ((scope_epoch > 0)),
    CONSTRAINT identity_epoch_source_consumer_terminal_scope_partition_check CHECK ((scope_partition BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_source_consumer_terminal_scope_position_check CHECK ((scope_position > 0)),
    CONSTRAINT identity_epoch_source_consumer_terminal_seal_digest_check CHECK ((seal_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT identity_epoch_source_consumer_terminal_sequence_check CHECK ((sequence > 0)),
    CONSTRAINT identity_epoch_source_consumer_terminal_state_check CHECK ((state = ANY (ARRAY['scope'::text, 'directory'::text, 'discharged'::text, 'transferred'::text]))),
    CONSTRAINT identity_epoch_source_consumer_terminal_ticket_key_check CHECK ((ticket_key ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT identity_epoch_source_consumer_terminal_undo_generation_check CHECK ((undo_generation >= 0)),
    CONSTRAINT identity_epoch_source_consumer_ter_partition_no_erasure_key_key UNIQUE (partition_no, erasure_key),
    CONSTRAINT identity_epoch_source_consumer_terminal_pkey PRIMARY KEY (partition_no, custody_key, sequence)
);

CREATE TABLE semantic.identity_epoch_step (
    partition_no integer NOT NULL,
    transaction_id uuid NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    step text NOT NULL,
    version integer NOT NULL,
    scope_digest text NOT NULL,
    frontier jsonb NOT NULL,
    state text NOT NULL,
    work jsonb NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT identity_epoch_step_frontier_check CHECK (((octet_length((frontier)::text) <= 2048) AND (jsonb_array_length((frontier -> 'after'::text)) <= 8))),
    CONSTRAINT identity_epoch_step_state_check CHECK ((state = ANY (ARRAY['more'::text, 'complete'::text]))),
    CONSTRAINT identity_epoch_step_step_check CHECK ((step = ANY (ARRAY['mapping'::text, 'search-canonical-index'::text, 'library-private-follow-counts'::text]))),
    CONSTRAINT identity_epoch_step_version_check CHECK ((version = 1)),
    CONSTRAINT identity_epoch_step_pkey PRIMARY KEY (partition_no, transaction_id, job_id, step)
);

CREATE TABLE semantic.identity_epoch_topology_custody (
    source_partition integer NOT NULL,
    source_generation bigint NOT NULL,
    source_epoch integer NOT NULL,
    source_transaction_id uuid NOT NULL,
    source_position bigint NOT NULL,
    partition_no integer NOT NULL,
    CONSTRAINT identity_epoch_topology_custody_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT identity_epoch_topology_custody_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT identity_epoch_topology_custody_pkey PRIMARY KEY (partition_no, source_partition)
);

CREATE TABLE semantic.identity_home (
    partition_no integer NOT NULL,
    epoch integer,
    node text,
    write_state text,
    moved_to text,
    generation numeric NOT NULL,
    group_pending bigint NOT NULL,
    control_epoch bigint,
    control_pending boolean NOT NULL,
    pending bigint GENERATED ALWAYS AS ((group_pending + (control_pending)::integer)) STORED,
    birth_revision bigint DEFAULT 0 NOT NULL,
    birth_xid xid8,
    CONSTRAINT identity_home_birth_revision_check CHECK ((birth_revision >= 0)),
    CONSTRAINT identity_home_group_pending_check CHECK ((group_pending >= 0)),
    CONSTRAINT identity_home_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_home_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.identity_public_capture (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    source_id text NOT NULL,
    source_epoch integer NOT NULL,
    configuration text NOT NULL,
    read_definition text NOT NULL,
    definition_digest text NOT NULL,
    home integer DEFAULT 0 NOT NULL,
    after_route integer,
    after_id uuid,
    version bigint DEFAULT 1 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    transaction_id uuid,
    CONSTRAINT identity_public_capture_home_check CHECK ((home BETWEEN 0 AND 4096)),
    CONSTRAINT identity_public_capture_pkey PRIMARY KEY (partition_no, capture_id)
);

CREATE TABLE semantic.identity_public_capture_home (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    home integer NOT NULL,
    owner_epoch integer NOT NULL,
    writer_revision bigint NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_public_capture_home_pkey PRIMARY KEY (partition_no, capture_id, home)
);

CREATE TABLE semantic.identity_public_capture_key (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    original uuid NOT NULL,
    CONSTRAINT identity_public_capture_key_pkey PRIMARY KEY (partition_no, capture_id, original)
);

CREATE TABLE semantic.identity_public_capture_page (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    page_version bigint NOT NULL,
    payload jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_capture_page_payload_check CHECK ((octet_length((payload)::text) <= 4096)),
    CONSTRAINT identity_public_capture_page_pkey PRIMARY KEY (partition_no, capture_id, page_version)
);

CREATE TABLE semantic.identity_public_dirty (
    partition_no integer NOT NULL,
    original uuid NOT NULL,
    revision bigint NOT NULL,
    CONSTRAINT identity_public_dirty_pkey PRIMARY KEY (partition_no, original)
);

CREATE TABLE semantic.identity_public_output_accepted (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    hold_id uuid NOT NULL,
    binding_digest text NOT NULL,
    definition_digest text NOT NULL,
    binding jsonb NOT NULL,
    definition jsonb NOT NULL,
    definition_bytes integer GENERATED ALWAYS AS (octet_length((definition)::text)) STORED NOT NULL,
    scope_key text NOT NULL,
    reservation_id text NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_output_accepted_binding_check CHECK ((octet_length((binding)::text) <= 16384)),
    CONSTRAINT identity_public_output_accepted_definition_check CHECK ((definition_bytes <= 2097152)),
    CONSTRAINT identity_public_output_accepted_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_public_output_accepted_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_accepted_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_accepted_reservation_id_check CHECK ((octet_length(reservation_id) <= 256)),
    CONSTRAINT identity_public_output_accepted_scope_key_check CHECK ((scope_key ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT identity_public_output_accepted_pkey PRIMARY KEY (partition_no, capture_id)
);

CREATE TABLE semantic.identity_public_output_consumer (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    consumer_id uuid NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_output_consumer_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_public_output_consumer_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_consumer_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_consumer_pkey PRIMARY KEY (partition_no, capture_id, consumer_id)
);

CREATE TABLE semantic.identity_public_output_disposition (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    hold_id uuid NOT NULL,
    binding_digest text NOT NULL,
    kind text NOT NULL,
    manifest_digest text,
    seal_transaction_id uuid,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_output_disposition_kind_check CHECK ((kind = ANY (ARRAY['applied'::text, 'cancelled'::text]))),
    CONSTRAINT identity_public_output_disposition_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_public_output_disposition_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_disposition_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_disposition_pkey PRIMARY KEY (partition_no, capture_id)
);

CREATE TABLE semantic.identity_public_output_fence (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    kind text NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_output_fence_kind_check CHECK ((kind = ANY (ARRAY['applied'::text, 'cancelled'::text]))),
    CONSTRAINT identity_public_output_fence_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_public_output_fence_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_fence_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_fence_pkey PRIMARY KEY (partition_no, capture_id)
);

CREATE TABLE semantic.identity_public_output_gate (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    original_epoch bigint NOT NULL,
    receiving_epoch bigint NOT NULL,
    enrolled_count bigint DEFAULT 0 NOT NULL,
    state text DEFAULT 'open'::text NOT NULL,
    native_epoch integer,
    native_position bigint,
    transaction_id uuid,
    native_xid xid8,
    CONSTRAINT identity_public_output_gate_check CHECK ((((state = 'open'::text) AND (receiving_epoch = original_epoch) AND (transaction_id IS NULL) AND (native_epoch IS NULL) AND (native_position IS NULL) AND (native_xid IS NULL)) OR ((state <> 'open'::text) AND (receiving_epoch = (original_epoch + 1)) AND (transaction_id IS NOT NULL) AND (native_epoch IS NOT NULL) AND (native_position > 0) AND (native_xid IS NOT NULL)))),
    CONSTRAINT identity_public_output_gate_enrolled_count_check CHECK ((enrolled_count >= 0)),
    CONSTRAINT identity_public_output_gate_original_epoch_check CHECK ((original_epoch > 0)),
    CONSTRAINT identity_public_output_gate_state_check CHECK ((state = ANY (ARRAY['open'::text, 'applied'::text, 'cancelled'::text]))),
    CONSTRAINT identity_public_output_gate_pkey PRIMARY KEY (partition_no, capture_id)
);

CREATE TABLE semantic.identity_public_output_member (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    terminal uuid NOT NULL,
    CONSTRAINT identity_public_output_member_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_member_pkey PRIMARY KEY (partition_no, capture_id, terminal)
);

CREATE TABLE semantic.identity_public_output_original (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    original uuid NOT NULL,
    terminal uuid NOT NULL,
    mapping_epoch bigint NOT NULL,
    CONSTRAINT identity_public_output_original_mapping_epoch_check CHECK ((mapping_epoch > 0)),
    CONSTRAINT identity_public_output_original_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_original_pkey PRIMARY KEY (partition_no, capture_id, original)
);

CREATE TABLE semantic.identity_public_output_page (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    version bigint NOT NULL,
    predecessor text NOT NULL,
    manifest_digest text NOT NULL,
    body jsonb NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_output_page_body_check CHECK ((octet_length((body)::text) <= 65536)),
    CONSTRAINT identity_public_output_page_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_public_output_page_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_page_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_page_version_check CHECK ((version > 0)),
    CONSTRAINT identity_public_output_page_pkey PRIMARY KEY (partition_no, capture_id, version)
);

CREATE TABLE semantic.identity_public_output_progress (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    after_key jsonb,
    exhausted boolean DEFAULT false NOT NULL,
    manifest_digest text NOT NULL,
    raw_count bigint DEFAULT 0 NOT NULL,
    canonical_count bigint DEFAULT 0 NOT NULL,
    pending jsonb,
    closure_after bigint DEFAULT 0 NOT NULL,
    CONSTRAINT identity_public_output_progress_canonical_count_check CHECK ((canonical_count >= 0)),
    CONSTRAINT identity_public_output_progress_closure_after_check CHECK ((closure_after >= 0)),
    CONSTRAINT identity_public_output_progress_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_progress_pending_check CHECK ((octet_length((pending)::text) <= 65536)),
    CONSTRAINT identity_public_output_progress_raw_count_check CHECK ((raw_count >= 0)),
    CONSTRAINT identity_public_output_progress_version_check CHECK ((version >= 0)),
    CONSTRAINT identity_public_output_progress_pkey PRIMARY KEY (partition_no, capture_id)
);

CREATE TABLE semantic.identity_public_output_seal (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    manifest_digest text NOT NULL,
    version bigint NOT NULL,
    raw_count bigint NOT NULL,
    canonical_count bigint NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_output_seal_canonical_count_check CHECK ((canonical_count >= 0)),
    CONSTRAINT identity_public_output_seal_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_public_output_seal_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_seal_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_seal_raw_count_check CHECK ((raw_count >= 0)),
    CONSTRAINT identity_public_output_seal_version_check CHECK ((version >= 0)),
    CONSTRAINT identity_public_output_seal_pkey PRIMARY KEY (partition_no, capture_id)
);

CREATE TABLE semantic.identity_public_output_stage (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    hold_id uuid NOT NULL,
    binding_digest text NOT NULL,
    original_receiving_epoch bigint NOT NULL,
    kind text NOT NULL,
    purpose text NOT NULL,
    successor_hold_id uuid,
    cancellation_epoch bigint,
    manifest_digest text,
    seal_transaction_id uuid,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    native_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    CONSTRAINT identity_public_output_stage_check CHECK ((((kind = 'applied'::text) AND (purpose = 'identity-public-output-applied'::text) AND (successor_hold_id IS NOT NULL) AND (successor_hold_id <> hold_id) AND (cancellation_epoch IS NULL) AND (manifest_digest IS NOT NULL) AND (manifest_digest ~ '^[0-9a-f]{64}$'::text) AND (seal_transaction_id IS NOT NULL)) OR ((kind = 'cancelled'::text) AND (purpose = 'identity-public-output-cancelled'::text) AND (successor_hold_id IS NULL) AND (cancellation_epoch IS NOT NULL) AND (cancellation_epoch = (original_receiving_epoch + 1)) AND (manifest_digest IS NULL) AND (seal_transaction_id IS NULL)))),
    CONSTRAINT identity_public_output_stage_kind_check CHECK ((kind = ANY (ARRAY['applied'::text, 'cancelled'::text]))),
    CONSTRAINT identity_public_output_stage_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_stage_original_receiving_epoch_check CHECK ((original_receiving_epoch > 0)),
    CONSTRAINT identity_public_output_stage_pkey PRIMARY KEY (partition_no, capture_id)
);

CREATE TABLE semantic.identity_public_output_subject_cut (
    partition_no integer NOT NULL,
    capture_partition integer NOT NULL,
    capture_id uuid NOT NULL,
    original uuid NOT NULL,
    generation uuid NOT NULL,
    terminal uuid NOT NULL,
    mapping_epoch bigint NOT NULL,
    scope_key text NOT NULL,
    registration uuid NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_output_subject_cut_mapping_epoch_check CHECK ((mapping_epoch > 0)),
    CONSTRAINT identity_public_output_subject_cut_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_public_output_subject_cut_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_subject_cut_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_subject_cut_pkey PRIMARY KEY (partition_no, capture_partition, capture_id, original)
);

CREATE TABLE semantic.identity_public_output_subject_release (
    partition_no integer NOT NULL,
    capture_partition integer CONSTRAINT identity_public_output_subject_relea_capture_partition_not_null NOT NULL,
    capture_id uuid NOT NULL,
    original uuid NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_output_subject_release_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_public_output_subject_release_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_subject_release_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_subject_release_pkey PRIMARY KEY (partition_no, capture_partition, capture_id, original)
);

CREATE TABLE semantic.identity_public_output_subject_slot (
    partition_no integer NOT NULL,
    capture_partition integer NOT NULL,
    capture_id uuid NOT NULL,
    original uuid NOT NULL,
    generation uuid NOT NULL,
    terminal uuid NOT NULL,
    released boolean NOT NULL,
    CONSTRAINT identity_public_output_subject_slot_capture_partition_check CHECK ((capture_partition BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_subject_slot_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_subject_slot_pkey PRIMARY KEY (partition_no, capture_partition, capture_id, original)
);

CREATE TABLE semantic.identity_public_output_transition (
    partition_no integer NOT NULL,
    capture_id uuid NOT NULL,
    kind text NOT NULL,
    successor_hold_id uuid,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_public_output_transition_check CHECK (((kind = 'applied'::text) = (successor_hold_id IS NOT NULL))),
    CONSTRAINT identity_public_output_transition_kind_check CHECK ((kind = ANY (ARRAY['applied'::text, 'cancelled'::text]))),
    CONSTRAINT identity_public_output_transition_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_public_output_transition_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_public_output_transition_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_public_output_transition_pkey PRIMARY KEY (partition_no, capture_id)
);

CREATE TABLE semantic.identity_public_writer (
    partition_no integer NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT identity_public_writer_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.identity_rating_repair_drain_head (
    partition_no integer NOT NULL,
    overflow boolean DEFAULT false NOT NULL,
    overflow_original uuid,
    CONSTRAINT identity_rating_repair_drain_head_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_rating_repair_drain_head_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.identity_rating_repair_handoff (
    partition_no integer NOT NULL,
    obligation_id uuid NOT NULL,
    home integer NOT NULL,
    originals jsonb NOT NULL,
    mappings jsonb NOT NULL,
    later_change boolean DEFAULT false NOT NULL,
    receipt_transaction_id uuid NOT NULL,
    CONSTRAINT identity_rating_repair_handoff_home_check CHECK ((home BETWEEN 0 AND 4095)),
    CONSTRAINT identity_rating_repair_handoff_mappings_check CHECK ((octet_length((mappings)::text) <= 65536)),
    CONSTRAINT identity_rating_repair_handoff_originals_check CHECK ((octet_length((originals)::text) <= 16384)),
    CONSTRAINT identity_rating_repair_handoff_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_rating_repair_handoff_pkey PRIMARY KEY (partition_no, obligation_id, home)
);

CREATE TABLE semantic.identity_rating_repair_journal (
    partition_no integer NOT NULL,
    scope_key text NOT NULL,
    scope jsonb NOT NULL,
    owner_node text NOT NULL,
    owner_epoch integer NOT NULL,
    checkpoint jsonb,
    reclaimed boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_rating_repair_journal_check CHECK (((NOT reclaimed) OR (NOT ((checkpoint ->> 'phase'::text) IS DISTINCT FROM 'complete'::text)))),
    CONSTRAINT identity_rating_repair_journal_checkpoint_check CHECK ((octet_length((checkpoint)::text) <= 32768)),
    CONSTRAINT identity_rating_repair_journal_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT identity_rating_repair_journal_owner_node_check CHECK ((octet_length(owner_node) BETWEEN 1 AND 256)),
    CONSTRAINT identity_rating_repair_journal_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_rating_repair_journal_scope_check CHECK ((octet_length((scope)::text) <= 4096)),
    CONSTRAINT identity_rating_repair_journal_scope_key_check CHECK ((scope_key ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT identity_rating_repair_journal_pkey PRIMARY KEY (partition_no, scope_key)
);

CREATE TABLE semantic.identity_rating_repair_obligation (
    partition_no integer NOT NULL,
    obligation_id uuid NOT NULL,
    voter_id uuid NOT NULL,
    work_id uuid NOT NULL,
    generation text NOT NULL,
    page_id uuid NOT NULL,
    page_digest text NOT NULL,
    mapping_digest text NOT NULL,
    mappings jsonb NOT NULL,
    originals jsonb NOT NULL,
    through_question_id uuid,
    through_target_id uuid,
    prepare_homes jsonb DEFAULT '[]'::jsonb NOT NULL,
    owner_node text NOT NULL,
    owner_epoch integer NOT NULL,
    state text NOT NULL,
    later_change boolean DEFAULT false NOT NULL,
    later_vote boolean DEFAULT false NOT NULL,
    receipt_transaction_id uuid,
    drain_receipt_id uuid,
    CONSTRAINT identity_rating_repair_obligation_check CHECK (((state = 'bound'::text) = (receipt_transaction_id IS NOT NULL))),
    CONSTRAINT identity_rating_repair_obligation_check1 CHECK (((through_question_id IS NULL) = (through_target_id IS NULL))),
    CONSTRAINT identity_rating_repair_obligation_generation_check CHECK ((generation ~ '^[1-9][0-9]{0,17}$'::text)),
    CONSTRAINT identity_rating_repair_obligation_mapping_digest_check CHECK ((mapping_digest ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT identity_rating_repair_obligation_mappings_check CHECK ((octet_length((mappings)::text) <= 65536)),
    CONSTRAINT identity_rating_repair_obligation_originals_check CHECK ((octet_length((originals)::text) <= 16384)),
    CONSTRAINT identity_rating_repair_obligation_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT identity_rating_repair_obligation_owner_node_check CHECK ((octet_length(owner_node) BETWEEN 1 AND 256)),
    CONSTRAINT identity_rating_repair_obligation_page_digest_check CHECK ((page_digest ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT identity_rating_repair_obligation_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_rating_repair_obligation_prepare_homes_check CHECK (((jsonb_typeof(prepare_homes) = 'array'::text) AND (jsonb_array_length(prepare_homes) <= 64))),
    CONSTRAINT identity_rating_repair_obligation_state_check CHECK ((state = ANY (ARRAY['preparing'::text, 'held'::text, 'bound'::text]))),
    CONSTRAINT identity_rating_repair_obliga_partition_no_voter_id_page_id_key UNIQUE (partition_no, voter_id, page_id),
    CONSTRAINT identity_rating_repair_obligation_pkey PRIMARY KEY (partition_no, obligation_id)
);

CREATE TABLE semantic.identity_rating_repair_page (
    partition_no integer NOT NULL,
    scope_key text NOT NULL,
    selection_digest text NOT NULL,
    selected_page jsonb NOT NULL,
    binding jsonb NOT NULL,
    receipt jsonb NOT NULL,
    acknowledged boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_rating_repair_page_binding_check CHECK ((octet_length((binding)::text) <= 16384)),
    CONSTRAINT identity_rating_repair_page_receipt_check CHECK ((octet_length((receipt)::text) <= 8192)),
    CONSTRAINT identity_rating_repair_page_selected_page_check CHECK ((octet_length((selected_page)::text) <= 131072)),
    CONSTRAINT identity_rating_repair_page_selection_digest_check CHECK ((selection_digest ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT identity_rating_repair_page_pkey PRIMARY KEY (partition_no, scope_key, selection_digest)
);

CREATE TABLE semantic.identity_rating_repair_prepare (
    partition_no integer NOT NULL,
    prepare_id uuid NOT NULL,
    voter_partition integer NOT NULL,
    obligation_id uuid NOT NULL,
    originals jsonb NOT NULL,
    mappings jsonb NOT NULL,
    extra_homes jsonb DEFAULT '[]'::jsonb NOT NULL,
    owner_node text NOT NULL,
    owner_epoch integer NOT NULL,
    later_change boolean DEFAULT false NOT NULL,
    receipt_transaction_id uuid NOT NULL,
    CONSTRAINT identity_rating_repair_prepare_extra_homes_check CHECK (((jsonb_typeof(extra_homes) = 'array'::text) AND (jsonb_array_length(extra_homes) <= 64))),
    CONSTRAINT identity_rating_repair_prepare_mappings_check CHECK ((octet_length((mappings)::text) <= 65536)),
    CONSTRAINT identity_rating_repair_prepare_originals_check CHECK ((octet_length((originals)::text) <= 16384)),
    CONSTRAINT identity_rating_repair_prepare_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT identity_rating_repair_prepare_owner_node_check CHECK ((octet_length(owner_node) BETWEEN 1 AND 256)),
    CONSTRAINT identity_rating_repair_prepare_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_rating_repair_prepare_voter_partition_check CHECK ((voter_partition BETWEEN 0 AND 4095)),
    CONSTRAINT identity_rating_repair_prepare_partition_no_obligation_id_key UNIQUE (partition_no, obligation_id),
    CONSTRAINT identity_rating_repair_prepare_pkey PRIMARY KEY (partition_no, prepare_id)
);

CREATE TABLE semantic.identity_receiving_capture_pending (
    transaction_xid text NOT NULL,
    ordinal bigint NOT NULL,
    partition_no integer NOT NULL,
    store text NOT NULL,
    record_key bigint NOT NULL,
    job_id uuid,
    source_transaction_id uuid,
    native_transaction_id uuid,
    copy_roles bigint,
    source_roles bigint,
    basis_locators integer,
    basis_bytes integer,
    armed boolean DEFAULT false NOT NULL,
    native_basis_locators integer,
    native_basis_bytes integer,
    copy_identity text,
    source_identity text,
    CONSTRAINT identity_receiving_capture_native_basis CHECK (((NOT armed) OR (((native_basis_locators IS NULL) OR (native_basis_locators BETWEEN 0 AND 5)) AND ((native_basis_bytes IS NULL) OR (native_basis_bytes = ANY (ARRAY[0, 92]))) AND ((native_basis_locators IS NULL) = (native_basis_bytes IS NULL)) AND (((native_transaction_id IS NOT NULL) AND (native_transaction_id IS DISTINCT FROM source_transaction_id)) OR (native_basis_locators IS NULL))))),
    CONSTRAINT identity_receiving_capture_original_identity CHECK (((NOT armed) OR ((copy_identity IS NOT NULL) AND (copy_identity ~ '^[0-9a-f]{64}$'::text) AND (source_identity IS NOT NULL) AND (source_identity ~ '^[0-9a-f]{64}$'::text)))),
    CONSTRAINT identity_receiving_capture_pending_check CHECK (((NOT armed) OR ((source_transaction_id IS NOT NULL) AND (copy_roles IS NOT NULL) AND (source_roles IS NOT NULL) AND (copy_roles >= 0) AND (source_roles >= 0) AND ((basis_locators IS NULL) OR (basis_locators BETWEEN 0 AND 5)) AND ((basis_bytes IS NULL) OR (basis_bytes = ANY (ARRAY[0, 92]))) AND ((basis_locators IS NULL) = (basis_bytes IS NULL))))),
    CONSTRAINT identity_receiving_capture_pending_store_check CHECK ((store = ANY (ARRAY['identity_epoch_receiving_plan'::text, 'identity_epoch_receiving_record'::text, 'identity_epoch_receiving_effect'::text, 'identity_epoch_receiving_custody'::text, 'identity_epoch_effect_receipt'::text, 'identity_epoch_step'::text]))),
    CONSTRAINT identity_receiving_capture_pending_pkey PRIMARY KEY (transaction_xid, ordinal)
);

ALTER TABLE semantic.identity_receiving_capture_pending ALTER COLUMN ordinal ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME semantic.identity_receiving_capture_pending_ordinal_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE semantic.identity_scope_attempt (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    scope_id text NOT NULL,
    registration uuid NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    attempt jsonb NOT NULL,
    state text NOT NULL,
    transaction_id uuid NOT NULL,
    revision bigint NOT NULL,
    CONSTRAINT identity_scope_attempt_state_check CHECK ((state = ANY (ARRAY['active'::text, 'finished'::text, 'cancelled'::text]))),
    CONSTRAINT identity_scope_attempt_pkey PRIMARY KEY (partition_no, source_key, scope_id, registration, job_id, job_epoch)
);

CREATE TABLE semantic.identity_scope_bridge (
    partition_no integer NOT NULL,
    generation uuid NOT NULL,
    closed_job uuid,
    closed_epoch bigint,
    version bigint DEFAULT 1 NOT NULL,
    seal_transaction uuid,
    CONSTRAINT identity_scope_bridge_check CHECK (((closed_job IS NULL) = (closed_epoch IS NULL))),
    CONSTRAINT identity_scope_bridge_pkey PRIMARY KEY (partition_no, generation)
);

CREATE TABLE semantic.identity_scope_completion (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    scope_id text NOT NULL,
    registration uuid NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    source_generation text NOT NULL,
    capture_id uuid NOT NULL,
    attempt jsonb NOT NULL,
    seal jsonb,
    after_key jsonb,
    version bigint DEFAULT 1 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    library_pending_claim_digest text,
    library_pending_claim_transaction_id uuid,
    library_pending_claim_xid xid,
    foreign_driver_manifest jsonb,
    CONSTRAINT identity_scope_completion_after_key_check CHECK ((octet_length((after_key)::text) <= 512)),
    CONSTRAINT identity_scope_completion_attempt_check CHECK ((octet_length((attempt)::text) <= 1024)),
    CONSTRAINT identity_scope_completion_foreign_driver_manifest_check CHECK (((foreign_driver_manifest IS NULL) OR ((jsonb_typeof(foreign_driver_manifest) = 'object'::text) AND (octet_length((foreign_driver_manifest)::text) <= 2048) AND COALESCE((jsonb_array_length((foreign_driver_manifest -> 'drivers'::text)) = 6), false)))),
    CONSTRAINT identity_scope_completion_library_pending_claim_check CHECK ((((library_pending_claim_digest IS NULL) AND (library_pending_claim_transaction_id IS NULL)) OR ((library_pending_claim_digest IS NOT NULL) AND (library_pending_claim_transaction_id IS NOT NULL) AND (library_pending_claim_digest ~ '^[0-9a-f]{64}$'::text)))),
    CONSTRAINT identity_scope_completion_seal_check CHECK ((octet_length((seal)::text) <= 4096)),
    CONSTRAINT identity_scope_completion_version_check CHECK ((version > 0)),
    CONSTRAINT identity_scope_completion_pkey PRIMARY KEY (partition_no, source_key, scope_id, registration, job_id, job_epoch)
);

CREATE TABLE semantic.identity_scope_consumer_fence (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    scope_id text NOT NULL,
    registration uuid NOT NULL,
    capture_id uuid NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    attempt jsonb NOT NULL,
    source_generation text NOT NULL,
    completion_version bigint NOT NULL,
    seal_digest text NOT NULL,
    native_epoch integer NOT NULL,
    native_position bigint NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_scope_consumer_fence_attempt_check CHECK ((octet_length((attempt)::text) <= 1024)),
    CONSTRAINT identity_scope_consumer_fence_completion_version_check CHECK ((completion_version > 0)),
    CONSTRAINT identity_scope_consumer_fence_job_epoch_check CHECK ((job_epoch > 0)),
    CONSTRAINT identity_scope_consumer_fence_native_epoch_check CHECK ((native_epoch > 0)),
    CONSTRAINT identity_scope_consumer_fence_native_position_check CHECK ((native_position > 0)),
    CONSTRAINT identity_scope_consumer_fence_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_scope_consumer_fence_scope_id_check CHECK ((octet_length(scope_id) BETWEEN 1 AND 256)),
    CONSTRAINT identity_scope_consumer_fence_seal_digest_check CHECK ((seal_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT identity_scope_consumer_fence_source_generation_check CHECK ((octet_length(source_generation) BETWEEN 1 AND 256)),
    CONSTRAINT identity_scope_consumer_fence_source_key_check CHECK ((source_key ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT identity_scope_consumer_fence_pkey PRIMARY KEY (partition_no, source_key, scope_id, registration, job_id, job_epoch)
);

CREATE TABLE semantic.identity_scope_directory_release (
    partition_no integer NOT NULL,
    generation uuid NOT NULL,
    original uuid NOT NULL,
    source_partition integer NOT NULL,
    source_key text NOT NULL,
    scope_id text NOT NULL,
    registration uuid NOT NULL,
    capture_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_scope_directory_release_pkey PRIMARY KEY (partition_no, generation, original, source_partition, source_key, scope_id, registration)
);

CREATE TABLE semantic.identity_scope_forward (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    scope_id text NOT NULL,
    registration uuid NOT NULL,
    dependency text NOT NULL,
    original uuid,
    dependency_home integer,
    ticket jsonb,
    sending_known boolean DEFAULT true NOT NULL,
    directory_home integer,
    directory_generation uuid,
    directory_group uuid,
    directory_reroute boolean DEFAULT false NOT NULL,
    CONSTRAINT identity_scope_directory_intent CHECK ((((directory_home IS NULL) AND (directory_generation IS NULL) AND (directory_group IS NULL)) OR ((directory_home IS NOT NULL) AND (directory_generation IS NOT NULL) AND (directory_group IS NOT NULL)))),
    CONSTRAINT identity_scope_directory_reroute_check CHECK (((NOT directory_reroute) OR ((original IS NOT NULL) AND (ticket IS NULL) AND sending_known AND (directory_home IS NOT NULL)))),
    CONSTRAINT identity_scope_forward_directory_home_check CHECK ((directory_home BETWEEN 0 AND 4095)),
    CONSTRAINT identity_scope_forward_pkey PRIMARY KEY (partition_no, source_key, scope_id, registration, dependency)
);

CREATE TABLE semantic.identity_scope_inverse (
    partition_no integer NOT NULL,
    generation uuid NOT NULL,
    original uuid NOT NULL,
    source_partition integer NOT NULL,
    source_key text NOT NULL,
    scope_id text NOT NULL,
    registration uuid NOT NULL,
    capture_id uuid NOT NULL,
    source jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_scope_inverse_source_check CHECK ((octet_length((source)::text) <= 4096)),
    CONSTRAINT identity_scope_inverse_pkey PRIMARY KEY (partition_no, generation, original, source_partition, source_key, scope_id, registration)
);

CREATE TABLE semantic.identity_scope_native_association (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    scope_id text NOT NULL,
    registration uuid NOT NULL,
    capture_id uuid NOT NULL,
    revision bigint NOT NULL,
    phase text NOT NULL,
    scan_complete boolean NOT NULL,
    job_id uuid,
    job_epoch bigint,
    attempt jsonb,
    completion_version bigint,
    source jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    purpose text NOT NULL,
    CONSTRAINT identity_scope_native_association_attempt_check CHECK ((octet_length((attempt)::text) <= 1024)),
    CONSTRAINT identity_scope_native_association_check CHECK (((job_id IS NULL) = (job_epoch IS NULL))),
    CONSTRAINT identity_scope_native_association_check1 CHECK (((phase <> 'finish'::text) OR ((job_id IS NOT NULL) AND (attempt IS NOT NULL) AND (completion_version IS NOT NULL)))),
    CONSTRAINT identity_scope_native_association_completion_version_check CHECK ((completion_version > 0)),
    CONSTRAINT identity_scope_native_association_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT identity_scope_native_association_job_epoch_check CHECK ((job_epoch > 0)),
    CONSTRAINT identity_scope_native_association_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_scope_native_association_phase_check CHECK ((phase = ANY (ARRAY['registration'::text, 'capture'::text, 'enrollment'::text, 'ready'::text, 'progress'::text, 'finish'::text]))),
    CONSTRAINT identity_scope_native_association_position_check CHECK (("position" > 0)),
    CONSTRAINT identity_scope_native_association_purpose_check CHECK ((purpose = ANY (ARRAY['identity-scope-registration'::text, 'identity-scope-enrollment'::text, 'identity-scope-finish'::text]))),
    CONSTRAINT identity_scope_native_association_revision_check CHECK ((revision > 0)),
    CONSTRAINT identity_scope_native_association_scope_id_check CHECK ((octet_length(scope_id) BETWEEN 1 AND 256)),
    CONSTRAINT identity_scope_native_association_source_check CHECK ((octet_length((source)::text) <= 4096)),
    CONSTRAINT identity_scope_native_association_source_key_check CHECK ((octet_length(source_key) BETWEEN 1 AND 256)),
    CONSTRAINT identity_scope_native_association_pkey PRIMARY KEY (partition_no, source_key, scope_id, registration, capture_id, revision, phase)
);

CREATE TABLE semantic.identity_scope_prearm_receipt (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    scope_id text NOT NULL,
    registration uuid NOT NULL,
    job_id uuid NOT NULL,
    job_epoch bigint NOT NULL,
    directory_transaction uuid NOT NULL,
    page_id text NOT NULL,
    ordinal integer NOT NULL,
    disposition text NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT identity_scope_prearm_receipt_disposition_check CHECK ((disposition = ANY (ARRAY['unsafe'::text, 'cancelled'::text]))),
    CONSTRAINT identity_scope_prearm_receipt_ordinal_check CHECK ((ordinal >= 0)),
    CONSTRAINT identity_scope_prearm_receipt_pkey PRIMARY KEY (partition_no, source_key, scope_id, registration, job_id, job_epoch, directory_transaction, page_id, ordinal, disposition)
);

CREATE TABLE semantic.identity_scope_repair_cursor (
    partition_no integer NOT NULL,
    next_home integer DEFAULT 0 NOT NULL,
    source_key text DEFAULT ''::text NOT NULL,
    scope_id text DEFAULT ''::text NOT NULL,
    CONSTRAINT identity_scope_repair_cursor_next_home_check CHECK ((next_home BETWEEN 0 AND 4095)),
    CONSTRAINT identity_scope_repair_cursor_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_scope_repair_cursor_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.identity_scope_summary (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    scope_id text NOT NULL,
    source jsonb NOT NULL,
    registration uuid DEFAULT gen_random_uuid() NOT NULL,
    capture_id uuid NOT NULL,
    capture jsonb NOT NULL,
    state text DEFAULT 'capturing'::text NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    active integer DEFAULT 0 NOT NULL,
    frontier jsonb,
    scan_complete boolean DEFAULT false NOT NULL,
    enrollment_home integer DEFAULT 0 NOT NULL,
    maintenance_allowance jsonb,
    CONSTRAINT identity_scope_summary_active_check CHECK ((active >= 0)),
    CONSTRAINT identity_scope_summary_capture_check CHECK ((octet_length((capture)::text) <= 4096)),
    CONSTRAINT identity_scope_summary_enrollment_home_check CHECK ((enrollment_home BETWEEN 0 AND 4096)),
    CONSTRAINT identity_scope_summary_maintenance_allowance_check CHECK ((octet_length((maintenance_allowance)::text) <= 2048)),
    CONSTRAINT identity_scope_summary_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT identity_scope_summary_revision_check CHECK ((revision > 0)),
    CONSTRAINT identity_scope_summary_scope_id_check CHECK ((octet_length(scope_id) BETWEEN 1 AND 256)),
    CONSTRAINT identity_scope_summary_source_check CHECK ((octet_length((source)::text) <= 4096)),
    CONSTRAINT identity_scope_summary_state_check CHECK ((state = ANY (ARRAY['capturing'::text, 'enrolling'::text, 'ready'::text, 'repair'::text, 'retiring'::text, 'retired'::text]))),
    CONSTRAINT identity_scope_summary_pkey PRIMARY KEY (partition_no, source_key, scope_id)
);

CREATE TABLE semantic.inbound_link (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    property text NOT NULL,
    source_subject_id uuid NOT NULL,
    statement_id uuid NOT NULL,
    source_revision integer NOT NULL,
    present boolean NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    source_security_revision bigint DEFAULT 0 NOT NULL,
    source_type text DEFAULT ''::text NOT NULL,
    order_key text DEFAULT ''::text NOT NULL COLLATE pg_catalog."C",
    filter_value uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    context_id uuid DEFAULT '00000000-0000-8000-8000-000000000000'::uuid NOT NULL,
    suppressed boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    erasure_roles jsonb DEFAULT '[]'::jsonb NOT NULL,
    source_published_at timestamp with time zone,
    source_key_revision integer DEFAULT 0 NOT NULL,
    outbound_order text,
    source_date_version bigint DEFAULT '-1'::bigint NOT NULL,
    arrival_epoch integer,
    arrival_position bigint,
    CONSTRAINT inbound_link_arrival_check CHECK ((arrival_epoch IS NULL) = (arrival_position IS NULL)),
    CONSTRAINT inbound_link_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT inbound_link_property_check CHECK ((char_length(property) >= 1)),
    CONSTRAINT inbound_link_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT inbound_link_source_key_revision_check CHECK ((source_key_revision >= 0)),
    CONSTRAINT inbound_link_source_revision_check CHECK ((source_revision >= 1)),
    CONSTRAINT inbound_link_source_security_revision_check CHECK ((source_security_revision >= 0)),
    CONSTRAINT inbound_link_pkey PRIMARY KEY (route, subject_id, context_id, property, source_subject_id, statement_id, filter_value)
);

CREATE TABLE semantic.inbound_link_count (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    property text NOT NULL,
    filter_value uuid NOT NULL,
    value bigint NOT NULL,
    context_id uuid DEFAULT '00000000-0000-8000-8000-000000000000'::uuid NOT NULL,
    CONSTRAINT inbound_link_count_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT inbound_link_count_context_id_check CHECK ((context_id = '00000000-0000-8000-8000-000000000000'::uuid)),
    CONSTRAINT inbound_link_count_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT inbound_link_count_value_check CHECK ((value >= 0)),
    CONSTRAINT inbound_link_count_pkey PRIMARY KEY (route, subject_id, property, filter_value)
);

CREATE TABLE semantic.kind_type_anchor_fence (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT kind_type_anchor_fence_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT kind_type_anchor_fence_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT kind_type_anchor_fence_version_check CHECK ((version >= 0)),
    CONSTRAINT kind_type_anchor_fence_pkey PRIMARY KEY (route, subject_id)
);

CREATE TABLE semantic.kind_type_evidence_body (
    route integer NOT NULL,
    owner_account_id uuid NOT NULL,
    collection_id uuid NOT NULL,
    preparation_id uuid NOT NULL,
    evidence_id uuid NOT NULL,
    binding jsonb NOT NULL,
    body jsonb NOT NULL,
    progress jsonb NOT NULL,
    producer_transaction text NOT NULL,
    CONSTRAINT kind_type_evidence_body_binding_check CHECK (((jsonb_typeof(binding) = 'object'::text) AND (octet_length((binding)::text) <= 16384))),
    CONSTRAINT kind_type_evidence_body_body_check CHECK (((jsonb_typeof(body) = 'object'::text) AND (octet_length((body)::text) <= 16384))),
    CONSTRAINT kind_type_evidence_body_check CHECK ((route = ((get_byte(uuid_send(collection_id), 10) * 256) + get_byte(uuid_send(collection_id), 11)))),
    CONSTRAINT kind_type_evidence_body_check1 CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT kind_type_evidence_body_producer_transaction_check CHECK ((producer_transaction ~ '^[0-9]{1,20}$'::text)),
    CONSTRAINT kind_type_evidence_body_progress_check CHECK (((jsonb_typeof(progress) = 'object'::text) AND (octet_length((progress)::text) <= 4096))),
    CONSTRAINT kind_type_evidence_body_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT kind_type_evidence_body_pkey PRIMARY KEY (route, owner_account_id, collection_id, preparation_id, evidence_id)
);

CREATE UNLOGGED TABLE semantic.link_read_demand (
    partition_no integer NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT link_read_demand_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT link_read_demand_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.merge_member (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    member_id uuid NOT NULL,
    phase text DEFAULT 'links'::text NOT NULL,
    cursor jsonb DEFAULT '[]'::jsonb NOT NULL,
    publication_origin jsonb,
    CONSTRAINT merge_member_phase_check CHECK ((phase = ANY (ARRAY['links'::text, 'outbound'::text, 'members'::text, 'done'::text]))),
    CONSTRAINT merge_member_pkey PRIMARY KEY (route, subject_id, member_id)
);

CREATE TABLE semantic.moderation (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    security_revision bigint NOT NULL,
    action text NOT NULL,
    visibility text NOT NULL,
    actor uuid,
    body jsonb NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    candidate_id uuid,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT moderation_action_check CHECK ((action = ANY (ARRAY['hide'::text, 'take_down'::text, 'restore'::text]))),
    CONSTRAINT moderation_body_check CHECK ((jsonb_typeof(body) = 'object'::text)),
    CONSTRAINT moderation_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT moderation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT moderation_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT moderation_visibility_check CHECK ((visibility = ANY (ARRAY['visible'::text, 'hidden'::text, 'taken_down'::text]))),
    CONSTRAINT moderation_pkey PRIMARY KEY (route, subject_id, security_revision)
);

CREATE TABLE semantic.outbound_link (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    property text NOT NULL,
    filter_value uuid NOT NULL,
    order_key text NOT NULL COLLATE pg_catalog."C",
    target_subject_id uuid NOT NULL,
    statement_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    relation boolean NOT NULL,
    source_type text DEFAULT ''::text NOT NULL,
    source_order_key text DEFAULT ''::text NOT NULL COLLATE pg_catalog."C",
    outbound_order text,
    source_revision integer NOT NULL,
    source_security_revision bigint DEFAULT 0 NOT NULL,
    target_revision integer DEFAULT 0 NOT NULL,
    target_type text DEFAULT ''::text NOT NULL,
    external text,
    value text NOT NULL,
    present boolean NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    context_id uuid DEFAULT '00000000-0000-8000-8000-000000000000'::uuid NOT NULL,
    suppressed boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    erasure_roles jsonb DEFAULT '[]'::jsonb NOT NULL,
    source_key_revision integer DEFAULT 0 NOT NULL,
    source_date_version bigint DEFAULT '-1'::bigint NOT NULL,
    target_date_version bigint DEFAULT '-1'::bigint NOT NULL,
    character_target uuid,
    CONSTRAINT outbound_link_character_check CHECK (((character_target IS NULL) OR (relation AND (filter_value = '00000000-0000-0000-0000-000000000000'::uuid) AND (target_subject_id <> '00000000-0000-0000-0000-000000000000'::uuid)))),
    CONSTRAINT outbound_link_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT outbound_link_property_check CHECK ((char_length(property) >= 1)),
    CONSTRAINT outbound_link_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT outbound_link_source_key_revision_check CHECK ((source_key_revision >= 0)),
    CONSTRAINT outbound_link_source_revision_check CHECK ((source_revision >= 1)),
    CONSTRAINT outbound_link_source_security_revision_check CHECK ((source_security_revision >= 0)),
    CONSTRAINT outbound_link_target_revision_check CHECK ((target_revision >= 0)),
    CONSTRAINT outbound_link_value_check CHECK ((value = ANY (ARRAY['value'::text, 'somevalue'::text, 'novalue'::text]))),
    CONSTRAINT outbound_link_pkey PRIMARY KEY (route, subject_id, context_id, property, filter_value, statement_id)
);

CREATE TABLE semantic.outbound_link_count (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    property text NOT NULL,
    filter_value uuid NOT NULL,
    value bigint NOT NULL,
    context_id uuid DEFAULT '00000000-0000-8000-8000-000000000000'::uuid NOT NULL,
    CONSTRAINT outbound_link_count_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT outbound_link_count_context_id_check CHECK ((context_id = '00000000-0000-8000-8000-000000000000'::uuid)),
    CONSTRAINT outbound_link_count_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT outbound_link_count_value_check CHECK ((value >= 0)),
    CONSTRAINT outbound_link_count_pkey PRIMARY KEY (route, subject_id, property, filter_value)
);

CREATE TABLE semantic.partition_subjects (
    partition_no integer NOT NULL,
    visible bigint DEFAULT 0 NOT NULL,
    canonical_count bigint DEFAULT 0 NOT NULL,
    canonical_generation bigint DEFAULT 1 NOT NULL,
    canonical_delivered_generation bigint DEFAULT 0 NOT NULL,
    canonical_announced_generation bigint DEFAULT 0 NOT NULL,
    canonical_empty_seed boolean DEFAULT false NOT NULL,
    erased_visible bigint DEFAULT 0 NOT NULL,
    canonical_populated boolean GENERATED ALWAYS AS ((canonical_count > 0)) STORED NOT NULL,
    canonical_delivery_pending boolean GENERATED ALWAYS AS (((canonical_delivered_generation < canonical_generation) AND ((NOT canonical_empty_seed) OR (canonical_generation > 1) OR (canonical_announced_generation > 0)))) STORED NOT NULL,
    canonical_announcement_pending boolean GENERATED ALWAYS AS (((canonical_delivered_generation < canonical_generation) AND (canonical_announced_generation < canonical_generation) AND ((NOT canonical_empty_seed) OR (canonical_generation > 1) OR (canonical_announced_generation > 0)))) STORED NOT NULL,
    CONSTRAINT partition_subjects_canonical_announcement_check CHECK ((canonical_announced_generation BETWEEN 0 AND canonical_generation)),
    CONSTRAINT partition_subjects_canonical_count_check CHECK ((canonical_count >= 0)),
    CONSTRAINT partition_subjects_canonical_delivery_check CHECK ((canonical_delivered_generation BETWEEN 0 AND canonical_generation)),
    CONSTRAINT partition_subjects_canonical_generation_check CHECK ((canonical_generation > 0)),
    CONSTRAINT partition_subjects_erased_visible_check CHECK ((erased_visible >= 0)),
    CONSTRAINT partition_subjects_partition_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT partition_subjects_visible_check CHECK ((visible >= 0)),
    CONSTRAINT partition_subjects_pkey PRIMARY KEY (partition_no)
);

CREATE VIEW semantic.pending_canonical_generation AS
 SELECT partition_no,
    canonical_generation,
    canonical_announced_generation
   FROM semantic.partition_subjects
  WHERE ((canonical_delivered_generation < canonical_generation) AND ((NOT canonical_empty_seed) OR (canonical_generation > 1) OR (canonical_announced_generation > 0)));

CREATE TABLE semantic.provider_review_queue_bootstrap (
    partition_no integer NOT NULL,
    source text NOT NULL,
    after_route integer NOT NULL,
    after_key bigint DEFAULT 0 NOT NULL,
    source_epoch integer NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT provider_review_queue_bootstrap_check CHECK (((after_route >= (partition_no * 16)) AND (after_route <= ((partition_no * 16) + 16)))),
    CONSTRAINT provider_review_queue_bootstrap_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT provider_review_queue_bootstrap_source_check CHECK ((source ~ '^[a-z][a-z0-9_-]{0,31}$'::text)),
    CONSTRAINT provider_review_queue_bootstrap_pkey PRIMARY KEY (partition_no, source)
);

CREATE TABLE semantic.provider_review_queue_entry (
    route integer NOT NULL,
    source text NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT provider_review_queue_entry_route_check CHECK ((route = 0)),
    CONSTRAINT provider_review_queue_entry_source_check CHECK ((source ~ '^[a-z][a-z0-9_-]{0,31}$'::text)),
    CONSTRAINT provider_review_queue_entry_pkey PRIMARY KEY (route, source, subject_id, candidate_id)
);

CREATE TABLE semantic.provider_review_queue_key (
    route integer NOT NULL,
    source text NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    captured_position bigint NOT NULL,
    published boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT provider_review_queue_key_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT provider_review_queue_key_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT provider_review_queue_key_source_check CHECK ((source ~ '^[a-z][a-z0-9_-]{0,31}$'::text)),
    CONSTRAINT provider_review_queue_key_pkey PRIMARY KEY (route, source, subject_id, candidate_id)
);

CREATE TABLE semantic.provider_review_queue_ready (
    route integer NOT NULL,
    source text NOT NULL,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    CONSTRAINT provider_review_queue_ready_route_check CHECK ((route = 0)),
    CONSTRAINT provider_review_queue_ready_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT provider_review_queue_ready_pkey PRIMARY KEY (route, source, source_partition)
);

CREATE TABLE semantic.public_filter_bootstrap_account (
    partition_no integer NOT NULL,
    bootstrap uuid NOT NULL,
    account_partition integer NOT NULL,
    owner_epoch integer NOT NULL,
    revision bigint NOT NULL,
    claim_revision bigint NOT NULL,
    CONSTRAINT public_filter_bootstrap_account_account_partition_check CHECK ((account_partition BETWEEN 0 AND 4095)),
    CONSTRAINT public_filter_bootstrap_account_claim_revision_check CHECK ((claim_revision > 0)),
    CONSTRAINT public_filter_bootstrap_account_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_bootstrap_account_revision_check CHECK ((revision > 0)),
    CONSTRAINT public_filter_bootstrap_account_pkey PRIMARY KEY (partition_no, bootstrap, account_partition)
);

CREATE TABLE semantic.public_filter_enrollment_word (
    partition_no integer NOT NULL,
    input_key text NOT NULL COLLATE pg_catalog."C",
    generation_block bigint NOT NULL,
    members bit(64) NOT NULL,
    CONSTRAINT public_filter_enrollment_word_generation_block_check CHECK ((generation_block >= 0)),
    CONSTRAINT public_filter_enrollment_word_members_check CHECK ((members <> (0)::bit(64))),
    CONSTRAINT public_filter_enrollment_word_pkey PRIMARY KEY (partition_no, input_key, generation_block)
)
WITH (fillfactor='80');

CREATE TABLE semantic.public_filter_home_enrollment (
    partition_no integer NOT NULL,
    bootstrap uuid NOT NULL,
    registration_partition integer NOT NULL,
    registration text NOT NULL COLLATE pg_catalog."C",
    read_definition uuid NOT NULL,
    owner_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    native_revision bigint,
    native_claim_revision bigint,
    key_after text COLLATE pg_catalog."C",
    complete boolean DEFAULT false NOT NULL,
    creation_position bigint,
    native_enqueue_revision bigint,
    key_digest text,
    receipt text,
    creation_consumer text,
    key_generation bigint,
    CONSTRAINT public_filter_home_enrollment_check CHECK (((native_revision IS NULL) = (native_claim_revision IS NULL))),
    CONSTRAINT public_filter_home_enrollment_check1 CHECK (((complete AND (receipt IS NOT NULL) AND ((key_generation IS NULL) OR (key_generation > 0))) OR ((NOT complete) AND (key_generation IS NULL) AND (key_after IS NOT NULL) AND (key_digest IS NOT NULL) AND (creation_consumer IS NOT NULL) AND (creation_position IS NULL) AND (native_enqueue_revision IS NULL) AND (receipt IS NULL)))),
    CONSTRAINT public_filter_home_enrollment_creation_consumer_check CHECK ((creation_consumer ~ '^public_filter_[0-9a-f]{32}$'::text)),
    CONSTRAINT public_filter_home_enrollment_creation_position_check CHECK ((creation_position >= 0)),
    CONSTRAINT public_filter_home_enrollment_key_digest_check CHECK ((key_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT public_filter_home_enrollment_native_enqueue_revision_check CHECK ((native_enqueue_revision >= 0)),
    CONSTRAINT public_filter_home_enrollment_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_home_enrollment_receipt_check CHECK ((receipt ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT public_filter_home_enrollment_registration_partition_check CHECK ((registration_partition BETWEEN 0 AND 4095)),
    CONSTRAINT public_filter_home_enrollment_source_position_check CHECK ((source_position >= 0)),
    CONSTRAINT public_filter_home_enrollment_pkey PRIMARY KEY (partition_no, bootstrap)
);

CREATE TABLE semantic.public_filter_individual_key_enrollment (
    partition_no integer CONSTRAINT public_filter_key_enrollment_partition_no_not_null NOT NULL,
    input_key text CONSTRAINT public_filter_key_enrollment_input_key_not_null NOT NULL COLLATE pg_catalog."C",
    registration_partition integer CONSTRAINT public_filter_key_enrollment_registration_partition_not_null NOT NULL,
    registration text CONSTRAINT public_filter_key_enrollment_registration_not_null NOT NULL COLLATE pg_catalog."C",
    bootstrap uuid CONSTRAINT public_filter_key_enrollment_bootstrap_not_null NOT NULL,
    enrollment_generation bigint CONSTRAINT public_filter_key_enrollment_enrollment_generation_not_null NOT NULL,
    CONSTRAINT public_filter_key_enrollment_enrollment_generation_check CHECK ((enrollment_generation >= 0)),
    CONSTRAINT public_filter_key_enrollment_pkey PRIMARY KEY (partition_no, input_key, registration_partition, registration, bootstrap)
);

CREATE VIEW semantic.public_filter_key_enrollment AS
 SELECT public_filter_individual_key_enrollment.partition_no,
    public_filter_individual_key_enrollment.input_key,
    public_filter_individual_key_enrollment.registration_partition,
    public_filter_individual_key_enrollment.registration,
    public_filter_individual_key_enrollment.bootstrap,
    public_filter_individual_key_enrollment.enrollment_generation
   FROM semantic.public_filter_individual_key_enrollment
UNION ALL
 SELECT h.partition_no,
    w.input_key,
    h.registration_partition,
    h.registration,
    h.bootstrap,
    h.key_generation AS enrollment_generation
   FROM (semantic.public_filter_home_enrollment h
     JOIN semantic.public_filter_enrollment_word w ON (((w.partition_no = h.partition_no) AND (w.generation_block = (h.key_generation / 64)) AND (get_bit(w.members, ((h.key_generation % (64)::bigint))::integer) = 1))));

CREATE TABLE semantic.public_filter_population_start (
    partition_no integer NOT NULL,
    id uuid NOT NULL,
    registration text NOT NULL COLLATE pg_catalog."C",
    observation text NOT NULL COLLATE pg_catalog."C",
    bootstrap uuid NOT NULL,
    read_definition uuid NOT NULL,
    consumer text NOT NULL,
    covered_generation bigint NOT NULL,
    start_generation bigint NOT NULL,
    owner_epoch integer NOT NULL,
    deadline bigint NOT NULL,
    CONSTRAINT public_filter_population_start_check CHECK ((start_generation >= covered_generation)),
    CONSTRAINT public_filter_population_start_consumer_check CHECK ((octet_length(consumer) <= 8192)),
    CONSTRAINT public_filter_population_start_covered_generation_check CHECK ((covered_generation >= 0)),
    CONSTRAINT public_filter_population_start_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_population_start_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT public_filter_population_start_pkey PRIMARY KEY (partition_no, id)
);

CREATE TABLE semantic.public_filter_privacy_head (
    partition_no integer NOT NULL,
    "position" bigint DEFAULT 0 NOT NULL,
    enrollment_generation bigint DEFAULT 0 NOT NULL,
    owner_epoch integer,
    population_fenced boolean DEFAULT true NOT NULL,
    CONSTRAINT public_filter_privacy_head_enrollment_generation_check CHECK ((enrollment_generation >= 0)),
    CONSTRAINT public_filter_privacy_head_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_privacy_head_position_check CHECK (("position" >= 0)),
    CONSTRAINT public_filter_privacy_head_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.public_filter_privacy_log (
    partition_no integer NOT NULL,
    owner_epoch integer NOT NULL,
    "position" bigint NOT NULL,
    transaction_id uuid NOT NULL,
    cause text NOT NULL,
    affected jsonb NOT NULL,
    impacts jsonb NOT NULL,
    recorded_at timestamp with time zone NOT NULL,
    CONSTRAINT public_filter_privacy_log_affected_check CHECK ((jsonb_typeof(affected) = 'array'::text)),
    CONSTRAINT public_filter_privacy_log_cause_check CHECK ((cause = ANY (ARRAY['subject'::text, 'candidate'::text, 'selection'::text, 'sourceTuple'::text, 'consent'::text, 'collection'::text, 'realm'::text, 'board'::text]))),
    CONSTRAINT public_filter_privacy_log_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_privacy_log_impacts_check CHECK ((jsonb_typeof(impacts) = 'array'::text)),
    CONSTRAINT public_filter_privacy_log_position_check CHECK (("position" > 0)),
    CONSTRAINT public_filter_privacy_log_pkey PRIMARY KEY (partition_no, "position"),
    CONSTRAINT public_filter_privacy_log_tx_key UNIQUE (partition_no, transaction_id)
);

CREATE TABLE semantic.public_filter_privacy_pending (
    partition_no integer NOT NULL,
    input_key text NOT NULL COLLATE pg_catalog."C",
    owner_epoch integer NOT NULL,
    first_position bigint,
    through_position bigint,
    enqueue_revision bigint NOT NULL,
    captured_through bigint,
    captured_revision bigint,
    captured_epoch integer,
    fanout_frontier text,
    live boolean DEFAULT true NOT NULL,
    next_first_position bigint,
    native_captured_enqueue bigint,
    native_captured_epoch integer,
    native_revision bigint,
    native_claim_revision bigint,
    native_transaction xid8,
    captured_native_revision bigint,
    captured_native_claim_revision bigint,
    captured_enrollment_generation bigint,
    captured_shared_v1 boolean DEFAULT false NOT NULL,
    property_transaction xid8,
    CONSTRAINT public_filter_pending_enrollment_window CHECK (((COALESCE(native_captured_enqueue, captured_revision) IS NULL) = (captured_enrollment_generation IS NULL))),
    CONSTRAINT public_filter_pending_native_domain CHECK ((((input_key = '["domain","accounts"]'::text) AND (first_position IS NULL) AND (through_position IS NULL) AND (native_revision IS NOT NULL) AND (native_revision > 0) AND (native_claim_revision IS NOT NULL) AND (native_claim_revision > 0) AND (native_transaction IS NOT NULL)) OR ((input_key <> '["domain","accounts"]'::text) AND (first_position IS NOT NULL) AND (through_position IS NOT NULL) AND (native_revision IS NULL) AND (native_claim_revision IS NULL) AND (native_transaction IS NULL)))),
    CONSTRAINT public_filter_privacy_pendin_captured_enrollment_generati_check CHECK ((captured_enrollment_generation >= 0)),
    CONSTRAINT public_filter_privacy_pending_check CHECK ((through_position >= first_position)),
    CONSTRAINT public_filter_privacy_pending_check1 CHECK (((captured_through IS NULL) = (captured_revision IS NULL))),
    CONSTRAINT public_filter_privacy_pending_check2 CHECK (((captured_through IS NULL) = (captured_epoch IS NULL))),
    CONSTRAINT public_filter_privacy_pending_check3 CHECK (((captured_through IS NULL) OR ((captured_through BETWEEN first_position AND through_position) AND (captured_revision > 0) AND (captured_revision <= enqueue_revision) AND (captured_epoch > 0)))),
    CONSTRAINT public_filter_privacy_pending_enqueue_revision_check CHECK ((enqueue_revision > 0)),
    CONSTRAINT public_filter_privacy_pending_first_position_check CHECK ((first_position > 0)),
    CONSTRAINT public_filter_privacy_pending_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT subject_privacy_capture_v1 CHECK (((NOT captured_shared_v1) OR (captured_revision IS NOT NULL))),
    CONSTRAINT public_filter_privacy_pending_pkey PRIMARY KEY (partition_no, input_key)
);

CREATE TABLE semantic.public_filter_privacy_subject (
    partition_no integer NOT NULL,
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    owner_epoch integer NOT NULL,
    "position" bigint NOT NULL,
    CONSTRAINT public_filter_privacy_subject_check CHECK (((route >= (partition_no * 16)) AND (route < ((partition_no + 1) * 16)))),
    CONSTRAINT public_filter_privacy_subject_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_privacy_subject_position_check CHECK (("position" >= 0)),
    CONSTRAINT public_filter_privacy_subject_pkey PRIMARY KEY (partition_no, subject_id)
);

CREATE TABLE semantic.public_filter_projection_build (
    partition_no integer NOT NULL,
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    meaning_digest text NOT NULL,
    build_id uuid NOT NULL,
    generation bigint NOT NULL,
    owner_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    privacy_position bigint NOT NULL,
    terminal_id uuid NOT NULL,
    subject_revision integer NOT NULL,
    security_revision bigint NOT NULL,
    current_release text NOT NULL,
    CONSTRAINT public_filter_projection_build_check CHECK (((route >= (partition_no * 16)) AND (route < ((partition_no + 1) * 16)))),
    CONSTRAINT public_filter_projection_build_generation_check CHECK ((generation > 0)),
    CONSTRAINT public_filter_projection_build_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_projection_build_privacy_position_check CHECK ((privacy_position >= 0)),
    CONSTRAINT public_filter_projection_build_security_revision_check CHECK ((security_revision >= 0)),
    CONSTRAINT public_filter_projection_build_source_position_check CHECK ((source_position >= 0)),
    CONSTRAINT public_filter_projection_build_subject_revision_check CHECK ((subject_revision > 0)),
    CONSTRAINT public_filter_projection_build_build_id_key UNIQUE (build_id),
    CONSTRAINT public_filter_projection_build_pkey PRIMARY KEY (partition_no, subject_id)
);

CREATE TABLE semantic.public_filter_projection_head (
    build_id uuid NOT NULL,
    partition_no integer NOT NULL,
    owner_epoch integer NOT NULL,
    "position" bigint NOT NULL,
    CONSTRAINT public_filter_projection_head_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_projection_head_position_check CHECK (("position" >= 0)),
    CONSTRAINT public_filter_projection_head_pkey PRIMARY KEY (build_id, partition_no)
);

CREATE TABLE semantic.public_filter_projection_reclamation (
    partition_no integer NOT NULL,
    subject_id uuid NOT NULL,
    build_id uuid NOT NULL,
    generation bigint NOT NULL,
    successor uuid NOT NULL,
    meaning_digest text NOT NULL,
    source_key text NOT NULL,
    source jsonb NOT NULL,
    heads jsonb NOT NULL,
    input_limit integer NOT NULL,
    step integer NOT NULL,
    CONSTRAINT public_filter_projection_reclamation_check CHECK ((successor <> build_id)),
    CONSTRAINT public_filter_projection_reclamation_generation_check CHECK ((generation > 0)),
    CONSTRAINT public_filter_projection_reclamation_input_limit_check CHECK ((input_limit BETWEEN 1 AND 1000)),
    CONSTRAINT public_filter_projection_reclamation_step_check CHECK ((step BETWEEN 0 AND 4096)),
    CONSTRAINT public_filter_projection_reclamation_pkey PRIMARY KEY (partition_no, subject_id)
);

CREATE TABLE semantic.public_filter_projection_replay (
    partition_no integer DEFAULT 0 NOT NULL,
    bootstrap uuid NOT NULL,
    execution text NOT NULL,
    predecessor text NOT NULL,
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    request_digest text NOT NULL,
    page_data text NOT NULL,
    page_digest text NOT NULL,
    CONSTRAINT public_filter_projection_replay_execution_check CHECK ((octet_length(execution) BETWEEN 1 AND 4096)),
    CONSTRAINT public_filter_projection_replay_page_digest_check CHECK ((page_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT public_filter_projection_replay_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT public_filter_projection_replay_predecessor_check CHECK (((predecessor = ''::text) OR (predecessor ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text))),
    CONSTRAINT public_filter_projection_replay_request_digest_check CHECK ((request_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT public_filter_projection_replay_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT public_filter_projection_replay_pkey PRIMARY KEY (partition_no, bootstrap, execution, predecessor, route, subject_id, request_digest)
);

CREATE TABLE semantic.public_filter_repair_advance (
    partition_no integer NOT NULL,
    bootstrap uuid NOT NULL,
    execution text NOT NULL,
    step uuid NOT NULL,
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    owner_epoch integer NOT NULL,
    "position" bigint NOT NULL,
    transaction_id uuid,
    native_xid xid8,
    CONSTRAINT public_filter_repair_advance_check CHECK (((route / 16) = partition_no)),
    CONSTRAINT public_filter_repair_advance_owner_epoch_check CHECK ((owner_epoch > 0)),
    CONSTRAINT public_filter_repair_advance_position_check CHECK (("position" > 0)),
    CONSTRAINT public_filter_repair_advance_provenance CHECK (((transaction_id IS NULL) = (native_xid IS NULL))),
    CONSTRAINT public_filter_repair_advance_pkey PRIMARY KEY (partition_no, bootstrap, execution, step, route, subject_id)
);

CREATE TABLE semantic.public_filter_repair_step (
    partition_no integer NOT NULL,
    bootstrap uuid NOT NULL,
    execution text NOT NULL,
    step uuid NOT NULL,
    predecessor uuid,
    state text NOT NULL,
    complete boolean NOT NULL,
    input_limit integer,
    receipt_protocol integer,
    repair_locator_digests bytea,
    verified_binding text,
    verified_root text,
    verified_ordinal bigint,
    verified_next uuid,
    verified_home integer,
    ack_after integer DEFAULT 0 NOT NULL,
    CONSTRAINT public_filter_repair_ack_proof CHECK (((ack_after = 0) OR (complete AND (verified_root IS NOT NULL) AND (verified_next IS NULL)))),
    CONSTRAINT public_filter_repair_home_proof CHECK (((verified_home IS NULL) OR ((verified_root IS NOT NULL) AND (NOT complete)))),
    CONSTRAINT public_filter_repair_locator_digests_bound CHECK (((repair_locator_digests IS NULL) OR ((input_limit IS NOT NULL) AND (octet_length(repair_locator_digests) <= 8192) AND (mod(octet_length(repair_locator_digests), 32) = 0) AND ((octet_length(repair_locator_digests) / 32) <= input_limit)))),
    CONSTRAINT public_filter_repair_step_ack_after_check CHECK ((ack_after BETWEEN 0 AND 4096)),
    CONSTRAINT public_filter_repair_step_input_limit_check CHECK ((input_limit BETWEEN 1 AND 256)),
    CONSTRAINT public_filter_repair_step_provenance CHECK (((input_limit IS NULL) = (receipt_protocol IS NULL))),
    CONSTRAINT public_filter_repair_step_receipt_protocol_check CHECK ((receipt_protocol = 1)),
    CONSTRAINT public_filter_repair_step_state_check CHECK ((octet_length(state) <= 16384)),
    CONSTRAINT public_filter_repair_step_verified_binding_check CHECK ((verified_binding ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT public_filter_repair_step_verified_home_check CHECK ((verified_home BETWEEN 0 AND 4095)),
    CONSTRAINT public_filter_repair_step_verified_ordinal_check CHECK ((verified_ordinal > 0)),
    CONSTRAINT public_filter_repair_step_verified_root_check CHECK ((verified_root ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT public_filter_repair_verified_fields CHECK ((((verified_binding IS NULL) = (verified_root IS NULL)) AND ((verified_binding IS NULL) = (verified_ordinal IS NULL)) AND ((verified_next IS NULL) OR (verified_root IS NOT NULL)))),
    CONSTRAINT public_filter_repair_step_partition_no_bootstrap_execution__key UNIQUE (partition_no, bootstrap, execution, predecessor),
    CONSTRAINT public_filter_repair_step_pkey PRIMARY KEY (partition_no, bootstrap, execution, step)
);

CREATE TABLE semantic.record_lifecycle (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    revision integer NOT NULL,
    state text NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    deletion_generation uuid NOT NULL,
    deletion_transaction_id uuid NOT NULL,
    deleted_at timestamp with time zone NOT NULL,
    purge_after timestamp with time zone NOT NULL,
    held boolean DEFAULT false NOT NULL,
    CONSTRAINT record_lifecycle_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT record_lifecycle_check1 CHECK ((route = ((get_byte(uuid_send(candidate_id), 10) * 256) + get_byte(uuid_send(candidate_id), 11)))),
    CONSTRAINT record_lifecycle_check2 CHECK ((purge_after = (deleted_at + '720:00:00'::interval))),
    CONSTRAINT record_lifecycle_revision_check CHECK ((revision > 0)),
    CONSTRAINT record_lifecycle_state_check CHECK ((state = ANY (ARRAY['active'::text, 'deleted'::text, 'purging'::text, 'purged'::text]))),
    CONSTRAINT record_lifecycle_version_check CHECK ((version > 0)),
    CONSTRAINT record_lifecycle_pkey PRIMARY KEY (route, subject_id, candidate_id)
);

CREATE TABLE semantic.record_purge_command (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    key bigint NOT NULL,
    transaction_id uuid NOT NULL,
    epoch integer,
    "position" bigint,
    CONSTRAINT record_purge_command_partition_no_source_key_transaction_id_key UNIQUE (partition_no, source_key, transaction_id),
    CONSTRAINT record_purge_command_pkey PRIMARY KEY (partition_no, source_key, key)
);

ALTER TABLE semantic.record_purge_command ALTER COLUMN key ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME semantic.record_purge_command_key_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE semantic.record_purge_hold (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    deletion_generation uuid NOT NULL,
    receiving_partition integer NOT NULL,
    receiving_id uuid NOT NULL,
    hold_id uuid NOT NULL,
    route integer NOT NULL,
    kind text NOT NULL,
    owner_id uuid NOT NULL,
    record_id uuid NOT NULL,
    source_epoch integer NOT NULL,
    source jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    released boolean DEFAULT false NOT NULL,
    CONSTRAINT record_purge_hold_check CHECK ((partition_no = (route / 16))),
    CONSTRAINT record_purge_hold_kind_check CHECK ((kind = ANY (ARRAY['contribution'::text, 'context'::text, 'zone'::text]))),
    CONSTRAINT record_purge_hold_receiving_partition_check CHECK ((receiving_partition BETWEEN 0 AND 4095)),
    CONSTRAINT record_purge_hold_hold_id_key UNIQUE (hold_id),
    CONSTRAINT record_purge_hold_pkey PRIMARY KEY (partition_no, source_key, deletion_generation, receiving_partition, receiving_id)
);

CREATE TABLE semantic.record_purge_receiving (
    partition_no integer NOT NULL,
    receiving_id uuid NOT NULL,
    source_key text NOT NULL,
    deletion_generation uuid NOT NULL,
    hold_id uuid NOT NULL,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    receiver_epoch integer NOT NULL,
    source jsonb NOT NULL,
    source_transaction_id uuid NOT NULL,
    accepted_transaction_id uuid NOT NULL,
    completion_transaction_id uuid,
    completion_position bigint,
    CONSTRAINT record_purge_receiving_check CHECK (((completion_position IS NULL) OR (completion_transaction_id IS NOT NULL))),
    CONSTRAINT record_purge_receiving_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT record_purge_receiving_partition_no_hold_id_key UNIQUE (partition_no, hold_id),
    CONSTRAINT record_purge_receiving_pkey PRIMARY KEY (partition_no, receiving_id, source_key, deletion_generation)
);

CREATE TABLE semantic.record_purge_writer (
    partition_no integer NOT NULL,
    source_key text NOT NULL,
    route integer NOT NULL,
    kind text NOT NULL,
    resource_id uuid NOT NULL,
    enrolled boolean NOT NULL,
    birth_transaction uuid NOT NULL,
    frontier bigint DEFAULT 0 NOT NULL,
    sealed_cut uuid,
    sealed_generation uuid,
    sealed_version text,
    sealed_epoch integer,
    CONSTRAINT record_purge_writer_check CHECK ((partition_no = (route / 16))),
    CONSTRAINT record_purge_writer_kind_check CHECK ((kind = ANY (ARRAY['context'::text, 'zone'::text]))),
    CONSTRAINT record_purge_writer_pkey PRIMARY KEY (partition_no, source_key),
    CONSTRAINT record_purge_writer_route_kind_resource_id_key UNIQUE (route, kind, resource_id)
);

CREATE TABLE semantic.record_retention_commit (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    deletion_generation uuid NOT NULL,
    transaction_id uuid NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    deleted_at timestamp with time zone NOT NULL,
    purge_after timestamp with time zone NOT NULL,
    CONSTRAINT record_retention_commit_pkey PRIMARY KEY (route, subject_id, candidate_id, deletion_generation)
);

CREATE TABLE semantic.record_source_set (
    partition_no integer NOT NULL,
    route integer GENERATED ALWAYS AS ((partition_no * 16)) STORED,
    transaction_id uuid NOT NULL,
    incarnation uuid NOT NULL,
    native_xid text DEFAULT (pg_current_xact_id())::text NOT NULL,
    sealed boolean DEFAULT false NOT NULL,
    digest text,
    members integer DEFAULT 0 NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    initial_sources semantic.initial_source_member[],
    CONSTRAINT record_source_set_check CHECK (((sealed AND (digest ~ '^[0-9a-f]{64}$'::text)) OR ((NOT sealed) AND (digest IS NULL)))),
    CONSTRAINT record_source_set_members_check CHECK ((members BETWEEN 0 AND 512)),
    CONSTRAINT record_source_set_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT record_source_set_pkey PRIMARY KEY (partition_no, transaction_id)
);

CREATE TABLE semantic.record_source_set_member (
    partition_no integer NOT NULL,
    route integer GENERATED ALWAYS AS ((partition_no * 16)) STORED,
    transaction_id uuid NOT NULL,
    unit_key text NOT NULL COLLATE pg_catalog."C",
    source_key text NOT NULL COLLATE pg_catalog."C",
    source_hash bytea NOT NULL,
    kind text NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid,
    source_revision integer NOT NULL,
    document_id uuid,
    field text,
    language text,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT record_source_set_member_check CHECK ((((kind = 'contribution'::text) AND (candidate_id IS NOT NULL) AND (field IS NULL) AND (language IS NULL)) OR ((kind = 'terms'::text) AND (candidate_id IS NULL) AND (document_id IS NULL) AND (field = ANY (ARRAY['labels'::text, 'descriptions'::text, 'aliases'::text])) AND (language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$'::text)))),
    CONSTRAINT record_source_set_member_kind_check CHECK ((kind = ANY (ARRAY['contribution'::text, 'terms'::text]))),
    CONSTRAINT record_source_set_member_source_revision_check CHECK ((source_revision > 0)),
    CONSTRAINT record_source_set_member_pkey PRIMARY KEY (partition_no, transaction_id, source_hash)
);

CREATE TABLE semantic.redirect (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    sequence integer NOT NULL,
    target uuid,
    recorded_transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT redirect_pkey PRIMARY KEY (route, subject_id, sequence)
);

CREATE TABLE semantic.relation_context_slot (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    context_id uuid NOT NULL,
    CONSTRAINT relation_context_slot_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT relation_context_slot_context_id_check CHECK ((context_id <> '00000000-0000-8000-8000-000000000000'::uuid)),
    CONSTRAINT relation_context_slot_pkey PRIMARY KEY (route, subject_id, slot_id, context_id)
);

CREATE TABLE semantic.relation_publication (
    partition_no integer NOT NULL,
    origin_epoch integer NOT NULL,
    origin_position bigint NOT NULL,
    publication_id uuid NOT NULL,
    dirty_keys integer NOT NULL,
    origin_input jsonb,
    generation integer DEFAULT 1 NOT NULL,
    phase text DEFAULT 'queued'::text NOT NULL,
    after_context uuid,
    repair_page jsonb,
    repair_exhausted boolean DEFAULT false NOT NULL,
    withdrawn_candidates uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    withdrawal jsonb,
    CONSTRAINT relation_publication_check CHECK (((after_context IS NULL) OR (phase = ANY (ARRAY['projected'::text, 'settling'::text, 'complete'::text])))),
    CONSTRAINT relation_publication_check1 CHECK (((repair_page IS NULL) OR ((phase = 'projected'::text) AND (NOT repair_exhausted)))),
    CONSTRAINT relation_publication_check2 CHECK (((NOT repair_exhausted) OR (phase = ANY (ARRAY['projected'::text, 'settling'::text, 'complete'::text])))),
    CONSTRAINT relation_publication_check3 CHECK (((withdrawal IS NULL) OR (phase = ANY (ARRAY['armed'::text, 'projected'::text])))),
    CONSTRAINT relation_publication_check4 CHECK (((origin_input IS NULL) = (phase = 'complete'::text))),
    CONSTRAINT relation_publication_check5 CHECK (((origin_input IS NULL) OR ((jsonb_array_length((origin_input -> 'changes'::text)) = dirty_keys) IS TRUE))),
    CONSTRAINT relation_publication_dirty_keys_check CHECK ((dirty_keys > 0)),
    CONSTRAINT relation_publication_generation_check CHECK ((generation > 0)),
    CONSTRAINT relation_publication_origin_epoch_check CHECK ((origin_epoch > 0)),
    CONSTRAINT relation_publication_origin_position_check CHECK ((origin_position > 0)),
    CONSTRAINT relation_publication_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT relation_publication_phase_check CHECK ((phase = ANY (ARRAY['queued'::text, 'arming'::text, 'armed'::text, 'projected'::text, 'settling'::text, 'complete'::text, 'retiring'::text]))),
    CONSTRAINT relation_publication_pkey PRIMARY KEY (partition_no, origin_epoch, origin_position)
);

CREATE TABLE semantic.relation_publication_delivery (
    partition_no integer NOT NULL,
    origin_epoch integer NOT NULL,
    origin_position bigint NOT NULL,
    generation integer NOT NULL,
    page integer NOT NULL,
    receiver_partition integer NOT NULL,
    ranges jsonb NOT NULL,
    arm_receipt jsonb,
    settlement_receipt jsonb,
    CONSTRAINT relation_publication_delivery_generation_check CHECK ((generation > 0)),
    CONSTRAINT relation_publication_delivery_page_check CHECK ((page >= 0)),
    CONSTRAINT relation_publication_delivery_ranges_check CHECK (((jsonb_typeof(ranges) = 'array'::text) AND (jsonb_array_length(ranges) BETWEEN 1 AND 100))),
    CONSTRAINT relation_publication_delivery_receiver_partition_check CHECK ((receiver_partition BETWEEN 0 AND 4095)),
    CONSTRAINT relation_publication_delivery_pkey PRIMARY KEY (partition_no, origin_epoch, origin_position, generation, page)
);

CREATE TABLE semantic.relation_publication_scan (
    partition_no integer NOT NULL,
    origin_epoch integer NOT NULL,
    origin_position bigint NOT NULL,
    generation integer NOT NULL,
    through_position bigint NOT NULL,
    barrier boolean DEFAULT false NOT NULL,
    identity_basis jsonb DEFAULT '{}'::jsonb NOT NULL,
    identity_refresh jsonb,
    CONSTRAINT relation_publication_scan_check CHECK ((through_position >= origin_position)),
    CONSTRAINT relation_publication_scan_generation_check CHECK ((generation > 0)),
    CONSTRAINT relation_publication_scan_identity_basis_check CHECK ((jsonb_typeof(identity_basis) = 'object'::text)),
    CONSTRAINT relation_publication_scan_pkey PRIMARY KEY (partition_no, origin_epoch, origin_position)
);

CREATE TABLE semantic.relation_publication_scan_deferred (
    partition_no integer NOT NULL,
    origin_epoch integer NOT NULL,
    origin_position bigint NOT NULL,
    deferred_position bigint NOT NULL,
    holder_id uuid NOT NULL,
    wake_revision bigint DEFAULT 0 NOT NULL,
    checked_revision bigint DEFAULT 0 NOT NULL,
    requires_ordered boolean DEFAULT false NOT NULL,
    CONSTRAINT relation_publication_scan_deferred_check CHECK ((deferred_position > origin_position)),
    CONSTRAINT relation_publication_scan_deferred_check1 CHECK ((checked_revision <= wake_revision)),
    CONSTRAINT relation_publication_scan_def_partition_no_holder_id_origin_key UNIQUE (partition_no, holder_id, origin_epoch, origin_position),
    CONSTRAINT relation_publication_scan_deferred_pkey PRIMARY KEY (partition_no, origin_epoch, origin_position, deferred_position)
);

CREATE TABLE semantic.relation_publication_scan_subject (
    partition_no integer NOT NULL,
    origin_epoch integer NOT NULL,
    origin_position bigint NOT NULL,
    subject_id uuid NOT NULL,
    redirect_sequence integer DEFAULT 0 NOT NULL,
    subject_home integer GENERATED ALWAYS AS ((((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)) / 16)) STORED,
    blocked_from bigint,
    deferred_position bigint,
    CONSTRAINT relation_publication_scan_subject_check CHECK ((blocked_from >= origin_position)),
    CONSTRAINT relation_publication_scan_subject_check1 CHECK ((deferred_position > origin_position)),
    CONSTRAINT relation_publication_scan_subject_pkey PRIMARY KEY (partition_no, origin_epoch, origin_position, subject_id)
);

CREATE TABLE semantic.relation_publication_withdrawal_receipt (
    partition_no integer NOT NULL,
    origin_epoch integer NOT NULL,
    origin_position bigint CONSTRAINT relation_publication_withdrawal_receip_origin_position_not_null NOT NULL,
    generation integer NOT NULL,
    candidate_id uuid NOT NULL,
    inbound boolean NOT NULL,
    through_key bigint NOT NULL,
    through_route integer NOT NULL,
    delivery_no integer NOT NULL,
    receiver_partition integer CONSTRAINT relation_publication_withdrawal_rec_receiver_partition_not_null NOT NULL,
    receiver_epoch integer NOT NULL,
    receiver_position bigint CONSTRAINT relation_publication_withdrawal_rece_receiver_position_not_null NOT NULL,
    receiver_transaction_id uuid CONSTRAINT relation_publication_withdrawa_receiver_transaction_id_not_null NOT NULL,
    CONSTRAINT relation_publication_withdrawal_receip_receiver_partition_check CHECK ((receiver_partition BETWEEN 0 AND 4095)),
    CONSTRAINT relation_publication_withdrawal_receipt_delivery_no_check CHECK ((delivery_no >= 0)),
    CONSTRAINT relation_publication_withdrawal_receipt_generation_check CHECK ((generation > 0)),
    CONSTRAINT relation_publication_withdrawal_receipt_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT relation_publication_withdrawal_receipt_receiver_position_check CHECK ((receiver_position > 0)),
    CONSTRAINT relation_publication_withdrawal_receipt_through_key_check CHECK ((through_key > 0)),
    CONSTRAINT relation_publication_withdrawal_receipt_through_route_check CHECK ((through_route BETWEEN 0 AND 65535)),
    CONSTRAINT relation_publication_withdrawal_receipt_pkey PRIMARY KEY (partition_no, origin_epoch, origin_position, generation, candidate_id, inbound, through_key, through_route, delivery_no)
);

CREATE TABLE semantic.relation_receiver_coverage (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    inbound boolean NOT NULL,
    property text NOT NULL,
    publication_id uuid NOT NULL,
    generation integer NOT NULL,
    pending boolean NOT NULL,
    CONSTRAINT relation_receiver_coverage_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT relation_receiver_coverage_generation_check CHECK ((generation > 0)),
    CONSTRAINT relation_receiver_coverage_property_check CHECK ((property <> ''::text)),
    CONSTRAINT relation_receiver_coverage_pkey PRIMARY KEY (route, subject_id, inbound, property, publication_id)
);

CREATE TABLE semantic.relation_source_erasure_home (
    partition_no integer NOT NULL,
    generation bigint DEFAULT 0 NOT NULL,
    CONSTRAINT relation_source_erasure_home_generation_check CHECK ((generation >= 0)),
    CONSTRAINT relation_source_erasure_home_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT relation_source_erasure_home_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.release_composite (
    digest text NOT NULL,
    parent_digest text NOT NULL,
    extension_route integer NOT NULL,
    extension_context_id uuid NOT NULL,
    extension_digest text NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT release_composite_digest_check CHECK ((digest ~ '^sha256:[0-9a-f]{64}$'::text)),
    CONSTRAINT release_composite_parent_digest_check CHECK ((parent_digest ~ '^sha256:[0-9a-f]{64}$'::text)),
    CONSTRAINT release_composite_pkey PRIMARY KEY (digest)
);

CREATE TABLE semantic.resource_record_purge_commit (
    route integer NOT NULL,
    kind text NOT NULL,
    resource_id uuid NOT NULL,
    deletion_generation uuid NOT NULL,
    transaction_id uuid NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    source_version bigint NOT NULL,
    deleted_at timestamp with time zone NOT NULL,
    purge_after timestamp with time zone NOT NULL,
    CONSTRAINT resource_record_purge_commit_check CHECK ((purge_after = (deleted_at + '720:00:00'::interval))),
    CONSTRAINT resource_record_purge_commit_kind_check CHECK ((kind = ANY (ARRAY['context'::text, 'zone'::text]))),
    CONSTRAINT resource_record_purge_commit_pkey PRIMARY KEY (route, kind, resource_id, deletion_generation)
);

CREATE TABLE semantic.retraction (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    revision integer NOT NULL,
    "references" jsonb NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT retraction_references_check CHECK ((jsonb_typeof("references") = 'array'::text)),
    CONSTRAINT retraction_pkey PRIMARY KEY (route, subject_id, candidate_id, revision)
);

CREATE TABLE semantic.revision (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    revision integer NOT NULL,
    kind text NOT NULL,
    release text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    source jsonb,
    verification_receipt_id text,
    revocation_receipt_id text,
    revoked_survivor_id uuid,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    term_changes jsonb,
    term_support integer[],
    source_unavailable boolean DEFAULT false NOT NULL,
    CONSTRAINT revision_kind_check CHECK ((kind = ANY (ARRAY['create'::text, 'propose'::text, 'accept'::text, 'reject'::text, 'adopt'::text, 'merge'::text, 'retract'::text, 'identity'::text, 'terms'::text]))),
    CONSTRAINT revision_release_check CHECK ((release ~ '^sha256:[0-9a-f]{64}$'::text)),
    CONSTRAINT revision_revision_check CHECK ((revision >= 1)),
    CONSTRAINT revision_revocation_receipt_check CHECK (((revocation_receipt_id IS NULL) OR (length(revocation_receipt_id) BETWEEN 1 AND 255))),
    CONSTRAINT revision_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT revision_subject_route_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT revision_terms_check CHECK (((kind = 'terms'::text) = ((term_changes IS NOT NULL) AND (term_support IS NOT NULL)))),
    CONSTRAINT revision_pkey PRIMARY KEY (route, subject_id, revision)
);

CREATE SEQUENCE semantic.search_canonical_generation
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE semantic.search_erased_visible (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    CONSTRAINT search_erased_visible_pkey PRIMARY KEY (route, subject_id)
);

CREATE TABLE semantic.search_relation_probe (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    property text NOT NULL COLLATE pg_catalog."C",
    value text NOT NULL COLLATE pg_catalog."C",
    revision integer NOT NULL,
    after_slot uuid NOT NULL,
    after_candidate uuid NOT NULL,
    CONSTRAINT search_relation_probe_pkey PRIMARY KEY (route, subject_id, property, value)
);

CREATE TABLE semantic.search_selected (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    property text NOT NULL COLLATE pg_catalog."C",
    rank text NOT NULL,
    ordinal integer NOT NULL,
    body jsonb NOT NULL,
    release text NOT NULL,
    revision integer NOT NULL,
    source jsonb,
    relation boolean NOT NULL,
    compact boolean NOT NULL,
    active boolean NOT NULL,
    log_seq integer NOT NULL,
    CONSTRAINT search_selected_rank_check CHECK ((rank = ANY (ARRAY['normal'::text, 'preferred'::text]))),
    CONSTRAINT search_selected_pkey PRIMARY KEY (route, subject_id, slot_id, candidate_id)
);

CREATE TABLE semantic.search_selection_retraction (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    log_seq integer NOT NULL,
    CONSTRAINT search_selection_retraction_pkey PRIMARY KEY (route, subject_id, slot_id, candidate_id)
);

CREATE TABLE semantic.search_selection_slot (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    head integer DEFAULT 0 NOT NULL,
    CONSTRAINT search_selection_slot_head_check CHECK ((head >= 0)),
    CONSTRAINT search_selection_slot_pkey PRIMARY KEY (route, subject_id, slot_id)
);

CREATE TABLE semantic.search_selection_state (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    ready boolean DEFAULT false NOT NULL,
    phase text DEFAULT 'facts'::text NOT NULL,
    after_slot uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    after_seq integer DEFAULT 0 NOT NULL,
    CONSTRAINT search_selection_state_phase_check CHECK ((phase = ANY (ARRAY['facts'::text, 'adoptions'::text, 'done'::text]))),
    CONSTRAINT search_selection_state_pkey PRIMARY KEY (route, subject_id)
);

CREATE TABLE semantic.subject (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    type text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    visibility text DEFAULT 'visible'::text NOT NULL,
    security_revision bigint DEFAULT 0 NOT NULL,
    current_facts integer DEFAULT 0 NOT NULL,
    current_release text DEFAULT 'sha256:0000000000000000000000000000000000000000000000000000000000000000'::text NOT NULL,
    projection_pending boolean DEFAULT false NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    canonical_name text COLLATE pg_catalog."C",
    book_birth_lineage text,
    first_book_listing_transaction_id uuid,
    current_revision integer,
    CONSTRAINT subject_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT subject_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_security_revision_check CHECK ((security_revision >= 0)),
    CONSTRAINT subject_type_check CHECK ((type ~ '^[a-z][a-z0-9_]*:[A-Za-z][A-Za-z0-9_]*$'::text)),
    CONSTRAINT subject_visibility_check CHECK ((visibility = ANY (ARRAY['visible'::text, 'hidden'::text, 'taken_down'::text]))),
    CONSTRAINT subject_pkey PRIMARY KEY (route, subject_id)
);

CREATE VIEW semantic.search_subject AS
 SELECT route,
    subject_id,
    type,
    current_release,
    security_revision,
        CASE
            WHEN semantic.search_agent_erased(route, subject_id) THEN 'hidden'::text
            ELSE visibility
        END AS visibility,
    current_revision
   FROM semantic.subject s;

CREATE TABLE semantic.source_candidate (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    source text NOT NULL,
    external_id text NOT NULL,
    field_group text NOT NULL,
    statement_digest text NOT NULL,
    candidate_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT source_candidate_statement_digest_check CHECK ((statement_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT source_candidate_pkey PRIMARY KEY (route, subject_id, source, external_id, field_group, statement_digest)
);

CREATE TABLE semantic.source_record (
    route integer NOT NULL,
    source text NOT NULL,
    external_id text NOT NULL,
    metadata_revision integer NOT NULL,
    record jsonb NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    CONSTRAINT source_record_metadata_revision_check CHECK ((metadata_revision > 0)),
    CONSTRAINT source_record_record_check CHECK ((jsonb_typeof(record) = 'object'::text)),
    CONSTRAINT source_record_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT source_record_pkey PRIMARY KEY (route, source, external_id)
);

CREATE TABLE semantic.source_update_report (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route / 16)) STORED NOT NULL,
    id uuid NOT NULL,
    evidence_url text NOT NULL,
    source_modified_on date NOT NULL,
    recorded_at timestamp with time zone NOT NULL,
    CONSTRAINT source_update_report_evidence_url_check CHECK ((char_length(evidence_url) BETWEEN 1 AND 2048)),
    CONSTRAINT source_update_report_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT source_update_report_source_modified_on_check CHECK ((source_modified_on BETWEEN '0001-01-01'::date AND '9999-12-31'::date)),
    CONSTRAINT source_update_report_pkey PRIMARY KEY (partition_no, id)
);

CREATE TABLE semantic.statement_disclosure (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    target_id uuid NOT NULL,
    account_id uuid,
    property text NOT NULL,
    disclosed boolean DEFAULT false NOT NULL,
    source_order_key text NOT NULL COLLATE pg_catalog."C",
    target_order_key text NOT NULL COLLATE pg_catalog."C",
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    CONSTRAINT statement_disclosure_pkey PRIMARY KEY (route, candidate_id)
);

CREATE TABLE semantic.subject_access_range_revision_v1 (
    first_home integer NOT NULL,
    revision uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT subject_access_range_revision_v1_first_home_check CHECK (((first_home BETWEEN 0 AND 4095) AND ((first_home % 32) = 0))),
    CONSTRAINT subject_access_range_revision_v1_pkey PRIMARY KEY (first_home)
);

CREATE TABLE semantic.subject_page_bootstrap (
    partition_no integer NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    source_key jsonb,
    state text DEFAULT 'pending'::text NOT NULL,
    available_at timestamp with time zone DEFAULT now() NOT NULL,
    worker text,
    lease_until timestamp with time zone,
    CONSTRAINT subject_page_bootstrap_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT subject_page_bootstrap_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'leased'::text, 'done'::text]))),
    CONSTRAINT subject_page_bootstrap_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.subject_page_change (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    "position" bigint NOT NULL,
    change_id text NOT NULL,
    component_kind text,
    component_key text,
    before_state jsonb NOT NULL,
    after_state jsonb NOT NULL,
    effective_at timestamp with time zone,
    evidence text NOT NULL,
    CONSTRAINT subject_page_change_check CHECK (((component_kind IS NULL) = (component_key IS NULL))),
    CONSTRAINT subject_page_change_check1 CHECK (((evidence = 'known'::text) = (effective_at IS NOT NULL))),
    CONSTRAINT subject_page_change_component_kind_check CHECK ((component_kind = ANY (ARRAY['label'::text, 'fact'::text, 'cover'::text, 'relation'::text]))),
    CONSTRAINT subject_page_change_evidence_check CHECK ((evidence = ANY (ARRAY['known'::text, 'missing'::text]))),
    CONSTRAINT subject_page_change_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_change_pkey PRIMARY KEY (route, subject_id, "position"),
    CONSTRAINT subject_page_change_route_subject_id_change_id_key UNIQUE (route, subject_id, change_id)
);

CREATE TABLE semantic.subject_page_component (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    component_kind text NOT NULL,
    component_key text NOT NULL,
    generation bigint NOT NULL,
    shown boolean NOT NULL,
    digest text,
    effective_at timestamp with time zone,
    evidence text NOT NULL,
    last_change_position bigint NOT NULL,
    source_version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT subject_page_component_check CHECK ((shown = (digest IS NOT NULL))),
    CONSTRAINT subject_page_component_check1 CHECK (((evidence = 'known'::text) = (effective_at IS NOT NULL))),
    CONSTRAINT subject_page_component_component_kind_check CHECK ((component_kind = ANY (ARRAY['label'::text, 'fact'::text, 'cover'::text, 'relation'::text]))),
    CONSTRAINT subject_page_component_evidence_check CHECK ((evidence = ANY (ARRAY['known'::text, 'missing'::text]))),
    CONSTRAINT subject_page_component_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_component_pkey PRIMARY KEY (route, subject_id, component_kind, component_key)
);

CREATE TABLE semantic.subject_page_continuation (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    kind text NOT NULL,
    change_id text NOT NULL,
    effective_at timestamp with time zone,
    evidence text NOT NULL,
    CONSTRAINT subject_page_continuation_check CHECK (((evidence = 'known'::text) = (effective_at IS NOT NULL))),
    CONSTRAINT subject_page_continuation_evidence_check CHECK ((evidence = ANY (ARRAY['known'::text, 'missing'::text]))),
    CONSTRAINT subject_page_continuation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_continuation_pkey PRIMARY KEY (route, subject_id, kind)
);

CREATE TABLE semantic.subject_page_delivery (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    owner_kind text NOT NULL,
    owner_route integer NOT NULL,
    owner_key text NOT NULL,
    change_id text NOT NULL,
    event_id text NOT NULL,
    effective_at timestamp with time zone,
    evidence text NOT NULL,
    CONSTRAINT subject_page_delivery_check CHECK (((evidence = 'known'::text) = (effective_at IS NOT NULL))),
    CONSTRAINT subject_page_delivery_evidence_check CHECK ((evidence = ANY (ARRAY['known'::text, 'missing'::text]))),
    CONSTRAINT subject_page_delivery_owner_kind_check CHECK ((owner_kind = ANY (ARRAY['subject'::text, 'source-fence'::text]))),
    CONSTRAINT subject_page_delivery_owner_route_check CHECK ((owner_route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_delivery_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_delivery_pkey PRIMARY KEY (route, subject_id, owner_kind, owner_route, owner_key, change_id, event_id)
);

CREATE TABLE semantic.subject_page_dependency (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    owner_kind text NOT NULL,
    owner_route integer NOT NULL,
    owner_key text NOT NULL,
    component_key text NOT NULL,
    source_version bigint NOT NULL,
    present boolean NOT NULL,
    event_id text NOT NULL,
    CONSTRAINT subject_page_dependency_owner_kind_check CHECK ((owner_kind = ANY (ARRAY['subject'::text, 'source-fence'::text]))),
    CONSTRAINT subject_page_dependency_owner_route_check CHECK ((owner_route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_dependency_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_dependency_pkey PRIMARY KEY (route, subject_id, owner_kind, owner_route, owner_key, component_key)
);

CREATE TABLE semantic.subject_page_fanout (
    route integer NOT NULL,
    owner_kind text NOT NULL,
    owner_key text NOT NULL,
    change_id text NOT NULL,
    effective_at timestamp with time zone,
    evidence text NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    source_key text[] DEFAULT '{}'::text[] NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    available_at timestamp with time zone DEFAULT now() NOT NULL,
    worker text,
    lease_until timestamp with time zone,
    CONSTRAINT subject_page_fanout_check CHECK (((evidence = 'known'::text) = (effective_at IS NOT NULL))),
    CONSTRAINT subject_page_fanout_evidence_check CHECK ((evidence = ANY (ARRAY['known'::text, 'missing'::text]))),
    CONSTRAINT subject_page_fanout_owner_kind_check CHECK ((owner_kind = ANY (ARRAY['subject'::text, 'source-fence'::text]))),
    CONSTRAINT subject_page_fanout_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_fanout_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'leased'::text, 'done'::text]))),
    CONSTRAINT subject_page_fanout_pkey PRIMARY KEY (route, owner_kind, owner_key, change_id)
);

CREATE TABLE semantic.subject_page_owner (
    route integer NOT NULL,
    owner_kind text NOT NULL,
    owner_key text NOT NULL,
    change_id text NOT NULL,
    effective_at timestamp with time zone,
    evidence text NOT NULL,
    CONSTRAINT subject_page_owner_check CHECK (((evidence = 'known'::text) = (effective_at IS NOT NULL))),
    CONSTRAINT subject_page_owner_evidence_check CHECK ((evidence = ANY (ARRAY['known'::text, 'missing'::text]))),
    CONSTRAINT subject_page_owner_owner_kind_check CHECK ((owner_kind = ANY (ARRAY['subject'::text, 'source-fence'::text]))),
    CONSTRAINT subject_page_owner_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_owner_pkey PRIMARY KEY (route, owner_kind, owner_key)
);

CREATE TABLE semantic.subject_page_owner_dependency (
    route integer NOT NULL,
    owner_kind text NOT NULL,
    owner_key text NOT NULL,
    source_route integer NOT NULL,
    source_subject_id uuid NOT NULL,
    component_key text NOT NULL,
    source_version bigint NOT NULL,
    present boolean NOT NULL,
    event_id text NOT NULL,
    effective_at timestamp with time zone,
    evidence text NOT NULL,
    CONSTRAINT subject_page_owner_dependency_check CHECK (((evidence = 'known'::text) = (effective_at IS NOT NULL))),
    CONSTRAINT subject_page_owner_dependency_evidence_check CHECK ((evidence = ANY (ARRAY['known'::text, 'missing'::text]))),
    CONSTRAINT subject_page_owner_dependency_owner_kind_check CHECK ((owner_kind = ANY (ARRAY['subject'::text, 'source-fence'::text]))),
    CONSTRAINT subject_page_owner_dependency_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_owner_dependency_source_route_check CHECK ((source_route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_owner_dependency_pkey PRIMARY KEY (route, owner_kind, owner_key, source_route, source_subject_id, component_key)
);

CREATE TABLE semantic.subject_page_publication (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    readiness text DEFAULT 'cold'::text NOT NULL,
    completed_position bigint DEFAULT 0 NOT NULL,
    change_position bigint DEFAULT 0 NOT NULL,
    public_effective_at timestamp with time zone,
    evidence text DEFAULT 'missing'::text NOT NULL,
    witnesses jsonb DEFAULT '[]'::jsonb NOT NULL,
    initial_changes jsonb,
    initial_effective_at timestamp with time zone,
    link_date_version bigint DEFAULT 0 NOT NULL,
    CONSTRAINT subject_page_initial_clock CHECK ((((initial_changes IS NULL) = (initial_effective_at IS NULL)) AND ((initial_changes IS NULL) OR (change_position >= jsonb_array_length(initial_changes))))),
    CONSTRAINT subject_page_publication_check CHECK (((evidence = 'known'::text) = (public_effective_at IS NOT NULL))),
    CONSTRAINT subject_page_publication_evidence_check CHECK ((evidence = ANY (ARRAY['known'::text, 'missing'::text]))),
    CONSTRAINT subject_page_publication_generation_check CHECK ((generation > 0)),
    CONSTRAINT subject_page_publication_readiness_check CHECK ((readiness = ANY (ARRAY['cold'::text, 'repairing'::text, 'ready'::text]))),
    CONSTRAINT subject_page_publication_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_publication_witnesses_check CHECK (semantic.subject_page_valid_witnesses(witnesses)),
    CONSTRAINT subject_page_publication_pkey PRIMARY KEY (route, subject_id)
);

CREATE TABLE semantic.subject_page_repair (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    generation bigint NOT NULL,
    phase text DEFAULT 'descriptive'::text NOT NULL,
    source_key text[] DEFAULT '{}'::text[] NOT NULL,
    high_water bigint DEFAULT 0 NOT NULL,
    replay_position bigint DEFAULT 0 NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    available_at timestamp with time zone DEFAULT now() NOT NULL,
    worker text,
    lease_until timestamp with time zone,
    dirty boolean DEFAULT false NOT NULL,
    CONSTRAINT subject_page_repair_phase_check CHECK ((phase = ANY (ARRAY['bootstrap'::text, 'descriptive'::text, 'relations'::text, 'evidence'::text, 'replay'::text, 'done'::text]))),
    CONSTRAINT subject_page_repair_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_repair_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'leased'::text, 'done'::text]))),
    CONSTRAINT subject_page_repair_pkey PRIMARY KEY (route, subject_id)
);

CREATE TABLE semantic.subject_page_source (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    owner_route integer NOT NULL,
    owner_key text NOT NULL,
    CONSTRAINT subject_page_source_owner_route_check CHECK ((owner_route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_source_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_page_source_pkey PRIMARY KEY (route, subject_id, candidate_id)
);

CREATE TABLE semantic.subject_page_work_home (
    partition_no integer NOT NULL,
    pending integer NOT NULL,
    CONSTRAINT subject_page_work_home_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT subject_page_work_home_pending_check CHECK ((pending >= 0)),
    CONSTRAINT subject_page_work_home_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.subject_quiet_recheck_v1 (
    birth bigint NOT NULL,
    first_home integer NOT NULL,
    revision uuid NOT NULL,
    CONSTRAINT subject_quiet_recheck_v1_pkey PRIMARY KEY (birth, first_home)
);

CREATE TABLE semantic.subject_source_preparation_v1 (
    birth bigint NOT NULL,
    partition_no integer DEFAULT 0 NOT NULL,
    bootstrap uuid NOT NULL,
    next_home integer DEFAULT 0 NOT NULL,
    next_ordinal integer DEFAULT 0 NOT NULL,
    CONSTRAINT subject_source_preparation_v1_next_home_check CHECK ((next_home BETWEEN 0 AND 4096)),
    CONSTRAINT subject_source_preparation_v1_next_ordinal_check CHECK ((next_ordinal >= 0)),
    CONSTRAINT subject_source_preparation_v1_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT subject_source_preparation_v1_pkey PRIMARY KEY (birth)
);

CREATE TABLE semantic.subject_source_step_v1 (
    birth bigint NOT NULL,
    first_home integer NOT NULL,
    ordinal integer NOT NULL,
    evidence jsonb NOT NULL,
    CONSTRAINT subject_source_step_v1_evidence_check CHECK (((jsonb_typeof(evidence) = 'object'::text) AND (octet_length((evidence)::text) <= 65536))),
    CONSTRAINT subject_source_step_v1_ordinal_check CHECK ((ordinal >= 0)),
    CONSTRAINT subject_source_step_v1_pkey PRIMARY KEY (birth, first_home, ordinal)
);

CREATE TABLE semantic.title_input_home_revision (
    partition_no integer NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    writer_xid xid8,
    initial_subject uuid,
    prior_revision bigint,
    CONSTRAINT title_input_home_revision_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT title_input_home_revision_revision_check CHECK ((revision >= 0)),
    CONSTRAINT title_input_initial_witness CHECK ((((initial_subject IS NULL) = (prior_revision IS NULL)) AND ((prior_revision IS NULL) OR ((prior_revision >= 0) AND (prior_revision < revision))))),
    CONSTRAINT title_input_home_revision_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE semantic.withdrawn_proposal (
    account_id uuid NOT NULL,
    purge_after timestamp with time zone NOT NULL,
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    CONSTRAINT withdrawn_proposal_pkey PRIMARY KEY (route, subject_id, candidate_id)
);

-- Indexes
CREATE UNIQUE INDEX acceptance_current_erasure_key ON semantic.acceptance_current (erasure_key, route);

CREATE INDEX acceptance_current_rejected ON semantic.acceptance_current (route, subject_id, context_id, slot_id, revision DESC, candidate_id) WHERE (verdict = 'reject'::text);

CREATE UNIQUE INDEX acceptance_erasure_key ON semantic.acceptance (erasure_key, route);

CREATE INDEX acceptance_revision_detail ON semantic.acceptance (route, subject_id, revision);

CREATE UNIQUE INDEX account_agent_moved_link_erasure_key ON semantic.account_agent_moved_link (erasure_key, route);

CREATE UNIQUE INDEX account_agent_subject_erasure_key ON semantic.account_agent_subject (erasure_key, route);

CREATE UNIQUE INDEX adoption_erasure_key ON semantic.adoption (erasure_key, route);

CREATE INDEX adoption_revision_detail ON semantic.adoption (route, subject_id, revision);

CREATE INDEX book_card_publication_account_lookup ON semantic.book_card_publication_account (account_id, route, subject_id);

CREATE UNIQUE INDEX candidate_erasure_key ON semantic.candidate (erasure_key, route);

CREATE INDEX candidate_page ON semantic.candidate (route, subject_id, slot_id, revision, view_order, candidate_id);

CREATE INDEX candidate_revision_detail ON semantic.candidate (route, subject_id, revision);

CREATE INDEX candidate_scope_leaf_pair ON semantic.candidate (route, subject_id, property, (((statement -> 'value'::text) ->> 'content'::text)), candidate_id) WHERE ((((statement -> 'value'::text) ->> 'type'::text) = 'value'::text) AND (((statement -> 'value'::text) ->> 'content'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text));

CREATE INDEX candidate_selected_follows_slots ON semantic.candidate (route, subject_id, slot_id) WHERE ((property = 'wdt:P155'::text) AND (((statement -> 'value'::text) ->> 'type'::text) = 'value'::text));

CREATE INDEX catalogue_late_reference ON semantic.catalogue_target (claimed_by) WHERE (referenced AND (claimed_by IS NOT NULL));

CREATE INDEX context_active ON semantic.context (route, context_id) WHERE (state = 'active'::text);

CREATE INDEX context_directory_bootstrap ON semantic.context (route, erasure_key);

CREATE INDEX context_directory_pending ON semantic.context (route, erasure_key) WHERE directory_pending;

CREATE INDEX context_directory_prefix ON semantic.context_directory_entry (route, state, search_key, context_id, language);

CREATE INDEX context_directory_preparing ON semantic.context_directory_home (complete, route) WHERE (NOT complete);

CREATE INDEX context_directory_raw ON semantic.context_directory_entry (route, state, context_id) WHERE (language = ''::text);

CREATE INDEX context_directory_refresh ON semantic.context_directory_entry (route, context_id) WHERE refresh_pending;

CREATE UNIQUE INDEX context_erasure_key ON semantic.context (erasure_key, route);

CREATE INDEX context_extension_activation_child ON semantic.context_extension_activation (route, context_id, digest, head);

CREATE UNIQUE INDEX context_extension_activation_erasure_key ON semantic.context_extension_activation (erasure_key, route);

CREATE UNIQUE INDEX context_extension_erasure_key ON semantic.context_extension (erasure_key, route);

CREATE INDEX context_global_point ON semantic.context (route, context_id) WHERE (kind = 'global'::text);

CREATE INDEX context_role_enrollment_context ON semantic.context_role_enrollment (context_key, route, occurrence);

CREATE UNIQUE INDEX definition_activation_erasure_key ON semantic.definition_activation (erasure_key, route);

CREATE UNIQUE INDEX definition_catalogue_activation_head ON semantic.definition_catalogue_activation (route, expected_head);

CREATE INDEX definition_catalogue_activation_previous ON semantic.definition_catalogue_activation (route, previous_root, root_digest);

CREATE INDEX definition_catalogue_candidates ON semantic.definition_catalogue_kind (route, root_digest, exact_type_key, precedence DESC, ordinal) WHERE eligible;

CREATE INDEX definition_catalogue_consumer_invalidated ON semantic.definition_catalogue_consumer (route, root_digest, sequence) WHERE (state = 'invalidated'::text);

CREATE INDEX definition_catalogue_consumer_unresolved ON semantic.definition_catalogue_consumer (route, root_digest, sequence) WHERE (state <> 'invalidated'::text);

CREATE INDEX definition_catalogue_frontier_consumer ON semantic.definition_catalogue_frontier (route, consumer_id, root_digest);

CREATE INDEX definition_catalogue_frontier_reverse ON semantic.definition_catalogue_frontier (route, consumer_root, consumer_id, slot);

CREATE UNIQUE INDEX definition_catalogue_label_boundary ON semantic.definition_catalogue_label (route, root_digest, language_key, ordinal) INCLUDE (label_sort);

CREATE UNIQUE INDEX definition_catalogue_node_once ON semantic.definition_catalogue_task (route, root_digest, digest) WHERE (kind = 'node'::text);

CREATE INDEX definition_catalogue_original_root ON semantic.definition_catalogue_original (route, root_digest, original_key);

CREATE INDEX definition_catalogue_original_terminal ON semantic.definition_catalogue_original (route, root_digest, original_key) WHERE (state = 'terminal'::text);

CREATE INDEX definition_catalogue_original_unsettled ON semantic.definition_catalogue_original (route, root_digest, original_key) WHERE (state <> 'terminal'::text);

CREATE INDEX definition_catalogue_pending ON semantic.definition_catalogue_task (route, root_digest, kind, task_id) WHERE (NOT done);

CREATE INDEX definition_catalogue_position_original ON semantic.definition_catalogue_position (route, original_key, root_digest, phase, native_position);

CREATE UNIQUE INDEX definition_release_erasure_key ON semantic.definition_release (erasure_key, route);

CREATE INDEX definition_type_member_page ON semantic.definition_catalogue_member (route, root_digest, category, release_digest, id_key);

CREATE INDEX erasure_copy_role_origin ON semantic.erasure_copy_role (partition_no, transaction_id, account_id, role);

CREATE INDEX erasure_home_open ON semantic.erasure_home (account_id, partition_no) WHERE (state = 'local'::text);

CREATE INDEX erasure_inbox_custody ON semantic.erasure_inbox (route, account_id, source_partition, store, record_key, role, delivery_position) WHERE (late AND (state = 'custody'::text));

CREATE INDEX erasure_inbox_source_page ON semantic.erasure_inbox (route, account_id, source_partition, store, record_key, role, delivery_position);

CREATE INDEX erasure_inbox_unsettled ON semantic.erasure_inbox (route, account_id, source_partition, store, record_key, role, delivery_position) WHERE (late AND (state = ANY (ARRAY['pending'::text, 'minimized'::text])));

CREATE INDEX erasure_locator_event ON semantic.erasure_locator (partition_no, delivery_position, store, record_key, account_id, role);

CREATE INDEX erasure_locator_source ON semantic.erasure_locator (partition_no, source_transaction_id, store, record_key, account_id, role) WHERE (store = 'write_basis'::text);

CREATE INDEX erasure_locator_work ON semantic.erasure_locator (partition_no, account_id, priority, store, record_key, role) WHERE (state = 'pending'::text);

CREATE INDEX erasure_original_actor ON semantic.erasure_original (partition_no, account_id, "position");

CREATE UNIQUE INDEX erasure_progress_job ON semantic.erasure_progress (job_id);

CREATE INDEX erasure_shared_access ON semantic.erasure_shared_custody (account_id) WHERE access_origin;

CREATE INDEX erasure_shared_field ON semantic.erasure_shared_custody (account_id) WHERE field_origin;

CREATE INDEX erasure_shared_pending ON semantic.erasure_shared_custody (account_id, partition_no, role, transaction_id, outbox_position) WHERE (state = 'pending'::text);

CREATE UNIQUE INDEX erasure_source_commit_native_position ON semantic.erasure_source_commit (partition_no, epoch, "position");

CREATE INDEX erasure_source_record_origin ON semantic.erasure_source_record (partition_no, account_id, role, store, record_key, COALESCE((source_transaction_id)::text, ''::text), source_position);

CREATE UNIQUE INDEX external_claim_erasure_key ON semantic.external_claim (erasure_key, route);

CREATE INDEX facet_population_expiry ON semantic.facet_population_frontier (partition_no, expires, frontier);

CREATE UNIQUE INDEX facet_population_successor ON semantic.facet_population_frontier (partition_no, predecessor) WHERE (predecessor IS NOT NULL);

CREATE INDEX fact_current_relation_key_seek ON semantic.fact (route, subject_id, slot_id, statement_id, log_seq DESC) INCLUDE (operation, property, relation) WHERE (statement_id IS NOT NULL);

CREATE UNIQUE INDEX fact_erasure_key ON semantic.fact (((route / 16)), erasure_key, route);

CREATE INDEX fact_label ON semantic.fact (route, subject_id, language) WHERE ((kind = 'label'::text) AND (operation = 'assert'::text));

CREATE INDEX fact_publication_relations ON semantic.fact (route, subject_id, slot_id, log_seq) WHERE relation;

CREATE INDEX fact_scope_leaf_pair ON semantic.fact (route, subject_id, property, (((body -> 'value'::text) ->> 'content'::text)), erasure_key) WHERE ((kind = 'statement'::text) AND (operation = 'assert'::text) AND (((body -> 'value'::text) ->> 'type'::text) = 'value'::text) AND (((body -> 'value'::text) ->> 'content'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text));

CREATE INDEX fact_selected_follows_slots ON semantic.fact (route, subject_id, slot_id) WHERE ((kind = 'statement'::text) AND (operation = 'assert'::text) AND (property = 'wdt:P155'::text) AND (((body -> 'value'::text) ->> 'type'::text) = 'value'::text));

CREATE INDEX fact_statement_identity ON semantic.fact (route, subject_id, statement_id, log_seq DESC) INCLUDE (operation) WHERE ((kind = 'statement'::text) AND (statement_id IS NOT NULL));

CREATE INDEX fact_terms ON semantic.fact (route, subject_id, slot_id, log_seq) WHERE (kind <> 'statement'::text);

CREATE UNIQUE INDEX hidden_candidate_erasure_key ON semantic.hidden_candidate (erasure_key, route);

CREATE UNIQUE INDEX identity_epoch_ack_erasure_key ON semantic.identity_epoch_ack (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_admission_attempt_erasure_key ON semantic.identity_epoch_admission_attempt (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_admission_plan_erasure_key ON semantic.identity_epoch_admission_plan (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_admission_receipt_erasure_key ON semantic.identity_epoch_admission_receipt (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_admission_source_erasure_key ON semantic.identity_epoch_admission_source (erasure_key, route);

CREATE INDEX identity_epoch_admission_waiters ON semantic.identity_epoch_admission_plan (resource_home, job_id) WHERE waiting;

CREATE INDEX identity_epoch_bootstrap_repair ON semantic.identity_epoch_bootstrap_home (partition_no) WHERE needs_work;

CREATE INDEX identity_epoch_bootstrap_unacknowledged ON semantic.identity_epoch_bootstrap_page (partition_no, generation) WHERE (NOT acknowledged);

CREATE UNIQUE INDEX identity_epoch_change_erasure_key ON semantic.identity_epoch_change (partition_no, erasure_key);

CREATE INDEX identity_epoch_current_original ON semantic.identity_epoch_original (partition_no, original) WHERE present;

CREATE INDEX identity_epoch_dirty_pending ON semantic.identity_epoch_dirty (route, original) WHERE pending;

CREATE UNIQUE INDEX identity_epoch_effect_receipt_erasure_key ON semantic.identity_epoch_effect_receipt (partition_no, erasure_key);

CREATE INDEX identity_epoch_group_generation ON semantic.identity_epoch_group (partition_no, generation);

CREATE INDEX identity_epoch_home_gate_erasure_home_lookup ON semantic.identity_epoch_home_gate (((route / 16)), erasure_key);

CREATE UNIQUE INDEX identity_epoch_home_gate_erasure_key ON semantic.identity_epoch_home_gate (route, erasure_key);

CREATE INDEX identity_epoch_home_gate_native_frame ON semantic.identity_epoch_home_gate (route, destination, recorded_transaction_id);

CREATE UNIQUE INDEX identity_epoch_input_erasure_key ON semantic.identity_epoch_input (partition_no, erasure_key);

CREATE INDEX identity_epoch_job_active_follows_hold ON semantic.identity_epoch_job USING gin (follows_hold) WHERE ((follows_hold IS NOT NULL) AND (state = ANY (ARRAY['preparing'::text, 'pending'::text, 'cancelling'::text])));

CREATE UNIQUE INDEX identity_epoch_job_erasure_key ON semantic.identity_epoch_job (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_job_home_epoch ON semantic.identity_epoch_job (partition_no, epoch);

CREATE INDEX identity_epoch_job_receipt ON semantic.identity_epoch_job (partition_no, receipt_key);

CREATE INDEX identity_epoch_live_original ON semantic.identity_epoch_original (partition_no, generation, original) WHERE present;

CREATE UNIQUE INDEX identity_epoch_mapping_effect_erasure_key ON semantic.identity_epoch_mapping_effect (partition_no, erasure_key);

CREATE INDEX identity_epoch_mapping_effect_native_frame ON semantic.identity_epoch_mapping_effect (partition_no, transaction_id);

CREATE INDEX identity_epoch_mapping_effect_source_point ON semantic.identity_epoch_mapping_effect (partition_no, job_id, source_original, unit DESC) WHERE (source_action = 'source'::text);

CREATE INDEX identity_epoch_mapping_erasure_home_lookup ON semantic.identity_epoch_mapping (((route / 16)), erasure_key);

CREATE UNIQUE INDEX identity_epoch_mapping_erasure_key ON semantic.identity_epoch_mapping (route, erasure_key);

CREATE INDEX identity_epoch_mapping_fact_revision ON semantic.revision (route, subject_id, revision DESC) WHERE (kind <> 'merge'::text);

CREATE UNIQUE INDEX identity_epoch_mapping_fence_erasure_key ON semantic.identity_epoch_mapping_fence ((route / 16), erasure_key);

CREATE INDEX identity_epoch_mapping_fence_native_frame ON semantic.identity_epoch_mapping_fence (((route / 16)), transaction_id);

CREATE UNIQUE INDEX identity_epoch_mapping_generation_erasure_key ON semantic.identity_epoch_mapping_generation (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_mapping_head_erasure_key ON semantic.identity_epoch_mapping_head (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_mapping_payload_erasure_key ON semantic.identity_epoch_mapping_payload (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_mapping_plan_erasure_key ON semantic.identity_epoch_mapping_plan (partition_no, erasure_key);

CREATE INDEX identity_epoch_mapping_plan_follow_originals ON semantic.identity_epoch_mapping_plan (partition_no, job_id, unit) WHERE (follow_original IS NOT NULL);

CREATE UNIQUE INDEX identity_epoch_mapping_point_custody_erasure_key ON semantic.identity_epoch_mapping_point_custody (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_mapping_undo_erasure_key ON semantic.identity_epoch_mapping_undo (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_mapping_withdrawal_erasure_key ON semantic.identity_epoch_mapping_withdrawal (partition_no, erasure_key);

CREATE INDEX identity_epoch_member_dirty_pending ON semantic.identity_epoch_member_dirty (route, terminal, original) WHERE pending;

CREATE UNIQUE INDEX identity_epoch_one_pending ON semantic.identity_epoch_job (partition_no) WHERE (state = ANY (ARRAY['preparing'::text, 'pending'::text, 'cancelling'::text]));

CREATE INDEX identity_epoch_original_closure_hold ON semantic.identity_epoch_original (partition_no, generation, original) WHERE ((closure_reservation IS NOT NULL) OR (closure_claim IS NOT NULL) OR (closure_state = ANY (ARRAY['preparing'::text, 'withdrawn'::text])));

CREATE INDEX identity_epoch_original_group ON semantic.identity_epoch_original (terminal, original) WHERE present;

CREATE INDEX identity_epoch_original_source ON semantic.identity_epoch_original (source_partition, original) WHERE present;

CREATE INDEX identity_epoch_prearm_bridge_held ON semantic.identity_epoch_prearm_bridge (partition_no, job_id, generation) WHERE (job_id IS NOT NULL);

CREATE INDEX identity_epoch_prearm_directory_unsealed ON semantic.identity_epoch_prearm_directory (partition_no, job_id, generation) WHERE (sealed_transaction_id IS NULL);

CREATE INDEX identity_epoch_prearm_input_uncancelled ON semantic.identity_epoch_input (partition_no, job_id, terminal) WHERE (prearm_cancelled_transaction_id IS NULL);

CREATE INDEX identity_epoch_prearm_input_unsealed ON semantic.identity_epoch_input (partition_no, job_id, terminal) WHERE (prearm_transaction_id IS NULL);

CREATE INDEX identity_epoch_prearm_page_order ON semantic.identity_epoch_prearm_page (partition_no, job_id, generation, sequence, page_id);

CREATE INDEX identity_epoch_preparing_home ON semantic.identity_epoch_job (partition_no) WHERE (state = ANY (ARRAY['preparing'::text, 'cancelling'::text]));

CREATE INDEX identity_epoch_receipt_account ON semantic.identity_epoch_receipt_binding (partition_no, account_id, receipt_key);

CREATE UNIQUE INDEX identity_epoch_receiving_custody_erasure_key ON semantic.identity_epoch_receiving_custody (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_receiving_effect_erasure_key ON semantic.identity_epoch_receiving_effect (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_receiving_plan_erasure_key ON semantic.identity_epoch_receiving_plan (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_receiving_record_erasure_key ON semantic.identity_epoch_receiving_record (partition_no, erasure_key);

CREATE INDEX identity_epoch_receiving_search_unreleased ON semantic.identity_epoch_receiving_search_progress (partition_no, job_id, owner_id, original) WHERE (state <> 'released'::text);

CREATE INDEX identity_epoch_scoped_generation_original ON semantic.identity_epoch_original (partition_no, generation, terminal, original) WHERE present;

CREATE UNIQUE INDEX identity_epoch_source_consumer_custody_erasure_key ON semantic.identity_epoch_source_consumer_custody (partition_no, erasure_key);

CREATE INDEX identity_epoch_source_hold_key ON semantic.identity_epoch_admission_source_hold (partition_no, route, original) WHERE (NOT closed);

CREATE UNIQUE INDEX identity_epoch_step_erasure_key ON semantic.identity_epoch_step (partition_no, erasure_key);

CREATE UNIQUE INDEX identity_epoch_step_library_admitted_directory ON semantic.identity_epoch_step (partition_no, job_id, job_epoch, ((((frontier -> 'after'::text) ->> 3))::numeric)) WHERE ((step = 'library-private-follow-counts'::text) AND (state = 'more'::text) AND (version = 1) AND (((frontier -> 'after'::text) ->> 0) = 'library-prearm-directory'::text));

CREATE INDEX identity_epoch_step_library_completion ON semantic.identity_epoch_step (partition_no, job_id, job_epoch, native_position, transaction_id) WHERE ((step = 'library-private-follow-counts'::text) AND (state = 'complete'::text));

CREATE INDEX identity_epoch_step_search_directory ON semantic.identity_epoch_step (partition_no, job_id, job_epoch, native_position, transaction_id) WHERE ((step = 'search-canonical-index'::text) AND (state = 'more'::text) AND (((frontier -> 'after'::text) ->> 0) = 'search-directory'::text));

CREATE UNIQUE INDEX identity_epoch_step_search_writer_admission ON semantic.identity_epoch_step (partition_no, job_id, job_epoch, (((frontier -> 'after'::text) ->> 1))) WHERE ((step = 'search-canonical-index'::text) AND (state = 'more'::text) AND (((frontier -> 'after'::text) ->> 0) = 'search-writer-admitted'::text));

CREATE INDEX identity_epoch_step_search_writer_support ON semantic.identity_epoch_step (partition_no, job_id, job_epoch, (((frontier -> 'after'::text) ->> 1)), (((frontier -> 'after'::text) ->> 2)), native_position, transaction_id) WHERE ((step = 'search-canonical-index'::text) AND (state = 'more'::text) AND (((frontier -> 'after'::text) ->> 0) = 'search-writer-support'::text));

CREATE INDEX identity_epoch_topology_open_home ON semantic.identity_epoch_bootstrap_topology_home (source_partition) WHERE (NOT closed);

CREATE INDEX identity_home_birth_transaction ON semantic.identity_home (birth_xid) WHERE (birth_xid IS NOT NULL);

CREATE INDEX identity_public_output_original_order ON semantic.identity_public_output_original (partition_no, capture_id, terminal, original);

CREATE INDEX identity_rating_repair_obligation_drain ON semantic.identity_rating_repair_obligation (partition_no, obligation_id) WHERE ((drain_receipt_id IS NULL) AND (later_change OR later_vote));

CREATE INDEX identity_rating_repair_obligation_originals ON semantic.identity_rating_repair_obligation USING gin (originals);

CREATE INDEX identity_rating_repair_obligation_preparing ON semantic.identity_rating_repair_obligation (partition_no, obligation_id) WHERE ((state = 'preparing'::text) AND (NOT later_change) AND (NOT later_vote));

CREATE UNIQUE INDEX identity_rating_repair_page_unacknowledged ON semantic.identity_rating_repair_page (partition_no, scope_key) WHERE (NOT acknowledged);

CREATE INDEX identity_rating_repair_prepare_originals ON semantic.identity_rating_repair_prepare USING gin (originals);

CREATE UNIQUE INDEX identity_receipt_claim_native_command ON semantic.identity_epoch_receipt_claim (partition_no, transaction_id) WHERE (NOT imported);

CREATE INDEX identity_receiving_capture_event ON semantic.identity_receiving_capture_pending (transaction_xid, partition_no, store, record_key, ordinal);

CREATE INDEX identity_scope_active_attempt ON semantic.identity_scope_attempt (partition_no, source_key, scope_id, registration, job_id, job_epoch) WHERE (state = 'active'::text);

CREATE INDEX identity_scope_forward_unresolved ON semantic.identity_scope_forward (partition_no, source_key, scope_id, registration, dependency) WHERE (ticket IS NULL);

CREATE INDEX identity_scope_pending_groups ON semantic.identity_epoch_group (partition_no, terminal) WHERE (pending_job IS NOT NULL);

CREATE INDEX identity_scope_repair_pending ON semantic.identity_scope_summary (partition_no, source_key, scope_id) WHERE (state = ANY (ARRAY['capturing'::text, 'enrolling'::text, 'repair'::text, 'retiring'::text]));

CREATE INDEX identity_terminal_closure_cancelled ON semantic.identity_epoch_mapping (route, original) WHERE closure_cancelled_successor;

CREATE INDEX identity_terminal_closure_cleanup ON semantic.identity_epoch_group (partition_no, terminal) WHERE ((closure_state = ANY (ARRAY['closing'::text, 'drained'::text])) AND (NOT closure_cleanup_complete));

CREATE INDEX identity_terminal_closure_directory ON semantic.identity_epoch_original (partition_no, terminal, generation, original) INCLUDE (closure_state, closure_enrollment);

CREATE INDEX identity_terminal_closure_owner ON semantic.identity_epoch_mapping (route, closure_state) WHERE (closure_state <> 'legacy'::text);

CREATE INDEX identity_terminal_closure_pending ON semantic.identity_epoch_mapping (route, original) WHERE ((closure_state = ANY (ARRAY['exporting'::text, 'installed'::text])) OR ((closure_state = 'active'::text) AND (closure_source_reservation IS NOT NULL)));

CREATE INDEX identity_terminal_closure_successor ON semantic.identity_epoch_mapping (route, original) WHERE (closure_successor_ticket IS NOT NULL);

CREATE INDEX identity_terminal_closure_unreleased ON semantic.identity_epoch_original (partition_no, terminal, generation, original) WHERE ((closure_state = 'withdrawn'::text) AND (closure_release_transaction IS NULL));

CREATE INDEX identity_terminal_directory_allocation ON semantic.identity_epoch_original (partition_no, closure_reservation) WHERE (closure_reservation IS NOT NULL);

CREATE INDEX identity_terminal_group_allocation ON semantic.identity_epoch_group (partition_no, closure_claim) WHERE (closure_claim IS NOT NULL);

CREATE INDEX identity_terminal_page_allocation ON semantic.identity_epoch_bootstrap_page (partition_no, closure_page_reservation) WHERE (closure_page_reservation IS NOT NULL);

CREATE INDEX identity_terminal_source_allocation ON semantic.identity_epoch_mapping (((route / 16)), closure_source_reservation) WHERE (closure_source_reservation IS NOT NULL);

CREATE INDEX identity_terminal_successor_allocation ON semantic.identity_epoch_mapping (((route / 16)), closure_ticket_reservation) WHERE (closure_ticket_reservation IS NOT NULL);

CREATE INDEX inbound_link_all_present ON semantic.inbound_link (route, subject_id, context_id, property, source_subject_id, statement_id) INCLUDE (source_type, suppressed) WHERE (present AND (filter_value = '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX inbound_link_context_overrides ON semantic.inbound_link (route, subject_id, property, filter_value, statement_id, source_subject_id, context_id) WHERE (present AND (context_id <> '00000000-0000-8000-8000-000000000000'::uuid));

CREATE INDEX inbound_link_count_unfiltered ON semantic.inbound_link_count (route, subject_id, property) INCLUDE (value) WHERE ((filter_value = '00000000-0000-0000-0000-000000000000'::uuid) AND (value > 0));

CREATE UNIQUE INDEX inbound_link_erasure_key ON semantic.inbound_link (erasure_key, route);

CREATE INDEX inbound_link_key_reemit ON semantic.inbound_link (route, subject_id, property, source_subject_id, statement_id, filter_value, context_id) WHERE present;
CREATE INDEX inbound_link_ordered_reemit ON semantic.inbound_link (route, subject_id, outbound_order, property, source_subject_id, statement_id, filter_value, context_id) WHERE present AND outbound_order IN ('name','date');

CREATE INDEX inbound_link_present ON semantic.inbound_link (route, subject_id, context_id, property, filter_value, order_key, source_subject_id, statement_id) INCLUDE (source_type, suppressed) WHERE present;

CREATE INDEX inbound_link_arrivals ON semantic.inbound_link (route, subject_id, property, arrival_epoch, arrival_position, source_subject_id, statement_id)
WHERE present AND NOT suppressed AND arrival_position IS NOT NULL
  AND context_id = '00000000-0000-8000-8000-000000000000' AND filter_value = '00000000-0000-0000-0000-000000000000';

CREATE INDEX inbound_link_source_rows ON semantic.inbound_link (source_subject_id, statement_id, erasure_key, route);

CREATE INDEX inbound_quotation_feed_page ON semantic.inbound_link (route, subject_id, COALESCE(source_published_at, uuid_extract_timestamp(source_subject_id), '1970-01-01 00:00:00+00'::timestamp with time zone) DESC, source_subject_id DESC) WHERE (present AND (NOT suppressed) AND (source_type = 'schema:Quotation'::text) AND (context_id = '00000000-0000-8000-8000-000000000000'::uuid) AND (filter_value = '00000000-0000-0000-0000-000000000000'::uuid) AND (property = ANY (ARRAY['schema:about'::text, 'schema:spokenByCharacter'::text])));

CREATE INDEX merge_member_pending ON semantic.merge_member (route, subject_id, member_id) WHERE (phase <> 'done'::text);

CREATE UNIQUE INDEX moderation_erasure_key ON semantic.moderation (erasure_key, route);

CREATE INDEX outbound_link_context_overrides ON semantic.outbound_link (route, subject_id, property, filter_value, statement_id, target_subject_id, context_id) WHERE (present AND (context_id <> '00000000-0000-8000-8000-000000000000'::uuid));

CREATE INDEX outbound_link_count_unfiltered ON semantic.outbound_link_count (route, subject_id, property) INCLUDE (value) WHERE ((filter_value = '00000000-0000-0000-0000-000000000000'::uuid) AND (value > 0));

CREATE UNIQUE INDEX outbound_link_erasure_key ON semantic.outbound_link (erasure_key, route);

CREATE INDEX outbound_link_identity ON semantic.outbound_link (route, subject_id, context_id, property, statement_id, filter_value) WHERE present;

CREATE INDEX outbound_link_key_reemit ON semantic.outbound_link (route, subject_id, property, target_subject_id, statement_id, filter_value, context_id) WHERE (present AND relation);
CREATE INDEX outbound_link_ordered_reemit ON semantic.outbound_link (route, subject_id, outbound_order, property, target_subject_id, statement_id, filter_value, context_id) WHERE (present AND relation) AND outbound_order IN ('name','date');

CREATE INDEX outbound_link_maintenance ON semantic.outbound_link (route, subject_id, property, target_subject_id, statement_id, filter_value, context_id) WHERE present;

CREATE INDEX outbound_link_present ON semantic.outbound_link (route, subject_id, context_id, property, filter_value, order_key, target_subject_id, statement_id) INCLUDE (relation, target_type, suppressed) WHERE present;

CREATE INDEX outbound_link_source_rows ON semantic.outbound_link (route, subject_id, statement_id, erasure_key);

CREATE INDEX partition_subjects_canonical_delivery ON semantic.partition_subjects (partition_no) WHERE canonical_delivery_pending;

CREATE INDEX partition_subjects_canonical_frontier ON semantic.partition_subjects (partition_no) WHERE canonical_populated;

CREATE INDEX partition_subjects_canonical_unannounced ON semantic.partition_subjects (partition_no) WHERE canonical_announcement_pending;

CREATE UNIQUE INDEX provider_review_queue_entry_erasure ON semantic.provider_review_queue_entry (route, erasure_key);

CREATE UNIQUE INDEX provider_review_queue_key_erasure ON semantic.provider_review_queue_key (route, erasure_key);

CREATE INDEX provider_review_queue_key_pending ON semantic.provider_review_queue_key (route, captured_position, erasure_key) WHERE (NOT published);

CREATE INDEX public_filter_book_withdrawal_cut ON semantic.public_filter_bootstrap (coverage_publication, coverage_generation) WHERE (book_withdrawals IS NOT NULL);

CREATE UNIQUE INDEX public_filter_bootstrap_capture ON semantic.public_filter_bootstrap (partition_no, request_key) WHERE (state = 'capturing'::text);

CREATE UNIQUE INDEX public_filter_bootstrap_publication_capture ON semantic.public_filter_bootstrap (partition_no, request_key) WHERE ((state = 'begun'::text) AND (coverage_publication IS NOT NULL));

CREATE UNIQUE INDEX public_filter_bootstrap_publication_job ON semantic.public_filter_bootstrap (partition_no, publication_job) WHERE (publication_job IS NOT NULL);

CREATE INDEX public_filter_bootstrap_publication_observation ON semantic.public_filter_bootstrap (partition_no, publication_observation COLLATE "C") WHERE (publication_observation IS NOT NULL);

CREATE INDEX public_filter_bootstrap_queried_observation ON semantic.public_filter_bootstrap (partition_no, queried COLLATE "C") WHERE (queried IS NOT NULL);

CREATE UNIQUE INDEX public_filter_complete_key_generation ON semantic.public_filter_home_enrollment (partition_no, key_generation) WHERE (key_generation IS NOT NULL);

CREATE INDEX public_filter_key_enrollment_window ON semantic.public_filter_individual_key_enrollment (partition_no, input_key, enrollment_generation, registration_partition, registration, bootstrap);

CREATE INDEX public_filter_mixed_page_scope ON semantic.public_filter_read_definition (partition_no, source_id, configuration, release_digest, md5((semantic.public_filter_mixed_page_scope(capture))::text), read_definition) WHERE ('["domain","accounts"]'::text = ANY (coverage_keys));

CREATE INDEX public_filter_population_fenced ON semantic.public_filter_privacy_head (partition_no) WHERE population_fenced;

CREATE INDEX public_filter_population_start_observation ON semantic.public_filter_population_start (partition_no, observation, id);

CREATE INDEX public_filter_property_change ON semantic.public_filter_privacy_pending (input_key, property_transaction)
    WHERE property_transaction IS NOT NULL;

CREATE INDEX public_filter_privacy_pending_home ON semantic.public_filter_privacy_pending (partition_no, input_key) WHERE live;

CREATE INDEX public_filter_privacy_pending_key ON semantic.public_filter_privacy_pending (input_key, partition_no) WHERE live;

CREATE UNIQUE INDEX public_filter_repair_root ON semantic.public_filter_repair_step (partition_no, bootstrap, execution) WHERE (predecessor IS NULL);

CREATE UNIQUE INDEX public_filter_repair_verified_home ON semantic.public_filter_repair_step (partition_no, bootstrap, execution, verified_home) WHERE (verified_home IS NOT NULL);

CREATE UNIQUE INDEX public_filter_repair_verified_tip ON semantic.public_filter_repair_step (partition_no, bootstrap, execution) WHERE ((verified_root IS NOT NULL) AND (verified_next IS NULL));

CREATE INDEX record_purge_hold_gate ON semantic.record_purge_hold (route, kind, owner_id, record_id) WHERE (NOT released);

CREATE INDEX record_purge_hold_source_home ON semantic.record_purge_hold (partition_no) WHERE (NOT released);

CREATE UNIQUE INDEX record_source_set_erasure_key ON semantic.record_source_set (route, erasure_key);

CREATE INDEX record_source_set_fact_origin ON semantic.fact (route, subject_id, recorded_transaction_id, kind, statement_id);

CREATE UNIQUE INDEX record_source_set_member_erasure_key ON semantic.record_source_set_member (route, erasure_key);

CREATE INDEX record_source_set_member_lookup ON semantic.record_source_set_member (partition_no, source_hash, transaction_id);

CREATE INDEX record_source_set_member_version ON semantic.record_source_set_member (partition_no, transaction_id, subject_id, candidate_id, source_revision);

CREATE INDEX record_source_set_native_transaction ON semantic.record_source_set (partition_no, native_xid);

CREATE UNIQUE INDEX redirect_erasure_key ON semantic.redirect (erasure_key, route);

CREATE INDEX relation_publication_delivery_to_arm ON semantic.relation_publication_delivery (partition_no, origin_epoch, origin_position, generation, page) WHERE (arm_receipt IS NULL);

CREATE INDEX relation_publication_delivery_to_settle ON semantic.relation_publication_delivery (partition_no, origin_epoch, origin_position, generation, page) WHERE (settlement_receipt IS NULL);

CREATE INDEX relation_publication_pending ON semantic.relation_publication (partition_no, origin_epoch, origin_position) WHERE (phase <> 'complete'::text);

CREATE INDEX relation_publication_scan_subject_home_idx ON semantic.relation_publication_scan_subject (partition_no, origin_epoch, origin_position, subject_home, subject_id);

CREATE INDEX relation_receiver_pending ON semantic.relation_receiver_coverage (route, subject_id, inbound, property) WHERE pending;

CREATE INDEX relation_scan_deferred_ordered_idx ON semantic.relation_publication_scan_deferred (partition_no, origin_epoch, origin_position) WHERE requires_ordered;

CREATE INDEX relation_scan_deferred_ready_idx ON semantic.relation_publication_scan_deferred (partition_no, origin_epoch, origin_position, deferred_position) WHERE ((wake_revision > checked_revision) AND (NOT requires_ordered));

CREATE UNIQUE INDEX release_composite_erasure_key ON semantic.release_composite (erasure_key, extension_route);

CREATE INDEX release_composite_extension ON semantic.release_composite (extension_route, extension_context_id, extension_digest, digest);

CREATE UNIQUE INDEX retraction_erasure_key ON semantic.retraction (erasure_key, route);

CREATE UNIQUE INDEX revision_erasure_key ON semantic.revision (((route / 16)), erasure_key, route);

CREATE INDEX revision_identity_version ON semantic.revision (route, subject_id, revision DESC) INCLUDE (recorded_transaction_id) WHERE (kind = ANY (ARRAY['create'::text, 'identity'::text]));

CREATE INDEX revision_transaction ON semantic.revision (recorded_transaction_id, route, subject_id);

CREATE INDEX search_adoption_rebuild ON semantic.adoption (route, subject_id, slot_id, head) WHERE (context_id = '00000000-0000-8000-8000-000000000000'::uuid);

CREATE INDEX search_fact_descriptive ON semantic.fact (route, subject_id, slot_id, log_seq) WHERE ((kind = 'statement'::text) AND (NOT relation));

CREATE INDEX search_fact_rebuild ON semantic.fact (route, subject_id, slot_id, log_seq) WHERE (kind = 'statement'::text);

CREATE INDEX search_selected_concept_broader ON semantic.search_selected (property, (((body -> 'value'::text) ->> 'content'::text)) COLLATE "C", route, subject_id, slot_id, candidate_id) WHERE (active AND relation AND (((body -> 'value'::text) ->> 'type'::text) = 'value'::text));

CREATE INDEX search_selected_isbn_edition_lookup ON semantic.search_selected (replace(((body -> 'value'::text) ->> 'content'::text), '-'::text, ''::text), route, subject_id) WHERE (active AND (property = 'schema:isbn'::text) AND (((body -> 'value'::text) ->> 'type'::text) = 'value'::text) AND (replace(((body -> 'value'::text) ->> 'content'::text), '-'::text, ''::text) ~ '^97[89][0-9]{10}$'::text));

CREATE INDEX search_selected_nonrelation_page ON semantic.search_selected (route, subject_id, property, slot_id, candidate_id) WHERE (active AND (relation IS FALSE));

CREATE INDEX search_selected_page ON semantic.search_selected (route, subject_id, property, slot_id, candidate_id) WHERE active;

CREATE INDEX search_selected_value ON semantic.search_selected (route, subject_id, property, (((body -> 'value'::text) ->> 'content'::text)) COLLATE "C", slot_id, candidate_id) WHERE active;

CREATE UNIQUE INDEX source_candidate_erasure_key ON semantic.source_candidate (erasure_key, route);

CREATE INDEX source_candidate_provider_review ON semantic.source_candidate (route, source, erasure_key);

CREATE INDEX source_candidate_retract ON semantic.source_candidate (route, subject_id, candidate_id, source, external_id, field_group);

CREATE INDEX source_candidate_review_discovery_tuple ON semantic.source_candidate (route, source, external_id, field_group, subject_id);

CREATE INDEX source_record_tuple_point ON semantic.source_record USING hash (((((((route)::text || ':'::text) || source) || ':'::text) || external_id)));

CREATE INDEX source_update_report_recent ON semantic.source_update_report (route, subject_id, recorded_at DESC, id DESC);

CREATE UNIQUE INDEX statement_disclosure_erasure_key ON semantic.statement_disclosure (erasure_key, route);

CREATE INDEX statement_disclosure_inbound ON semantic.statement_disclosure (target_id, account_id, property, source_order_key, subject_id, candidate_id) WHERE (NOT disclosed);

CREATE INDEX statement_disclosure_outbound ON semantic.statement_disclosure (subject_id, account_id, property, target_order_key, target_id, candidate_id) WHERE (NOT disclosed);

CREATE INDEX subject_canonical_local_seek ON semantic.subject (((canonical_name IS NULL)), COALESCE(canonical_name, ''::text), subject_id);

CREATE INDEX subject_canonical_name_seek ON semantic.subject (((route / 16)), ((canonical_name IS NULL)), COALESCE(canonical_name, ''::text), subject_id);

CREATE UNIQUE INDEX subject_erasure_key ON semantic.subject (((route / 16)), erasure_key, route);

-- Arbitrary released type IDs may exceed the btree item size. Every seek also checks the exact type.
CREATE INDEX subject_type_seek ON semantic.subject (md5(type), subject_id);

CREATE INDEX subject_page_component_witness ON semantic.subject_page_component (route, subject_id, generation, component_kind, component_key) WHERE (shown AND (component_kind <> 'label'::text));

CREATE INDEX subject_page_dependency_component ON semantic.subject_page_dependency (route, subject_id, component_key, owner_kind, owner_route, owner_key) WHERE present;

CREATE INDEX subject_page_fanout_runnable ON semantic.subject_page_fanout (route, state, available_at, owner_kind, owner_key, change_id);

CREATE INDEX subject_page_owner_dependency_present ON semantic.subject_page_owner_dependency (route, owner_kind, owner_key, source_route, source_subject_id, component_key) WHERE present;

CREATE INDEX subject_page_repair_runnable ON semantic.subject_page_repair (route, state, available_at, subject_id);

CREATE INDEX subject_prepared_original ON semantic.public_filter_bootstrap (partition_no, request_key) WHERE (snapshot_kind = 'prepared'::text);

CREATE INDEX subject_retention_privacy_pin ON semantic.public_filter_home_enrollment (partition_no, source_position);

CREATE INDEX term_head_active ON semantic.term_head (route, subject_id, kind, language) WHERE active;

CREATE INDEX withdrawn_proposal_account_page ON semantic.withdrawn_proposal (account_id, purge_after, subject_id, candidate_id);

-- Initial state
INSERT INTO semantic.context (route, context_id, kind, labels)
VALUES (0, '00000000-0000-8000-8000-000000000000', 'global', '{"en":"Global"}');
-- Only home zero has a context to enumerate at installation.
INSERT INTO semantic.context_directory_home (route, partition_no, source_epoch, after_route, complete)
SELECT partition_no * 16, partition_no, epoch,
       CASE WHEN partition_no = 0 THEN 0 ELSE (partition_no + 1) * 16 END, partition_no <> 0
FROM core.partition ORDER BY partition_no;
INSERT INTO semantic.definition_catalogue_head (route) VALUES (0);
INSERT INTO semantic.book_card_publication_sweep DEFAULT VALUES;
INSERT INTO semantic.discovery_book_tag_revision (lane) SELECT generate_series(0, 7);

INSERT INTO semantic.identity_epoch_bootstrap_topology (partition_no) VALUES (0);
INSERT INTO semantic.identity_epoch_bootstrap_topology_home (source_partition, partition_no)
SELECT generate_series(0, 4095), 0;
INSERT INTO semantic.identity_epoch_control (partition_no, published_epoch) SELECT generate_series(0, 4095), 1;
INSERT INTO semantic.identity_scope_repair_cursor (partition_no) SELECT generate_series(0, 4095);
INSERT INTO semantic.identity_home
    (partition_no, epoch, node, write_state, moved_to, generation, group_pending, control_epoch, control_pending)
SELECT c.partition_no, p.epoch, p.node, p.write_state, p.moved_to, 0, 0, c.published_epoch, false
FROM semantic.identity_epoch_control AS c LEFT JOIN core.partition AS p USING (partition_no);

-- Bind each shard to the actual initial topology, including any unavailable homes.
INSERT INTO semantic.identity_basis_shard (shard, active_homes, pending, basis)
SELECT partition_no % 64, count(*) FILTER (WHERE write_state = 'active' AND control_epoch IS NOT NULL), sum(pending),
       sha256(convert_to(jsonb_agg(jsonb_build_array(partition_no, epoch, node, write_state, moved_to, control_epoch, generation)
                                  ORDER BY partition_no)::text, 'UTF8'))
FROM semantic.identity_home GROUP BY partition_no % 64;

INSERT INTO semantic.partition_subjects (partition_no, canonical_empty_seed) SELECT generate_series(0, 4095), true;
INSERT INTO semantic.public_filter_privacy_head (partition_no, owner_epoch, population_fenced)
SELECT partition_no, epoch, false FROM core.partition;
INSERT INTO semantic.relation_source_erasure_home (partition_no) SELECT generate_series(0, 4095);
INSERT INTO semantic.subject_access_range_revision_v1 (first_home) SELECT generate_series(0, 4095, 32);
INSERT INTO semantic.subject_page_bootstrap (partition_no, state) SELECT generate_series(0, 4095), 'done';
INSERT INTO semantic.subject_page_work_home (partition_no, pending) SELECT generate_series(0, 4095), 0;
INSERT INTO semantic.title_input_home_revision (partition_no) SELECT generate_series(0, 4095);

-- Triggers
CREATE CONSTRAINT TRIGGER acceptance_current_erasure_capture AFTER INSERT OR UPDATE ON semantic.acceptance_current DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_acceptance_current_erasure();

CREATE CONSTRAINT TRIGGER acceptance_erasure_capture AFTER INSERT OR UPDATE ON semantic.acceptance DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_acceptance_erasure();

CREATE TRIGGER acceptance_immutable BEFORE DELETE OR UPDATE ON semantic.acceptance
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER acceptance_immutable_truncate BEFORE TRUNCATE ON semantic.acceptance
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER account_agent_moved_link_erasure_capture AFTER INSERT OR UPDATE ON semantic.account_agent_moved_link DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_account_agent_moved_link_erasure();

CREATE CONSTRAINT TRIGGER account_agent_subject_erasure_capture AFTER INSERT OR UPDATE ON semantic.account_agent_subject DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_account_agent_subject_erasure();

CREATE CONSTRAINT TRIGGER adoption_erasure_capture AFTER INSERT OR UPDATE ON semantic.adoption DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_adoption_erasure();

CREATE TRIGGER adoption_immutable BEFORE DELETE OR UPDATE ON semantic.adoption
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER adoption_immutable_truncate BEFORE TRUNCATE ON semantic.adoption
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER birth_title_input_revision_subject AFTER INSERT OR DELETE OR UPDATE ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE CONSTRAINT TRIGGER candidate_erasure_capture AFTER INSERT OR UPDATE ON semantic.candidate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_candidate_erasure();

CREATE TRIGGER candidate_immutable BEFORE DELETE OR UPDATE ON semantic.candidate
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER candidate_immutable_truncate BEFORE TRUNCATE ON semantic.candidate
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER candidate_record_purge_gate BEFORE DELETE OR UPDATE ON semantic.candidate
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_gate();

CREATE TRIGGER capture_original_roles BEFORE INSERT ON semantic.erasure_original
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_original_roles();

CREATE TRIGGER catalogue_alias AFTER INSERT OR UPDATE OF target ON semantic.redirect FOR EACH ROW WHEN ((new.target IS NOT NULL)) EXECUTE FUNCTION semantic.record_catalogue_targets();

ALTER TABLE semantic.redirect DISABLE TRIGGER catalogue_alias;

CREATE TRIGGER catalogue_candidate AFTER INSERT OR UPDATE OF statement ON semantic.candidate
    FOR EACH ROW EXECUTE FUNCTION semantic.record_catalogue_targets();

ALTER TABLE semantic.candidate DISABLE TRIGGER catalogue_candidate;

CREATE TRIGGER catalogue_fact AFTER INSERT OR UPDATE OF body, kind ON semantic.fact FOR EACH ROW WHEN ((new.kind = 'statement'::text)) EXECUTE FUNCTION semantic.record_catalogue_targets();

ALTER TABLE semantic.fact DISABLE TRIGGER catalogue_fact;

CREATE TRIGGER catalogue_origin_history BEFORE DELETE OR UPDATE ON semantic.catalogue_origin
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER catalogue_origin_reset BEFORE TRUNCATE ON semantic.catalogue_origin
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER catalogue_receipt_history BEFORE DELETE OR UPDATE ON semantic.catalogue_withdrawal
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER catalogue_receipt_reset BEFORE TRUNCATE ON semantic.catalogue_withdrawal
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER catalogue_target_history BEFORE DELETE OR UPDATE ON semantic.catalogue_target
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_catalogue_target();

CREATE TRIGGER catalogue_target_reset BEFORE TRUNCATE ON semantic.catalogue_target
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER confirm_initial_holder AFTER INSERT ON semantic.ordinary_link_delivery DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((new.receiver_position IS NULL)) EXECUTE FUNCTION semantic.confirm_initial_holder();

CREATE TRIGGER context_activation_record_purge_gate BEFORE INSERT OR DELETE OR UPDATE ON semantic.context_extension_activation
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_gate();

CREATE CONSTRAINT TRIGGER context_activation_record_purge_writer AFTER INSERT OR UPDATE ON semantic.context_extension_activation DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_resource_writer();

CREATE TRIGGER context_directory_dirty BEFORE INSERT OR UPDATE ON semantic.context
    FOR EACH ROW EXECUTE FUNCTION semantic.context_directory_dirty();

CREATE CONSTRAINT TRIGGER context_directory_entry_erasure AFTER INSERT OR UPDATE ON semantic.context_directory_entry DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_context_directory_entry();

CREATE TRIGGER context_directory_source_record BEFORE INSERT ON semantic.erasure_source_record
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_context_directory_source_record();

CREATE CONSTRAINT TRIGGER context_erasure_capture AFTER INSERT OR UPDATE ON semantic.context DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_context_erasure();

CREATE CONSTRAINT TRIGGER context_extension_activation_erasure_capture AFTER INSERT OR UPDATE ON semantic.context_extension_activation DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_context_extension_activation_erasure();

CREATE CONSTRAINT TRIGGER context_extension_erasure_capture AFTER INSERT OR UPDATE ON semantic.context_extension DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_context_extension_erasure();

CREATE TRIGGER context_extension_record_purge_gate BEFORE INSERT OR DELETE OR UPDATE ON semantic.context_extension
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_gate();

CREATE CONSTRAINT TRIGGER context_extension_record_purge_writer AFTER INSERT OR UPDATE ON semantic.context_extension DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_resource_writer();

CREATE CONSTRAINT TRIGGER context_record_purge_commit AFTER UPDATE ON semantic.context DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.resource_record_purge_commit();

CREATE TRIGGER context_record_purge_gate BEFORE DELETE OR UPDATE ON semantic.context
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_gate();

CREATE TRIGGER context_record_purge_generation BEFORE UPDATE ON semantic.context
    FOR EACH ROW EXECUTE FUNCTION semantic.resource_record_purge_generation();

CREATE CONSTRAINT TRIGGER context_record_purge_writer AFTER INSERT OR UPDATE ON semantic.context DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_resource_writer();

CREATE CONSTRAINT TRIGGER context_role_enrollment_native_commit AFTER INSERT ON semantic.context_role_enrollment DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_context_role_enrollment();

CREATE TRIGGER contribution_record_purge_gate BEFORE DELETE OR UPDATE ON semantic.record_lifecycle
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_gate();

CREATE CONSTRAINT TRIGGER definition_activation_erasure_capture AFTER INSERT OR UPDATE ON semantic.definition_activation DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_definition_activation_erasure();

CREATE CONSTRAINT TRIGGER definition_release_erasure_capture AFTER INSERT OR UPDATE ON semantic.definition_release DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_definition_release_erasure();

CREATE TRIGGER discovery_book_tag_delete AFTER DELETE ON semantic.subject FOR EACH ROW WHEN (((old.type = 'skos:Concept'::text) AND (old.visibility = 'visible'::text))) EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

ALTER TABLE semantic.subject ENABLE ALWAYS TRIGGER discovery_book_tag_delete;

CREATE TRIGGER discovery_book_tag_insert AFTER INSERT ON semantic.subject FOR EACH ROW WHEN (((new.type = 'skos:Concept'::text) AND (new.visibility = 'visible'::text))) EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

ALTER TABLE semantic.subject ENABLE ALWAYS TRIGGER discovery_book_tag_insert;

CREATE TRIGGER discovery_book_tag_redirect AFTER INSERT OR DELETE OR UPDATE OF route, subject_id, sequence, target ON semantic.redirect
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

ALTER TABLE semantic.redirect ENABLE ALWAYS TRIGGER discovery_book_tag_redirect;

CREATE TRIGGER discovery_book_tag_redirect_truncate AFTER TRUNCATE ON semantic.redirect
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

ALTER TABLE semantic.redirect ENABLE ALWAYS TRIGGER discovery_book_tag_redirect_truncate;

CREATE TRIGGER discovery_book_tag_truncate AFTER TRUNCATE ON semantic.subject
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

ALTER TABLE semantic.subject ENABLE ALWAYS TRIGGER discovery_book_tag_truncate;

CREATE TRIGGER discovery_book_tag_update AFTER UPDATE OF route,subject_id,type,visibility ON semantic.subject FOR EACH ROW
  WHEN (((OLD.type='skos:Concept' AND OLD.visibility='visible') OR (NEW.type='skos:Concept' AND NEW.visibility='visible'))
    AND (OLD.route,OLD.subject_id,OLD.type,OLD.visibility) IS DISTINCT FROM
      (NEW.route,NEW.subject_id,NEW.type,NEW.visibility))
  EXECUTE FUNCTION semantic.capture_discovery_book_tag_change();

ALTER TABLE semantic.subject ENABLE ALWAYS TRIGGER discovery_book_tag_update;

CREATE CONSTRAINT TRIGGER erasure_delivery_on_original AFTER UPDATE OF sealed ON semantic.record_source_set DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((new.sealed AND (NOT old.sealed))) EXECUTE FUNCTION semantic.try_original_delivery();

CREATE TRIGGER erasure_delivery_original_immutable BEFORE UPDATE ON semantic.erasure_delivery FOR EACH ROW WHEN (((old.original_transaction_id IS NOT NULL) OR (new.original_transaction_id IS NOT NULL))) EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER erasure_delivery_original_permanent BEFORE DELETE ON semantic.erasure_delivery FOR EACH ROW WHEN ((old.original_transaction_id IS NOT NULL)) EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER erasure_delivery_original_proof BEFORE INSERT ON semantic.erasure_delivery FOR EACH ROW WHEN ((new.original_transaction_id IS NOT NULL)) EXECUTE FUNCTION semantic.enroll_original_delivery();

CREATE TRIGGER erasure_locator_original_closed AFTER INSERT OR UPDATE OF source_transaction_id, source_position, delivery_position ON semantic.erasure_locator
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_original_delivery();

CREATE TRIGGER erasure_original_expanded BEFORE DELETE ON semantic.erasure_original
    FOR EACH ROW EXECUTE FUNCTION semantic.require_expanded_original();

CREATE TRIGGER erasure_original_immutable BEFORE UPDATE ON semantic.erasure_original
    FOR EACH ROW EXECUTE FUNCTION semantic.require_expanded_original();

CREATE TRIGGER erasure_seal_requires_expansion BEFORE INSERT ON semantic.erasure_source_seal
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_pending_originals();

CREATE CONSTRAINT TRIGGER erasure_source_native_commit AFTER INSERT ON semantic.erasure_source_commit DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_erasure_source_commit();

CREATE TRIGGER erasure_source_native_commit_immutable BEFORE DELETE OR UPDATE ON semantic.erasure_source_commit
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER erasure_source_record_capture AFTER INSERT OR UPDATE OF source_transaction_id, source_position, delivery_position ON semantic.erasure_locator
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_record();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.acceptance DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.acceptance_current DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.account_agent_moved_link DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.account_agent_subject DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.adoption DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.candidate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.context DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.context_directory_entry DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.context_extension DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.context_extension_activation DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.definition_activation DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.definition_release DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.external_claim DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.fact DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal('fact');

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.hidden_candidate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_ack DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_admission_attempt DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_admission_plan DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_admission_receipt DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_admission_source DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_change DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_effect_receipt DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_home_gate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_input DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_job DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_mapping DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_prearm_bridge DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_prearm_claim DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_prearm_custody DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_prearm_decision DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_prearm_directory DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_prearm_disposition DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_prearm_inverse DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_prearm_page DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_receiving_custody DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_receiving_effect DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_receiving_plan DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_receiving_record DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.identity_epoch_step DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.inbound_link DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.moderation DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.outbound_link DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.provider_review_queue_entry DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.provider_review_queue_key DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.redirect DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.release_composite DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.retraction DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.revision DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.source_candidate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.statement_disclosure DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER erasure_source_removed AFTER DELETE ON semantic.subject DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erasure_source_removal();

CREATE CONSTRAINT TRIGGER external_claim_erasure_capture AFTER INSERT OR UPDATE ON semantic.external_claim DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_external_claim_erasure();

CREATE TRIGGER external_claim_immutable BEFORE DELETE OR UPDATE ON semantic.external_claim
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER external_claim_immutable_truncate BEFORE TRUNCATE ON semantic.external_claim
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER fact_canonical_name_delete AFTER DELETE ON semantic.fact REFERENCING OLD TABLE AS changed_labels
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.capture_canonical_label_batch();

CREATE TRIGGER fact_canonical_name_update AFTER UPDATE ON semantic.fact REFERENCING NEW TABLE AS changed_labels
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.capture_canonical_label_batch();

CREATE CONSTRAINT TRIGGER fact_erasure_capture AFTER INSERT OR UPDATE ON semantic.fact DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_fact_erasure();

CREATE TRIGGER fact_immutable BEFORE DELETE OR UPDATE ON semantic.fact
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_fact_mutation();

CREATE TRIGGER fact_immutable_truncate BEFORE TRUNCATE ON semantic.fact
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER fact_term_head AFTER INSERT ON semantic.fact REFERENCING NEW TABLE AS inserted_facts
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.capture_term_head();

CREATE TRIGGER first_book_listing BEFORE INSERT OR UPDATE OF first_book_listing_transaction_id ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.record_first_book_listing();

CREATE CONSTRAINT TRIGGER hidden_candidate_erasure_capture AFTER INSERT OR UPDATE ON semantic.hidden_candidate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_hidden_candidate_erasure();

CREATE TRIGGER hidden_record_purge_gate BEFORE INSERT OR DELETE OR UPDATE ON semantic.hidden_candidate
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_gate();

CREATE TRIGGER identity_basis_control AFTER INSERT OR DELETE OR UPDATE OF partition_no, published_epoch, pending_job ON semantic.identity_epoch_control
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_basis_effect();

ALTER TABLE semantic.identity_epoch_control ENABLE ALWAYS TRIGGER identity_basis_control;

CREATE TRIGGER identity_basis_group AFTER DELETE OR UPDATE ON semantic.identity_epoch_group
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_basis_effect();

ALTER TABLE semantic.identity_epoch_group ENABLE ALWAYS TRIGGER identity_basis_group;

CREATE TRIGGER identity_basis_group_insert AFTER INSERT ON semantic.identity_epoch_group
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_basis_effect();

ALTER TABLE semantic.identity_epoch_group ENABLE ALWAYS TRIGGER identity_basis_group_insert;

CREATE TRIGGER identity_basis_redirect AFTER INSERT OR DELETE OR UPDATE ON semantic.redirect
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_basis_effect();

ALTER TABLE semantic.redirect ENABLE ALWAYS TRIGGER identity_basis_redirect;

CREATE TRIGGER identity_basis_structural_revision BEFORE UPDATE OF basis,active_homes,pending
  ON semantic.identity_basis_shard FOR EACH ROW
  WHEN ((OLD.basis,OLD.active_homes,OLD.pending) IS DISTINCT FROM (NEW.basis,NEW.active_homes,NEW.pending))
  EXECUTE FUNCTION semantic.advance_identity_structural_revision();

ALTER TABLE semantic.identity_basis_shard ENABLE ALWAYS TRIGGER identity_basis_structural_revision;

CREATE TRIGGER identity_basis_truncate BEFORE TRUNCATE ON semantic.identity_epoch_control
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.truncate_identity_basis_source();

ALTER TABLE semantic.identity_epoch_control ENABLE ALWAYS TRIGGER identity_basis_truncate;

CREATE TRIGGER identity_basis_truncate BEFORE TRUNCATE ON semantic.identity_epoch_group
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.truncate_identity_basis_source();

ALTER TABLE semantic.identity_epoch_group ENABLE ALWAYS TRIGGER identity_basis_truncate;

CREATE TRIGGER identity_basis_truncate BEFORE TRUNCATE ON semantic.redirect
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.truncate_identity_basis_source();

ALTER TABLE semantic.redirect ENABLE ALWAYS TRIGGER identity_basis_truncate;

CREATE CONSTRAINT TRIGGER identity_binding_consumer_birth AFTER INSERT OR UPDATE ON semantic.identity_epoch_receipt_binding DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_identity_binding_consumer_birth();

CREATE CONSTRAINT TRIGGER identity_epoch_ack_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_ack DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_ack_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_admission_attempt_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_admission_attempt DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_admission_attempt_erasure();

CREATE TRIGGER identity_epoch_admission_handoff_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_admission_handoff
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_admission_plan_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_admission_plan DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_admission_plan_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_admission_receipt_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_admission_receipt DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_admission_receipt_erasure();

CREATE TRIGGER identity_epoch_admission_receipt_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_admission_receipt
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_admission_source_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_admission_source DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_admission_source_erasure();

CREATE TRIGGER identity_epoch_admission_validation_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_admission_validation
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_birth_custody AFTER INSERT ON semantic.subject DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_epoch_birth();

ALTER TABLE semantic.subject DISABLE TRIGGER identity_epoch_birth_custody;

CREATE TRIGGER identity_epoch_bootstrap_basis_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_bootstrap_basis
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_bootstrap_custody_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_bootstrap_custody
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_capture_backlink AFTER DELETE OR UPDATE ON semantic.account_agent_subject
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_source();

CREATE TRIGGER identity_epoch_capture_member AFTER INSERT OR DELETE OR UPDATE ON semantic.merge_member
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_source();

CREATE TRIGGER identity_epoch_capture_redirect AFTER INSERT OR DELETE OR UPDATE ON semantic.redirect
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_source();

CREATE TRIGGER identity_epoch_capture_subject AFTER INSERT OR DELETE ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_source();

CREATE CONSTRAINT TRIGGER identity_epoch_change_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_change DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_change_erasure();

CREATE TRIGGER identity_epoch_change_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_change
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_change_immutable_truncate BEFORE TRUNCATE ON semantic.identity_epoch_change
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_effect_receipt_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_effect_receipt DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_effect_receipt_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_home_gate_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_home_gate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_home_gate_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_input_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_input DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_input_erasure();

CREATE TRIGGER identity_epoch_installation_cut_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_installation_cut
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_installation_cut_immutable_truncate BEFORE TRUNCATE ON semantic.identity_epoch_installation_cut
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_installation_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_installation
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_installation_immutable_truncate BEFORE TRUNCATE ON semantic.identity_epoch_installation
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_job_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_job DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_job_erasure();

CREATE TRIGGER identity_epoch_job_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_job
    FOR EACH ROW EXECUTE FUNCTION semantic.protect_identity_epoch_job();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_effect_erasure AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping_effect DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure();

CREATE TRIGGER identity_epoch_mapping_effect_immutable BEFORE INSERT OR DELETE OR UPDATE ON semantic.identity_epoch_mapping_effect
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_epoch_mapping_source_image();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_fence_erasure AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping_fence DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_generation_erasure AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping_generation DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_head_erasure AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping_head DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure();

CREATE TRIGGER identity_epoch_mapping_inbound_guard BEFORE INSERT OR DELETE OR UPDATE ON semantic.inbound_link
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_epoch_mapping_links();

CREATE TRIGGER identity_epoch_mapping_outbound_guard BEFORE INSERT OR DELETE OR UPDATE ON semantic.outbound_link
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_epoch_mapping_links();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_payload_erasure AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping_payload DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_plan_erasure AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping_plan DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure();

CREATE TRIGGER identity_epoch_mapping_plan_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_mapping_plan
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_point_custody_erasure AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping_point_custody DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure();

CREATE TRIGGER identity_epoch_mapping_point_custody_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_mapping_point_custody
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_undo_erasure AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping_undo DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure();

CREATE TRIGGER identity_epoch_mapping_undo_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_mapping_undo
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_mapping_withdrawal_erasure AFTER INSERT OR UPDATE ON semantic.identity_epoch_mapping_withdrawal DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_mapping_state_erasure();

CREATE TRIGGER identity_epoch_mapping_withdrawal_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_mapping_withdrawal
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_native_commit_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_native_commit
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_prearm_bridge_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_prearm_bridge DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_prearm_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_prearm_claim_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_prearm_claim DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_prearm_erasure();

CREATE TRIGGER identity_epoch_prearm_claim_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_prearm_claim
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_prearm_custody_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_prearm_custody DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_prearm_erasure();

CREATE TRIGGER identity_epoch_prearm_custody_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_prearm_custody
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_prearm_decision_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_prearm_decision DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_prearm_erasure();

CREATE TRIGGER identity_epoch_prearm_decision_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_prearm_decision
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_prearm_directory_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_prearm_directory DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_prearm_erasure();

CREATE CONSTRAINT TRIGGER identity_epoch_prearm_disposition_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_prearm_disposition DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_prearm_erasure();

CREATE TRIGGER identity_epoch_prearm_disposition_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_prearm_disposition
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_prearm_group_gate BEFORE DELETE OR UPDATE ON semantic.identity_epoch_group
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_prearm_group();

CREATE CONSTRAINT TRIGGER identity_epoch_prearm_inverse_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_prearm_inverse DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_prearm_erasure();

CREATE TRIGGER identity_epoch_prearm_inverse_gate BEFORE INSERT OR DELETE OR UPDATE ON semantic.identity_epoch_prearm_inverse
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_prearm_inverse();

CREATE TRIGGER identity_epoch_prearm_membership_gate BEFORE INSERT OR DELETE OR UPDATE ON semantic.identity_epoch_original
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_prearm_membership();

CREATE CONSTRAINT TRIGGER identity_epoch_prearm_page_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_prearm_page DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_prearm_erasure();

CREATE TRIGGER identity_epoch_prearm_page_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_prearm_page
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_prearm_page();

CREATE TRIGGER identity_epoch_receipt_binding_stable BEFORE UPDATE ON semantic.identity_epoch_receipt_binding
    FOR EACH ROW EXECUTE FUNCTION semantic.keep_identity_epoch_accepted_binding();

CREATE TRIGGER identity_epoch_receipt_claim_commit_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_receipt_claim_commit
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_receipt_claim_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_receipt_claim
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_receipt_closure_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_receipt_closure
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_receiving_custody_erasure_capture AFTER INSERT ON semantic.identity_epoch_receiving_custody DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_receiving_erasure();

CREATE TRIGGER identity_epoch_receiving_custody_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_receiving_custody
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_receiving_effect_erasure_capture AFTER INSERT ON semantic.identity_epoch_receiving_effect DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_receiving_erasure();

CREATE TRIGGER identity_epoch_receiving_effect_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_receiving_effect
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_receiving_plan_erasure_capture AFTER INSERT ON semantic.identity_epoch_receiving_plan DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_receiving_erasure();

CREATE TRIGGER identity_epoch_receiving_plan_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_receiving_plan
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_receiving_record_erasure_capture AFTER INSERT ON semantic.identity_epoch_receiving_record DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_receiving_erasure();

CREATE TRIGGER identity_epoch_receiving_record_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_receiving_record
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_source_consumer_custody_erasure_capture AFTER INSERT ON semantic.identity_epoch_source_consumer_custody DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_source_consumer_custody_erasure();

CREATE TRIGGER identity_epoch_source_consumer_custody_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_source_consumer_custody
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_source_consumer_custody_no_truncate BEFORE TRUNCATE ON semantic.identity_epoch_source_consumer_custody
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_source_consumer_terminal_erasure_capture AFTER INSERT ON semantic.identity_epoch_source_consumer_terminal DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_source_consumer_custody_erasure();

CREATE TRIGGER identity_epoch_source_consumer_terminal_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_source_consumer_terminal
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_epoch_source_consumer_terminal_no_truncate BEFORE TRUNCATE ON semantic.identity_epoch_source_consumer_terminal
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_epoch_source_image_commit AFTER UPDATE ON semantic.identity_epoch_mapping_effect DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_identity_epoch_source_image_commit();

CREATE CONSTRAINT TRIGGER identity_epoch_step_erasure_capture AFTER INSERT OR UPDATE ON semantic.identity_epoch_step DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_epoch_step_erasure();

CREATE TRIGGER identity_epoch_step_immutable BEFORE DELETE OR UPDATE ON semantic.identity_epoch_step
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_home_basis AFTER UPDATE ON semantic.identity_home
    FOR EACH ROW EXECUTE FUNCTION semantic.update_identity_basis_shard();

ALTER TABLE semantic.identity_home ENABLE ALWAYS TRIGGER identity_home_basis;

CREATE TRIGGER identity_home_birth_inventory_delete AFTER DELETE ON semantic.identity_home
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_identity_home_birth_inventory();

ALTER TABLE semantic.identity_home ENABLE ALWAYS TRIGGER identity_home_birth_inventory_delete;

CREATE TRIGGER identity_home_birth_inventory_truncate AFTER TRUNCATE ON semantic.identity_home
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_identity_home_birth_inventory();

ALTER TABLE semantic.identity_home ENABLE ALWAYS TRIGGER identity_home_birth_inventory_truncate;

CREATE TRIGGER identity_mapping_canonical_generation AFTER INSERT OR DELETE OR UPDATE ON semantic.identity_epoch_mapping
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_canonical_identity_generation();

CREATE TRIGGER identity_prearm_release_fence AFTER INSERT OR DELETE OR UPDATE ON semantic.identity_epoch_prearm_page
    FOR EACH ROW EXECUTE FUNCTION semantic.invalidate_identity_prearm_release();

CREATE CONSTRAINT TRIGGER identity_public_output_accepted_binding AFTER INSERT ON semantic.identity_public_output_accepted DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_accepted_binding();

CREATE TRIGGER identity_public_output_accepted_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_accepted
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_accepted_native AFTER INSERT ON semantic.identity_public_output_accepted DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_accepted_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_accepted
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_consumer_count AFTER INSERT ON semantic.identity_public_output_consumer
    FOR EACH ROW EXECUTE FUNCTION semantic.enroll_public_output_consumer();

CREATE TRIGGER identity_public_output_consumer_fresh BEFORE INSERT ON semantic.identity_public_output_consumer
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_public_output_fresh_write();

CREATE TRIGGER identity_public_output_consumer_gate BEFORE INSERT ON semantic.identity_public_output_consumer
    FOR EACH ROW EXECUTE FUNCTION semantic.enroll_public_output_consumer();

CREATE TRIGGER identity_public_output_consumer_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_consumer
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_consumer_native AFTER INSERT ON semantic.identity_public_output_consumer DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_consumer_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_consumer
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_disposition_atomic AFTER INSERT ON semantic.identity_public_output_disposition DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_transition();

CREATE TRIGGER identity_public_output_disposition_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_disposition
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_disposition_native AFTER INSERT ON semantic.identity_public_output_disposition DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_disposition_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_disposition
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_fence_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_fence
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_fence_native AFTER INSERT ON semantic.identity_public_output_fence DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_fence_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_fence
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_gate_closed AFTER UPDATE ON semantic.identity_public_output_gate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_gate_close();

CREATE TRIGGER identity_public_output_gate_monotone BEFORE DELETE OR UPDATE ON semantic.identity_public_output_gate
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_public_output_gate();

CREATE TRIGGER identity_public_output_gate_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_gate
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_gate_origin AFTER INSERT ON semantic.identity_public_output_gate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_gate_origin();

CREATE TRIGGER identity_public_output_member_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_member
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_member_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_member
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_original_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_original
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_original_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_original
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_page_fresh BEFORE INSERT ON semantic.identity_public_output_page
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_public_output_fresh_write();

CREATE TRIGGER identity_public_output_page_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_page
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_page_native AFTER INSERT ON semantic.identity_public_output_page DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_page_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_page
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_progress_monotone BEFORE DELETE OR UPDATE ON semantic.identity_public_output_progress
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_public_output_progress();

CREATE TRIGGER identity_public_output_progress_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_progress
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_seal_fresh BEFORE INSERT ON semantic.identity_public_output_seal
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_public_output_fresh_write();

CREATE TRIGGER identity_public_output_seal_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_seal
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_seal_native AFTER INSERT ON semantic.identity_public_output_seal DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_seal_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_seal
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_stage_atomic AFTER INSERT ON semantic.identity_public_output_stage DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_transition();

CREATE TRIGGER identity_public_output_stage_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_stage
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_stage_native AFTER INSERT ON semantic.identity_public_output_stage DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_stage_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_stage
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_subject_cut_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_subject_cut
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_subject_cut_native AFTER INSERT ON semantic.identity_public_output_subject_cut DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_subject_cut_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_subject_cut
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_subject_release_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_subject_release
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_subject_release_native AFTER INSERT ON semantic.identity_public_output_subject_release DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_subject_release_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_subject_release
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_output_subject_slot_monotone BEFORE DELETE OR UPDATE ON semantic.identity_public_output_subject_slot
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_public_output_slot();

CREATE TRIGGER identity_public_output_subject_slot_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_subject_slot
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_transition_atomic AFTER INSERT ON semantic.identity_public_output_transition DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_transition();

CREATE TRIGGER identity_public_output_transition_immutable BEFORE DELETE OR UPDATE ON semantic.identity_public_output_transition
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_public_output_transition_native AFTER INSERT ON semantic.identity_public_output_transition DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_output_native();

CREATE TRIGGER identity_public_output_transition_no_truncate BEFORE TRUNCATE ON semantic.identity_public_output_transition
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_public_writer AFTER INSERT OR DELETE OR UPDATE ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_public_writer();

CREATE TRIGGER identity_rating_repair_mapping_later_change AFTER INSERT OR UPDATE OF terminal, epoch, control_partition, control_group ON semantic.identity_epoch_mapping
    FOR EACH ROW EXECUTE FUNCTION semantic.touch_identity_rating_repair_obligation();

CREATE TRIGGER identity_receiving_capture_budget AFTER INSERT OR UPDATE ON semantic.identity_epoch_effect_receipt
    FOR EACH ROW EXECUTE FUNCTION semantic.enqueue_identity_receiving_capture();

CREATE TRIGGER identity_receiving_capture_budget AFTER INSERT ON semantic.identity_epoch_receiving_custody
    FOR EACH ROW EXECUTE FUNCTION semantic.enqueue_identity_receiving_capture();

CREATE TRIGGER identity_receiving_capture_budget AFTER INSERT ON semantic.identity_epoch_receiving_effect
    FOR EACH ROW EXECUTE FUNCTION semantic.enqueue_identity_receiving_capture();

CREATE TRIGGER identity_receiving_capture_budget AFTER INSERT ON semantic.identity_epoch_receiving_plan
    FOR EACH ROW EXECUTE FUNCTION semantic.enqueue_identity_receiving_capture();

CREATE TRIGGER identity_receiving_capture_budget AFTER INSERT ON semantic.identity_epoch_receiving_record
    FOR EACH ROW EXECUTE FUNCTION semantic.enqueue_identity_receiving_capture();

CREATE TRIGGER identity_receiving_capture_budget AFTER INSERT OR UPDATE ON semantic.identity_epoch_step
    FOR EACH ROW EXECUTE FUNCTION semantic.enqueue_identity_receiving_capture();

CREATE TRIGGER identity_scope_claim BEFORE UPDATE OF pending_job, pending_epoch ON semantic.identity_epoch_group
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_scope_claim();

CREATE TRIGGER identity_scope_consumer_attempt_guard BEFORE INSERT OR DELETE OR UPDATE ON semantic.identity_scope_attempt
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_scope_consumer_writer();

CREATE TRIGGER identity_scope_consumer_completion_guard BEFORE INSERT OR DELETE OR UPDATE ON semantic.identity_scope_completion
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_scope_consumer_writer();

CREATE TRIGGER identity_scope_consumer_fence_immutable BEFORE DELETE OR UPDATE ON semantic.identity_scope_consumer_fence
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER identity_scope_consumer_fence_native AFTER INSERT ON semantic.identity_scope_consumer_fence DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_identity_scope_consumer_fence();

CREATE TRIGGER identity_scope_consumer_fence_no_truncate BEFORE TRUNCATE ON semantic.identity_scope_consumer_fence
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER identity_scope_consumer_forward_guard BEFORE INSERT OR DELETE OR UPDATE ON semantic.identity_scope_forward
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_scope_consumer_writer();

CREATE TRIGGER identity_scope_consumer_prearm_guard BEFORE INSERT OR DELETE OR UPDATE ON semantic.identity_scope_prearm_receipt
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_scope_consumer_writer();

CREATE TRIGGER identity_scope_consumer_summary_guard BEFORE INSERT OR DELETE OR UPDATE ON semantic.identity_scope_summary
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_identity_scope_consumer_writer();

CREATE TRIGGER identity_scope_pending_claim_provenance BEFORE INSERT OR UPDATE ON semantic.identity_scope_completion
    FOR EACH ROW EXECUTE FUNCTION semantic.preserve_library_pending_scope_claim();

CREATE TRIGGER identity_source_consumer_binding_fence AFTER INSERT ON semantic.identity_epoch_source_consumer_terminal
    FOR EACH ROW EXECUTE FUNCTION semantic.bind_identity_source_consumer_terminal();

CREATE TRIGGER immutable_kind_type_evidence_body BEFORE UPDATE ON semantic.kind_type_evidence_body
    FOR EACH ROW EXECUTE FUNCTION semantic.immutable_kind_type_evidence_body();

CREATE TRIGGER inbound_copy_erasure BEFORE INSERT OR UPDATE ON semantic.inbound_link
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_copy_erasure();

CREATE CONSTRAINT TRIGGER inbound_link_erasure_capture AFTER INSERT OR UPDATE ON semantic.inbound_link DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_inbound_link_erasure();

CREATE TRIGGER kind_type_agent_link_fence BEFORE INSERT OR DELETE OR UPDATE ON semantic.account_agent_subject
    FOR EACH ROW EXECUTE FUNCTION semantic.fence_kind_type_anchor();

CREATE TRIGGER kind_type_redirect_fence BEFORE INSERT OR DELETE OR UPDATE ON semantic.redirect
    FOR EACH ROW EXECUTE FUNCTION semantic.fence_kind_type_anchor();

CREATE TRIGGER kind_type_revision_fence BEFORE INSERT OR DELETE OR UPDATE ON semantic.revision
    FOR EACH ROW EXECUTE FUNCTION semantic.fence_kind_type_anchor();

CREATE TRIGGER kind_type_subject_fence BEFORE INSERT OR DELETE OR UPDATE ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.fence_kind_type_anchor();

CREATE CONSTRAINT TRIGGER moderation_erasure_capture AFTER INSERT OR UPDATE ON semantic.moderation DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_moderation_erasure();

CREATE TRIGGER moderation_immutable BEFORE DELETE OR UPDATE ON semantic.moderation
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_moderation_mutation();

CREATE TRIGGER moderation_immutable_truncate BEFORE TRUNCATE ON semantic.moderation
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_moderation_mutation();

CREATE TRIGGER ordinary_link_delivery_private_immutable BEFORE UPDATE ON semantic.ordinary_link_delivery FOR EACH ROW WHEN (((old.receiver_position IS NULL) OR (new.receiver_position IS NULL))) EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER outbound_copy_erasure BEFORE INSERT OR UPDATE ON semantic.outbound_link
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_copy_erasure();

CREATE CONSTRAINT TRIGGER outbound_link_erasure_capture AFTER INSERT OR UPDATE ON semantic.outbound_link DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_outbound_link_erasure();

CREATE TRIGGER page_publication_search_canonical_generation AFTER INSERT OR DELETE OR UPDATE ON semantic.subject_page_publication
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_search_canonical_generation();

CREATE CONSTRAINT TRIGGER provider_review_queue_capture AFTER INSERT OR UPDATE ON semantic.source_candidate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_provider_review_queue_key();

CREATE TRIGGER public_filter_append_individual_key INSTEAD OF INSERT ON semantic.public_filter_key_enrollment
    FOR EACH ROW EXECUTE FUNCTION semantic.append_individual_enrollment_key();

CREATE TRIGGER public_filter_bootstrap_baseline_seal BEFORE UPDATE ON semantic.public_filter_bootstrap FOR EACH ROW WHEN ((old.subscription_protocol = 0)) EXECUTE FUNCTION semantic.retain_public_filter_baseline_seal();

CREATE TRIGGER public_filter_bootstrap_publication_coverage_immutable BEFORE INSERT OR UPDATE ON semantic.public_filter_bootstrap
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_publication_coverage();

CREATE TRIGGER public_filter_bootstrap_publication_immutable BEFORE DELETE OR UPDATE ON semantic.public_filter_bootstrap
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_publication();

CREATE TRIGGER public_filter_definition_immutable BEFORE UPDATE ON semantic.public_filter_read_definition
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_definition();

CREATE TRIGGER public_filter_catalogue_gap_history BEFORE DELETE OR UPDATE ON semantic.public_filter_catalogue_gap
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_catalogue_gap();

CREATE TRIGGER public_filter_catalogue_gap_reset BEFORE TRUNCATE ON semantic.public_filter_catalogue_gap
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER public_filter_privacy_pending_reset BEFORE TRUNCATE ON semantic.public_filter_privacy_pending
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER public_filter_enrollment_window_immutable BEFORE INSERT OR DELETE OR UPDATE ON semantic.public_filter_privacy_pending
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_enrollment_window();

CREATE TRIGGER public_filter_home_creation_pin BEFORE INSERT OR UPDATE ON semantic.public_filter_home_enrollment
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_filter_creation_pin();

CREATE TRIGGER public_filter_home_receipt_immutable BEFORE UPDATE ON semantic.public_filter_home_enrollment
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_home_receipt();

CREATE TRIGGER public_filter_keep_complete_enrollment_keys BEFORE DELETE OR UPDATE OF partition_no, key_generation, bootstrap, registration_partition, registration ON semantic.public_filter_home_enrollment FOR EACH ROW WHEN ((old.key_generation IS NOT NULL)) EXECUTE FUNCTION semantic.retain_complete_enrollment_keys();

CREATE TRIGGER public_filter_key_generation_immutable BEFORE UPDATE ON semantic.public_filter_individual_key_enrollment
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_key_generation();

CREATE TRIGGER public_filter_population_start_immutable BEFORE DELETE OR UPDATE ON semantic.public_filter_population_start
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_population_start();

CREATE TRIGGER public_filter_repair_ack_immutable BEFORE UPDATE ON semantic.public_filter_repair_step
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_repair_ack();

CREATE CONSTRAINT TRIGGER public_filter_repair_advance_commit AFTER INSERT ON semantic.public_filter_repair_advance DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_public_filter_repair_advance();

CREATE TRIGGER public_filter_repair_advance_immutable BEFORE DELETE OR UPDATE ON semantic.public_filter_repair_advance
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER public_filter_repair_step_immutable BEFORE DELETE OR UPDATE ON semantic.public_filter_repair_step
    FOR EACH ROW EXECUTE FUNCTION semantic.retain_public_filter_repair_verification();

CREATE CONSTRAINT TRIGGER record_lifecycle_native_commit AFTER INSERT OR UPDATE ON semantic.record_lifecycle DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.validate_record_deletion_commit();

CREATE CONSTRAINT TRIGGER record_purge_command_commit AFTER INSERT ON semantic.record_purge_command DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_command_commit();

CREATE TRIGGER record_purge_hold_immutable BEFORE DELETE OR UPDATE ON semantic.record_purge_hold
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_hold_immutable();

CREATE CONSTRAINT TRIGGER record_purge_receiving_completion AFTER UPDATE ON semantic.record_purge_receiving DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_receiving_completion();

CREATE TRIGGER record_purge_receiving_immutable BEFORE DELETE OR UPDATE ON semantic.record_purge_receiving
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_receiving_immutable();

CREATE TRIGGER record_retention_commit_immutable BEFORE DELETE OR UPDATE ON semantic.record_retention_commit
    FOR EACH ROW EXECUTE FUNCTION semantic.protect_record_retention_commit();

CREATE CONSTRAINT TRIGGER record_source_candidate_member AFTER INSERT ON semantic.candidate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.require_record_source_member();

CREATE CONSTRAINT TRIGGER record_source_fact_member AFTER INSERT ON semantic.fact DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.require_record_source_member();

CREATE CONSTRAINT TRIGGER record_source_set_commit AFTER INSERT ON semantic.record_source_set DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.commit_record_source_set();

CREATE CONSTRAINT TRIGGER record_source_set_erasure AFTER INSERT ON semantic.record_source_set DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_record_source_set_erasure();

CREATE TRIGGER record_source_set_immutable BEFORE INSERT OR DELETE OR UPDATE ON semantic.record_source_set
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_record_source_set();

CREATE CONSTRAINT TRIGGER record_source_set_initial_erasure AFTER UPDATE OF initial_sources ON semantic.record_source_set DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (((old.initial_sources IS NULL) AND (new.initial_sources IS NOT NULL))) EXECUTE FUNCTION semantic.capture_record_source_set_erasure();

CREATE CONSTRAINT TRIGGER record_source_set_member_erasure AFTER INSERT ON semantic.record_source_set_member DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_record_source_set_erasure();

CREATE TRIGGER record_source_set_member_immutable BEFORE INSERT OR DELETE OR UPDATE ON semantic.record_source_set_member
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_record_source_set();

CREATE TRIGGER redirect_canonical_generation AFTER INSERT OR DELETE OR UPDATE ON semantic.redirect
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_canonical_identity_generation();

CREATE TRIGGER redirect_erased_search_count AFTER INSERT OR DELETE OR UPDATE ON semantic.redirect
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erased_search_count();

CREATE CONSTRAINT TRIGGER redirect_erasure_capture AFTER INSERT OR UPDATE ON semantic.redirect DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_redirect_erasure();

CREATE TRIGGER redirect_immutable BEFORE INSERT OR DELETE OR UPDATE ON semantic.redirect
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_redirect_mutation();

CREATE TRIGGER redirect_search_canonical_generation AFTER INSERT OR DELETE OR UPDATE ON semantic.redirect
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_search_canonical_generation();

CREATE TRIGGER relation_source_erasure_home AFTER UPDATE OF erasure_private ON semantic.candidate FOR EACH ROW WHEN ((new.relation AND new.erasure_private AND (NOT old.erasure_private))) EXECUTE FUNCTION semantic.advance_relation_source_erasure_home();

CREATE CONSTRAINT TRIGGER release_composite_erasure_capture AFTER INSERT OR UPDATE ON semantic.release_composite DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_release_composite_erasure();

CREATE TRIGGER resource_record_purge_commit_immutable BEFORE DELETE OR UPDATE ON semantic.resource_record_purge_commit
    FOR EACH ROW EXECUTE FUNCTION semantic.protect_record_retention_commit();

CREATE CONSTRAINT TRIGGER retraction_erasure_capture AFTER INSERT OR UPDATE ON semantic.retraction DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_retraction_erasure();

CREATE TRIGGER retraction_immutable BEFORE DELETE OR UPDATE ON semantic.retraction
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER retraction_immutable_truncate BEFORE TRUNCATE ON semantic.retraction
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE CONSTRAINT TRIGGER revision_erasure_capture AFTER INSERT OR UPDATE ON semantic.revision DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_revision_erasure();

CREATE CONSTRAINT TRIGGER revision_head AFTER INSERT ON semantic.revision DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((new.revision > 1)) EXECUTE FUNCTION semantic.guard_subject_revision();

CREATE TRIGGER revision_immutable BEFORE DELETE OR UPDATE ON semantic.revision
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER revision_immutable_truncate BEFORE TRUNCATE ON semantic.revision
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER revision_source_insert BEFORE INSERT ON semantic.revision FOR EACH ROW WHEN (new.source_unavailable) EXECUTE FUNCTION semantic.retain_revision_source_loss();

CREATE TRIGGER revision_source_loss BEFORE UPDATE OF source ON semantic.revision FOR EACH ROW WHEN (((NULLIF(old.source, 'null'::jsonb) IS NOT NULL) AND (NULLIF(new.source, 'null'::jsonb) IS NULL))) EXECUTE FUNCTION semantic.retain_revision_source_loss();

CREATE TRIGGER search_project_adoption AFTER INSERT ON semantic.adoption FOR EACH ROW WHEN ((new.context_id = '00000000-0000-8000-8000-000000000000'::uuid)) EXECUTE FUNCTION semantic.search_project_insert('adoption');

CREATE TRIGGER search_project_fact AFTER INSERT ON semantic.fact FOR EACH ROW WHEN ((new.kind = 'statement'::text)) EXECUTE FUNCTION semantic.search_project_insert('fact');

CREATE TRIGGER search_project_subject AFTER INSERT ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.search_project_subject();

CREATE TRIGGER selected_fact_search_canonical_generation AFTER INSERT OR DELETE OR UPDATE ON semantic.search_selected
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_search_canonical_generation();

CREATE TRIGGER selection_state_search_canonical_generation AFTER INSERT OR DELETE OR UPDATE ON semantic.search_selection_state
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_search_canonical_generation();

CREATE CONSTRAINT TRIGGER source_candidate_erasure_capture AFTER INSERT OR UPDATE ON semantic.source_candidate DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_source_candidate_erasure();

CREATE CONSTRAINT TRIGGER source_update_report_basis_capture AFTER INSERT ON semantic.source_update_report DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_source_update_report_basis();

CREATE CONSTRAINT TRIGGER statement_disclosure_erasure_capture AFTER INSERT OR UPDATE ON semantic.statement_disclosure DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_statement_disclosure_erasure();

CREATE TRIGGER statement_disclosure_search_canonical_generation AFTER INSERT OR DELETE OR UPDATE ON semantic.statement_disclosure
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_search_canonical_generation();

CREATE TRIGGER subject_access_before_bind BEFORE INSERT ON semantic.subject_access_page_v1
    FOR EACH ROW EXECUTE FUNCTION semantic.stamp_subject_access_range_v1();

ALTER TABLE semantic.subject_access_page_v1 ENABLE ALWAYS TRIGGER subject_access_before_bind;

CREATE TRIGGER subject_access_bind BEFORE INSERT ON semantic.subject_access_page_v1
    FOR EACH ROW EXECUTE FUNCTION semantic.bind_subject_access_page_v1();

ALTER TABLE semantic.subject_access_page_v1 ENABLE ALWAYS TRIGGER subject_access_bind;

CREATE TRIGGER subject_access_immutable BEFORE DELETE OR UPDATE ON semantic.subject_access_page_v1
    FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();

ALTER TABLE semantic.subject_access_page_v1 ENABLE ALWAYS TRIGGER subject_access_immutable;

CREATE TRIGGER subject_access_range_change AFTER UPDATE ON semantic.public_filter_privacy_pending
  FOR EACH ROW WHEN ((OLD.input_key='["domain","accounts"]' OR NEW.input_key='["domain","accounts"]') AND
    (OLD.partition_no,OLD.input_key,OLD.owner_epoch,OLD.native_revision,OLD.native_claim_revision,OLD.enqueue_revision)
    IS DISTINCT FROM
    (NEW.partition_no,NEW.input_key,NEW.owner_epoch,NEW.native_revision,NEW.native_claim_revision,NEW.enqueue_revision))
  EXECUTE FUNCTION semantic.change_subject_access_range_v1();

ALTER TABLE semantic.public_filter_privacy_pending ENABLE ALWAYS TRIGGER subject_access_range_change;

CREATE TRIGGER subject_access_range_insert AFTER INSERT ON semantic.public_filter_privacy_pending FOR EACH ROW WHEN ((new.input_key = '["domain","accounts"]'::text)) EXECUTE FUNCTION semantic.change_subject_access_range_v1();

ALTER TABLE semantic.public_filter_privacy_pending ENABLE ALWAYS TRIGGER subject_access_range_insert;

CREATE TRIGGER subject_access_range_remove AFTER DELETE ON semantic.public_filter_privacy_pending FOR EACH ROW WHEN ((old.input_key = '["domain","accounts"]'::text)) EXECUTE FUNCTION semantic.change_subject_access_range_v1();

ALTER TABLE semantic.public_filter_privacy_pending ENABLE ALWAYS TRIGGER subject_access_range_remove;

CREATE TRIGGER subject_access_range_truncate AFTER TRUNCATE ON semantic.public_filter_privacy_pending
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.change_subject_access_range_v1();

ALTER TABLE semantic.public_filter_privacy_pending ENABLE ALWAYS TRIGGER subject_access_range_truncate;

CREATE TRIGGER subject_access_truncate BEFORE TRUNCATE ON semantic.subject_access_page_v1
    FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();

ALTER TABLE semantic.subject_access_page_v1 ENABLE ALWAYS TRIGGER subject_access_truncate;

CREATE TRIGGER subject_canonical_population AFTER INSERT OR DELETE OR UPDATE ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_canonical_subject_population();

CREATE TRIGGER subject_cut_changed AFTER UPDATE ON semantic.public_filter_privacy_head
  FOR EACH ROW WHEN ((OLD.partition_no,OLD.owner_epoch,OLD.population_fenced) IS DISTINCT FROM (NEW.partition_no,NEW.owner_epoch,NEW.population_fenced) OR NEW.position<OLD.position) EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('partition_no');

ALTER TABLE semantic.public_filter_privacy_head ENABLE ALWAYS TRIGGER subject_cut_changed;

CREATE TRIGGER subject_cut_rows AFTER INSERT OR DELETE ON semantic.public_filter_privacy_head
    FOR EACH ROW EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('partition_no');

ALTER TABLE semantic.public_filter_privacy_head ENABLE ALWAYS TRIGGER subject_cut_rows;

CREATE TRIGGER subject_cut_truncated AFTER TRUNCATE ON semantic.public_filter_privacy_head
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_subject_cut_range_v1('partition_no');

ALTER TABLE semantic.public_filter_privacy_head ENABLE ALWAYS TRIGGER subject_cut_truncated;

CREATE TRIGGER subject_erased_search_count AFTER INSERT OR DELETE OR UPDATE OF visibility, route, subject_id ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_erased_search_count();

CREATE CONSTRAINT TRIGGER subject_erasure_capture AFTER INSERT OR UPDATE ON semantic.subject DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION semantic.capture_subject_erasure();

CREATE TRIGGER subject_page_bootstrap_population AFTER INSERT ON semantic.partition_subjects FOR EACH ROW WHEN ((new.visible > 0)) EXECUTE FUNCTION semantic.subject_page_bootstrap_population();

CREATE CONSTRAINT TRIGGER subject_page_bootstrap_transition AFTER UPDATE OF visible ON semantic.partition_subjects DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (((old.visible = 0) AND (new.visible > 0))) EXECUTE FUNCTION semantic.subject_page_bootstrap_population();

CREATE TRIGGER subject_page_bootstrap_work_home AFTER INSERT OR UPDATE OF state ON semantic.subject_page_bootstrap
    FOR EACH ROW EXECUTE FUNCTION semantic.subject_page_work_home_changed();

CREATE TRIGGER subject_page_change_guard BEFORE INSERT ON semantic.subject_page_change
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_subject_page_change();

CREATE TRIGGER subject_page_change_immutable BEFORE DELETE OR UPDATE ON semantic.subject_page_change
    FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER subject_page_fanout_work_home AFTER INSERT OR UPDATE OF state ON semantic.subject_page_fanout
    FOR EACH ROW EXECUTE FUNCTION semantic.subject_page_work_home_changed();

CREATE TRIGGER subject_page_initial_guard BEFORE INSERT OR DELETE OR UPDATE OF route, subject_id, initial_changes, initial_effective_at ON semantic.subject_page_publication
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_subject_page_initial();

CREATE TRIGGER subject_page_repair_work_home AFTER INSERT OR UPDATE OF state ON semantic.subject_page_repair
    FOR EACH ROW EXECUTE FUNCTION semantic.subject_page_work_home_changed();

CREATE TRIGGER subject_privacy_pending_v1
  BEFORE UPDATE ON semantic.public_filter_privacy_pending FOR EACH ROW
  WHEN (OLD.input_key<>'["domain","accounts"]' AND (
    (OLD.live AND NOT NEW.live) OR
    (OLD.captured_revision,OLD.captured_through,OLD.captured_epoch,OLD.captured_shared_v1) IS DISTINCT FROM
      (NEW.captured_revision,NEW.captured_through,NEW.captured_epoch,NEW.captured_shared_v1) OR
    (OLD.captured_revision IS NOT NULL AND OLD.first_position IS DISTINCT FROM NEW.first_position)))
  EXECUTE FUNCTION semantic.guard_subject_privacy_pending_v1();

ALTER TABLE semantic.public_filter_privacy_pending ENABLE ALWAYS TRIGGER subject_privacy_pending_v1;

CREATE TRIGGER subject_quiet_range BEFORE INSERT ON semantic.subject_access_page_v1
    FOR EACH ROW EXECUTE FUNCTION semantic.bind_subject_quiet_range_v1();

ALTER TABLE semantic.subject_access_page_v1 ENABLE ALWAYS TRIGGER subject_quiet_range;

CREATE TRIGGER subject_quiet_recheck BEFORE INSERT OR UPDATE ON semantic.subject_quiet_recheck_v1
    FOR EACH ROW EXECUTE FUNCTION semantic.verify_subject_quiet_recheck_v1();

ALTER TABLE semantic.subject_quiet_recheck_v1 ENABLE ALWAYS TRIGGER subject_quiet_recheck;

CREATE TRIGGER subject_record_purge_gate BEFORE DELETE OR UPDATE ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.record_purge_source_gate();

CREATE TRIGGER subject_retention_privacy BEFORE DELETE OR UPDATE ON semantic.public_filter_privacy_log
    FOR EACH ROW EXECUTE FUNCTION core.guard_subject_retention_v1('privacy');

ALTER TABLE semantic.public_filter_privacy_log ENABLE ALWAYS TRIGGER subject_retention_privacy;

CREATE TRIGGER subject_retention_truncate BEFORE TRUNCATE ON semantic.public_filter_privacy_log
    FOR EACH STATEMENT EXECUTE FUNCTION core.guard_subject_retention_v1();

ALTER TABLE semantic.public_filter_privacy_log ENABLE ALWAYS TRIGGER subject_retention_truncate;

CREATE CONSTRAINT TRIGGER subject_revision_head AFTER INSERT OR UPDATE OF current_revision, current_release ON semantic.subject DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((new.current_revision IS NOT NULL)) EXECUTE FUNCTION semantic.guard_subject_revision();

CREATE TRIGGER subject_search_canonical_generation AFTER INSERT OR DELETE OR UPDATE ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_search_canonical_generation();

CREATE TRIGGER subject_security_revision BEFORE UPDATE ON semantic.subject
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_subject_security();

CREATE TRIGGER subject_source_cursor BEFORE INSERT OR UPDATE ON semantic.subject_source_preparation_v1
    FOR EACH ROW EXECUTE FUNCTION semantic.guard_subject_source_cursor_v1();

ALTER TABLE semantic.subject_source_preparation_v1 ENABLE ALWAYS TRIGGER subject_source_cursor;

CREATE TRIGGER subject_source_preparation_original BEFORE DELETE ON semantic.subject_source_preparation_v1
    FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();

ALTER TABLE semantic.subject_source_preparation_v1 ENABLE ALWAYS TRIGGER subject_source_preparation_original;

CREATE TRIGGER subject_source_preparation_truncate BEFORE TRUNCATE ON semantic.subject_source_preparation_v1
    FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();

ALTER TABLE semantic.subject_source_preparation_v1 ENABLE ALWAYS TRIGGER subject_source_preparation_truncate;

CREATE TRIGGER subject_source_protocol BEFORE UPDATE OF subscription_protocol ON semantic.public_filter_bootstrap FOR EACH ROW WHEN ((new.subscription_protocol <> old.subscription_protocol)) EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE TRIGGER subject_source_step_original BEFORE DELETE OR UPDATE ON semantic.subject_source_step_v1
    FOR EACH ROW EXECUTE FUNCTION core.retain_subject_original_v1();

ALTER TABLE semantic.subject_source_step_v1 ENABLE ALWAYS TRIGGER subject_source_step_original;

CREATE TRIGGER subject_source_step_truncate BEFORE TRUNCATE ON semantic.subject_source_step_v1
    FOR EACH STATEMENT EXECUTE FUNCTION core.retain_subject_original_v1();

ALTER TABLE semantic.subject_source_step_v1 ENABLE ALWAYS TRIGGER subject_source_step_truncate;

CREATE TRIGGER term_head_canonical_name_delete AFTER DELETE ON semantic.term_head REFERENCING OLD TABLE AS changed_labels
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.capture_canonical_label_batch();

CREATE TRIGGER term_head_canonical_name_insert AFTER INSERT ON semantic.term_head REFERENCING NEW TABLE AS changed_labels
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.capture_canonical_label_batch();

CREATE TRIGGER term_head_canonical_name_move AFTER UPDATE ON semantic.term_head FOR EACH ROW WHEN ((((old.kind = 'label'::text) OR (new.kind = 'label'::text)) AND ((new.kind <> 'label'::text) OR ((old.route IS DISTINCT FROM new.route) OR (old.subject_id IS DISTINCT FROM new.subject_id))))) EXECUTE FUNCTION semantic.capture_canonical_subject_name();

CREATE TRIGGER term_head_canonical_name_update AFTER UPDATE ON semantic.term_head REFERENCING NEW TABLE AS changed_labels
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.capture_canonical_label_batch();

CREATE TRIGGER title_input_revision_adoption AFTER INSERT OR DELETE OR UPDATE ON semantic.adoption
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_adoption_truncate AFTER TRUNCATE ON semantic.adoption
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_candidate AFTER INSERT OR DELETE OR UPDATE ON semantic.candidate
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_candidate_truncate AFTER TRUNCATE ON semantic.candidate
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_fact AFTER INSERT OR DELETE OR UPDATE ON semantic.fact
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_fact_truncate AFTER TRUNCATE ON semantic.fact
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_hidden_candidate AFTER INSERT OR DELETE OR UPDATE ON semantic.hidden_candidate
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_hidden_candidate_truncate AFTER TRUNCATE ON semantic.hidden_candidate
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_identity_dirty AFTER INSERT OR DELETE OR UPDATE ON semantic.identity_epoch_dirty
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_identity_dirty_truncate AFTER TRUNCATE ON semantic.identity_epoch_dirty
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_identity_group AFTER INSERT OR DELETE OR UPDATE ON semantic.identity_epoch_group
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_partition('partition_no');

CREATE TRIGGER title_input_revision_identity_group_truncate AFTER TRUNCATE ON semantic.identity_epoch_group
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_identity_mapping AFTER INSERT OR DELETE OR UPDATE ON semantic.identity_epoch_mapping
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_identity_mapping();

CREATE TRIGGER title_input_revision_identity_mapping_truncate AFTER TRUNCATE ON semantic.identity_epoch_mapping
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_identity_native_commit_after AFTER INSERT OR UPDATE ON semantic.identity_epoch_native_commit
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_native_commit();

CREATE TRIGGER title_input_revision_identity_native_commit_before BEFORE DELETE OR UPDATE ON semantic.identity_epoch_native_commit
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_native_commit();

CREATE TRIGGER title_input_revision_identity_native_commit_truncate AFTER TRUNCATE ON semantic.identity_epoch_native_commit
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_identity_original AFTER INSERT OR DELETE OR UPDATE ON semantic.identity_epoch_original
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_partition('partition_no');

CREATE TRIGGER title_input_revision_identity_original_truncate AFTER TRUNCATE ON semantic.identity_epoch_original
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_record_lifecycle AFTER INSERT OR DELETE OR UPDATE ON semantic.record_lifecycle
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_record_lifecycle_truncate AFTER TRUNCATE ON semantic.record_lifecycle
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_redirect AFTER INSERT OR DELETE OR UPDATE ON semantic.redirect
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_redirect_truncate AFTER TRUNCATE ON semantic.redirect
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_retraction AFTER INSERT OR DELETE OR UPDATE ON semantic.retraction
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_retraction_truncate AFTER TRUNCATE ON semantic.retraction
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_revision AFTER INSERT OR DELETE OR UPDATE ON semantic.revision
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_revision_truncate AFTER TRUNCATE ON semantic.revision
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_statement_disclosure AFTER INSERT OR DELETE OR UPDATE ON semantic.statement_disclosure
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_statement_disclosure_truncate AFTER TRUNCATE ON semantic.statement_disclosure
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_subject_truncate AFTER TRUNCATE ON semantic.subject
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER title_input_revision_term_head AFTER INSERT OR DELETE OR UPDATE ON semantic.term_head
    FOR EACH ROW EXECUTE FUNCTION semantic.bump_title_input_revision_route('route');

CREATE TRIGGER title_input_revision_term_head_truncate AFTER TRUNCATE ON semantic.term_head
    FOR EACH STATEMENT EXECUTE FUNCTION semantic.bump_title_input_revision_all_homes();

CREATE TRIGGER wake_relation_publication_candidate_delete AFTER DELETE ON semantic.candidate FOR EACH ROW WHEN (old.relation) EXECUTE FUNCTION semantic.wake_relation_publication_scan();

CREATE TRIGGER wake_relation_publication_candidate_privacy AFTER UPDATE OF erasure_private ON semantic.candidate FOR EACH ROW WHEN ((new.relation AND new.erasure_private AND (NOT old.erasure_private))) EXECUTE FUNCTION semantic.wake_relation_publication_scan();

CREATE TRIGGER wake_relation_publication_lifecycle AFTER INSERT OR DELETE OR UPDATE OF state ON semantic.record_lifecycle
    FOR EACH ROW EXECUTE FUNCTION semantic.wake_relation_publication_scan();

-- Foreign keys
ALTER TABLE semantic.acceptance_current
    ADD CONSTRAINT acceptance_current_route_subject_id_candidate_id_fkey
    FOREIGN KEY (route, subject_id, candidate_id)
    REFERENCES semantic.candidate(route, subject_id, candidate_id);

ALTER TABLE semantic.acceptance_current
    ADD CONSTRAINT acceptance_current_route_subject_id_context_id_candidate_i_fkey
    FOREIGN KEY (route, subject_id, context_id, candidate_id, head)
    REFERENCES semantic.acceptance(route, subject_id, context_id, candidate_id, head);

ALTER TABLE semantic.acceptance_current
    ADD CONSTRAINT acceptance_current_route_subject_id_revision_fkey
    FOREIGN KEY (route, subject_id, revision)
    REFERENCES semantic.revision(route, subject_id, revision);

ALTER TABLE semantic.acceptance
    ADD CONSTRAINT acceptance_route_subject_id_candidate_id_fkey
    FOREIGN KEY (route, subject_id, candidate_id)
    REFERENCES semantic.candidate(route, subject_id, candidate_id);

ALTER TABLE semantic.acceptance
    ADD CONSTRAINT acceptance_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.acceptance
    ADD CONSTRAINT acceptance_route_subject_id_revision_fkey
    FOREIGN KEY (route, subject_id, revision)
    REFERENCES semantic.revision(route, subject_id, revision);

ALTER TABLE semantic.adoption
    ADD CONSTRAINT adoption_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.adoption
    ADD CONSTRAINT adoption_route_subject_id_revision_fkey
    FOREIGN KEY (route, subject_id, revision)
    REFERENCES semantic.revision(route, subject_id, revision);

ALTER TABLE semantic.book_card_publication_account
    ADD CONSTRAINT book_card_publication_account_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.book_card_publication(route, subject_id) ON DELETE CASCADE;

ALTER TABLE semantic.book_card_publication
    ADD CONSTRAINT book_card_publication_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id) ON DELETE CASCADE;

ALTER TABLE semantic.candidate
    ADD CONSTRAINT candidate_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.candidate
    ADD CONSTRAINT candidate_route_subject_id_revision_fkey
    FOREIGN KEY (route, subject_id, revision)
    REFERENCES semantic.revision(route, subject_id, revision);

ALTER TABLE semantic.catalogue_withdrawal
    ADD CONSTRAINT catalogue_withdrawal_bootstrap_fkey
    FOREIGN KEY (bootstrap)
    REFERENCES semantic.catalogue_origin(bootstrap);

ALTER TABLE semantic.catalogue_withdrawal
    ADD CONSTRAINT catalogue_withdrawal_target_hash_fkey
    FOREIGN KEY (target_hash)
    REFERENCES semantic.catalogue_target(fingerprint);

ALTER TABLE semantic.context_extension_activation
    ADD CONSTRAINT context_extension_activation_route_context_id_digest_fkey
    FOREIGN KEY (route, context_id, digest)
    REFERENCES semantic.context_extension(route, context_id, digest);

ALTER TABLE semantic.context_role_enrollment
    ADD CONSTRAINT context_role_enrollment_context_key_route_fkey
    FOREIGN KEY (context_key, route)
    REFERENCES semantic.context(erasure_key, route) ON DELETE CASCADE;

ALTER TABLE semantic.definition_activation
    ADD CONSTRAINT definition_activation_route_digest_fkey
    FOREIGN KEY (route, digest)
    REFERENCES semantic.definition_release(route, digest);

ALTER TABLE semantic.definition_catalogue_activation
    ADD CONSTRAINT definition_catalogue_activation_route_root_digest_fkey
    FOREIGN KEY (route, root_digest)
    REFERENCES semantic.definition_catalogue_enrollment(route, root_digest);

ALTER TABLE semantic.definition_catalogue_checkpoint
    ADD CONSTRAINT definition_catalogue_checkpoint_route_root_digest_fkey
    FOREIGN KEY (route, root_digest)
    REFERENCES semantic.definition_catalogue_enrollment(route, root_digest);

ALTER TABLE semantic.definition_catalogue_consumer
    ADD CONSTRAINT definition_catalogue_consumer_route_root_digest_fkey
    FOREIGN KEY (route, root_digest)
    REFERENCES semantic.definition_catalogue_enrollment(route, root_digest);

ALTER TABLE semantic.definition_catalogue_consumer
    ADD CONSTRAINT definition_catalogue_consumer_route_root_digest_invalidate_fkey
    FOREIGN KEY (route, root_digest, invalidated_generation)
    REFERENCES semantic.definition_catalogue_enrollment(route, root_digest, closed_generation);

ALTER TABLE semantic.definition_catalogue_enrollment
    ADD CONSTRAINT definition_catalogue_enrollment_route_root_digest_fkey
    FOREIGN KEY (route, root_digest)
    REFERENCES semantic.definition_catalogue_build(route, root_digest);

ALTER TABLE semantic.definition_catalogue_frontier
    ADD CONSTRAINT definition_catalogue_frontier_route_consumer_root_fkey
    FOREIGN KEY (route, consumer_root)
    REFERENCES semantic.definition_catalogue_enrollment(route, root_digest);

ALTER TABLE semantic.definition_catalogue_frontier
    ADD CONSTRAINT definition_catalogue_frontier_route_root_digest_fkey
    FOREIGN KEY (route, root_digest)
    REFERENCES semantic.definition_catalogue_activation(route, root_digest);

ALTER TABLE semantic.definition_catalogue_label
    ADD CONSTRAINT definition_catalogue_label_route_root_digest_ordinal_fkey
    FOREIGN KEY (route, root_digest, ordinal)
    REFERENCES semantic.definition_catalogue_kind(route, root_digest, ordinal);

ALTER TABLE semantic.definition_catalogue_position
    ADD CONSTRAINT definition_catalogue_position_route_original_key_fkey
    FOREIGN KEY (route, original_key)
    REFERENCES semantic.definition_catalogue_original(route, original_key);

ALTER TABLE semantic.definition_catalogue_position
    ADD CONSTRAINT definition_catalogue_position_route_root_digest_fkey
    FOREIGN KEY (route, root_digest)
    REFERENCES semantic.definition_catalogue_enrollment(route, root_digest);

ALTER TABLE semantic.definition_catalogue_retirement
    ADD CONSTRAINT definition_catalogue_retirement_route_root_digest_fkey
    FOREIGN KEY (route, root_digest)
    REFERENCES semantic.definition_catalogue_enrollment(route, root_digest);

ALTER TABLE semantic.definition_catalogue_task
    ADD CONSTRAINT definition_catalogue_task_route_root_digest_fkey
    FOREIGN KEY (route, root_digest)
    REFERENCES semantic.definition_catalogue_build(route, root_digest);

ALTER TABLE semantic.definition_catalogue_ticket
    ADD CONSTRAINT definition_catalogue_ticket_route_original_key_fkey
    FOREIGN KEY (route, original_key)
    REFERENCES semantic.definition_catalogue_original(route, original_key);

ALTER TABLE semantic.erasure_original
    ADD CONSTRAINT erasure_original_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.erasure_source_commit(partition_no, transaction_id);

ALTER TABLE semantic.erasure_progress
    ADD CONSTRAINT erasure_progress_route_account_id_fkey
    FOREIGN KEY (route, account_id)
    REFERENCES access.erasure(route, account_id);

ALTER TABLE semantic.external_claim
    ADD CONSTRAINT external_claim_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.facet_population_frontier
    ADD CONSTRAINT facet_population_frontier_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE semantic.facet_population_frontier
    ADD CONSTRAINT facet_population_frontier_partition_no_predecessor_fkey
    FOREIGN KEY (partition_no, predecessor)
    REFERENCES semantic.facet_population_frontier(partition_no, frontier);

ALTER TABLE semantic.fact
    ADD CONSTRAINT fact_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.hidden_candidate
    ADD CONSTRAINT hidden_candidate_route_subject_id_candidate_id_fkey
    FOREIGN KEY (route, subject_id, candidate_id)
    REFERENCES semantic.candidate(route, subject_id, candidate_id);

ALTER TABLE semantic.identity_epoch_receipt_binding
    ADD CONSTRAINT identity_binding_consumer_undo_commit
    FOREIGN KEY (partition_no, consumer_undo_transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_ack
    ADD CONSTRAINT identity_epoch_ack_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_admission_plan
    ADD CONSTRAINT identity_epoch_admission_plan_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_admission_receipt
    ADD CONSTRAINT identity_epoch_admission_rece_partition_no_transaction_id__fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position");

ALTER TABLE semantic.identity_epoch_admission_source_hold
    ADD CONSTRAINT identity_epoch_admission_sourc_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_admission_source
    ADD CONSTRAINT identity_epoch_admission_source_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_admission_validation
    ADD CONSTRAINT identity_epoch_admission_validation_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_bootstrap_basis
    ADD CONSTRAINT identity_epoch_bootstrap_basi_partition_no_transaction_id__fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position");

ALTER TABLE semantic.identity_epoch_bootstrap_page
    ADD CONSTRAINT identity_epoch_bootstrap_page_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_bootstrap_row
    ADD CONSTRAINT identity_epoch_bootstrap_row_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_bootstrap_page(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_change
    ADD CONSTRAINT identity_epoch_change_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_effect_receipt
    ADD CONSTRAINT identity_epoch_effect_receipt_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_input
    ADD CONSTRAINT identity_epoch_input_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_installation
    ADD CONSTRAINT identity_epoch_installation_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES semantic.identity_epoch_installation_cut(partition_no);

ALTER TABLE semantic.identity_epoch_installation
    ADD CONSTRAINT identity_epoch_installation_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_mapping_effect
    ADD CONSTRAINT identity_epoch_mapping_effect_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_epoch_mapping_fence
    ADD CONSTRAINT identity_epoch_mapping_fence_route_destination_fkey
    FOREIGN KEY (route, destination)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.identity_epoch_mapping_head
    ADD CONSTRAINT identity_epoch_mapping_head_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_mapping_payload
    ADD CONSTRAINT identity_epoch_mapping_payload_partition_no_job_id_unit_fkey
    FOREIGN KEY (partition_no, job_id, unit)
    REFERENCES semantic.identity_epoch_mapping_effect(partition_no, job_id, unit);

ALTER TABLE semantic.identity_epoch_mapping_plan
    ADD CONSTRAINT identity_epoch_mapping_plan_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_mapping_point_custody
    ADD CONSTRAINT identity_epoch_mapping_point_c_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_epoch_mapping
    ADD CONSTRAINT identity_epoch_mapping_route_original_fkey
    FOREIGN KEY (route, original)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.identity_epoch_mapping_undo
    ADD CONSTRAINT identity_epoch_mapping_undo_partition_no_job_id_unit_fkey
    FOREIGN KEY (partition_no, job_id, unit)
    REFERENCES semantic.identity_epoch_mapping_effect(partition_no, job_id, unit);

ALTER TABLE semantic.identity_epoch_mapping_undo
    ADD CONSTRAINT identity_epoch_mapping_undo_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_epoch_mapping_withdrawal
    ADD CONSTRAINT identity_epoch_mapping_withdra_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_epoch_mapping_withdrawal
    ADD CONSTRAINT identity_epoch_mapping_withdrawal_partition_no_job_id_unit_fkey
    FOREIGN KEY (partition_no, job_id, unit)
    REFERENCES semantic.identity_epoch_mapping_effect(partition_no, job_id, unit);

ALTER TABLE semantic.identity_epoch_prearm_bridge
    ADD CONSTRAINT identity_epoch_prearm_bridge_reclaim_commit_fkey
    FOREIGN KEY (partition_no, reclaim_transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_prearm_claim
    ADD CONSTRAINT identity_epoch_prearm_claim_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_prearm_custody
    ADD CONSTRAINT identity_epoch_prearm_custody_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_prearm_custody
    ADD CONSTRAINT identity_epoch_prearm_custody_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_prearm_decision
    ADD CONSTRAINT identity_epoch_prearm_decision_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_prearm_directory
    ADD CONSTRAINT identity_epoch_prearm_directo_partition_no_attempt_transac_fkey
    FOREIGN KEY (partition_no, attempt_transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_prearm_directory
    ADD CONSTRAINT identity_epoch_prearm_directory_reclaim_commit_fkey
    FOREIGN KEY (partition_no, reclaim_transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_prearm_disposition
    ADD CONSTRAINT identity_epoch_prearm_disposit_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_prearm_disposition
    ADD CONSTRAINT identity_epoch_prearm_disposition_partition_no_page_id_fkey
    FOREIGN KEY (partition_no, page_id)
    REFERENCES semantic.identity_epoch_prearm_page(partition_no, page_id);

ALTER TABLE semantic.identity_epoch_prearm_inverse
    ADD CONSTRAINT identity_epoch_prearm_inverse_partition_no_generation_fkey
    FOREIGN KEY (partition_no, generation)
    REFERENCES semantic.identity_epoch_prearm_bridge(partition_no, generation);

ALTER TABLE semantic.identity_epoch_prearm_inverse
    ADD CONSTRAINT identity_epoch_prearm_inverse_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_prearm_page
    ADD CONSTRAINT identity_epoch_prearm_page_partition_no_job_id_generation_fkey
    FOREIGN KEY (partition_no, job_id, generation)
    REFERENCES semantic.identity_epoch_prearm_directory(partition_no, job_id, generation);

ALTER TABLE semantic.identity_epoch_prearm_page
    ADD CONSTRAINT identity_epoch_prearm_page_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_receipt_claim_commit
    ADD CONSTRAINT identity_epoch_receipt_claim__partition_no_receipt_key_gen_fkey
    FOREIGN KEY (partition_no, receipt_key, generation)
    REFERENCES semantic.identity_epoch_receipt_claim(partition_no, receipt_key, generation);

ALTER TABLE semantic.identity_epoch_receipt_claim_commit
    ADD CONSTRAINT identity_epoch_receipt_claim_c_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_receipt_claim
    ADD CONSTRAINT identity_epoch_receipt_claim_partition_no_receipt_key_fkey
    FOREIGN KEY (partition_no, receipt_key)
    REFERENCES semantic.identity_epoch_receipt_binding(partition_no, receipt_key);

ALTER TABLE semantic.identity_epoch_receipt_closure
    ADD CONSTRAINT identity_epoch_receipt_closur_partition_no_receipt_key_gen_fkey
    FOREIGN KEY (partition_no, receipt_key, generation)
    REFERENCES semantic.identity_epoch_receipt_claim(partition_no, receipt_key, generation);

ALTER TABLE semantic.identity_epoch_receiving_custody
    ADD CONSTRAINT identity_epoch_receiving_cust_partition_no_job_id_effect_k_fkey
    FOREIGN KEY (partition_no, job_id, effect_key)
    REFERENCES semantic.identity_epoch_receiving_plan(partition_no, job_id, effect_key);

ALTER TABLE semantic.identity_epoch_receiving_custody
    ADD CONSTRAINT identity_epoch_receiving_custo_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_receiving_effect
    ADD CONSTRAINT identity_epoch_receiving_effe_partition_no_job_id_effect_k_fkey
    FOREIGN KEY (partition_no, job_id, effect_key)
    REFERENCES semantic.identity_epoch_receiving_record(partition_no, job_id, effect_key);

ALTER TABLE semantic.identity_epoch_receiving_effect
    ADD CONSTRAINT identity_epoch_receiving_effec_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_receiving_plan
    ADD CONSTRAINT identity_epoch_receiving_plan_partition_no_job_id_fkey
    FOREIGN KEY (partition_no, job_id)
    REFERENCES semantic.identity_epoch_job(partition_no, job_id);

ALTER TABLE semantic.identity_epoch_receiving_plan
    ADD CONSTRAINT identity_epoch_receiving_plan_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_receiving_record
    ADD CONSTRAINT identity_epoch_receiving_reco_partition_no_owner_id_origin_fkey
    FOREIGN KEY (partition_no, owner_id, original)
    REFERENCES semantic.identity_epoch_receiving_gate(partition_no, owner_id, original);

ALTER TABLE semantic.identity_epoch_receiving_record
    ADD CONSTRAINT identity_epoch_receiving_recor_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_receiving_search_progress
    ADD CONSTRAINT identity_epoch_receiving_sear_partition_no_job_id_effect_k_fkey
    FOREIGN KEY (partition_no, job_id, effect_key)
    REFERENCES semantic.identity_epoch_receiving_record(partition_no, job_id, effect_key) ON DELETE CASCADE;

ALTER TABLE semantic.identity_epoch_receiving_search_progress
    ADD CONSTRAINT identity_epoch_receiving_sear_partition_no_released_transa_fkey
    FOREIGN KEY (partition_no, released_transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_source_consumer_terminal
    ADD CONSTRAINT identity_epoch_source_consume_partition_no_custody_key_pre_fkey
    FOREIGN KEY (partition_no, custody_key, previous_sequence)
    REFERENCES semantic.identity_epoch_source_consumer_terminal(partition_no, custody_key, sequence);

ALTER TABLE semantic.identity_epoch_source_consumer_custody
    ADD CONSTRAINT identity_epoch_source_consume_partition_no_receipt_key_bin_fkey
    FOREIGN KEY (partition_no, receipt_key, binding_generation)
    REFERENCES semantic.identity_epoch_receipt_claim(partition_no, receipt_key, generation);

ALTER TABLE semantic.identity_epoch_source_consumer_terminal
    ADD CONSTRAINT identity_epoch_source_consume_partition_no_transaction_id_fkey1
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.erasure_source_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_source_consumer_custody
    ADD CONSTRAINT identity_epoch_source_consumer_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.erasure_source_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_epoch_source_consumer_terminal
    ADD CONSTRAINT identity_epoch_source_consumer_te_partition_no_custody_key_fkey
    FOREIGN KEY (partition_no, custody_key)
    REFERENCES semantic.identity_epoch_source_consumer_custody(partition_no, erasure_key);

ALTER TABLE semantic.identity_epoch_step
    ADD CONSTRAINT identity_epoch_step_partition_no_transaction_id_native_epo_fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position");

ALTER TABLE semantic.identity_epoch_prearm_directory
    ADD CONSTRAINT identity_prearm_release_commit_fkey
    FOREIGN KEY (partition_no, release_transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.identity_public_output_accepted
    ADD CONSTRAINT identity_public_output_accept_partition_no_transaction_id__fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_public_output_consumer
    ADD CONSTRAINT identity_public_output_consum_partition_no_transaction_id__fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_public_output_disposition
    ADD CONSTRAINT identity_public_output_dispos_partition_no_transaction_id__fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_public_output_fence
    ADD CONSTRAINT identity_public_output_fence_partition_no_transaction_id_n_fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_public_output_gate
    ADD CONSTRAINT identity_public_output_gate_partition_no_capture_id_fkey
    FOREIGN KEY (partition_no, capture_id)
    REFERENCES semantic.identity_public_output_accepted(partition_no, capture_id);

ALTER TABLE semantic.identity_public_output_page
    ADD CONSTRAINT identity_public_output_page_partition_no_capture_id_fkey
    FOREIGN KEY (partition_no, capture_id)
    REFERENCES semantic.identity_public_output_accepted(partition_no, capture_id);

ALTER TABLE semantic.identity_public_output_page
    ADD CONSTRAINT identity_public_output_page_partition_no_transaction_id_na_fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_public_output_progress
    ADD CONSTRAINT identity_public_output_progress_partition_no_capture_id_fkey
    FOREIGN KEY (partition_no, capture_id)
    REFERENCES semantic.identity_public_output_accepted(partition_no, capture_id);

ALTER TABLE semantic.identity_public_output_seal
    ADD CONSTRAINT identity_public_output_seal_partition_no_capture_id_fkey
    FOREIGN KEY (partition_no, capture_id)
    REFERENCES semantic.identity_public_output_accepted(partition_no, capture_id);

ALTER TABLE semantic.identity_public_output_seal
    ADD CONSTRAINT identity_public_output_seal_partition_no_transaction_id_na_fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_public_output_stage
    ADD CONSTRAINT identity_public_output_stage_partition_no_capture_id_fkey
    FOREIGN KEY (partition_no, capture_id)
    REFERENCES semantic.identity_public_output_accepted(partition_no, capture_id);

ALTER TABLE semantic.identity_public_output_stage
    ADD CONSTRAINT identity_public_output_stage_partition_no_transaction_id_n_fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_public_output_subject_release
    ADD CONSTRAINT identity_public_output_subje_partition_no_transaction_id__fkey1
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_public_output_subject_cut
    ADD CONSTRAINT identity_public_output_subjec_partition_no_transaction_id__fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_public_output_transition
    ADD CONSTRAINT identity_public_output_transi_partition_no_transaction_id__fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.identity_rating_repair_page
    ADD CONSTRAINT identity_rating_repair_page_partition_no_scope_key_fkey
    FOREIGN KEY (partition_no, scope_key)
    REFERENCES semantic.identity_rating_repair_journal(partition_no, scope_key);

ALTER TABLE semantic.identity_scope_consumer_fence
    ADD CONSTRAINT identity_scope_consumer_fence_partition_no_source_key_scop_fkey
    FOREIGN KEY (partition_no, source_key, scope_id)
    REFERENCES semantic.identity_scope_summary(partition_no, source_key, scope_id);

ALTER TABLE semantic.identity_scope_consumer_fence
    ADD CONSTRAINT identity_scope_consumer_fence_partition_no_transaction_id__fkey
    FOREIGN KEY (partition_no, transaction_id, native_epoch, native_position)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id, epoch, "position");

ALTER TABLE semantic.identity_scope_native_association
    ADD CONSTRAINT identity_scope_native_associat_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.identity_epoch_native_commit(partition_no, transaction_id);

ALTER TABLE semantic.merge_member
    ADD CONSTRAINT merge_member_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.moderation
    ADD CONSTRAINT moderation_route_subject_id_candidate_id_fkey
    FOREIGN KEY (route, subject_id, candidate_id)
    REFERENCES semantic.candidate(route, subject_id, candidate_id);

ALTER TABLE semantic.moderation
    ADD CONSTRAINT moderation_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.public_filter_bootstrap_account
    ADD CONSTRAINT public_filter_bootstrap_account_partition_no_bootstrap_fkey
    FOREIGN KEY (partition_no, bootstrap)
    REFERENCES semantic.public_filter_bootstrap(partition_no, bootstrap);

ALTER TABLE semantic.public_filter_bootstrap
    ADD CONSTRAINT public_filter_bootstrap_partition_no_read_definition_fkey
    FOREIGN KEY (partition_no, read_definition)
    REFERENCES semantic.public_filter_read_definition(partition_no, read_definition);

ALTER TABLE semantic.public_filter_home_enrollment
    ADD CONSTRAINT public_filter_enrollment_account_head
    FOREIGN KEY (partition_no)
    REFERENCES access.account_discovery_population(partition_no);

ALTER TABLE semantic.public_filter_home_enrollment
    ADD CONSTRAINT public_filter_enrollment_source_head
    FOREIGN KEY (partition_no)
    REFERENCES semantic.public_filter_privacy_head(partition_no);

ALTER TABLE semantic.public_filter_enrollment_word
    ADD CONSTRAINT public_filter_enrollment_word_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE semantic.public_filter_home_enrollment
    ADD CONSTRAINT public_filter_home_enrollment_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE semantic.public_filter_individual_key_enrollment
    ADD CONSTRAINT public_filter_key_enrollment_partition_no_bootstrap_fkey
    FOREIGN KEY (partition_no, bootstrap)
    REFERENCES semantic.public_filter_home_enrollment(partition_no, bootstrap);

ALTER TABLE semantic.public_filter_population_start
    ADD CONSTRAINT public_filter_population_start_partition_no_bootstrap_fkey
    FOREIGN KEY (partition_no, bootstrap)
    REFERENCES semantic.public_filter_bootstrap(partition_no, bootstrap);

ALTER TABLE semantic.public_filter_population_start
    ADD CONSTRAINT public_filter_population_start_partition_no_observation_fkey
    FOREIGN KEY (partition_no, observation)
    REFERENCES search.public_filter_observation(partition_no, observation);

ALTER TABLE semantic.public_filter_population_start
    ADD CONSTRAINT public_filter_population_start_partition_no_registration_fkey
    FOREIGN KEY (partition_no, registration)
    REFERENCES search.public_filter_registration(partition_no, id);

ALTER TABLE semantic.public_filter_privacy_head
    ADD CONSTRAINT public_filter_privacy_head_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE semantic.public_filter_privacy_log
    ADD CONSTRAINT public_filter_privacy_log_head_fkey
    FOREIGN KEY (partition_no)
    REFERENCES semantic.public_filter_privacy_head(partition_no);

ALTER TABLE semantic.public_filter_privacy_pending
    ADD CONSTRAINT public_filter_privacy_pending_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES semantic.public_filter_privacy_head(partition_no);

ALTER TABLE semantic.public_filter_privacy_subject
    ADD CONSTRAINT public_filter_privacy_subject_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES semantic.public_filter_privacy_head(partition_no);

ALTER TABLE semantic.public_filter_projection_build
    ADD CONSTRAINT public_filter_projection_build_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE semantic.public_filter_projection_build
    ADD CONSTRAINT public_filter_projection_build_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.public_filter_projection_head
    ADD CONSTRAINT public_filter_projection_head_build_id_fkey
    FOREIGN KEY (build_id)
    REFERENCES semantic.public_filter_projection_build(build_id) ON DELETE CASCADE;

ALTER TABLE semantic.public_filter_projection_head
    ADD CONSTRAINT public_filter_projection_head_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE semantic.public_filter_projection_reclamation
    ADD CONSTRAINT public_filter_projection_reclamati_partition_no_subject_id_fkey
    FOREIGN KEY (partition_no, subject_id)
    REFERENCES semantic.public_filter_projection_build(partition_no, subject_id) ON DELETE CASCADE;

ALTER TABLE semantic.public_filter_projection_replay
    ADD CONSTRAINT public_filter_projection_replay_partition_no_bootstrap_fkey
    FOREIGN KEY (partition_no, bootstrap)
    REFERENCES semantic.public_filter_bootstrap(partition_no, bootstrap) ON DELETE CASCADE;

ALTER TABLE semantic.public_filter_projection_replay
    ADD CONSTRAINT public_filter_projection_replay_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.public_filter_read_definition
    ADD CONSTRAINT public_filter_read_definition_partition_no_source_id_confi_fkey
    FOREIGN KEY (partition_no, source_id, configuration)
    REFERENCES semantic.public_filter_source(partition_no, source_id, configuration);

ALTER TABLE semantic.public_filter_repair_advance
    ADD CONSTRAINT public_filter_repair_advance_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE semantic.public_filter_repair_step
    ADD CONSTRAINT public_filter_repair_predecessor
    FOREIGN KEY (partition_no, bootstrap, execution, predecessor)
    REFERENCES semantic.public_filter_repair_step(partition_no, bootstrap, execution, step);

ALTER TABLE semantic.public_filter_repair_step
    ADD CONSTRAINT public_filter_repair_step_partition_no_bootstrap_fkey
    FOREIGN KEY (partition_no, bootstrap)
    REFERENCES semantic.public_filter_bootstrap(partition_no, bootstrap);

ALTER TABLE semantic.public_filter_repair_step
    ADD CONSTRAINT public_filter_repair_verified_successor
    FOREIGN KEY (partition_no, bootstrap, execution, verified_next)
    REFERENCES semantic.public_filter_repair_step(partition_no, bootstrap, execution, step);

ALTER TABLE semantic.public_filter_source
    ADD CONSTRAINT public_filter_source_partition_no_fkey
    FOREIGN KEY (partition_no)
    REFERENCES core.partition(partition_no);

ALTER TABLE semantic.record_lifecycle
    ADD CONSTRAINT record_lifecycle_route_subject_id_candidate_id_fkey
    FOREIGN KEY (route, subject_id, candidate_id)
    REFERENCES semantic.candidate(route, subject_id, candidate_id);

ALTER TABLE semantic.record_purge_command
    ADD CONSTRAINT record_purge_command_partition_no_source_key_fkey
    FOREIGN KEY (partition_no, source_key)
    REFERENCES semantic.record_purge_writer(partition_no, source_key);

ALTER TABLE semantic.record_source_set_member
    ADD CONSTRAINT record_source_set_member_partition_no_transaction_id_fkey
    FOREIGN KEY (partition_no, transaction_id)
    REFERENCES semantic.record_source_set(partition_no, transaction_id);

ALTER TABLE semantic.redirect
    ADD CONSTRAINT redirect_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.relation_publication_delivery
    ADD CONSTRAINT relation_publication_delivery_partition_no_origin_epoch_or_fkey
    FOREIGN KEY (partition_no, origin_epoch, origin_position)
    REFERENCES semantic.relation_publication(partition_no, origin_epoch, origin_position) ON DELETE CASCADE;

ALTER TABLE semantic.relation_publication_scan_deferred
    ADD CONSTRAINT relation_publication_scan_def_partition_no_origin_epoch_or_fkey
    FOREIGN KEY (partition_no, origin_epoch, origin_position, holder_id)
    REFERENCES semantic.relation_publication_scan_subject(partition_no, origin_epoch, origin_position, subject_id) ON DELETE CASCADE;

ALTER TABLE semantic.relation_publication_scan
    ADD CONSTRAINT relation_publication_scan_partition_no_origin_epoch_origin_fkey
    FOREIGN KEY (partition_no, origin_epoch, origin_position)
    REFERENCES semantic.relation_publication(partition_no, origin_epoch, origin_position) ON DELETE CASCADE;

ALTER TABLE semantic.relation_publication_scan_subject
    ADD CONSTRAINT relation_publication_scan_sub_partition_no_origin_epoch_or_fkey
    FOREIGN KEY (partition_no, origin_epoch, origin_position)
    REFERENCES semantic.relation_publication_scan(partition_no, origin_epoch, origin_position) ON DELETE CASCADE;

ALTER TABLE semantic.relation_publication_withdrawal_receipt
    ADD CONSTRAINT relation_publication_withdraw_partition_no_origin_epoch_or_fkey
    FOREIGN KEY (partition_no, origin_epoch, origin_position)
    REFERENCES semantic.relation_publication(partition_no, origin_epoch, origin_position) ON DELETE CASCADE;

ALTER TABLE semantic.release_composite
    ADD CONSTRAINT release_composite_extension_route_extension_context_id_ext_fkey
    FOREIGN KEY (extension_route, extension_context_id, extension_digest)
    REFERENCES semantic.context_extension(route, context_id, digest);

ALTER TABLE semantic.retraction
    ADD CONSTRAINT retraction_route_subject_id_candidate_id_fkey
    FOREIGN KEY (route, subject_id, candidate_id)
    REFERENCES semantic.candidate(route, subject_id, candidate_id);

ALTER TABLE semantic.retraction
    ADD CONSTRAINT retraction_route_subject_id_revision_fkey
    FOREIGN KEY (route, subject_id, revision)
    REFERENCES semantic.revision(route, subject_id, revision);

ALTER TABLE semantic.revision
    ADD CONSTRAINT revision_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.search_relation_probe
    ADD CONSTRAINT search_relation_probe_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.search_selected
    ADD CONSTRAINT search_selected_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.search_selected
    ADD CONSTRAINT search_selected_route_subject_id_revision_fkey
    FOREIGN KEY (route, subject_id, revision)
    REFERENCES semantic.revision(route, subject_id, revision);

ALTER TABLE semantic.search_selection_retraction
    ADD CONSTRAINT search_selection_retraction_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.search_selection_slot
    ADD CONSTRAINT search_selection_slot_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.search_selection_state
    ADD CONSTRAINT search_selection_state_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.source_candidate
    ADD CONSTRAINT source_candidate_route_subject_id_candidate_id_fkey
    FOREIGN KEY (route, subject_id, candidate_id)
    REFERENCES semantic.candidate(route, subject_id, candidate_id);

ALTER TABLE semantic.source_update_report
    ADD CONSTRAINT source_update_report_partition_no_id_fkey
    FOREIGN KEY (partition_no, id)
    REFERENCES editorial.write_basis(partition_no, transaction_id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE semantic.source_update_report
    ADD CONSTRAINT source_update_report_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id) ON DELETE CASCADE;

ALTER TABLE semantic.statement_disclosure
    ADD CONSTRAINT statement_disclosure_route_subject_id_candidate_id_fkey
    FOREIGN KEY (route, subject_id, candidate_id)
    REFERENCES semantic.candidate(route, subject_id, candidate_id);

ALTER TABLE semantic.subject_access_page_v1
    ADD CONSTRAINT subject_access_page_v1_birth_first_home_fkey
    FOREIGN KEY (birth, first_home)
    REFERENCES core.subject_retention_page_v1(birth, first_home);

ALTER TABLE semantic.subject_quiet_recheck_v1
    ADD CONSTRAINT subject_quiet_recheck_v1_birth_first_home_fkey
    FOREIGN KEY (birth, first_home)
    REFERENCES semantic.subject_access_page_v1(birth, first_home);

ALTER TABLE semantic.subject_source_preparation_v1
    ADD CONSTRAINT subject_source_preparation_v1_birth_fkey
    FOREIGN KEY (birth)
    REFERENCES core.subject_subscription_v1(birth);

ALTER TABLE semantic.subject_source_preparation_v1
    ADD CONSTRAINT subject_source_preparation_v1_partition_no_bootstrap_fkey
    FOREIGN KEY (partition_no, bootstrap)
    REFERENCES semantic.public_filter_bootstrap(partition_no, bootstrap);

ALTER TABLE semantic.subject_source_step_v1
    ADD CONSTRAINT subject_source_step_v1_birth_first_home_fkey
    FOREIGN KEY (birth, first_home)
    REFERENCES semantic.subject_access_page_v1(birth, first_home);

ALTER TABLE semantic.term_head
    ADD CONSTRAINT term_head_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE semantic.withdrawn_proposal
    ADD CONSTRAINT withdrawn_proposal_route_subject_id_candidate_id_fkey
    FOREIGN KEY (route, subject_id, candidate_id)
    REFERENCES semantic.record_lifecycle(route, subject_id, candidate_id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX fact_follows_incoming ON semantic.fact USING btree (((body->'value'->>'content')), subject_id, slot_id)
    WHERE kind = 'statement' AND operation = 'assert' AND property = 'wdt:P155' AND body->'value'->>'type' = 'value';

CREATE INDEX candidate_follows_incoming ON semantic.candidate USING btree (((statement->'value'->>'content')), subject_id, slot_id)
    WHERE property = 'wdt:P155' AND statement->'value'->>'type' = 'value';

-- Bounded, disposable path proofs. Content and decision history stay in the native slot stores.
CREATE TABLE semantic.follows_scan (
    scan_id uuid PRIMARY KEY,
    proof text UNIQUE,
    step bigint NOT NULL,
    expires timestamp with time zone NOT NULL
);

CREATE INDEX follows_scan_drain ON semantic.follows_scan (expires, scan_id);

CREATE TABLE semantic.follows_vertex (
    vertex uuid PRIMARY KEY,
    revision bigint NOT NULL,
    scan_id uuid
);

CREATE TABLE semantic.follows_step (
    scan_id uuid NOT NULL,
    context_id uuid NOT NULL,
    root uuid NOT NULL,
    vertex uuid NOT NULL,
    cursor jsonb,
    PRIMARY KEY (scan_id, context_id, root, vertex)
);

CREATE INDEX follows_open_step ON semantic.follows_step (scan_id, context_id, root, vertex)
    WHERE cursor IS NOT NULL;

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
