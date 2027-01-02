--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: content; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA content;


--
-- Name: adjust_file_credit(uuid, text, integer, bigint); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.adjust_file_credit(p_contributor uuid, p_category text, p_files integer, p_used bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF p_contributor IS NULL OR (p_files=0 AND p_used=0) THEN RETURN; END IF;
  INSERT INTO content.file_contribution(contributor_id,category) VALUES(p_contributor,p_category)
    ON CONFLICT (contributor_id,category) DO NOTHING;
  UPDATE content.file_contribution SET files=files+p_files,used_bytes=used_bytes+p_used
   WHERE contributor_id=p_contributor AND category=p_category;
  DELETE FROM content.file_contribution WHERE contributor_id=p_contributor AND category=p_category AND files=0 AND used_bytes=0;
END $$;


--
-- Name: adjust_file_inventory(text, uuid, text, integer, integer); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.adjust_file_inventory(p_kind text, p_owner uuid, p_category text, p_route integer, p_delta integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE shard int := CASE WHEN p_kind='platform' THEN p_route%128 ELSE 0 END;
BEGIN
  INSERT INTO content.file_inventory(owner_kind,owner_id,category,stripe)
    VALUES(p_kind,p_owner,p_category,shard) ON CONFLICT (owner_kind,owner_id,category,stripe)
      DO UPDATE SET category=EXCLUDED.category;
  UPDATE content.file_inventory SET resources=resources+p_delta
    WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category AND stripe=shard;
  IF p_delta < 0 THEN
    DELETE FROM content.file_inventory WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category
      AND stripe=shard AND resources=0;
  END IF;
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: file_binding; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_binding (
    route integer NOT NULL,
    source text NOT NULL,
    id uuid NOT NULL,
    category text NOT NULL,
    resource_id uuid NOT NULL,
    contributor_id uuid,
    used_bytes bigint NOT NULL,
    physical_bytes bigint NOT NULL,
    reserved_bytes bigint NOT NULL,
    files integer NOT NULL,
    reserved_files integer NOT NULL,
    head_bytes bigint DEFAULT 0 NOT NULL,
    released_bytes bigint DEFAULT 0 NOT NULL,
    released_head_bytes bigint DEFAULT 0 NOT NULL,
    release_generation bigint DEFAULT 0 NOT NULL,
    CONSTRAINT file_binding_check CHECK (((head_bytes >= 0) AND (head_bytes <= used_bytes))),
    CONSTRAINT file_binding_check1 CHECK (((released_bytes >= 0) AND (released_bytes <= used_bytes))),
    CONSTRAINT file_binding_check2 CHECK (((released_head_bytes >= 0) AND (released_head_bytes <= LEAST(head_bytes, released_bytes)))),
    CONSTRAINT file_binding_check3 CHECK (((released_bytes - released_head_bytes) <= (used_bytes - head_bytes))),
    CONSTRAINT file_binding_files_check CHECK ((files >= 0)),
    CONSTRAINT file_binding_physical_bytes_check CHECK ((physical_bytes >= 0)),
    CONSTRAINT file_binding_reserved_bytes_check CHECK ((reserved_bytes >= 0)),
    CONSTRAINT file_binding_reserved_files_check CHECK ((reserved_files >= 0)),
    CONSTRAINT file_binding_used_bytes_check CHECK ((used_bytes >= 0))
);


--
-- Name: adjust_file_resource(content.file_binding, content.file_binding, text, uuid, text, text, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.adjust_file_resource(b content.file_binding, m content.file_binding, p_kind text, p_owner uuid, p_type text, p_purpose text, p_enforce boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE k content.file_binding; prior content.file_resource; r content.file_resource;
BEGIN
  IF m.id IS NOT NULL THEN k:=m; ELSE k:=b; END IF;
  SELECT * INTO prior FROM content.file_resource WHERE route=k.route AND category=k.category AND resource_id=k.resource_id FOR UPDATE;
  IF NOT FOUND THEN
    IF b.id IS NOT NULL THEN RAISE EXCEPTION 'Missing file resource'; END IF;
    INSERT INTO content.file_resource(route,category,resource_id,owner_kind,owner_id,subject_type,purpose,
      release_generation,rule_revision)
    VALUES(k.route,k.category,k.resource_id,p_kind,p_owner,p_type,p_purpose,m.release_generation,
      CASE WHEN p_kind='account' AND k.category<>'gallery_pending'
        THEN content.file_effective_rule(k.category,p_owner,k.resource_id) ELSE 0 END)
    ON CONFLICT DO NOTHING RETURNING * INTO prior;
    IF NOT FOUND THEN
      SELECT * INTO STRICT prior FROM content.file_resource WHERE route=k.route AND category=k.category
        AND resource_id=k.resource_id FOR UPDATE;
    END IF;
  END IF;
  r:=prior;
  IF b.id IS NOT NULL THEN
    r.used_bytes:=r.used_bytes-b.used_bytes; r.physical_bytes:=r.physical_bytes-b.physical_bytes;
    r.reserved_bytes:=r.reserved_bytes-b.reserved_bytes; r.files:=r.files-b.files;
    r.reserved_files:=r.reserved_files-b.reserved_files; r.head_bytes:=r.head_bytes-b.head_bytes;
    IF b.release_generation=r.release_generation THEN
      r.released_bytes:=r.released_bytes-b.released_bytes;
      r.released_head_bytes:=r.released_head_bytes-b.released_head_bytes;
    END IF;
  END IF;
  IF m.id IS NOT NULL THEN
    IF m.release_generation<>r.release_generation THEN
      IF r.released_bytes<>0 OR r.released_head_bytes<>0 THEN RAISE EXCEPTION 'Stale release generation'; END IF;
      r.release_generation:=m.release_generation;
    END IF;
    IF p_kind='subject' OR prior.owner_kind IN ('subject','staging') OR p_kind='staging' THEN
      r.owner_kind:=p_kind; r.owner_id:=p_owner; r.subject_type:=p_type; r.purpose:=p_purpose;
    END IF;
    r.used_bytes:=r.used_bytes+m.used_bytes; r.physical_bytes:=r.physical_bytes+m.physical_bytes;
    r.reserved_bytes:=r.reserved_bytes+m.reserved_bytes; r.files:=r.files+m.files;
    r.reserved_files:=r.reserved_files+m.reserved_files; r.head_bytes:=r.head_bytes+m.head_bytes;
    r.released_bytes:=r.released_bytes+m.released_bytes;
    r.released_head_bytes:=r.released_head_bytes+m.released_head_bytes;
  END IF;
  IF r IS DISTINCT FROM prior THEN PERFORM content.settle_file_resource(prior,r,p_enforce); END IF;
END $$;


--
-- Name: adjust_file_usage(text, uuid, text, integer, bigint, bigint, bigint, bigint, bigint, integer, bigint, bigint, bigint, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.adjust_file_usage(p_kind text, p_owner uuid, p_category text, p_route integer, p_used bigint, p_physical bigint, p_reserved bigint, p_files bigint, p_held bigint, p_resources integer, p_charged bigint, p_distribution bigint, p_archive bigint, p_enforce boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE u content.file_usage; rule record;
  shard int:=CASE WHEN p_kind IN ('platform','staging') THEN p_route%128 ELSE 0 END;
BEGIN
  IF (p_used,p_physical,p_reserved,p_files,p_held,p_resources,p_charged,p_distribution,p_archive)=(0,0,0,0,0,0,0,0,0)
    THEN RETURN;
  END IF;
  INSERT INTO content.file_usage(owner_kind,owner_id,category,stripe)
    VALUES(p_kind,p_owner,p_category,shard)
    ON CONFLICT(owner_kind,owner_id,category,stripe) DO NOTHING;
  UPDATE content.file_usage SET used_bytes=used_bytes+p_used,physical_bytes=physical_bytes+p_physical,
    reserved_bytes=reserved_bytes+p_reserved,files=files+p_files,reserved_files=reserved_files+p_held,
    charged_bytes=charged_bytes+p_charged,distribution_bytes=distribution_bytes+p_distribution,
    archive_bytes=archive_bytes+p_archive,resources=resources+p_resources
    WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category AND stripe=shard RETURNING * INTO STRICT u;
  IF u.used_bytes=0 AND u.physical_bytes=0 AND u.reserved_bytes=0 AND u.files=0 AND u.reserved_files=0 AND u.resources=0 THEN
    DELETE FROM content.file_usage WHERE owner_kind=p_kind AND owner_id=p_owner AND category=p_category AND stripe=shard;
    RETURN;
  END IF;
  IF p_enforce AND p_kind='account' AND (p_charged+p_reserved>0 OR p_files+p_held>0) THEN
    SELECT * INTO STRICT rule FROM content.file_policy(p_owner,p_category);
    -- Trashed proposals release live quota but continue to consume protected storage.
    -- Apply a separate retained-byte backstop only to new reservations, never to review or erasure.
    IF p_category='gallery_pending' AND p_reserved>0 AND rule.mode='enforce'
       AND u.physical_bytes+u.reserved_bytes>rule.limit_bytes*4 THEN
      RAISE EXCEPTION 'Pending display storage exceeded' USING ERRCODE='RZ413';
    END IF;
    IF rule.mode='enforce' AND
      ((p_charged+p_reserved>0 AND u.charged_bytes+u.reserved_bytes>rule.limit_bytes) OR
       (p_files+p_held>0 AND u.files+u.reserved_files>rule.limit_files)) THEN
      RAISE EXCEPTION 'File quota exceeded' USING ERRCODE='RZ413';
    END IF;
  END IF;
END $$;


--
-- Name: adjust_interactive_balance(uuid, integer, integer, integer, integer, integer); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.adjust_interactive_balance(who uuid, bytes integer, versions_delta integer, uploads_delta integer, pending_delta integer, provider_delta integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE b content.interactive_balance;
BEGIN
  IF (bytes,versions_delta,uploads_delta,pending_delta,provider_delta)=(0,0,0,0,0) THEN RETURN; END IF;
  INSERT INTO content.interactive_balance(owner_id) VALUES(who)
    ON CONFLICT(owner_id) DO UPDATE SET owner_id=EXCLUDED.owner_id;
  UPDATE content.interactive_balance SET byte_count=byte_count+bytes,versions=versions+versions_delta,
    uploads=uploads+uploads_delta,pending=pending+pending_delta,provider_bytes=provider_bytes+provider_delta
    WHERE owner_id=who RETURNING * INTO STRICT b;
  IF greatest(b.byte_count,b.provider_bytes)>2147483648 OR b.versions>1024 OR b.uploads>32 OR b.pending>64 THEN
    RAISE EXCEPTION 'Interactive Post capacity exceeded' USING ERRCODE='RZ413';
  ELSIF (b.byte_count,b.versions,b.uploads,b.pending,b.provider_bytes)=(0,0,0,0,0) THEN
    DELETE FROM content.interactive_balance WHERE owner_id=who;
  END IF;
END $$;


--
-- Name: adjust_page_engagement(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.adjust_page_engagement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    home integer := COALESCE(NEW.route, OLD.route);
    page_key uuid := COALESCE(NEW.page_id, OLD.page_id);
    bucket smallint := get_byte(uuid_send(COALESCE(NEW.comment_id, OLD.comment_id)), 15) % 32;
    visible_delta integer := 0;
BEGIN
    IF TG_OP <> 'DELETE' THEN
        visible_delta := (NOT NEW.hidden)::integer;
    END IF;
    IF TG_OP <> 'INSERT' THEN
        visible_delta := visible_delta - (NOT OLD.hidden)::integer;
    END IF;
    IF visible_delta > 0 THEN
        INSERT INTO content.page_engagement AS counts (route, page_id, shard, comments)
        VALUES (home, page_key, bucket, 1)
        ON CONFLICT (route, page_id, shard) DO UPDATE SET comments = counts.comments + 1;
    ELSIF visible_delta < 0 THEN
        UPDATE content.page_engagement SET comments = comments - 1
        WHERE route = home AND page_id = page_key AND shard = bucket;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Missing Page engagement counter';
        END IF;
    END IF;
    RETURN NULL;
END;
$$;


--
-- Name: adjust_subject_balance(uuid, text, text, bigint, bigint, bigint, bigint, bigint, boolean, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.adjust_subject_balance(p_id uuid, p_type text, p_purpose text, p_used bigint, p_reserved bigint, p_files bigint, p_held bigint, p_size bigint, p_enforce boolean, p_check_total boolean DEFAULT true) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE k text; b content.file_subject_balance; policy record; rule jsonb;
  growth boolean := p_enforce AND (p_used+p_reserved>0 OR p_files+p_held>0);
BEGIN
  IF (p_used,p_reserved,p_files,p_held)=(0,0,0,0) THEN RETURN; END IF;
  IF growth THEN
    SELECT * INTO policy FROM content.file_subject_limits(p_type,p_id);
    IF NOT FOUND OR policy.limits->p_purpose IS NULL THEN
      RAISE EXCEPTION 'Unsupported display use' USING ERRCODE='RZ400';
    END IF;
    rule:=policy.limits->p_purpose;
  END IF;
  FOREACH k IN ARRAY ARRAY['total',p_purpose] LOOP
    INSERT INTO content.file_subject_balance(subject_id,purpose) VALUES(p_id,k)
      ON CONFLICT(subject_id,purpose) DO NOTHING;
    UPDATE content.file_subject_balance SET used_bytes=used_bytes+p_used,reserved_bytes=reserved_bytes+p_reserved,
      files=files+p_files,reserved_files=reserved_files+p_held
      WHERE subject_id=p_id AND purpose=k RETURNING * INTO STRICT b;
    IF growth THEN
      IF (k='total' AND p_check_total AND b.used_bytes+b.reserved_bytes>policy.limit_bytes) OR
        (k<>'total' AND (b.used_bytes+b.reserved_bytes>(rule->>'limitBytes')::bigint
          OR b.files+b.reserved_files>(rule->>'limitFiles')::bigint OR p_size>(rule->>'maxFileBytes')::bigint)) THEN
        RAISE EXCEPTION 'Subject display allowance exceeded' USING ERRCODE='RZ413';
      END IF;
    END IF;
    IF b.used_bytes=0 AND b.reserved_bytes=0 AND b.files=0 AND b.reserved_files=0 THEN
      DELETE FROM content.file_subject_balance WHERE subject_id=p_id AND purpose=k;
    END IF;
  END LOOP;
END $$;


--
-- Name: advance_hosted_version_head(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.advance_hosted_version_head() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.route IS DISTINCT FROM OLD.route OR
     NEW.catalogue_id IS DISTINCT FROM OLD.catalogue_id OR
     NEW.generation_id IS DISTINCT FROM OLD.generation_id OR
     NEW.generation_kind IS DISTINCT FROM OLD.generation_kind OR
     NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Hosted version identity is immutable' USING ERRCODE = '23514';
  END IF;

  IF NEW.retirement_claimed IS DISTINCT FROM OLD.retirement_claimed THEN
    IF OLD.retirement_claimed OR NOT NEW.retirement_claimed OR NEW.head_sequence<>OLD.head_sequence OR
       NOT EXISTS (
         SELECT 1 FROM content.hosted_version_candidate_cleanup cleanup
         JOIN content.hosted_publication_staging stage
           USING (route,catalogue_id,stage_id)
         JOIN content.hosted_publication_staging_seal seal
           USING (route,catalogue_id,stage_id)
         JOIN content.hosted_version_release_candidate candidate
           USING (route,catalogue_id,stage_id)
         WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
           AND cleanup.generation_id=OLD.generation_id AND cleanup.terminal_status IN ('expired','cancelled')
           AND cleanup.phase='nodes' AND NOT cleanup.cleanup_active AND cleanup.completed_at IS NULL
           AND cleanup.owner_epoch=stage.owner_epoch AND cleanup.owner_epoch=candidate.owner_epoch
           AND stage.initiator_account_id=candidate.initiator_account_id
           AND stage.mode=candidate.mode AND stage.mode IN ('whole','selection')
           AND stage.status=cleanup.terminal_status AND stage.sealed_at IS NOT NULL
           AND (stage.status='expired' OR stage.expires_at<=clock_timestamp())
           AND stage.source_revision_id=stage.expected_head_revision_id
           AND stage.source_revision_id=candidate.source_revision_id
           AND stage.expected_head_revision_id=candidate.expected_head_revision_id
           AND stage.expected_publication_id IS NOT DISTINCT FROM candidate.expected_publication_id
           AND stage.input_version=seal.input_version AND candidate.input_version=seal.input_version
           AND stage.candidate_count=seal.candidate_count
           AND candidate.source_candidate_count=seal.candidate_count
           AND stage.sealed_at=seal.sealed_at AND candidate.source_sealed_at=seal.sealed_at
           AND (stage.mode='whole' OR stage.input_frozen_version=stage.input_version)
           AND candidate.status='retiring' AND candidate.generation_id IS NULL
       ) THEN
      RAISE EXCEPTION 'Hosted version retirement claim is invalid' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.retirement_claimed OR NEW.head_sequence<>OLD.head_sequence+1 THEN
    RAISE EXCEPTION 'Hosted version head cannot advance after retirement or skip a sequence'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: advance_manuscript_estimate(integer, uuid, uuid, uuid, uuid, uuid, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.advance_manuscript_estimate(home integer, book uuid, previous_publication uuid, publication uuid, doc uuid, previous_revision uuid, revision uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE
  selection uuid;
BEGIN
  UPDATE content.hosted_manuscript_estimate SET publication_id=publication
  WHERE route=home AND catalogue_id=book AND publication_id=previous_publication
  RETURNING selection_id INTO selection;
  IF NOT FOUND THEN RETURN false; END IF;
  IF previous_revision=revision THEN RETURN true; END IF;

  IF previous_revision IS NOT NULL THEN
    UPDATE content.hosted_manuscript_pin SET uses=uses-1
    WHERE route=home AND catalogue_id=book AND document_id=doc AND revision_id=previous_revision
      AND selection_id=selection AND uses>0;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Missing previous canonical manuscript pin' USING ERRCODE='23514';
    END IF;
  END IF;
  INSERT INTO content.hosted_manuscript_pin AS p
    (route,catalogue_id,document_id,revision_id,selection_id,uses,restricted,counted)
  VALUES (home,book,doc,revision,selection,1,false,false)
  ON CONFLICT (route,catalogue_id,selection_id,document_id,revision_id)
  DO UPDATE SET uses=p.uses+1,restricted=false;
  PERFORM content.refresh_hosted_manuscript_count(home,book,doc);
  IF previous_revision IS NOT NULL THEN
    DELETE FROM content.hosted_manuscript_pin
    WHERE route=home AND catalogue_id=book AND selection_id=selection
      AND document_id=doc AND revision_id=previous_revision AND uses=0;
  END IF;
  RETURN true;
END;
$$;


--
-- Name: advance_review_census_source_frontier(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.advance_review_census_source_frontier() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  source_route integer;
BEGIN
  IF TG_OP='UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME='thread' THEN
    IF TG_OP='INSERT' AND NEW.kind<>'review' THEN RETURN NULL; END IF;
    IF TG_OP='DELETE' AND OLD.kind<>'review' THEN RETURN NULL; END IF;
    IF TG_OP='UPDATE' AND NEW.kind<>'review' AND OLD.kind<>'review' THEN RETURN NULL; END IF;
  ELSIF TG_TABLE_NAME='board' THEN
    IF TG_OP='INSERT' AND NEW.purpose<>'reviews' THEN RETURN NULL; END IF;
    IF TG_OP='DELETE' AND OLD.purpose<>'reviews' THEN RETURN NULL; END IF;
    IF TG_OP='UPDATE' AND NEW.purpose<>'reviews' AND OLD.purpose<>'reviews' THEN RETURN NULL; END IF;
  ELSIF TG_TABLE_NAME='post' THEN
    IF NOT EXISTS (
      SELECT 1 FROM content.thread t
      WHERE t.route=COALESCE(NEW.route,OLD.route)
        AND t.thread_id=COALESCE(NEW.thread_id,OLD.thread_id) AND t.kind='review'
        AND t.first_post_id=COALESCE(NEW.post_id,OLD.post_id)
    ) THEN RETURN NULL; END IF;
  END IF;
  source_route := COALESCE(NEW.route,OLD.route)/16*16;
  INSERT INTO content.review_census_source_frontier(route,revision) VALUES(source_route,1)
  ON CONFLICT(route) DO UPDATE SET revision=content.review_census_source_frontier.revision+1;
  IF TG_OP='UPDATE' AND OLD.route/16<>NEW.route/16 THEN
    INSERT INTO content.review_census_source_frontier(route,revision) VALUES(OLD.route/16*16,1)
    ON CONFLICT(route) DO UPDATE SET revision=content.review_census_source_frontier.revision+1;
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: board_thread_active_rank(integer, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.board_thread_active_rank(p_score integer, p_activity_at timestamp with time zone, p_at timestamp with time zone) RETURNS double precision
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT CASE
    WHEN p_activity_at < p_at - INTERVAL '7 days' THEN 0::double precision
    ELSE log(greatest(2::numeric, p_score::numeric + 2)::double precision)
      / power(greatest(0::double precision, extract(epoch FROM (p_at - p_activity_at)) / 3600.0) + 2.0, 1.8)
  END
$$;


--
-- Name: bump_manuscript_revision_authority(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.bump_manuscript_revision_authority() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM core.bump_publication_authority(NEW.route / 16);
  RETURN NEW;
END;
$$;


--
-- Name: bump_reaction_liked_version(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.bump_reaction_liked_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_liked boolean := false;
  new_liked boolean := false;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    old_liked := OLD.target_kind = 'subject' AND OLD.kind IN ('like', 'love');
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_liked := NEW.target_kind = 'subject' AND NEW.kind IN ('like', 'love');
  END IF;
  IF TG_OP = 'UPDATE' AND
    ROW(OLD.route, OLD.actor_account_id, OLD.target_kind, OLD.target_route, OLD.target_id, OLD.kind)
      IS NOT DISTINCT FROM
    ROW(NEW.route, NEW.actor_account_id, NEW.target_kind, NEW.target_route, NEW.target_id, NEW.kind) THEN
    RETURN NULL;
  END IF;
  IF old_liked THEN
    INSERT INTO content.reaction_liked_version AS stored (route, actor_account_id, version)
    VALUES (OLD.route, OLD.actor_account_id, 1)
    ON CONFLICT (route, actor_account_id) DO UPDATE SET version = stored.version + 1;
  END IF;
  IF new_liked AND (NOT old_liked OR
    ROW(NEW.route, NEW.actor_account_id) IS DISTINCT FROM ROW(OLD.route, OLD.actor_account_id)) THEN
    INSERT INTO content.reaction_liked_version AS stored (route, actor_account_id, version)
    VALUES (NEW.route, NEW.actor_account_id, 1)
    ON CONFLICT (route, actor_account_id) DO UPDATE SET version = stored.version + 1;
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: discard_author_erasure_checkpoint(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.discard_author_erasure_checkpoint() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Operation identity admits these transitions only after native terminal proof.
  IF NEW.terminal_proof IS NOT NULL OR NEW.initiator_account_id IS NULL OR NEW.author_account_id IS NULL THEN
    DELETE FROM content.author_erasure_checkpoint WHERE route=OLD.route AND operation_id=OLD.operation_id;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: drive_begin(uuid, uuid, jsonb, uuid, uuid, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_begin(p_owner uuid, p_principal uuid, p_data jsonb, p_new uuid, p_file uuid, p_at timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE parent content.drive_owned; old_file content.drive_owned; dest uuid:=(p_data->>'parentId')::uuid;
 project uuid; rev bigint:=(p_data#>>'{replace,revision}')::bigint; item uuid;
BEGIN
  parent:=content.drive_destination(p_owner,dest);
  project:=CASE WHEN parent.kind='project' THEN dest ELSE parent.project_id END;
  IF rev IS NOT NULL THEN
    old_file:=content.drive_require(p_owner,(p_data#>>'{replace,id}')::uuid,rev);
    IF old_file.kind<>'file' OR old_file.trashed_at IS NOT NULL OR old_file.parent_id IS DISTINCT FROM dest OR
       old_file.name<>p_data->>'name' THEN RAISE EXCEPTION 'Replacement mismatch' USING ERRCODE='RZ409'; END IF;
  END IF;
  item:=COALESCE(old_file.id,p_file);
  IF EXISTS (SELECT 1 FROM content.drive_version WHERE owner_id=p_owner AND state='staged' LIMIT 1 OFFSET 31)
    THEN RAISE EXCEPTION 'Too many simultaneous transfers' USING ERRCODE='RZ409'; END IF;
  INSERT INTO content.drive_version(id,route,file_id,resource_id,category,parent_id,name,replacing,
      owner_id,contributor_id,size_bytes,sha256,created_at,state,due)
    VALUES(p_new,COALESCE(old_file.route,parent.route,get_byte(uuid_send(p_new),10)*256+get_byte(uuid_send(p_new),11)),
      item,COALESCE(project,item),COALESCE(parent.category,'drive'),dest,p_data->>'name',rev,p_owner,
      NULLIF(p_principal,p_owner),(p_data->>'bytes')::bigint,p_data->>'sha256',p_at,'staged',p_at+interval '1 day');
  RETURN p_new;
END $$;


--
-- Name: drive_decision(uuid, uuid, text, jsonb, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_decision(p_actor uuid, p_principal uuid, p_op text, p_data jsonb, p_at timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE n content.drive_owned; l content.drive_link; accepted boolean:=(p_data->>'accept')::boolean;
BEGIN
  SELECT * INTO l FROM content.drive_link WHERE id=(p_data->>'id')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing offer' USING ERRCODE='RZ404'; END IF;
  IF p_op IN ('review','decide') THEN
    PERFORM 1 FROM access.account WHERE account_id=l.owner_id AND state='active' AND NOT authn_fenced
      AND route=get_byte(uuid_send(l.owner_id),10)*256+get_byte(uuid_send(l.owner_id),11) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable issuer' USING ERRCODE='RZ404'; END IF;
  END IF;
  IF p_op='review' THEN
    IF l.state<>'pending' OR l.kind<>'release' OR p_principal=l.owner_id OR p_principal=l.principal_id
       OR content.drive_link_json(l,p_actor,'review',p_at) IS NULL
       OR NOT EXISTS(SELECT FROM content.drive_version WHERE id=l.version_id AND sha256=p_data->>'sha256' AND state='ready' FOR UPDATE)
    THEN RAISE EXCEPTION 'Unavailable proposal' USING ERRCODE='RZ404'; END IF;
    UPDATE content.drive_link SET state=CASE WHEN (p_data->>'approve')::boolean THEN 'active' ELSE 'rejected' END,
      reviewer_id=p_actor,reviewed_at=p_at WHERE id=l.id;
  ELSIF p_op='revoke' THEN
    IF l.owner_id<>p_actor OR l.state NOT IN ('pending','active') THEN RAISE EXCEPTION 'Unavailable offer' USING ERRCODE='RZ404'; END IF;
    UPDATE content.drive_link SET state='revoked' WHERE id=l.id;
    IF l.kind='transfer' THEN
      UPDATE content.drive_node SET transfer_id=NULL,revision=revision+1,modified_at=p_at WHERE id=l.node_id AND transfer_id=l.id;
      PERFORM content.drive_record(l.owner_id,l.node_id,'update');
    END IF;
  ELSE
    IF l.kind<>'transfer' OR l.state<>'pending' OR l.recipient_id IS DISTINCT FROM p_actor
      OR content.drive_link_json(l,p_actor,'transfer',p_at) IS NULL THEN RAISE EXCEPTION 'Unavailable transfer' USING ERRCODE='RZ404'; END IF;
    n:=content.drive_require(l.owner_id,l.node_id,NULL,true);
    IF n.transfer_id IS DISTINCT FROM l.id THEN RAISE EXCEPTION 'Stale transfer' USING ERRCODE='RZ409'; END IF;
    IF accepted THEN
      -- One aggregate moves with the root even for a large game. Generation fences
      -- all prior links, including links issued before an eventual return transfer.
      PERFORM content.set_file_resource(n.route,n.category,n.id,'account',p_actor,true,n.generation+1);
      UPDATE content.drive_node SET workspace=p_actor,parent_id=NULL,generation=generation+1 WHERE id=n.id;
      PERFORM content.drive_record(p_actor,n.id,'reset');
    END IF;
    UPDATE content.drive_node SET transfer_id=NULL,revision=revision+1,modified_at=p_at WHERE id=n.id;
    PERFORM content.drive_record(l.owner_id,n.id,CASE WHEN accepted THEN 'reset' ELSE 'update' END);
    UPDATE content.drive_link SET state=CASE WHEN accepted THEN 'accepted' ELSE 'rejected' END WHERE id=l.id;
  END IF;
  RETURN l.id;
END $$;


--
-- Name: drive_node; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.drive_node (
    id uuid NOT NULL,
    route integer NOT NULL,
    workspace uuid NOT NULL,
    parent_id uuid,
    category text NOT NULL,
    kind text NOT NULL,
    name text NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    head_id uuid,
    head_bytes bigint DEFAULT 0 NOT NULL,
    transfer_id uuid,
    modified_at timestamp with time zone NOT NULL,
    trashed_at timestamp with time zone,
    withdrawn_by uuid,
    deletion_id uuid,
    CONSTRAINT drive_node_category_check CHECK ((category = ANY (ARRAY['game'::text, 'model'::text, 'package'::text, 'drive'::text]))),
    CONSTRAINT drive_node_check CHECK ((((trashed_at IS NULL) = (withdrawn_by IS NULL)) AND ((trashed_at IS NULL) = (deletion_id IS NULL)))),
    CONSTRAINT drive_node_check1 CHECK (((kind = 'file'::text) = (head_id IS NOT NULL))),
    CONSTRAINT drive_node_check2 CHECK (((head_bytes >= 0) AND ((kind = 'file'::text) = (head_bytes > 0)))),
    CONSTRAINT drive_node_check3 CHECK (((kind <> 'project'::text) OR ((parent_id IS NULL) AND (category <> 'drive'::text)))),
    CONSTRAINT drive_node_check4 CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT drive_node_kind_check CHECK ((kind = ANY (ARRAY['folder'::text, 'file'::text, 'project'::text]))),
    CONSTRAINT drive_node_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 180)))
);


--
-- Name: drive_owned; Type: VIEW; Schema: content; Owner: -
--

CREATE VIEW content.drive_owned AS
 SELECT n.id,
    n.route,
    n.workspace,
    n.parent_id,
    n.category,
    n.kind,
    n.name,
    n.revision,
    n.generation,
    n.head_id,
    n.head_bytes,
    n.transfer_id,
    n.modified_at,
    n.trashed_at,
    n.withdrawn_by,
    n.deletion_id,
    COALESCE(n.withdrawn_by, p.workspace, n.workspace) AS owner_id,
    p.id AS project_id,
    COALESCE(p.transfer_id, n.transfer_id) AS frozen,
    COALESCE(p.generation, (0)::bigint) AS project_generation
   FROM (content.drive_node n
     LEFT JOIN content.drive_node p ON (((n.workspace = p.id) AND (p.kind = 'project'::text))));


--
-- Name: drive_destination(uuid, uuid, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_destination(p_owner uuid, p_parent uuid, p_child uuid DEFAULT NULL::uuid) RETURNS content.drive_owned
    LANGUAGE plpgsql
    AS $$
DECLARE parent content.drive_owned; cur content.drive_owned; remaining int:=64;
BEGIN
  IF p_parent IS NULL THEN RETURN NULL; END IF;
  parent:=content.drive_require(p_owner,p_parent);
  IF parent.kind='file' OR parent.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'Invalid folder' USING ERRCODE='RZ409'; END IF;
  cur:=parent;
  LOOP
    IF cur.id=p_child OR remaining=0 THEN RAISE EXCEPTION 'Invalid nesting' USING ERRCODE='RZ409'; END IF;
    EXIT WHEN cur.parent_id IS NULL;
    remaining:=remaining-1;
    cur:=content.drive_require(p_owner,cur.parent_id);
  END LOOP;
  RETURN parent;
END $$;


--
-- Name: drive_dispose_node(uuid, uuid, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_dispose_node(p_id uuid, p_owner uuid, p_at timestamp with time zone) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE v uuid;
BEGIN
  PERFORM 1 FROM content.drive_node WHERE id=p_id FOR UPDATE;
  IF NOT EXISTS(SELECT FROM content.drive_owned WHERE id=p_id AND owner_id=p_owner) THEN RETURN false; END IF;
  DELETE FROM content.drive_link WHERE id IN (SELECT id FROM content.drive_link WHERE node_id=p_id ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN false; END IF;
  SELECT id INTO v FROM content.drive_version WHERE file_id=p_id AND state<>'withdrawn' ORDER BY id LIMIT 1;
  IF FOUND THEN
    PERFORM content.drive_dispose_version(v,p_owner,p_at);
    RETURN false;
  END IF;
  DELETE FROM content.file_charge_policy WHERE scope='resource' AND scope_id=p_id
    AND category IN ('game','model','package','drive');
  DELETE FROM content.drive_node WHERE id=p_id;
  RETURN true;
END $$;


--
-- Name: drive_dispose_version(uuid, uuid, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_dispose_version(p_id uuid, p_owner uuid, p_at timestamp with time zone) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE v content.drive_version; remaining integer;
BEGIN
  SELECT * INTO v FROM content.drive_version WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN true; END IF;
  IF v.owner_id IS DISTINCT FROM p_owner AND (v.owner_id IS NOT NULL OR NOT EXISTS(SELECT FROM content.drive_owned WHERE id=v.file_id AND owner_id=p_owner))
    THEN RAISE EXCEPTION 'Drive custody changed' USING ERRCODE='RZ409'; END IF;
  DELETE FROM content.drive_link WHERE id IN (SELECT id FROM content.drive_link WHERE version_id=v.id ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN false; END IF;
  remaining:=greatest(v.next_index-64,0);
  IF v.next_index>0 THEN
    UPDATE content.drive_part SET owner_id=p_owner WHERE version_id=v.id AND part_index>=remaining;
    DELETE FROM content.drive_part WHERE version_id=v.id AND part_index>=remaining;
  END IF;
  IF remaining>0 THEN
    -- Terminal work stays under the account participant. The scheduler sees scratch only.
    UPDATE content.drive_version SET next_index=remaining,hash_state=NULL,
      state=CASE WHEN state='staged' THEN 'removing' ELSE state END,
      due=CASE WHEN state IN ('staged','removing') THEN p_at END WHERE id=v.id;
    RETURN false;
  END IF;
  DELETE FROM content.drive_version WHERE id=v.id;
  RETURN true;
END $$;


--
-- Name: drive_edit(uuid, text, jsonb, uuid, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_edit(p_owner uuid, p_op text, p_data jsonb, p_new uuid, p_at timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE n content.drive_owned; parent content.drive_owned; dest uuid:=(p_data->>'parentId')::uuid;
 title text:=p_data->>'name'; project uuid; target uuid; episode uuid;
  home int:=get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11);
BEGIN
  IF p_op IN ('folder','edit') THEN
    parent:=content.drive_destination(p_owner,dest,(p_data->>'id')::uuid);
    project:=CASE WHEN parent.kind='project' THEN dest ELSE parent.project_id END;
  END IF;
  IF p_op='folder' THEN
    IF p_data?'project' AND dest IS NOT NULL THEN RAISE EXCEPTION 'Projects require root' USING ERRCODE='RZ400'; END IF;
    INSERT INTO content.drive_node(id,route,workspace,parent_id,category,kind,name,modified_at)
      VALUES(p_new,get_byte(uuid_send(p_new),10)*256+get_byte(uuid_send(p_new),11),
        COALESCE(project,p_owner),dest,COALESCE(p_data->>'project',parent.category,'drive'),
        CASE WHEN p_data?'project' THEN 'project' ELSE 'folder' END,title,p_at);
    target:=p_new;
  ELSE
    n:=content.drive_require(p_owner,(p_data->>'id')::uuid,(p_data->>'revision')::bigint);
    target:=n.id;
    IF (p_op='restore')<>(n.trashed_at IS NOT NULL) THEN RAISE EXCEPTION 'Wrong file state' USING ERRCODE='RZ409'; END IF;
    IF p_op='edit' THEN
      IF n.project_id IS DISTINCT FROM project OR (n.kind='project' AND dest IS NOT NULL) THEN
        RAISE EXCEPTION 'Move crosses a project' USING ERRCODE='RZ409';
      END IF;
      -- Reparent only a file or an empty folder. Renaming preserves children of any size.
      IF dest IS DISTINCT FROM n.parent_id AND n.kind='folder' AND EXISTS
         (SELECT FROM content.drive_node WHERE parent_id=n.id AND trashed_at IS NULL) THEN
        RAISE EXCEPTION 'Move children first' USING ERRCODE='RZ409';
      END IF;
      UPDATE content.drive_node SET parent_id=dest,name=title,modified_at=p_at,revision=revision+1 WHERE id=target;
    ELSE
      IF p_op='restore' THEN
        IF NOT core.consume_trash(home,p_owner,'drive_node',target::text,n.deletion_id,p_at)
          THEN RAISE EXCEPTION 'Unavailable item' USING ERRCODE='RZ404'; END IF;
        PERFORM content.drive_destination(p_owner,n.parent_id,target);
      ELSIF EXISTS (SELECT FROM content.drive_node WHERE parent_id=target AND trashed_at IS NULL) OR
        EXISTS (SELECT FROM content.drive_version WHERE parent_id=target AND state='staged') OR
        EXISTS (SELECT FROM content.drive_version WHERE file_id=target AND state='staged') THEN
        RAISE EXCEPTION 'Nonempty folder or unfinished uploads' USING ERRCODE='RZ409';
      END IF;
      IF p_op='trash' THEN
        episode:=core.register_trash(home,p_owner,'drive_node',target::text,n.parent_id::text,p_at,p_new);
      END IF;
      UPDATE content.drive_node SET trashed_at=CASE WHEN p_op='trash' THEN p_at END,
        withdrawn_by=CASE WHEN p_op='trash' THEN p_owner END,deletion_id=episode,
        generation=generation+1,modified_at=p_at,revision=revision+1 WHERE id=target;
      IF n.kind='file' THEN
        SELECT * INTO STRICT n FROM content.drive_owned WHERE id=target;
        PERFORM content.drive_meter(n,false,p_op='restore');
      ELSIF n.kind='project' THEN
        -- Cancelled transfers can still carry physical scratch under an otherwise empty project.
        PERFORM content.set_file_resource(n.route,n.category,n.id,'account',p_owner,true,n.generation+1);
      END IF;
    END IF;
  END IF;
  PERFORM content.drive_record(p_owner,target,CASE WHEN p_op='trash' THEN 'remove' ELSE 'update' END);
  RETURN target;
END $$;


--
-- Name: drive_erase(uuid, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_erase(p_account uuid, p_at timestamp with time zone) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE k uuid; child uuid; l content.drive_link;
BEGIN
  SELECT id INTO k FROM content.drive_version WHERE owner_id=p_account ORDER BY id LIMIT 1;
  IF FOUND THEN
    PERFORM content.drive_dispose_version(k,p_account,p_at);
    RETURN true;
  END IF;
  SELECT id INTO k FROM content.drive_node WHERE withdrawn_by=p_account ORDER BY id LIMIT 1;
  IF FOUND THEN
    PERFORM content.drive_dispose_node(k,p_account,p_at);
    RETURN true;
  END IF;
  SELECT id INTO k FROM content.drive_node WHERE workspace=p_account AND trashed_at IS NULL ORDER BY id LIMIT 1;
  IF FOUND THEN
    SELECT id INTO child FROM content.drive_node WHERE workspace=k AND trashed_at IS NULL ORDER BY id LIMIT 1;
    PERFORM content.drive_dispose_node(COALESCE(child,k),p_account,p_at);
    RETURN true;
  END IF;
  SELECT * INTO l FROM content.drive_link WHERE recipient_id=p_account ORDER BY id LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    IF l.kind='transfer' AND l.state='pending' THEN
      UPDATE content.drive_node SET transfer_id=NULL,revision=revision+1 WHERE id=l.node_id AND transfer_id=l.id;
      IF FOUND THEN PERFORM content.drive_record(l.owner_id,l.node_id,'update'); END IF;
    END IF;
    DELETE FROM content.drive_link WHERE id=l.id;
    RETURN true;
  END IF;
  DELETE FROM content.drive_link WHERE id IN (SELECT id FROM content.drive_link WHERE owner_id=p_account ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN true; END IF;
  UPDATE content.drive_link SET reviewer_id=NULL WHERE id IN (SELECT id FROM content.drive_link WHERE reviewer_id=p_account ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN true; END IF;
  UPDATE content.drive_link SET principal_id=NULL WHERE id IN (SELECT id FROM content.drive_link WHERE principal_id=p_account ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN true; END IF;
  UPDATE content.drive_version SET contributor_id=NULL WHERE id IN (SELECT id FROM content.drive_version WHERE contributor_id=p_account ORDER BY id LIMIT 64);
  IF FOUND THEN RETURN true; END IF;
  DELETE FROM content.drive_change WHERE owner_id=p_account AND seq IN (
    SELECT seq FROM content.drive_change WHERE owner_id=p_account ORDER BY seq LIMIT 128);
  IF FOUND THEN RETURN true; END IF;
  DELETE FROM content.drive_clock WHERE owner_id=p_account;
  IF FOUND THEN RETURN true; END IF;
  DELETE FROM content.file_charge_policy WHERE scope='account' AND scope_id=p_account;
  IF FOUND THEN RETURN true; END IF;
  DELETE FROM content.file_policy_rule WHERE account_id=p_account;
  RETURN FOUND;
END $$;


--
-- Name: drive_finish(uuid, text, uuid, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_finish(p_owner uuid, p_op text, p_id uuid, p_at timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE v content.drive_version; n content.drive_owned; same uuid; project uuid;
BEGIN
  SELECT * INTO v FROM content.drive_version WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable version' USING ERRCODE='RZ404'; END IF;
  IF p_op='removeVersion' THEN
    n:=content.drive_require(p_owner,v.file_id);
    IF v.state<>'ready' OR n.head_id=v.id OR n.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'Cannot retire this version' USING ERRCODE='RZ409'; END IF;
    UPDATE content.drive_version SET state='withdrawn',owner_id=p_owner,delivery_generation=delivery_generation+1,
      release_count=0,release_file_generation=0,release_project_generation=0,
      deletion_id=core.register_trash(get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11),
        p_owner,'drive_version',p_id::text,n.id::text,p_at,NULL) WHERE id=p_id;
    PERFORM content.drive_record(p_owner,n.id,'update');
    RETURN p_id;
  END IF;
  IF v.owner_id IS DISTINCT FROM p_owner OR v.state<>'staged' THEN RAISE EXCEPTION 'Unavailable upload' USING ERRCODE='RZ404'; END IF;
  IF p_op='cancel' THEN
    UPDATE content.drive_version SET state='removing',due=p_at WHERE id=p_id;
    RETURN p_id;
  END IF;
  IF v.due<=p_at OR v.next_index<>(v.size_bytes+1048575)/1048576 OR v.hash_state IS NOT NULL THEN
    RAISE EXCEPTION 'Unverified file' USING ERRCODE='RZ409';
  END IF;
  PERFORM content.drive_destination(p_owner,v.parent_id);
  project:=CASE WHEN v.resource_id<>v.file_id THEN v.resource_id END;
  IF v.replacing IS NULL THEN
    INSERT INTO content.drive_node(id,route,workspace,parent_id,category,kind,name,head_id,head_bytes,modified_at)
     VALUES(v.file_id,v.route,COALESCE(project,p_owner),v.parent_id,v.category,'file',v.name,v.id,v.size_bytes,p_at);
  ELSE
    n:=content.drive_require(p_owner,v.file_id,v.replacing);
    IF n.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'Trashed file' USING ERRCODE='RZ409'; END IF;
    SELECT id INTO same FROM content.drive_version
      WHERE file_id=v.file_id AND state='ready' AND sha256=v.sha256 AND size_bytes=v.size_bytes LIMIT 1;
    UPDATE content.drive_node SET head_id=COALESCE(same,p_id),head_bytes=v.size_bytes,revision=revision+1,modified_at=p_at WHERE id=n.id;
  END IF;
  IF same IS NULL THEN
    UPDATE content.drive_version SET state='ready',owner_id=NULL,due=NULL WHERE id=p_id;
  ELSE
    UPDATE content.drive_version SET state='removing',due=p_at WHERE id=p_id;
  END IF;
  PERFORM content.drive_record(p_owner,v.file_id,'update');
  RETURN COALESCE(same,p_id);
END $$;


--
-- Name: drive_granted(uuid, text, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_granted(p_account uuid, p_action text, p_at timestamp with time zone) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT EXISTS(SELECT FROM access.resource_grant WHERE route=0
   AND resource_id='00000000-0000-8000-8000-000000000000'
   AND subject_kind='identity' AND subject_id=p_account AND subject_role=''
   AND action='gate:drive_'||p_action AND valid @> p_at)
$$;


--
-- Name: drive_link; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.drive_link (
    id uuid NOT NULL,
    node_id uuid NOT NULL,
    version_id uuid,
    owner_id uuid NOT NULL,
    principal_id uuid,
    generation bigint NOT NULL,
    project_generation bigint NOT NULL,
    version_generation bigint,
    kind text NOT NULL,
    state text NOT NULL,
    recipient_id uuid,
    expires_at timestamp with time zone,
    anonymous boolean DEFAULT false NOT NULL,
    release jsonb,
    name text NOT NULL,
    reviewer_id uuid,
    reviewed_at timestamp with time zone,
    CONSTRAINT drive_link_check CHECK (((kind = 'release'::text) = (recipient_id IS NULL))),
    CONSTRAINT drive_link_check1 CHECK (((kind = 'transfer'::text) OR (version_id IS NOT NULL))),
    CONSTRAINT drive_link_check2 CHECK (((kind = 'release'::text) = (release IS NOT NULL))),
    CONSTRAINT drive_link_check3 CHECK (((NOT anonymous) OR (kind = 'release'::text))),
    CONSTRAINT drive_link_check4 CHECK (((expires_at IS NULL) OR (kind = 'share'::text))),
    CONSTRAINT drive_link_kind_check CHECK ((kind = ANY (ARRAY['share'::text, 'transfer'::text, 'release'::text]))),
    CONSTRAINT drive_link_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'active'::text, 'revoked'::text, 'accepted'::text, 'rejected'::text])))
);


--
-- Name: drive_link_json(content.drive_link, uuid, text, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_link_json(l content.drive_link, p_account uuid, p_access text, p_at timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    AS $$
DECLARE n content.drive_owned; v content.drive_version; r content.file_resource; mine boolean;
BEGIN
  mine:=p_account IS NOT NULL AND p_account=l.owner_id AND p_access='owner';
  IF l.state IN ('revoked','rejected','accepted') OR l.expires_at<=p_at OR NOT content.drive_live(l.owner_id) THEN RETURN NULL; END IF;
  SELECT * INTO n FROM content.drive_owned WHERE id=l.node_id AND owner_id=l.owner_id AND trashed_at IS NULL
    AND generation=l.generation AND project_generation=l.project_generation;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF NOT mine THEN
    IF NOT content.drive_granted(l.owner_id,CASE l.kind WHEN 'release' THEN 'publish' ELSE l.kind END,p_at) THEN RETURN NULL; END IF;
    IF l.kind='release' THEN
      IF l.state='pending' THEN
        IF p_access<>'review' OR p_account IS NULL OR p_account=l.owner_id OR p_account=l.principal_id THEN RETURN NULL; END IF;
      ELSIF p_access='guest' THEN
        IF NOT l.anonymous OR NOT content.drive_granted(l.owner_id,'anonymous',p_at) THEN RETURN NULL; END IF;
      ELSIF p_access<>'download' OR p_account IS NULL THEN RETURN NULL; END IF;
    ELSIF l.recipient_id IS DISTINCT FROM p_account OR p_account IS NULL OR
       (l.kind='share' AND p_access<>'download') OR (l.kind='transfer' AND p_access<>'transfer') THEN RETURN NULL;
    END IF;
  END IF;
  IF l.version_id IS NOT NULL THEN
    SELECT * INTO v FROM content.drive_version WHERE id=l.version_id AND file_id=n.id AND state='ready'
      AND (l.kind='transfer' OR delivery_generation=l.version_generation);
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  IF l.kind='transfer' THEN
    IF n.transfer_id IS DISTINCT FROM l.id THEN RETURN NULL; END IF;
    SELECT * INTO r FROM content.file_resource WHERE route=n.route AND category=n.category AND resource_id=n.id;
  END IF;
  RETURN jsonb_build_object('id',l.id,'nodeId',n.id,'name',l.name,'kind',l.kind,'state',l.state,
    'version',content.drive_version_json(v),'transferBytes',CASE WHEN l.kind='transfer' THEN COALESCE(r.used_bytes,0) END,
    'transferFiles',CASE WHEN l.kind='transfer' THEN COALESCE(r.files,0) END,'anonymous',l.anonymous,
    'senderId',CASE WHEN l.kind<>'release' THEN l.owner_id END,'recipientId',l.recipient_id,'expiresAt',l.expires_at,'release',l.release);
END $$;


--
-- Name: drive_live(uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_live(p_account uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
 SELECT EXISTS(SELECT FROM access.account WHERE account_id=p_account
   AND route=get_byte(uuid_send(p_account),10)*256+get_byte(uuid_send(p_account),11)
   AND state='active' AND NOT authn_fenced)
$$;


--
-- Name: drive_lookup(uuid, text, text, uuid, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_lookup(p_owner uuid, p_access text, p_op text, p_id uuid, p_at timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    AS $$
BEGIN
  IF p_op='get' THEN
    RETURN (SELECT content.drive_node_json(n) FROM content.drive_owned n
       WHERE n.id=p_id AND n.owner_id=p_owner AND (n.trashed_at IS NULL OR
         core.trash_until(get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11),
           'drive_node',n.id,n.deletion_id)>p_at));
  ELSIF p_op='version' THEN
    RETURN (SELECT content.drive_version_json(v) FROM content.drive_version v JOIN content.drive_owned n ON n.id=v.file_id
      WHERE v.id=p_id AND v.state='ready' AND n.owner_id=p_owner AND n.trashed_at IS NULL);
  ELSIF p_op='status' THEN
    RETURN (SELECT content.drive_upload_json(v) FROM content.drive_version v WHERE v.id=p_id AND v.owner_id=p_owner
      AND v.state='staged' AND v.due>p_at);
  ELSE
    RETURN (SELECT content.drive_link_json(l,p_owner,p_access,p_at) FROM content.drive_link l WHERE l.id=p_id);
  END IF;
END $$;


--
-- Name: drive_measure(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_measure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  v content.drive_version; prev bigint:=0; after_size bigint:=0; phys bigint:=0;
  before_ready int:=0; after_ready int:=0; before_held int:=0; after_held int:=0;
  n content.drive_owned;
  release_delta bigint:=0;
  was_private boolean:=TG_OP<>'INSERT' AND OLD.state='withdrawn';
  now_private boolean:=TG_OP<>'DELETE' AND NEW.state='withdrawn';
BEGIN
  -- A withdrawn version stays with the withdrawing owner even after a file transfer.
  -- Reclassification moves physical bytes between bindings without recording new traffic.
  IF was_private OR now_private THEN
    IF now_private THEN v:=NEW; ELSE v:=OLD; END IF;
    PERFORM content.set_file_usage(v.route,'drive_version',v.id,'account',v.owner_id,v.category,v.id,NULL,0,
      CASE WHEN now_private THEN least(v.size_bytes,v.next_index::bigint*1048576) ELSE 0 END,
      0,0,0,was_private AND (now_private OR TG_OP='DELETE'),p_enforce=>false);
    IF was_private AND (now_private OR TG_OP='DELETE') THEN RETURN NULL; END IF;
  END IF;
  IF TG_OP<>'INSERT' AND NOT was_private THEN
    v:=OLD; prev:=OLD.size_bytes; before_ready:=(OLD.state='ready')::int; before_held:=(OLD.state='staged')::int;
    phys:=-least(OLD.size_bytes,OLD.next_index::bigint*1048576);
  END IF;
  IF TG_OP<>'DELETE' AND NOT now_private THEN
    v:=NEW; after_size:=NEW.size_bytes; after_ready:=(NEW.state='ready')::int; after_held:=(NEW.state='staged')::int;
    phys:=phys+least(NEW.size_bytes,NEW.next_index::bigint*1048576);
  END IF;
  IF before_ready<>after_ready OR OLD.contributor_id IS DISTINCT FROM NEW.contributor_id THEN
    IF before_ready=1 AND OLD.contributor_id IS NOT NULL THEN
      PERFORM content.adjust_file_credit(OLD.contributor_id,OLD.category,-1,-prev);
    END IF;
    IF after_ready=1 AND NEW.contributor_id IS NOT NULL THEN
      PERFORM content.adjust_file_credit(NEW.contributor_id,NEW.category,1,after_size);
    END IF;
  END IF;
  -- Scrubbing credit or adding another release of the same version cannot change usage.
  IF TG_OP='UPDATE' AND OLD.state=NEW.state AND OLD.next_index=NEW.next_index AND
     (OLD.release_count>0,OLD.release_file_generation,OLD.release_project_generation)=
     (NEW.release_count>0,NEW.release_file_generation,NEW.release_project_generation) THEN RETURN NULL; END IF;

  -- Appending and disposing scratch do not pass through drive_require. Protect
  -- a replacement's head against a concurrent completion or release decision.
  -- A staged upload already fences transfer and trash at its destination.
  IF TG_OP<>'INSERT' AND OLD.state IN ('staged','removing') AND (TG_OP='DELETE' OR NEW.state<>'ready') THEN
    IF OLD.state='removing' AND v.resource_id<>v.file_id THEN
      PERFORM 1 FROM content.drive_node WHERE id=v.resource_id FOR SHARE;
    END IF;
    IF v.replacing IS NOT NULL THEN
      PERFORM 1 FROM content.drive_node WHERE id=v.file_id FOR SHARE;
    END IF;
  END IF;
  SELECT * INTO n FROM content.drive_owned WHERE id=v.file_id;
  IF NOT FOUND THEN
    -- A new file has a reservation before the first head creates a node.
    IF v.owner_id IS NULL THEN RAISE EXCEPTION 'Missing drive custody'; END IF;
    n.id:=v.file_id; n.route:=v.route; n.owner_id:=v.owner_id; n.category:=v.category;
    n.generation:=1; n.project_generation:=0; n.project_id:=NULLIF(v.resource_id,v.file_id);
    IF n.project_id IS NOT NULL THEN
      SELECT generation INTO STRICT n.project_generation FROM content.drive_node WHERE id=n.project_id;
    END IF;
  END IF;
  IF before_ready=1 AND OLD.release_count>0 AND OLD.release_file_generation=n.generation AND
     OLD.release_project_generation=n.project_generation THEN release_delta:=-prev; END IF;
  IF after_ready=1 AND NEW.release_count>0 AND NEW.release_file_generation=n.generation AND
     NEW.release_project_generation=n.project_generation THEN release_delta:=release_delta+after_size; END IF;
  INSERT INTO content.drive_balance(file_id) VALUES(v.file_id) ON CONFLICT DO NOTHING;
  UPDATE content.drive_balance SET bytes=bytes+after_size*after_ready-prev*before_ready,physical=physical+phys,
    held=held+after_size*after_held-prev*before_held,versions=versions+after_ready-before_ready,
    released_bytes=release_delta+CASE WHEN release_file_generation=n.generation AND release_project_generation=n.project_generation
                                      THEN released_bytes ELSE 0 END,
    release_file_generation=n.generation,release_project_generation=n.project_generation,
    uploads=uploads+after_held-before_held WHERE file_id=v.file_id;
  -- Reserving, restoring, approving and selecting a new head can change
  -- the charge. A reduced limit must never block revocation or cleanup.
  PERFORM content.drive_meter(n,NOT (was_private OR now_private),
    TG_OP='INSERT' OR (TG_OP='UPDATE' AND (
      (NEW.state='ready' AND (OLD.state<>'ready' OR release_delta>0)) OR
      (OLD.state='staged' AND NEW.state='removing' AND NEW.replacing IS NOT NULL AND NEW.next_index=OLD.next_index))));
  RETURN NULL;
END $$;


--
-- Name: drive_meter(content.drive_owned, boolean, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_meter(n content.drive_owned, p_track_traffic boolean, p_enforce boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  b content.drive_balance;
  h content.drive_version;
  live boolean:=n.trashed_at IS NULL;
  project boolean:=live AND n.project_id IS NOT NULL;
BEGIN
  SELECT * INTO b FROM content.drive_balance WHERE file_id=n.id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  -- Reselecting a retained digest changes the head without creating a ready version.
  -- During terminal erasure the head itself may already be gone.
  IF live AND n.head_id IS NOT NULL THEN
    SELECT * INTO h FROM content.drive_version WHERE id=n.head_id AND file_id=n.id AND state='ready';
  END IF;
  -- Detach private bytes from a transferable project. Restore reacquires current quota.
  PERFORM content.set_file_usage(n.route,'drive',n.id,'account',n.owner_id,n.category,
    CASE WHEN project THEN n.project_id ELSE n.id END,NULL,
    CASE WHEN live THEN b.bytes ELSE 0 END,b.physical,
    CASE WHEN live THEN b.held ELSE 0 END,
    (live AND b.versions>0)::int,(live AND b.versions=0 AND b.uploads>0)::int,p_track_traffic,
    COALESCE(h.size_bytes,0),
    CASE WHEN live AND b.release_file_generation=n.generation AND b.release_project_generation=n.project_generation
         THEN b.released_bytes ELSE 0 END,
    CASE WHEN h.release_count>0 AND h.release_file_generation=n.generation AND h.release_project_generation=n.project_generation
         THEN h.size_bytes ELSE 0 END,
    CASE WHEN project THEN n.project_generation ELSE n.generation END,p_enforce);
  IF b.uploads=0 AND b.versions=0 AND b.physical=0 THEN DELETE FROM content.drive_balance WHERE file_id=n.id; END IF;
END $$;


--
-- Name: drive_node_json(content.drive_owned); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_node_json(n content.drive_owned) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
 SELECT jsonb_build_object('id',n.id,'parentId',n.parent_id,'name',n.name,'kind',n.kind,'category',n.category,
   'projectId',n.project_id,'revision',n.revision,'modifiedAt',n.modified_at,'trashedAt',n.trashed_at,
   'version',(SELECT content.drive_version_json(v) FROM content.drive_version v WHERE v.id=n.head_id))
$$;


--
-- Name: drive_offer(uuid, uuid, text, jsonb, uuid, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_offer(p_owner uuid, p_principal uuid, p_op text, p_data jsonb, p_new uuid, p_at timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE n content.drive_owned; v content.drive_version; target uuid:=(p_data->>'recipientId')::uuid;
  expiry timestamptz:=(p_data->>'expiresAt')::timestamptz; dep uuid;
BEGIN
  IF target=p_owner OR (target IS NOT NULL AND NOT content.drive_live(target)) THEN RAISE EXCEPTION 'Invalid recipient' USING ERRCODE='RZ404'; END IF;
  IF expiry<=p_at OR expiry>p_at+interval '366 days' THEN RAISE EXCEPTION 'Invalid expiry' USING ERRCODE='RZ400'; END IF;
  IF p_op='transfer' THEN
    n:=content.drive_require(p_owner,(p_data->>'id')::uuid,(p_data->>'revision')::bigint);
    IF n.kind='folder' OR n.project_id IS NOT NULL OR n.trashed_at IS NOT NULL OR
       EXISTS (SELECT FROM content.drive_version WHERE resource_id=n.id AND state IN ('staged','removing'))
     THEN RAISE EXCEPTION 'Transfer requires a settled file or project' USING ERRCODE='RZ409'; END IF;
    UPDATE content.drive_node SET transfer_id=p_new,revision=revision+1,modified_at=p_at WHERE id=n.id;
    PERFORM content.drive_record(p_owner,n.id,'update');
  ELSE
    SELECT * INTO v FROM content.drive_version WHERE id=(p_data->>'versionId')::uuid AND state='ready' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing revision' USING ERRCODE='RZ404'; END IF;
    n:=content.drive_require(p_owner,v.file_id);
    IF n.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'File is in trash' USING ERRCODE='RZ404'; END IF;
  END IF;
  IF p_op='publish' THEN
    FOR dep IN SELECT value::uuid FROM jsonb_array_elements_text(p_data->'dependencies') LOOP
      IF NOT EXISTS (SELECT FROM content.drive_link l WHERE l.id=dep AND l.kind='release' AND l.state='active'
       AND content.drive_link_json(l,p_owner,'download',p_at) IS NOT NULL)
      THEN RAISE EXCEPTION 'Unavailable dependency' USING ERRCODE='RZ409'; END IF;
    END LOOP;
  END IF;
  INSERT INTO content.drive_link(id,node_id,version_id,owner_id,principal_id,generation,project_generation,
    version_generation,kind,state,recipient_id,expires_at,anonymous,release,name)
  VALUES(p_new,n.id,COALESCE(v.id,n.head_id),p_owner,p_principal,n.generation,n.project_generation,v.delivery_generation,
    CASE WHEN p_op='publish' THEN 'release' ELSE p_op END,CASE WHEN p_op='share' THEN 'active' ELSE 'pending' END,
    target,expiry,COALESCE((p_data->>'anonymous')::boolean,false),
    CASE WHEN p_op='publish' THEN p_data-'versionId'-'rightsConfirmed'-'anonymous' END,n.name);
  RETURN p_new;
END $$;


--
-- Name: drive_page(uuid, text, jsonb, jsonb, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_page(p_owner uuid, p_op text, p_data jsonb, p_cursor jsonb, p_at timestamp with time zone) RETURNS TABLE(item jsonb, boundary jsonb)
    LANGUAGE plpgsql STABLE
    AS $$
DECLARE
  lo uuid:=COALESCE((p_cursor->>'id')::uuid,'00000000-0000-0000-0000-000000000000');
  hi uuid:=COALESCE((p_cursor->>'id')::uuid,'ffffffff-ffff-ffff-ffff-ffffffffffff');
  folder uuid:=(p_data->>'parentId')::uuid; f uuid:=(p_data->>'fileId')::uuid;
  descending_order boolean:=COALESCE(p_data->>'direction'='desc',false);
  ordering text:=COALESCE(p_data->>'sort','name');
  edge text:=p_cursor->>'key';
  q text:=lower(p_data->>'search'); queue text:=p_data->>'queue'; space uuid:=p_owner;
  scope text:=COALESCE(p_data#>>'{scope,ownerKind}','account');
  target uuid:=COALESCE((p_data#>>'{scope,ownerId}')::uuid,p_owner);
BEGIN
  IF p_op='list' THEN
    IF folder IS NOT NULL THEN
      SELECT CASE WHEN kind='project' THEN id ELSE workspace END INTO space FROM content.drive_owned
        WHERE id=folder AND owner_id=p_owner AND trashed_at IS NULL AND kind<>'file';
      IF NOT FOUND THEN RAISE EXCEPTION 'Unknown folder' USING ERRCODE='RZ404'; END IF;
    END IF;
    IF (p_data->>'trash')::boolean THEN
      IF descending_order THEN
        RETURN QUERY SELECT CASE WHEN core.trash_until(get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11),
          'drive_node',n.id,n.deletion_id)>p_at THEN content.drive_node_json(n) END,jsonb_build_object('id',n.id,'key',n.trashed_at)
          FROM content.drive_owned n WHERE n.workspace=space AND n.withdrawn_by=p_owner AND n.trashed_at IS NOT NULL
            AND (n.trashed_at,n.id)<(COALESCE(edge::timestamptz,'infinity'),hi)
          ORDER BY n.trashed_at DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT CASE WHEN core.trash_until(get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11),
          'drive_node',n.id,n.deletion_id)>p_at THEN content.drive_node_json(n) END,jsonb_build_object('id',n.id,'key',n.trashed_at)
          FROM content.drive_owned n WHERE n.workspace=space AND n.withdrawn_by=p_owner AND n.trashed_at IS NOT NULL
            AND (n.trashed_at,n.id)>(COALESCE(edge::timestamptz,'-infinity'),lo)
          ORDER BY n.trashed_at,n.id LIMIT 25;
      END IF;
    ELSIF q IS NOT NULL THEN
      IF descending_order THEN
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',lower(n.name) COLLATE "C")
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND lower(n.name) COLLATE "C" BETWEEN q AND q||chr(1114111) AND starts_with(lower(n.name),q)
            AND (lower(n.name) COLLATE "C",n.id)<(COALESCE(edge,q||chr(1114111)),hi)
          ORDER BY lower(n.name) COLLATE "C" DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',lower(n.name) COLLATE "C")
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND lower(n.name) COLLATE "C" BETWEEN q AND q||chr(1114111) AND starts_with(lower(n.name),q)
            AND (lower(n.name) COLLATE "C",n.id)>(COALESCE(edge,q),lo)
          ORDER BY lower(n.name) COLLATE "C",n.id LIMIT 25;
      END IF;
    ELSIF ordering='modified' THEN
      IF descending_order THEN
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',n.modified_at)
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND (n.modified_at,n.id)<(COALESCE(edge::timestamptz,'infinity'),hi)
          ORDER BY n.modified_at DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',n.modified_at)
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND (n.modified_at,n.id)>(COALESCE(edge::timestamptz,'-infinity'),lo)
          ORDER BY n.modified_at,n.id LIMIT 25;
      END IF;
    ELSIF ordering='size' THEN
      IF descending_order THEN
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',n.head_bytes)
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND (n.head_bytes,n.id)<(COALESCE(edge::bigint,9223372036854775807),hi)
          ORDER BY n.head_bytes DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',n.head_bytes)
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND (n.head_bytes,n.id)>(COALESCE(edge::bigint,-1),lo)
          ORDER BY n.head_bytes,n.id LIMIT 25;
      END IF;
    ELSE
      IF descending_order THEN
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',lower(n.name) COLLATE "C",'file',n.kind='file')
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND ((n.kind='file'),lower(n.name) COLLATE "C",n.id)<(COALESCE((p_cursor->>'file')::boolean,true),COALESCE(edge,repeat(chr(1114111),541)),hi)
          ORDER BY (n.kind='file') DESC,lower(n.name) COLLATE "C" DESC,n.id DESC LIMIT 25;
      ELSE
        RETURN QUERY SELECT content.drive_node_json(n),jsonb_build_object('id',n.id,'key',lower(n.name) COLLATE "C",'file',n.kind='file')
          FROM content.drive_owned n WHERE n.workspace=space AND n.owner_id=p_owner AND n.trashed_at IS NULL
            AND COALESCE(n.parent_id,n.workspace)=COALESCE(folder,space)
            AND ((n.kind='file'),lower(n.name) COLLATE "C",n.id)>(COALESCE((p_cursor->>'file')::boolean,false),COALESCE(edge,''),lo)
          ORDER BY (n.kind='file'),lower(n.name) COLLATE "C",n.id LIMIT 25;
      END IF;
    END IF;
  ELSIF p_op='versions' THEN
    IF NOT EXISTS (SELECT FROM content.drive_owned WHERE id=f AND owner_id=p_owner AND trashed_at IS NULL) THEN
      RAISE EXCEPTION 'Unavailable file' USING ERRCODE='RZ404'; END IF;
    RETURN QUERY SELECT content.drive_version_json(v),jsonb_build_object('id',v.id) FROM content.drive_version v
      WHERE v.file_id=f AND v.state='ready' AND v.id<hi ORDER BY v.id DESC LIMIT 25;
  ELSIF p_op='uploads' THEN
    RETURN QUERY SELECT CASE WHEN v.due>p_at THEN content.drive_upload_json(v) END,jsonb_build_object('id',v.id)
      FROM content.drive_version v WHERE v.owner_id=p_owner AND v.state='staged' AND v.id<hi ORDER BY v.id DESC LIMIT 25;
  ELSIF p_op='links' THEN
    RETURN QUERY WITH candidates AS MATERIALIZED (
      (SELECT l.* FROM content.drive_link l WHERE queue='sent' AND l.owner_id=p_owner
       AND (f IS NULL OR l.node_id=f) AND l.id<hi ORDER BY l.id DESC LIMIT 25)
      UNION ALL
      (SELECT l.* FROM content.drive_link l WHERE queue='received' AND l.recipient_id=p_owner AND l.id<hi ORDER BY l.id DESC LIMIT 25)
      UNION ALL
      (SELECT l.* FROM content.drive_link l WHERE queue IN ('review','published') AND l.kind='release'
       AND l.state=CASE queue WHEN 'review' THEN 'pending' ELSE 'active' END AND l.id<hi ORDER BY l.id DESC LIMIT 25)
    )
    SELECT CASE WHEN queue='review' AND (l.owner_id=(p_data->>'principal')::uuid OR l.principal_id=(p_data->>'principal')::uuid)
      THEN NULL ELSE content.drive_link_json(l,p_owner,CASE WHEN queue='sent' THEN 'owner' WHEN queue='review' THEN 'review'
          WHEN l.kind='transfer' THEN 'transfer' ELSE 'download' END,p_at) END,jsonb_build_object('id',l.id)
      FROM candidates l ORDER BY l.id DESC LIMIT 25;
  ELSIF p_op='resources' THEN
    RETURN QUERY SELECT jsonb_build_object('category',r.category,'resourceId',r.resource_id,
        'name',CASE WHEN r.category IN ('drive','game','model','package') THEN n.name END,
        'usedBytes',r.used_bytes,'physicalBytes',r.physical_bytes,'reservedBytes',r.reserved_bytes,
        'chargedBytes',r.charged_bytes,'distributionBytes',r.distribution_bytes,'archiveBytes',r.archive_bytes,
        'ruleRevision',r.rule_revision::text,'purpose',r.purpose,'files',r.files,'reservedFiles',r.reserved_files),
        jsonb_build_object('id',r.resource_id,'route',r.route)
      FROM content.file_resource r LEFT JOIN content.drive_owned n ON n.id=r.resource_id AND n.owner_id=r.owner_id
       WHERE r.owner_kind=scope AND r.owner_id=target AND r.category=p_data->>'category'
       AND r.visible AND (r.files>0 OR r.reserved_files>0 OR r.reserved_bytes>0)
       AND (r.resource_id,r.route)>(lo,COALESCE((p_cursor->>'route')::int,-1))
       ORDER BY r.resource_id,r.route LIMIT 25;
  END IF;
END $$;


--
-- Name: drive_record(uuid, uuid, text); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_record(p_owner uuid, p_node uuid, p_op text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE s bigint;
BEGIN
 INSERT INTO content.drive_clock VALUES(p_owner,1)
   ON CONFLICT(owner_id) DO UPDATE SET seq=content.drive_clock.seq+1 RETURNING seq INTO s;
 INSERT INTO content.drive_change VALUES(p_owner,s,p_node,p_op);
 DELETE FROM content.drive_change WHERE owner_id=p_owner AND seq=s-4096;
END $$;


--
-- Name: drive_release_change(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_release_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  root uuid;
  activating boolean:=TG_OP='UPDATE' AND NEW.state='active';
BEGIN
  IF (OLD.state='active')=activating THEN RETURN NULL; END IF;
  SELECT resource_id INTO root FROM content.drive_version WHERE id=OLD.version_id AND file_id=OLD.node_id
    AND delivery_generation=OLD.version_generation AND state='ready' AND
      (activating OR (release_count>0 AND release_file_generation=OLD.generation
        AND release_project_generation=OLD.project_generation)) FOR UPDATE;
  IF FOUND AND root<>OLD.node_id THEN
    PERFORM 1 FROM content.drive_node WHERE id=root AND kind='project' AND workspace=OLD.owner_id
      AND generation=OLD.project_generation FOR SHARE;
  END IF;
  IF FOUND THEN
    PERFORM 1 FROM content.drive_node WHERE id=OLD.node_id AND trashed_at IS NULL AND generation=OLD.generation
      AND workspace=CASE WHEN root=OLD.node_id THEN OLD.owner_id ELSE root END FOR UPDATE;
  END IF;
  IF NOT FOUND THEN
    IF activating THEN RAISE EXCEPTION 'Stale release' USING ERRCODE='RZ404'; END IF;
    RETURN NULL;
  END IF;
  UPDATE content.drive_version SET release_count=
      CASE WHEN release_file_generation=OLD.generation AND release_project_generation=OLD.project_generation
        THEN release_count ELSE 0 END + CASE WHEN activating THEN 1 ELSE -1 END,
    release_file_generation=OLD.generation,release_project_generation=OLD.project_generation
    WHERE id=OLD.version_id;
  RETURN NULL;
END $$;


--
-- Name: drive_require(uuid, uuid, bigint, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_require(p_owner uuid, p_id uuid, p_revision bigint DEFAULT NULL::bigint, p_frozen boolean DEFAULT false) RETURNS content.drive_owned
    LANGUAGE plpgsql
    AS $$
DECLARE n content.drive_owned;
BEGIN
  -- A project transfer serializes with child mutation even when the child
  -- does not need an ancestor walk (trash, version retirement and sharing).
  PERFORM 1 FROM content.drive_node p JOIN content.drive_node c ON c.workspace=p.id
    WHERE c.id=p_id AND p.kind='project' AND p.workspace=p_owner FOR SHARE OF p;
  PERFORM 1 FROM content.drive_node d WHERE d.id=p_id AND (d.withdrawn_by=p_owner OR d.workspace=p_owner OR EXISTS (
      SELECT FROM content.drive_node p WHERE p.id=d.workspace AND p.kind='project' AND p.workspace=p_owner
    )) FOR UPDATE;
  SELECT * INTO n FROM content.drive_owned WHERE id=p_id AND owner_id=p_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unavailable file' USING ERRCODE='RZ404'; END IF;
  IF n.frozen IS NOT NULL AND NOT p_frozen THEN RAISE EXCEPTION 'Transfer pending' USING ERRCODE='RZ409'; END IF;
  IF p_revision IS NOT NULL AND p_revision<>n.revision THEN RAISE EXCEPTION 'Stale revision' USING ERRCODE='RZ412'; END IF;
  RETURN n;
END $$;


--
-- Name: drive_restore(uuid, text, uuid, uuid, timestamp with time zone); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_restore(p_owner uuid, p_kind text, p_id uuid, p_episode uuid, p_at timestamp with time zone) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE n content.drive_owned; v content.drive_version;
  home int:=get_byte(uuid_send(p_owner),10)*256+get_byte(uuid_send(p_owner),11);
BEGIN
  IF p_kind='drive_node' THEN
    n:=content.drive_require(p_owner,p_id);
    IF n.deletion_id IS DISTINCT FROM p_episode THEN RAISE EXCEPTION 'Stale item' USING ERRCODE='RZ404'; END IF;
    RETURN content.drive_edit(p_owner,'restore',jsonb_build_object('id',p_id,'revision',n.revision),NULL,p_at);
  END IF;
  SELECT * INTO v FROM content.drive_version WHERE id=p_id AND state='withdrawn'
    AND owner_id=p_owner AND deletion_id=p_episode FOR UPDATE;
  IF NOT FOUND OR p_kind<>'drive_version' THEN RAISE EXCEPTION 'Unavailable version' USING ERRCODE='RZ404'; END IF;
  n:=content.drive_require(p_owner,v.file_id);
  IF n.trashed_at IS NOT NULL OR EXISTS(SELECT FROM content.drive_version
       WHERE file_id=n.id AND state='ready' AND sha256=v.sha256 AND size_bytes=v.size_bytes)
    THEN RAISE EXCEPTION 'Unavailable destination' USING ERRCODE='RZ409'; END IF;
  IF NOT core.consume_trash(home,p_owner,p_kind,p_id::text,p_episode,p_at)
    THEN RAISE EXCEPTION 'Unavailable version' USING ERRCODE='RZ404'; END IF;
  UPDATE content.drive_version SET state='ready',owner_id=NULL,deletion_id=NULL WHERE id=p_id;
  PERFORM content.drive_record(p_owner,n.id,'update');
  RETURN p_id;
END $$;


--
-- Name: drive_version; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.drive_version (
    id uuid NOT NULL,
    route integer NOT NULL,
    file_id uuid NOT NULL,
    resource_id uuid NOT NULL,
    category text NOT NULL,
    parent_id uuid,
    name text NOT NULL,
    replacing bigint,
    owner_id uuid,
    contributor_id uuid,
    size_bytes bigint NOT NULL,
    sha256 text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    state text NOT NULL,
    deletion_id uuid,
    delivery_generation bigint DEFAULT 1 NOT NULL,
    release_count bigint DEFAULT 0 NOT NULL,
    release_file_generation bigint DEFAULT 0 NOT NULL,
    release_project_generation bigint DEFAULT 0 NOT NULL,
    next_index integer DEFAULT 0 NOT NULL,
    hash_state bytea,
    due timestamp with time zone,
    CONSTRAINT drive_version_check CHECK (((release_count = 0) OR (state = 'ready'::text))),
    CONSTRAINT drive_version_check1 CHECK (((state = 'withdrawn'::text) = (deletion_id IS NOT NULL))),
    CONSTRAINT drive_version_check2 CHECK (((state = ANY (ARRAY['ready'::text, 'withdrawn'::text])) = (due IS NULL))),
    CONSTRAINT drive_version_check3 CHECK (((state = 'ready'::text) = (owner_id IS NULL))),
    CONSTRAINT drive_version_check4 CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT drive_version_release_count_check CHECK ((release_count >= 0)),
    CONSTRAINT drive_version_sha256_check CHECK ((sha256 ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT drive_version_size_bytes_check CHECK (((size_bytes >= 1) AND (size_bytes <= '137438953472'::bigint))),
    CONSTRAINT drive_version_state_check CHECK ((state = ANY (ARRAY['staged'::text, 'ready'::text, 'removing'::text, 'withdrawn'::text])))
);


--
-- Name: drive_upload_json(content.drive_version); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_upload_json(v content.drive_version) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
 SELECT jsonb_build_object('id',v.id,'parentId',v.parent_id,'name',v.name,'sha256',v.sha256,'bytes',v.size_bytes,
   'fileId',CASE WHEN v.replacing IS NULL THEN NULL ELSE v.file_id END,'nextIndex',v.next_index,'expiresAt',v.due)
$$;


--
-- Name: drive_version_json(content.drive_version); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.drive_version_json(v content.drive_version) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
 SELECT CASE WHEN v.id IS NULL OR v.state<>'ready' THEN NULL ELSE
   jsonb_build_object('id',v.id,'fileId',v.file_id,'bytes',v.size_bytes,'sha256',v.sha256,'createdAt',v.created_at) END
$$;


--
-- Name: erase_community_poll_opening(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.erase_community_poll_opening() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  WITH erased AS (
    UPDATE content.community_poll p SET question = NULL
    FROM content.thread t
    WHERE p.route = NEW.route AND p.thread_id = NEW.thread_id AND p.question IS NOT NULL
      AND t.route = NEW.route AND t.thread_id = NEW.thread_id AND t.first_post_id = NEW.post_id
    RETURNING p.route, p.thread_id
  )
  UPDATE content.community_poll_option o SET label = NULL, subject_id = NULL
  FROM erased p
  WHERE (o.route, o.thread_id) = (p.route, p.thread_id);
  RETURN NEW;
END;
$$;


--
-- Name: file_effective_rule(text, uuid, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.file_effective_rule(p_category text, p_owner uuid, p_id uuid) RETURNS bigint
    LANGUAGE sql STABLE
    AS $$
  SELECT COALESCE(
    (SELECT rule_revision FROM content.file_charge_policy WHERE category=p_category AND scope='resource' AND scope_id=p_id),
    (SELECT rule_revision FROM content.file_charge_policy WHERE category=p_category AND scope='account' AND scope_id=p_owner),
    (SELECT rule_revision FROM content.file_charge_policy WHERE category=p_category AND scope='default'
      AND scope_id='00000000-0000-0000-0000-000000000000'),0)
$$;


--
-- Name: file_policy(uuid, text); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.file_policy(p_account uuid, p_category text) RETURNS TABLE(mode text, limit_bytes bigint, limit_files integer, revision bigint, default_revision bigint, overridden boolean)
    LANGUAGE sql STABLE
    AS $$
 SELECT COALESCE(s.mode,d.mode,'observe'),
        CASE WHEN s.revision IS NOT NULL THEN s.limit_bytes ELSE d.limit_bytes END,
        CASE WHEN s.revision IS NOT NULL THEN s.limit_files ELSE d.limit_files END,
        COALESCE(s.revision,d.revision),d.revision,s.revision IS NOT NULL
 FROM (VALUES (1)) AS seed(dummy)
 LEFT JOIN content.file_policy_rule d ON d.category=p_category AND d.account_id IS NULL
 LEFT JOIN content.file_policy_rule s ON s.category=p_category AND s.account_id=p_account
$$;


--
-- Name: file_resource; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_resource (
    route integer NOT NULL,
    category text NOT NULL,
    resource_id uuid NOT NULL,
    owner_kind text NOT NULL,
    owner_id uuid NOT NULL,
    visible boolean DEFAULT true NOT NULL,
    used_bytes bigint DEFAULT 0 NOT NULL,
    physical_bytes bigint DEFAULT 0 NOT NULL,
    reserved_bytes bigint DEFAULT 0 NOT NULL,
    files bigint DEFAULT 0 NOT NULL,
    reserved_files bigint DEFAULT 0 NOT NULL,
    head_bytes bigint DEFAULT 0 NOT NULL,
    released_bytes bigint DEFAULT 0 NOT NULL,
    released_head_bytes bigint DEFAULT 0 NOT NULL,
    release_generation bigint DEFAULT 0 NOT NULL,
    charged_bytes bigint DEFAULT 0 NOT NULL,
    distribution_bytes bigint DEFAULT 0 NOT NULL,
    archive_bytes bigint DEFAULT 0 NOT NULL,
    serial_id bigint NOT NULL,
    pricing_epoch bigint DEFAULT 0 NOT NULL,
    rule_revision bigint DEFAULT 0 NOT NULL,
    undo_batch uuid,
    undo_revision bigint,
    subject_type text,
    purpose text,
    CONSTRAINT file_resource_archive_bytes_check CHECK ((archive_bytes >= 0)),
    CONSTRAINT file_resource_charged_bytes_check CHECK ((charged_bytes >= 0)),
    CONSTRAINT file_resource_check CHECK (((head_bytes >= 0) AND (head_bytes <= used_bytes))),
    CONSTRAINT file_resource_check1 CHECK (((released_bytes >= 0) AND (released_bytes <= used_bytes))),
    CONSTRAINT file_resource_check2 CHECK (((released_head_bytes >= 0) AND (released_head_bytes <= LEAST(head_bytes, released_bytes)))),
    CONSTRAINT file_resource_check3 CHECK (((released_bytes - released_head_bytes) <= (used_bytes - head_bytes))),
    CONSTRAINT file_resource_check4 CHECK ((((charged_bytes + distribution_bytes) + archive_bytes) <= used_bytes)),
    CONSTRAINT file_resource_check5 CHECK (((undo_batch IS NULL) = (undo_revision IS NULL))),
    CONSTRAINT file_resource_check6 CHECK (
CASE
    WHEN (owner_kind = 'subject'::text) THEN ((subject_type IS NOT NULL) AND (purpose IS NOT NULL) AND (((category = 'wiki'::text) AND (purpose = ANY (ARRAY['cover'::text, 'screenshot'::text]))) OR ((category = 'video'::text) AND (purpose = ANY (ARRAY['trailer'::text, 'gameplay'::text])))))
    ELSE ((subject_type IS NULL) AND (purpose IS NULL))
END),
    CONSTRAINT file_resource_distribution_bytes_check CHECK ((distribution_bytes >= 0)),
    CONSTRAINT file_resource_files_check CHECK ((files >= 0)),
    CONSTRAINT file_resource_owner_kind_check CHECK ((owner_kind = ANY (ARRAY['account'::text, 'realm'::text, 'zone'::text, 'subject'::text, 'platform'::text, 'staging'::text]))),
    CONSTRAINT file_resource_physical_bytes_check CHECK ((physical_bytes >= 0)),
    CONSTRAINT file_resource_reserved_bytes_check CHECK ((reserved_bytes >= 0)),
    CONSTRAINT file_resource_reserved_files_check CHECK ((reserved_files >= 0)),
    CONSTRAINT file_resource_used_bytes_check CHECK ((used_bytes >= 0))
);


--
-- Name: file_quote(content.file_resource, bigint); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.file_quote(r content.file_resource, p_revision bigint) RETURNS TABLE(charged bigint, distribution bigint, archive bigint)
    LANGUAGE plpgsql STABLE
    AS $$
DECLARE p content.file_charge_rule; h bigint; past bigint; published_history bigint;
BEGIN
  IF p_revision=0 THEN RETURN QUERY SELECT r.used_bytes,0::bigint,0::bigint; RETURN; END IF;
  SELECT * INTO STRICT p FROM content.file_charge_rule WHERE revision=p_revision;
  h:=r.head_bytes; past:=r.used_bytes-h; published_history:=r.released_bytes-r.released_head_bytes;
  distribution:=0; archive:=0;
  IF p.release_target='distribution' THEN
    distribution:=r.released_head_bytes; h:=h-r.released_head_bytes;
  END IF;
  IF p.history_target='archive' THEN
    archive:=published_history; past:=past-published_history;
  ELSIF p.history_target='distribution' THEN
    distribution:=distribution+published_history; past:=past-published_history;
  END IF;
  charged:=greatest(0,ceil((h::numeric*p.current_percent+past::numeric*p.history_percent)/100)::bigint-p.allowance_bytes);
  RETURN NEXT;
END $$;


--
-- Name: file_charge_rule; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_charge_rule (
    revision bigint NOT NULL,
    current_percent smallint NOT NULL,
    history_percent smallint NOT NULL,
    allowance_bytes bigint NOT NULL,
    release_target text NOT NULL,
    history_target text NOT NULL,
    CONSTRAINT file_charge_rule_allowance_bytes_check CHECK (((allowance_bytes >= 0) AND (allowance_bytes <= '9007199254740991'::bigint))),
    CONSTRAINT file_charge_rule_current_percent_check CHECK (((current_percent >= 0) AND (current_percent <= 100))),
    CONSTRAINT file_charge_rule_history_percent_check CHECK (((history_percent >= 0) AND (history_percent <= 100))),
    CONSTRAINT file_charge_rule_history_target_check CHECK ((history_target = ANY (ARRAY['owner'::text, 'distribution'::text, 'archive'::text]))),
    CONSTRAINT file_charge_rule_release_target_check CHECK ((release_target = ANY (ARRAY['owner'::text, 'distribution'::text])))
);


--
-- Name: file_rule_json(content.file_charge_rule); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.file_rule_json(p content.file_charge_rule) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT jsonb_build_object('currentPercent',(p).current_percent,'historyPercent',(p).history_percent,
    'allowanceBytes',(p).allowance_bytes,'releaseTarget',(p).release_target,'historyTarget',(p).history_target)
$$;


--
-- Name: file_subject_limits(text, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.file_subject_limits(p_type text, p_id uuid) RETURNS TABLE(revision bigint, default_revision bigint, overridden boolean, limit_bytes bigint, limits jsonb)
    LANGUAGE sql STABLE
    AS $$
  SELECT COALESCE(s.revision,d.revision),d.revision,s.revision IS NOT NULL,
    COALESCE(s.limit_bytes,d.limit_bytes),COALESCE(s.limits,d.limits)
  FROM content.file_subject_policy d LEFT JOIN content.file_subject_policy s
    ON s.subject_type=d.subject_type AND s.subject_id=p_id
  WHERE d.subject_type=p_type AND d.subject_id='00000000-0000-0000-0000-000000000000'
$$;


--
-- Name: file_subject_supported(text); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.file_subject_supported(p_type text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT EXISTS(SELECT FROM content.file_subject_policy
     WHERE subject_type=p_type AND subject_id='00000000-0000-0000-0000-000000000000')
$$;


--
-- Name: guard_appeal_parties(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_appeal_parties() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.appellant_account_id IS NULL OR (NEW.outcome IS NOT NULL AND NEW.resolver_account_id IS NULL) THEN
      RAISE EXCEPTION 'New appeal party missing' USING ERRCODE='23514';
    END IF;
  ELSIF (NEW.appellant_account_id IS NOT NULL AND
         (NEW.appellant_account_id, NEW.statement) IS DISTINCT FROM (OLD.appellant_account_id, OLD.statement))
    OR (OLD.outcome IS NOT NULL AND (
         (NEW.outcome, NEW.resolved_at) IS DISTINCT FROM (OLD.outcome, OLD.resolved_at)
         OR (NEW.resolver_account_id IS NOT NULL AND
             (NEW.resolver_account_id, NEW.resolver_statement)
             IS DISTINCT FROM (OLD.resolver_account_id, OLD.resolver_statement))))
    OR (OLD.outcome IS NULL AND NEW.outcome IS NOT NULL AND
         (NEW.appellant_account_id IS NULL OR NEW.resolver_account_id IS NULL)) THEN
    RAISE EXCEPTION 'Invalid appeal party transition' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: guard_author_item(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_author_item() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route,NEW.author_account_id,NEW.item_kind,NEW.item_id,NEW.thread_id,NEW.thread_kind,NEW.created_at)
       IS DISTINCT FROM ROW(OLD.route,OLD.author_account_id,OLD.item_kind,OLD.item_id,OLD.thread_id,OLD.thread_kind,OLD.created_at)
     OR (OLD.hosted_catalogue AND NOT NEW.hosted_catalogue)
     OR ROW(NEW.source_epoch,NEW.source_position)<ROW(OLD.source_epoch,OLD.source_position)
     OR (ROW(NEW.source_epoch,NEW.source_position)=ROW(OLD.source_epoch,OLD.source_position)
         AND NOT (
           (OLD.draft_state='unknown' AND NEW.draft_state<>'unknown')
           OR (NOT OLD.hosted_catalogue AND NEW.hosted_catalogue
             AND ROW(NEW.draft_state,NEW.draft_revision_id,NEW.draft_language)
               IS NOT DISTINCT FROM ROW(OLD.draft_state,OLD.draft_revision_id,OLD.draft_language))
         )) THEN
    RAISE EXCEPTION 'Author item identity, creation time and source watermark cannot regress' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_authored_field(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_authored_field() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.author_account_id IS NULL THEN
      RAISE EXCEPTION 'Authored documents require an author at creation' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND OLD.author_account_id IS NOT NULL AND NEW.author_account_id IS NULL
     AND (to_jsonb(NEW)-'author_account_id')=(to_jsonb(OLD)-'author_account_id')
     AND EXISTS (SELECT FROM access.erasure e JOIN access.account a USING(route,account_id)
       WHERE e.route=get_byte(uuid_send(OLD.author_account_id),10)*256+get_byte(uuid_send(OLD.author_account_id),11)
         AND e.account_id=OLD.author_account_id AND a.state='deleted' AND a.authn_fenced AND e.version=1) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Authored document identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.id, NEW.subject, NEW.anchor, NEW.candidate, NEW.revision, NEW.author_account_id, NEW.body_sha256,
         NEW.licence, NEW.language, NEW.recorded_xid, NEW.recorded_at)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.id, OLD.subject, OLD.anchor, OLD.candidate, OLD.revision, OLD.author_account_id, OLD.body_sha256,
         OLD.licence, OLD.language, OLD.recorded_xid, OLD.recorded_at)
     OR OLD.availability <> 'available' OR NEW.availability <> 'erased' OR NEW.body IS NOT NULL THEN
    RAISE EXCEPTION 'Authored documents are immutable except explicit erasure' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_authored_field_purge(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_authored_field_purge() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Authored field purge source binding is immutable' USING ERRCODE = '23514';
END;
$$;


--
-- Name: guard_blog_revision(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_blog_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE redacted content.blog_revision%ROWTYPE;
BEGIN
  IF TG_OP='DELETE' AND EXISTS (
    SELECT FROM content.page p JOIN content.erasure_fence f ON f.route=p.route AND f.account_id=p.owner_id
    WHERE p.route=OLD.route AND p.page_id=OLD.page_id AND f.closed_at IS NOT NULL
  ) THEN RETURN OLD; END IF;
  IF TG_OP='UPDATE' AND OLD.editor_id IS NOT NULL AND EXISTS (
    SELECT FROM content.erasure_fence f
    WHERE f.route=get_byte(uuid_send(OLD.editor_id),10)*256+get_byte(uuid_send(OLD.editor_id),11)
      AND f.account_id=OLD.editor_id AND f.closed_at IS NOT NULL
  ) THEN
    redacted := OLD;
    redacted.editor_id := NULL;
    redacted.byline := NULL;
    IF NEW IS NOT DISTINCT FROM redacted THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Article revisions are immutable until account erasure' USING ERRCODE='23514';
END;
$$;


--
-- Name: guard_board_thread(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_board_thread() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route, NEW.board_id, NEW.thread_id, NEW.created_at)
     IS DISTINCT FROM ROW(OLD.route, OLD.board_id, OLD.thread_id, OLD.created_at)
     OR ROW(NEW.source_epoch, NEW.source_position) < ROW(OLD.source_epoch, OLD.source_position)
     OR (ROW(NEW.source_epoch, NEW.source_position) = ROW(OLD.source_epoch, OLD.source_position)
         AND NEW.source_revision_id IS DISTINCT FROM OLD.source_revision_id)
     OR NEW.last_activity_at < OLD.last_activity_at THEN
    RAISE EXCEPTION 'Board candidate identity, activity and source watermark cannot regress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_contribution_owner(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_contribution_owner() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE target uuid;
BEGIN
  IF TG_TABLE_NAME = 'thread' THEN target := OLD.first_post_id; ELSE target := OLD.post_id; END IF;
  IF OLD.author_account_id IS DISTINCT FROM NEW.author_account_id AND (
    NEW.security_revision <= OLD.security_revision OR OLD.visibility <> 'published' OR OLD.availability <> 'available'
    OR NOT EXISTS (SELECT FROM content.external_contribution c
      WHERE c.route=OLD.route AND c.post_id=target AND c.thread_id=OLD.thread_id
        AND c.original_transaction_id=OLD.recorded_transaction_id AND c.publisher_id=OLD.author_account_id
        AND c.claimant_id=NEW.author_account_id AND c.xmin::text=(pg_current_xact_id_if_assigned()::text::numeric % 4294967296)::text)
  ) THEN RAISE EXCEPTION 'Post owner change requires a current contribution claim' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_edition(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_edition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Edition identity must survive unpublication' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.edition_id, NEW.creator_account_id, NEW.thread_id, NEW.post_id, NEW.revision_id,
         NEW.body_sha256, NEW.licence, NEW.target_subject_id, NEW.recorded_transaction_id, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.edition_id, OLD.creator_account_id, OLD.thread_id, OLD.post_id, OLD.revision_id,
         OLD.body_sha256, OLD.licence, OLD.target_subject_id, OLD.recorded_transaction_id, OLD.created_at)
     OR NOT ((OLD.state = 'draft' AND NEW.state = 'published')
          OR (OLD.state = 'published' AND NEW.state = 'unpublished'))
     OR NEW.security_revision <> OLD.security_revision + 1 THEN
    RAISE EXCEPTION 'Edition binding is immutable and unpublication is terminal' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_edition_publication(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_edition_publication() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Edition publication provenance is immutable' USING ERRCODE = '23514';
END;
$$;


--
-- Name: guard_external_contribution(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_external_contribution() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.source_id IS NOT NULL AND NEW.claimant_id IS NULL AND EXISTS (
        SELECT FROM content.post p
        WHERE p.route=NEW.route AND p.post_id=NEW.post_id AND p.thread_id=NEW.thread_id
          AND p.head_revision_id=NEW.revision_id AND p.author_account_id=NEW.publisher_id
          AND p.recorded_transaction_id=NEW.original_transaction_id AND NOT p.published_by_delegate
          AND p.xmin::text=(pg_current_xact_id_if_assigned()::text::numeric % 4294967296)::text
    ) THEN RETURN NEW; END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.source_id IS NOT NULL AND NEW.source_id IS NULL
       AND ROW(OLD.route,OLD.post_id,OLD.thread_id,OLD.revision_id,OLD.publisher_id,OLD.source_route,OLD.original_transaction_id)
          IS NOT DISTINCT FROM ROW(NEW.route,NEW.post_id,NEW.thread_id,NEW.revision_id,NEW.publisher_id,NEW.source_route,NEW.original_transaction_id)
    THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Invalid contribution source transition' USING ERRCODE = '23514';
END;
$$;


--
-- Name: guard_hosted_candidate_checkpoint_claim(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_candidate_checkpoint_claim() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  target_generation uuid;
  claimed boolean;
  authority text;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF OLD.generation_id IS DISTINCT FROM NEW.generation_id THEN
      IF OLD.generation_id IS NULL OR NEW.generation_id IS NOT NULL
         OR OLD.status NOT IN ('building','sealed') OR NEW.status<>'retiring'
         OR NEW.mode IS DISTINCT FROM OLD.mode
         OR OLD.mode NOT IN ('whole','selection')
         OR NEW.owner_epoch IS DISTINCT FROM OLD.owner_epoch
         OR NEW.route IS DISTINCT FROM OLD.route OR NEW.catalogue_id IS DISTINCT FROM OLD.catalogue_id
         OR NEW.stage_id IS DISTINCT FROM OLD.stage_id
         OR (to_jsonb(NEW)-'generation_id'-'status'-'updated_at')
              IS DISTINCT FROM (to_jsonb(OLD)-'generation_id'-'status'-'updated_at') THEN
        RAISE EXCEPTION 'Hosted release candidate generation identity is immutable' USING ERRCODE='23514';
      END IF;
      SELECT generation.retirement_claimed INTO claimed
      FROM content.hosted_tree_generation generation
      WHERE generation.route=OLD.route AND generation.catalogue_id=OLD.catalogue_id
        AND generation.generation_id=OLD.generation_id
      FOR UPDATE;
      IF NOT FOUND OR claimed IS DISTINCT FROM false OR NOT EXISTS (
        SELECT 1
        FROM content.hosted_version_candidate_cleanup cleanup
        JOIN content.hosted_publication_staging stage
          USING (route,catalogue_id,stage_id)
        JOIN content.hosted_publication_staging_seal seal
          USING (route,catalogue_id,stage_id)
        WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
          AND cleanup.stage_id=OLD.stage_id AND cleanup.generation_id=OLD.generation_id
          AND cleanup.owner_epoch=OLD.owner_epoch AND cleanup.terminal_status IN ('expired','cancelled')
          AND cleanup.phase='nodes' AND NOT cleanup.cleanup_active AND cleanup.completed_at IS NULL
          AND stage.initiator_account_id=OLD.initiator_account_id
          AND stage.owner_epoch=OLD.owner_epoch AND stage.mode=OLD.mode
          AND stage.status=cleanup.terminal_status AND stage.sealed_at IS NOT NULL
          AND (stage.status='expired' OR stage.expires_at<=clock_timestamp())
          AND stage.source_revision_id=stage.expected_head_revision_id
          AND stage.source_revision_id=OLD.source_revision_id
          AND stage.expected_head_revision_id=OLD.expected_head_revision_id
          AND stage.expected_publication_id IS NOT DISTINCT FROM OLD.expected_publication_id
          AND stage.input_version=seal.input_version AND OLD.input_version=seal.input_version
          AND stage.candidate_count=seal.candidate_count
          AND OLD.source_candidate_count=seal.candidate_count
          AND stage.sealed_at=seal.sealed_at AND OLD.source_sealed_at=seal.sealed_at
          AND (stage.mode='whole' OR stage.input_frozen_version=stage.input_version)
      ) THEN
        RAISE EXCEPTION 'Hosted release candidate retirement requires its terminal source claim' USING ERRCODE='23514';
      END IF;
      RETURN NEW;
    END IF;

    IF OLD.generation_id IS NULL THEN
      authority := current_setting('content.hosted_version_candidate_cleanup',true);
      IF OLD.status='retiring' AND NEW.status='reclaimed'
         AND (to_jsonb(NEW)-'status'-'updated_at') IS NOT DISTINCT FROM
             (to_jsonb(OLD)-'status'-'updated_at') THEN
        SELECT generation_id INTO target_generation
        FROM content.hosted_version_candidate_cleanup cleanup
        WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
          AND cleanup.stage_id=OLD.stage_id AND cleanup.owner_epoch=OLD.owner_epoch
          AND cleanup.terminal_status IN ('expired','cancelled') AND cleanup.phase='generation'
          AND cleanup.cleanup_active AND cleanup.completed_at IS NULL
          AND authority=format('%s:%s:%s:%s',cleanup.route,cleanup.catalogue_id,
                               cleanup.stage_id,cleanup.generation_id);
        IF target_generation IS NOT NULL THEN
          SELECT generation.retirement_claimed INTO claimed
          FROM content.hosted_tree_generation generation
          WHERE generation.route=OLD.route AND generation.catalogue_id=OLD.catalogue_id
            AND generation.generation_id=target_generation
          FOR UPDATE;
          IF FOUND AND claimed THEN
            RETURN NEW;
          END IF;
        END IF;
      END IF;
      RAISE EXCEPTION 'Retired hosted release candidate checkpoint is immutable' USING ERRCODE='23514';
    END IF;
  END IF;

  IF NEW.generation_id IS NULL THEN
    RAISE EXCEPTION 'Hosted checkpoint requires a generation identity' USING ERRCODE='23514';
  END IF;
  SELECT generation.retirement_claimed INTO claimed
  FROM content.hosted_tree_generation generation
  WHERE generation.route=NEW.route AND generation.catalogue_id=NEW.catalogue_id
    AND generation.generation_id=NEW.generation_id
  FOR UPDATE;
  IF claimed THEN
    RAISE EXCEPTION 'Hosted candidate generation cannot receive another checkpoint' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_hosted_candidate_generation_delete(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_candidate_generation_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  authority text;
BEGIN
  authority := current_setting('content.hosted_version_candidate_cleanup',true);
  IF OLD.retirement_claimed AND EXISTS (
    SELECT 1 FROM content.hosted_version_candidate_cleanup cleanup
    WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
      AND cleanup.generation_id=OLD.generation_id AND cleanup.cleanup_active
      AND cleanup.completed_at IS NULL
      AND authority=cleanup.route::text||':'||cleanup.catalogue_id::text||':'||cleanup.stage_id::text||':'||cleanup.generation_id::text
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Hosted version generation deletion requires its exact cleanup claim' USING ERRCODE='23514';
END;
$$;


--
-- Name: guard_hosted_candidate_revision_claim(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_candidate_revision_claim() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  claimed boolean;
BEGIN
  IF NEW.generation_kind <> 'candidate' THEN
    RETURN NEW;
  END IF;
  SELECT generation.retirement_claimed INTO claimed
  FROM content.hosted_tree_generation generation
  WHERE generation.route=NEW.route AND generation.catalogue_id=NEW.catalogue_id
    AND generation.generation_id=NEW.generation_id
  FOR UPDATE;
  IF claimed THEN
    RAISE EXCEPTION 'Hosted candidate generation is being retired' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_hosted_chapter_purchase_binding(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_chapter_purchase_binding() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A Hosted chapter purchase binding retains its revision lineage' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.revision <> 1 OR NEW.withdrawn THEN
      RAISE EXCEPTION 'Invalid initial Hosted chapter purchase binding' USING ERRCODE = '23514';
    END IF;
  ELSIF (NEW.route, NEW.benefit_id, NEW.benefit_kind) IS DISTINCT FROM
        (OLD.route, OLD.benefit_id, OLD.benefit_kind)
      OR NEW.revision <> OLD.revision + 1
      OR (OLD.benefit_kind = 'content-edition' AND
          (NEW.thread_id, NEW.post_id, NEW.body_revision_id, NEW.body_sha256)
          IS DISTINCT FROM (OLD.thread_id, OLD.post_id, OLD.body_revision_id, OLD.body_sha256))
  THEN
    RAISE EXCEPTION 'A Hosted chapter purchase binding requires an exact next revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_hosted_language_namespace(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_language_namespace() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.state<>'open' OR NEW.publication_id IS NOT NULL THEN
      RAISE EXCEPTION 'Hosted language namespaces start private' USING ERRCODE='23514';
    END IF;
    IF NOT content.lock_hosted_language_opening(NEW.route,NEW.catalogue_id,false) THEN
      RAISE EXCEPTION 'Hosted language preparation requires current native authority' USING ERRCODE='23514';
    END IF;
    IF NEW.stage_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM content.hosted_publication_staging s
      WHERE s.route=NEW.route AND s.catalogue_id=NEW.catalogue_id AND s.stage_id=NEW.stage_id
        AND s.status NOT IN ('cancelled','expired','failed','sealed') AND s.sealed_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Hosted language preparation source is terminal' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='DELETE' THEN
    IF OLD.state='published' THEN
      RAISE EXCEPTION 'Published hosted language snapshots are immutable' USING ERRCODE='23514';
    END IF;
    IF OLD.stage_id IS NULL OR NOT content.hosted_language_cleanup_allowed(OLD.route,OLD.catalogue_id,OLD.stage_id)
       OR EXISTS (SELECT 1 FROM content.hosted_chapter_language_snapshot s
                  WHERE s.route=OLD.route AND s.catalogue_id=OLD.catalogue_id
                    AND s.namespace_id=OLD.namespace_id LIMIT 1) THEN
      RAISE EXCEPTION 'Private hosted namespaces require bounded native cleanup' USING ERRCODE='23514';
    END IF;
    RETURN OLD;
  END IF;
  IF ROW(NEW.route,NEW.catalogue_id,NEW.namespace_id) IS DISTINCT FROM
     ROW(OLD.route,OLD.catalogue_id,OLD.namespace_id) OR OLD.state='published' THEN
    RAISE EXCEPTION 'Hosted language namespace identity is immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.state='open' AND NEW.state='sealed'
     AND NEW.stage_id IS NOT DISTINCT FROM OLD.stage_id AND NEW.publication_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF OLD.state='sealed' AND NEW.state='published' AND NEW.stage_id IS NULL
     AND EXISTS (SELECT 1 FROM content.hosted_structure_revision r
                 WHERE r.route=OLD.route AND r.catalogue_id=OLD.catalogue_id
                   AND r.revision_id=NEW.publication_id AND r.kind='publication') THEN
    IF content.lock_hosted_language_opening(OLD.route,OLD.catalogue_id,false) THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'Hosted language namespace transition is not admitted' USING ERRCODE='23514';
END;
$$;


--
-- Name: guard_hosted_language_title(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_language_title() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE namespace_state text; namespace_stage uuid;
BEGIN
  IF TG_OP='DELETE' THEN
    -- Only a private namespace's parent cascade may remove snapshot payloads.
    IF TG_TABLE_NAME='hosted_chapter_language_snapshot' THEN
      SELECT n.state,n.stage_id INTO namespace_state,namespace_stage
      FROM content.hosted_chapter_language_namespace n
      WHERE n.route=OLD.route AND n.catalogue_id=OLD.catalogue_id AND n.namespace_id=OLD.namespace_id;
      IF namespace_state IN ('open','sealed') AND namespace_stage IS NOT NULL
         AND content.hosted_language_cleanup_allowed(OLD.route,OLD.catalogue_id,namespace_stage) THEN
        RETURN OLD;
      END IF;
    END IF;
    RAISE EXCEPTION 'Hosted language identities are immutable' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NOT content.lock_hosted_language_opening(NEW.route,NEW.catalogue_id,false) OR NEW.title_redacted THEN
      RAISE EXCEPTION 'Hosted language insertion requires current native authority' USING ERRCODE='23514';
    END IF;
    IF TG_TABLE_NAME='hosted_chapter_language_snapshot' THEN
      SELECT state,stage_id INTO namespace_state,namespace_stage FROM content.hosted_chapter_language_namespace
        WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id AND namespace_id=NEW.namespace_id FOR UPDATE;
      IF namespace_state IS DISTINCT FROM 'open' THEN
        RAISE EXCEPTION 'Hosted language snapshot is sealed' USING ERRCODE='23514';
      END IF;
      IF namespace_stage IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM content.hosted_publication_staging s
        WHERE s.route=NEW.route AND s.catalogue_id=NEW.catalogue_id AND s.stage_id=namespace_stage
          AND s.status NOT IN ('cancelled','expired','failed','sealed') AND s.sealed_at IS NULL
      ) THEN
        RAISE EXCEPTION 'Hosted language snapshot source is terminal' USING ERRCODE='23514';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.title_redacted OR OLD.title IS NULL OR NOT NEW.title_redacted OR NEW.title IS NOT NULL
     OR (to_jsonb(NEW)-'title'-'title_redacted') IS DISTINCT FROM
        (to_jsonb(OLD)-'title'-'title_redacted') THEN
    RAISE EXCEPTION 'Hosted language payload permits only one-way title redaction' USING ERRCODE='23514';
  END IF;
  IF NOT content.lock_hosted_language_opening(OLD.route,OLD.catalogue_id,true) THEN
    RAISE EXCEPTION 'Hosted language redaction requires terminal native authority' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='hosted_chapter_language_snapshot' THEN
    SELECT state INTO namespace_state FROM content.hosted_chapter_language_namespace
      WHERE route=OLD.route AND catalogue_id=OLD.catalogue_id AND namespace_id=OLD.namespace_id FOR UPDATE;
    IF namespace_state IS DISTINCT FROM 'open' AND namespace_state IS DISTINCT FROM 'sealed' THEN
      RAISE EXCEPTION 'Published hosted language titles are immutable' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_hosted_publication_staging_binding(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_publication_staging_binding() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  progress CONSTANT text[] := ARRAY[
    'status', 'input_version', 'input_count', 'input_frozen_version',
    'input_frontier', 'settled_input_count', 'candidate_count', 'duplicate_input_count',
    'unknown_input_count', 'target_observation_count', 'source_frontier', 'source_exhausted',
    'language_occurrence_count', 'gamebook_frontier',
    'closure_frontier', 'closure_checked_count', 'closure_missing_count', 'failure', 'sealed_at'
  ];
BEGIN
  IF (to_jsonb(NEW) - progress) IS DISTINCT FROM (to_jsonb(OLD) - progress) THEN
    RAISE EXCEPTION 'Hosted publication staging binding is immutable' USING ERRCODE = '23514';
  END IF;
  -- Only the closed membership pass may advance or exhaust this cursor.
  -- The entry, source, owner and expected publication remain pinned.
  IF NEW.gamebook_frontier IS DISTINCT FROM OLD.gamebook_frontier AND (
    OLD.status <> 'ready' OR NEW.status <> 'ready' OR OLD.gamebook_frontier IS NULL
    OR (NEW.gamebook_frontier IS NOT NULL AND NEW.gamebook_frontier <= OLD.gamebook_frontier)
  ) THEN
    RAISE EXCEPTION 'Invalid Gamebook validation progress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_hosted_publication_staging_cleanup_insert(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_publication_staging_cleanup_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE stage_status text; stage_epoch bigint; stage_sealed_at timestamptz;
BEGIN
  SELECT status,owner_epoch,sealed_at INTO stage_status,stage_epoch,stage_sealed_at
  FROM content.hosted_publication_staging
  WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id AND stage_id=NEW.stage_id
  FOR UPDATE;
  IF NOT FOUND OR stage_epoch IS DISTINCT FROM NEW.owner_epoch
     OR stage_status IS DISTINCT FROM NEW.terminal_status
     OR stage_status NOT IN ('cancelled','expired','failed')
     OR stage_sealed_at IS NOT NULL
     OR NEW.phase <> 'candidate' OR NEW.candidate_frontier <> -1 OR NEW.input_frontier <> -1
     OR NEW.target_source_key IS NOT NULL OR NEW.deleted_row_count <> 0
     OR NEW.cleanup_active OR NEW.completed_at IS NOT NULL
     OR EXISTS (
       SELECT 1 FROM content.hosted_publication_staging_seal
       WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id AND stage_id=NEW.stage_id
     ) THEN
    RAISE EXCEPTION 'Hosted publication cleanup requires the exact unsealed terminal stage'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_hosted_publication_staging_cleanup_progress(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_publication_staging_cleanup_progress() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE stage_status text; stage_epoch bigint; stage_sealed_at timestamptz; authority text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Hosted publication cleanup progress is durable' USING ERRCODE = '23514';
  END IF;
  IF (to_jsonb(NEW) - 'phase' - 'candidate_frontier' - 'input_frontier' - 'target_source_key'
        - 'target_document_id' - 'target_revision_id' - 'target_sha256' - 'deleted_row_count'
        - 'cleanup_active' - 'completed_at')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'phase' - 'candidate_frontier' - 'input_frontier' - 'target_source_key'
        - 'target_document_id' - 'target_revision_id' - 'target_sha256' - 'deleted_row_count'
        - 'cleanup_active' - 'completed_at') THEN
    RAISE EXCEPTION 'Hosted publication cleanup binding is immutable' USING ERRCODE = '23514';
  END IF;
  authority := current_setting('content.hosted_publication_staging_cleanup', true);
  IF authority IS DISTINCT FROM format('%s:%s:%s:%s',OLD.route,OLD.catalogue_id,OLD.stage_id,OLD.owner_epoch)
     OR (OLD.cleanup_active AND NEW.cleanup_active)
     OR (NOT OLD.cleanup_active AND NOT NEW.cleanup_active)
     OR (NOT OLD.cleanup_active AND (
       NEW.phase IS DISTINCT FROM OLD.phase
       OR NEW.candidate_frontier IS DISTINCT FROM OLD.candidate_frontier
       OR NEW.input_frontier IS DISTINCT FROM OLD.input_frontier
       OR NEW.target_source_key IS DISTINCT FROM OLD.target_source_key
       OR NEW.target_document_id IS DISTINCT FROM OLD.target_document_id
       OR NEW.target_revision_id IS DISTINCT FROM OLD.target_revision_id
       OR NEW.target_sha256 IS DISTINCT FROM OLD.target_sha256
       OR NEW.deleted_row_count IS DISTINCT FROM OLD.deleted_row_count
       OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
     ))
     OR (OLD.cleanup_active AND (
       CASE NEW.phase WHEN 'candidate' THEN 0 WHEN 'input' THEN 1 WHEN 'target' THEN 2 ELSE 3 END
         < CASE OLD.phase WHEN 'candidate' THEN 0 WHEN 'input' THEN 1 WHEN 'target' THEN 2 ELSE 3 END
       OR NEW.candidate_frontier < OLD.candidate_frontier
       OR NEW.input_frontier < OLD.input_frontier
       OR NEW.deleted_row_count < OLD.deleted_row_count
       OR (OLD.target_source_key IS NOT NULL AND NEW.target_source_key IS NULL)
       OR (OLD.target_source_key IS NOT NULL AND NEW.target_source_key IS NOT NULL AND
         ROW(NEW.target_source_key,NEW.target_document_id,NEW.target_revision_id,NEW.target_sha256) <
         ROW(OLD.target_source_key,OLD.target_document_id,OLD.target_revision_id,OLD.target_sha256))
     )) THEN
    RAISE EXCEPTION 'Hosted publication cleanup progress requires its exact active step'
      USING ERRCODE = '23514';
  END IF;
  SELECT status,owner_epoch,sealed_at INTO stage_status,stage_epoch,stage_sealed_at
  FROM content.hosted_publication_staging
  WHERE route=OLD.route AND catalogue_id=OLD.catalogue_id AND stage_id=OLD.stage_id
  FOR UPDATE;
  IF NOT FOUND OR stage_status IS DISTINCT FROM OLD.terminal_status
     OR stage_epoch IS DISTINCT FROM OLD.owner_epoch
     OR stage_status NOT IN ('cancelled','expired','failed')
     OR stage_sealed_at IS NOT NULL
     OR EXISTS (
       SELECT 1 FROM content.hosted_publication_staging_seal
       WHERE route=OLD.route AND catalogue_id=OLD.catalogue_id AND stage_id=OLD.stage_id
     ) THEN
    RAISE EXCEPTION 'Hosted publication cleanup lost its terminal stage authority'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_hosted_publication_staging_fact(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_publication_staging_fact() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE authority text;
BEGIN
  authority := current_setting('content.hosted_publication_staging_cleanup', true);
  IF TG_OP = 'DELETE'
     AND TG_TABLE_SCHEMA = 'content'
     AND TG_TABLE_NAME IN ('hosted_publication_staging_input',
                           'hosted_publication_staging_candidate',
                           'hosted_publication_staging_target')
     AND EXISTS (
       SELECT 1
       FROM content.hosted_publication_staging_cleanup cleanup
       JOIN content.hosted_publication_staging stage
         USING (route,catalogue_id,stage_id)
       WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
         AND cleanup.stage_id=OLD.stage_id
         AND cleanup.owner_epoch=stage.owner_epoch
         AND cleanup.terminal_status=stage.status
         AND cleanup.cleanup_active
         AND stage.status IN ('cancelled','expired','failed')
         AND stage.sealed_at IS NULL
         AND authority = format('%s:%s:%s:%s',cleanup.route,cleanup.catalogue_id,
                                cleanup.stage_id,cleanup.owner_epoch)
         AND NOT EXISTS (
           SELECT 1 FROM content.hosted_publication_staging_seal seal
           WHERE seal.route=cleanup.route AND seal.catalogue_id=cleanup.catalogue_id
             AND seal.stage_id=cleanup.stage_id
         )
     ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Hosted publication staging facts are immutable' USING ERRCODE = '23514';
END;
$$;


--
-- Name: guard_hosted_snapshot(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_snapshot() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Hosted occurrence identities and snapshots are immutable' USING ERRCODE = '23514';
END;
$$;


--
-- Name: guard_hosted_version_rows(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_hosted_version_rows() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  authority text;
  before_payload jsonb;
  after_payload jsonb;
  payload_column text;
BEGIN
  -- Candidate retirement retains its independent exact cleanup claim and deletion authority.
  IF TG_OP='DELETE' THEN
    authority := current_setting('content.hosted_version_candidate_cleanup',true);
    IF EXISTS (
      SELECT 1
      FROM content.hosted_version_candidate_cleanup cleanup
      JOIN content.hosted_tree_generation generation
        USING (route,catalogue_id,generation_id)
      WHERE cleanup.route=OLD.route AND cleanup.catalogue_id=OLD.catalogue_id
        AND cleanup.generation_id=OLD.generation_id AND generation.retirement_claimed
        AND cleanup.cleanup_active AND cleanup.completed_at IS NULL
        AND authority=cleanup.route::text||':'||cleanup.catalogue_id::text||':'||cleanup.stage_id::text||':'||cleanup.generation_id::text
    ) THEN
      RETURN OLD;
    END IF;
  END IF;

  IF TG_OP='INSERT' THEN
    IF NEW.title_redacted THEN
      RAISE EXCEPTION 'Hosted ordered title tombstones require an existing title' USING ERRCODE='23514';
    END IF;
    -- Serialize all new payload rows against the native terminal marker.
    IF EXISTS (
      SELECT FROM content.hosted_catalogue
      WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id AND thread_id IS NULL
    ) THEN
      PERFORM 1 FROM content.manuscript opening
      WHERE opening.route=NEW.route AND opening.catalogue_id=NEW.catalogue_id
        AND opening.document_id=NEW.catalogue_id AND opening.availability='available' AND NOT opening.author_erased AND opening.visibility<>'taken_down'
      FOR SHARE OF opening;
    ELSE
      PERFORM 1 FROM content.hosted_catalogue catalogue
      JOIN content.post post
        ON post.route=catalogue.route AND post.post_id=catalogue.catalogue_id AND post.thread_id=catalogue.thread_id
      WHERE catalogue.route=NEW.route AND catalogue.catalogue_id=NEW.catalogue_id
        AND NOT ((post.availability='erased' AND post.purge_started_at IS NOT NULL)
          OR (post.availability='available' AND post.visibility='published' AND post.author_erased))
      FOR SHARE OF post;
    END IF;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Hosted ordered payload cannot be inserted after terminal authority' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP='UPDATE' AND TG_TABLE_NAME IN ('hosted_occurrence_state_version','hosted_order_node_version') THEN
    payload_column := CASE WHEN TG_TABLE_NAME='hosted_occurrence_state_version' THEN 'occurrence_state' ELSE 'node_state' END;
    before_payload := to_jsonb(OLD)->payload_column;
    after_payload := to_jsonb(NEW)->payload_column;
    IF OLD.title_redacted OR NOT NEW.title_redacted
      OR after_payload IS NOT DISTINCT FROM before_payload
      OR after_payload IS DISTINCT FROM content.redact_hosted_ordered_title(before_payload,TG_TABLE_NAME='hosted_order_node_version')
      OR (to_jsonb(NEW)-payload_column-'title_redacted') IS DISTINCT FROM
         (to_jsonb(OLD)-payload_column-'title_redacted') THEN
      RAISE EXCEPTION 'Hosted ordered payload permits only one-way title redaction' USING ERRCODE='23514';
    END IF;
    IF EXISTS (
      SELECT FROM content.hosted_catalogue
      WHERE route=OLD.route AND catalogue_id=OLD.catalogue_id AND thread_id IS NULL
    ) THEN
      PERFORM 1 FROM content.manuscript opening
      WHERE opening.route=OLD.route AND opening.catalogue_id=OLD.catalogue_id
        AND opening.document_id=OLD.catalogue_id AND opening.author_erased AND opening.availability='erased'
      FOR UPDATE OF opening;
    ELSE
      PERFORM 1 FROM content.hosted_catalogue catalogue
      JOIN content.post post
        ON post.route=catalogue.route AND post.post_id=catalogue.catalogue_id AND post.thread_id=catalogue.thread_id
      WHERE catalogue.route=OLD.route AND catalogue.catalogue_id=OLD.catalogue_id
        AND ((post.availability='erased' AND post.purge_started_at IS NOT NULL)
          OR (post.availability='available' AND post.visibility='published' AND post.author_erased))
      FOR UPDATE OF post;
    END IF;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Hosted ordered title disposition requires terminal native authority' USING ERRCODE='23514';
    END IF;
    PERFORM 1 FROM content.hosted_tree_generation generation
    WHERE generation.route=OLD.route AND generation.catalogue_id=OLD.catalogue_id AND generation.generation_id=OLD.generation_id
    FOR UPDATE;
    IF NOT FOUND OR EXISTS (
      SELECT 1 FROM content.hosted_version_revision revision
      WHERE revision.route=OLD.route AND revision.catalogue_id=OLD.catalogue_id
        AND revision.generation_id=OLD.generation_id AND revision.revision_kind='publication'
      LIMIT 1
    ) THEN
      RAISE EXCEPTION 'Published hosted ordered labels are immutable' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Hosted version rows are append only' USING ERRCODE='23514';
END;
$$;


--
-- Name: guard_identity(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  column_name text;
BEGIN
  FOREACH column_name IN ARRAY TG_ARGV LOOP
    IF to_jsonb(NEW) -> column_name IS DISTINCT FROM to_jsonb(OLD) -> column_name THEN
      RAISE EXCEPTION 'Content identity and containment are immutable' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  IF NEW.security_revision < OLD.security_revision
     OR (NEW.visibility IS DISTINCT FROM OLD.visibility AND NEW.security_revision <= OLD.security_revision) THEN
    RAISE EXCEPTION 'Visibility changes require an increasing security revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_image_variant_parent(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_image_variant_parent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Image variants cannot change parent' USING ERRCODE='23514';
END $$;


--
-- Name: guard_imported_field(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_imported_field() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Imported document identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.id, NEW.subject, NEW.candidate, NEW.revision, NEW.body_sha256, NEW.source, NEW.rights,
         NEW.language, NEW.recorded_xid, NEW.recorded_at)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.id, OLD.subject, OLD.candidate, OLD.revision, OLD.body_sha256, OLD.source, OLD.rights,
         OLD.language, OLD.recorded_xid, OLD.recorded_at)
     OR OLD.availability <> 'available' OR NEW.availability <> 'erased' OR NEW.body IS NOT NULL THEN
    RAISE EXCEPTION 'Imported documents are immutable except explicit erasure' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_knowledge_account_fence(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_knowledge_account_fence() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.account_erased THEN RAISE EXCEPTION 'Knowledge erasure requires existing native ownership' USING ERRCODE='23514'; END IF;
    IF TG_TABLE_NAME='knowledge_document' THEN
      PERFORM 1 FROM content.knowledge_notebook n
      WHERE n.route=NEW.route AND n.notebook_id=NEW.notebook_id AND NOT n.account_erased FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Knowledge notebook is terminal' USING ERRCODE='23514'; END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.account_erased AND NOT NEW.account_erased THEN
    RAISE EXCEPTION 'Knowledge account disposition is irreversible' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='knowledge_notebook' AND OLD.account_erased AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Knowledge notebook disposition is terminal' USING ERRCODE='23514';
  END IF;
  IF TG_TABLE_NAME='knowledge_document' AND OLD.account_erased THEN
    IF (OLD.notebook_id IS NULL AND NEW.notebook_id IS NOT NULL)
      OR NEW.lifecycle_generation<OLD.lifecycle_generation
      OR OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL AND NEW.purge_started_at IS NULL
      OR (NEW.notebook_id IS NOT NULL AND NEW.notebook_id IS DISTINCT FROM OLD.notebook_id)
      OR NEW.head_revision_id IS DISTINCT FROM OLD.head_revision_id AND NEW.head_revision_id IS NOT NULL
      OR NEW.current_publication_id IS DISTINCT FROM OLD.current_publication_id AND NEW.current_publication_id IS NOT NULL
      OR OLD.purge_started_at IS NOT NULL AND NEW.purge_started_at IS NULL
      OR OLD.purge_completed AND NOT NEW.purge_completed
      OR NEW.retained_public_generation IS DISTINCT FROM OLD.retained_public_generation AND NEW.retained_public_generation IS NOT NULL THEN
      RAISE EXCEPTION 'Knowledge account disposition cannot restore private or public state' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_knowledge_snapshot(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_knowledge_snapshot() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source content.knowledge_document%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME='knowledge_structure_revision' THEN
    IF TG_OP='DELETE' AND EXISTS (
      SELECT 1 FROM content.knowledge_notebook n WHERE n.route=OLD.route AND n.notebook_id=OLD.notebook_id AND n.account_erased
    ) THEN RETURN OLD; END IF;
    IF TG_OP='INSERT' AND EXISTS (
      SELECT 1 FROM content.knowledge_notebook n WHERE n.route=NEW.route AND n.notebook_id=NEW.notebook_id AND NOT n.account_erased
    ) THEN RETURN NEW; END IF;
  ELSE
    IF TG_OP='INSERT' THEN
      PERFORM 1 FROM content.knowledge_document d JOIN content.knowledge_notebook n
        ON n.route=d.route AND n.notebook_id=d.notebook_id
      WHERE d.route=NEW.route AND d.document_id=NEW.document_id AND NOT d.account_erased AND NOT n.account_erased
      FOR SHARE OF n,d;
      IF FOUND THEN RETURN NEW; END IF;
    ELSE
      SELECT * INTO source FROM content.knowledge_document d
      WHERE d.route=OLD.route AND d.document_id=OLD.document_id FOR UPDATE;
      IF source.account_erased AND NOT source.legal_hold THEN
        IF TG_TABLE_NAME='knowledge_revision' AND TG_OP='UPDATE' THEN
          IF NEW.author_account_id IS NULL
            AND NOT NEW.private_basis_known
            AND NEW.private_basis_document_id IS NULL AND NEW.private_basis_revision_id IS NULL
            AND (NEW.copy_provenance IS NULL OR NEW.copy_provenance=OLD.copy_provenance AND NEW.copy_provenance->>'representation'='public')
            AND ROW(NEW.route, NEW.document_id, NEW.revision_id, NEW.title, NEW.language, NEW.canonical_bytes,
                    NEW.body_sha256, NEW.licence, NEW.subject_ids, NEW.recorded_transaction_id, NEW.created_at,
                    NEW.reference_manifest, NEW.media_ids) IS NOT DISTINCT FROM
                ROW(OLD.route, OLD.document_id, OLD.revision_id, OLD.title, OLD.language, OLD.canonical_bytes,
                    OLD.body_sha256, OLD.licence, OLD.subject_ids, OLD.recorded_transaction_id, OLD.created_at,
                    OLD.reference_manifest, OLD.media_ids)
          THEN RETURN NEW; END IF;
        END IF;
        IF TG_OP='DELETE' AND NOT EXISTS (
          SELECT 1 FROM content.knowledge_publication_selection s
          WHERE s.route=source.route AND s.document_id=source.document_id
            AND s.lifecycle_generation=source.retained_public_generation
            AND s.lifecycle_generation=source.lifecycle_generation
            AND s.revision_id=OLD.revision_id
            AND (TG_TABLE_NAME='knowledge_revision' OR s.publication_id=(to_jsonb(OLD)->>'publication_id')::uuid)
        ) THEN RETURN OLD; END IF;
      END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Knowledge revisions and publications are immutable' USING ERRCODE='23514';
END;
$$;


--
-- Name: guard_knowledge_structure(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_knowledge_structure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    PERFORM 1 FROM content.knowledge_notebook n
    WHERE n.route=NEW.route AND n.notebook_id=NEW.notebook_id AND NOT n.account_erased FOR SHARE;
    IF FOUND THEN RETURN NEW; END IF;
  ELSIF EXISTS (
    SELECT 1 FROM content.knowledge_notebook n WHERE n.route=OLD.route AND n.notebook_id=OLD.notebook_id AND n.account_erased
  ) THEN
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    IF TG_TABLE_NAME='knowledge_structure_page' THEN
      IF NEW.left_page_id IS NULL AND NEW.right_page_id IS NULL
        AND (to_jsonb(NEW)-'left_page_id'-'right_page_id') IS NOT DISTINCT FROM
            (to_jsonb(OLD)-'left_page_id'-'right_page_id') THEN RETURN NEW; END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'Knowledge structure revisions are immutable' USING ERRCODE='23514';
END;
$$;


--
-- Name: guard_manuscript(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_manuscript() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Manuscript identity survives erasure' USING ERRCODE='23514';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.visibility<>'draft' OR NEW.availability<>'available' OR NEW.author_erased
       OR NEW.published_revision_id IS NOT NULL OR NEW.copy_source_revision_id IS NOT NULL THEN
      RAISE EXCEPTION 'A manuscript starts as a private draft' USING ERRCODE='23514';
    END IF;
    IF NEW.catalogue_id<>NEW.document_id THEN
      PERFORM FROM content.manuscript m
       WHERE m.route=NEW.route AND m.catalogue_id=NEW.catalogue_id AND m.document_id=NEW.catalogue_id
         AND m.author_account_id=NEW.author_account_id AND m.availability='available'
         AND NOT m.author_erased AND m.visibility<>'taken_down' FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Chapter requires its own live opening' USING ERRCODE='23514';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(NEW.route,NEW.catalogue_id,NEW.document_id,NEW.author_account_id,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.route,OLD.catalogue_id,OLD.document_id,OLD.author_account_id,OLD.created_at)
     OR NEW.copy_source_revision_id IS DISTINCT FROM OLD.copy_source_revision_id
     OR NEW.security_revision<OLD.security_revision
     OR (NEW.security_revision=OLD.security_revision AND
         ROW(NEW.head_revision_id,NEW.visibility,NEW.availability,NEW.author_erased)
         IS DISTINCT FROM ROW(OLD.head_revision_id,OLD.visibility,OLD.availability,OLD.author_erased)) THEN
    RAISE EXCEPTION 'Manuscript identity is fixed and changes require a new security revision' USING ERRCODE='23514';
  END IF;
  IF (OLD.author_erased AND NEW.availability<>'erased')
     OR (OLD.author_erased AND NOT NEW.author_erased)
     OR ((OLD.availability='erased' OR OLD.author_erased)
         AND ROW(NEW.head_revision_id,NEW.visibility) IS DISTINCT FROM ROW(OLD.head_revision_id,OLD.visibility)) THEN
    RAISE EXCEPTION 'Manuscript erasure is irreversible' USING ERRCODE='23514';
  END IF;
  IF NEW.head_revision_id<>OLD.head_revision_id AND
     (NEW.availability<>'available' OR NEW.author_erased OR 'taken_down' IN (OLD.visibility,NEW.visibility)) THEN
    RAISE EXCEPTION 'An unavailable manuscript cannot change head' USING ERRCODE='23514';
  END IF;

  -- Each head change advances security_revision. A retained validator cannot become
  -- current again, even if a visibility round trip preserved every byte.
  IF NEW.head_revision_id<>OLD.head_revision_id AND NOT EXISTS (
    SELECT FROM content.manuscript_revision r
     WHERE r.route=OLD.route AND r.catalogue_id=OLD.catalogue_id AND r.document_id=OLD.document_id
       AND r.revision_id=NEW.head_revision_id AND r.base_security_revision=OLD.security_revision
       AND r.availability='available'
  ) THEN
    RAISE EXCEPTION 'Manuscript head requires a fresh revision' USING ERRCODE='23514';
  END IF;

  -- Moderation keeps the author's public selection across a takedown. Only
  -- an explicit decision can replace it, with a fresh copy of the observed head.
  IF NEW.published_revision_id IS DISTINCT FROM OLD.published_revision_id THEN
    IF 'taken_down' IN (OLD.visibility,NEW.visibility)
       OR NEW.head_revision_id=OLD.head_revision_id
       OR (NEW.visibility='published' AND NEW.published_revision_id<>NEW.head_revision_id)
       OR NOT EXISTS (
         SELECT FROM content.manuscript_revision a JOIN content.manuscript_revision b
           USING (route,catalogue_id,document_id)
          WHERE a.route=OLD.route AND a.catalogue_id=OLD.catalogue_id AND a.document_id=OLD.document_id
            AND a.revision_id=OLD.head_revision_id AND b.revision_id=NEW.head_revision_id
            AND a.availability='available' AND b.availability='available'
            AND ROW(a.body_sha256,a.licence,a.subject_ids,a.media_ids,a.byline_claim_id,a.byline_subject_id,a.byline_label)
                IS NOT DISTINCT FROM ROW(b.body_sha256,b.licence,b.subject_ids,b.media_ids,b.byline_claim_id,b.byline_subject_id,b.byline_label)
            AND ((a.title=b.title AND a.title_editor_id IS NOT DISTINCT FROM b.title_editor_id
                    AND (b.title<>'' OR NEW.visibility='draft'))
              OR (NEW.visibility='draft' AND b.title='' AND b.title_editor_id IS NULL
                  AND content.manuscript_title_terminal(a.route,a.title_editor_id)))
       ) THEN
      RAISE EXCEPTION 'Opening publication requires a fresh copy of the reviewed draft' USING ERRCODE='23514';
    END IF;
  END IF;
  IF NEW.head_revision_id<>OLD.head_revision_id AND NEW.document_id=NEW.catalogue_id THEN
    NEW.copy_source_revision_id := NULL;
    IF NEW.published_revision_id IS DISTINCT FROM NEW.head_revision_id THEN
      -- Keep the source of an unchanged draft across repeated saves and
      -- withdrawal. Returning to the public text is a discard, even when
      -- the intervening edit changed only the title or Subject references.
      SELECT a.revision_id INTO NEW.copy_source_revision_id
        FROM content.manuscript_revision a JOIN content.manuscript_revision b
          USING (route,catalogue_id,document_id)
       WHERE a.route=OLD.route AND a.catalogue_id=OLD.catalogue_id AND a.document_id=OLD.document_id
         AND a.revision_id IN (OLD.published_revision_id,OLD.copy_source_revision_id,OLD.head_revision_id)
         AND b.revision_id=NEW.head_revision_id
         AND ROW(a.title,a.body_sha256,a.licence,a.subject_ids,a.media_ids,a.byline_claim_id,a.byline_subject_id,a.byline_label)
             IS NOT DISTINCT FROM ROW(b.title,b.body_sha256,b.licence,b.subject_ids,b.media_ids,b.byline_claim_id,b.byline_subject_id,b.byline_label)
       ORDER BY (a.revision_id IS NOT DISTINCT FROM OLD.published_revision_id) DESC,
                (a.revision_id IS NOT DISTINCT FROM OLD.copy_source_revision_id) DESC
       LIMIT 1;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_manuscript_media(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_manuscript_media() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- media_erasure_guard validates this exact, one-way owner de-identification.
  IF TG_OP='UPDATE' AND OLD.uploader_id IS NOT NULL AND NEW.uploader_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.purpose = 'manuscript-image' AND OLD.claimed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Manuscript claims are permanent' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF (OLD.purpose = 'manuscript-image' OR NEW.purpose = 'manuscript-image') AND (
    ROW(NEW.route, NEW.media_id, NEW.container_id, NEW.uploader_id, NEW.purpose)
      IS DISTINCT FROM ROW(OLD.route, OLD.media_id, OLD.container_id, OLD.uploader_id, OLD.purpose)
    OR (OLD.claimed_at IS NOT NULL AND ROW(NEW.claimed_at, NEW.claimed_document_id)
      IS DISTINCT FROM ROW(OLD.claimed_at, OLD.claimed_document_id))
  ) THEN
    RAISE EXCEPTION 'Manuscript media cannot be reassigned' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_manuscript_restriction(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_manuscript_restriction() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.lifted_at IS NULL AND NEW.lifted_at IS NOT NULL
     AND (to_jsonb(NEW)-'lifted_at')=(to_jsonb(OLD)-'lifted_at') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Manuscript restrictions may only be lifted' USING ERRCODE='23514';
END;
$$;


--
-- Name: guard_manuscript_revision(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_manuscript_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' AND NEW.availability='available' THEN
    SELECT d.security_revision INTO NEW.base_security_revision
      FROM content.manuscript d JOIN content.manuscript o USING (route,catalogue_id)
     WHERE d.route=NEW.route AND d.catalogue_id=NEW.catalogue_id AND d.document_id=NEW.document_id
       AND o.document_id=NEW.catalogue_id AND d.availability='available' AND o.availability='available'
       AND NOT d.author_erased AND NOT o.author_erased AND 'taken_down' NOT IN (d.visibility,o.visibility)
       AND (NEW.title<>'' OR (d.document_id=d.catalogue_id AND EXISTS (
         SELECT FROM content.manuscript_revision h
         WHERE h.route=d.route AND h.catalogue_id=d.catalogue_id AND h.document_id=d.document_id
           AND h.revision_id=d.head_revision_id AND h.availability='available'
           AND (h.title='' OR content.manuscript_title_terminal(h.route,h.title_editor_id))
       )))
     FOR SHARE OF d,o;
    IF FOUND THEN RETURN NEW; END IF;
  ELSIF TG_OP='UPDATE' AND OLD.availability='available' AND NEW.availability='erased'
    AND ROW(OLD.route,OLD.catalogue_id,OLD.document_id,OLD.revision_id,OLD.base_security_revision,
            OLD.recorded_transaction_id,OLD.recorded_at)
      IS NOT DISTINCT FROM
        ROW(NEW.route,NEW.catalogue_id,NEW.document_id,NEW.revision_id,NEW.base_security_revision,
            NEW.recorded_transaction_id,NEW.recorded_at)
    AND EXISTS (SELECT FROM content.manuscript d
                 WHERE d.route=OLD.route AND d.catalogue_id=OLD.catalogue_id AND d.document_id=OLD.document_id
                   AND d.author_erased AND d.availability='erased') THEN
    NEW.title_editor_id := NULL;
    NEW.byline_claim_id := NULL;
    NEW.byline_subject_id := NULL;
    NEW.byline_label := NULL;
    RETURN NEW;
  ELSIF TG_OP='UPDATE' AND OLD.title_editor_id IS NOT NULL AND NEW.title_editor_id IS NULL
    AND OLD.availability='available' AND NEW.availability='available'
    AND ROW(NEW.route,NEW.catalogue_id,NEW.document_id,NEW.revision_id,NEW.base_security_revision,
            NEW.body,NEW.body_sha256,NEW.licence,NEW.subject_ids,NEW.media_ids,
            NEW.byline_claim_id,NEW.byline_subject_id,NEW.byline_label,
            NEW.recorded_transaction_id,NEW.recorded_at)
        IS NOT DISTINCT FROM
        ROW(OLD.route,OLD.catalogue_id,OLD.document_id,OLD.revision_id,OLD.base_security_revision,
            OLD.body,OLD.body_sha256,OLD.licence,OLD.subject_ids,OLD.media_ids,
            OLD.byline_claim_id,OLD.byline_subject_id,OLD.byline_label,
            OLD.recorded_transaction_id,OLD.recorded_at)
    AND content.manuscript_title_terminal(OLD.route,OLD.title_editor_id)
    AND EXISTS (
      SELECT FROM access.erasure e JOIN content.erasure_fence f USING(route,account_id)
      WHERE e.route=get_byte(uuid_send(OLD.title_editor_id),10)*256+get_byte(uuid_send(OLD.title_editor_id),11)
        AND e.account_id=OLD.title_editor_id AND f.closed_at IS NOT NULL
    )
    AND NEW.title=(CASE WHEN content.retain_manuscript_title(OLD.route,OLD.catalogue_id,OLD.revision_id)
                       THEN OLD.title ELSE '' END) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A manuscript revision is immutable until explicit erasure' USING ERRCODE='23514';
END;
$$;


--
-- Name: guard_media_erasure(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_media_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.uploader_id IS NULL OR NEW.reservation_request_id IS NULL THEN
      RAISE EXCEPTION 'Media requires a reservation owner' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND ROW(NEW.uploader_id,NEW.reservation_request_id)
     IS DISTINCT FROM ROW(OLD.uploader_id,OLD.reservation_request_id) THEN
    IF OLD.uploader_id IS NOT NULL AND NEW.uploader_id IS NULL AND NEW.reservation_request_id IS NULL
       AND NEW.container_id=(CASE WHEN OLD.purpose='avatar' THEN OLD.media_id ELSE OLD.container_id END)
       AND (to_jsonb(NEW)-ARRAY['uploader_id','reservation_request_id','container_id'])
          =(to_jsonb(OLD)-ARRAY['uploader_id','reservation_request_id','container_id'])
       AND ((OLD.erased AND NOT OLD.trashed AND to_jsonb(OLD)->>'storage_purged'='true')
         OR (NOT OLD.erased AND OLD.claimed_at IS NOT NULL AND OLD.purpose<>'avatar'
           AND (OLD.purpose<>'cover' OR to_jsonb(OLD)->>'wiki_credit_erased'='true')))
       AND EXISTS (SELECT FROM access.erasure e JOIN access.account a USING(route,account_id)
         WHERE e.route=get_byte(uuid_send(OLD.uploader_id),10)*256+get_byte(uuid_send(OLD.uploader_id),11)
           AND e.account_id=OLD.uploader_id AND a.state='deleted' AND a.authn_fenced AND e.version=1) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Media reservation ownership is immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.erased THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Erased media identity must survive cleanup' USING ERRCODE = '23514';
    END IF;
    IF (NOT OLD.trashed AND (NOT NEW.erased OR NEW.trashed)) OR
       ROW(NEW.route, NEW.media_id, NEW.container_id, NEW.uploader_id, NEW.key,
           NEW.sha256, NEW.actual_byte_count, NEW.state, NEW.decision)
       IS DISTINCT FROM
       ROW(OLD.route, OLD.media_id, OLD.container_id, OLD.uploader_id, OLD.key,
           OLD.sha256, OLD.actual_byte_count, OLD.state, OLD.decision) THEN
      RAISE EXCEPTION 'Media erasure and exact identity are irreversible' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NEW.erased IS DISTINCT FROM OLD.erased AND NEW.security_revision <= OLD.security_revision THEN
    RAISE EXCEPTION 'Media erasure requires an increasing security revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_media_security(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_media_security() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.security_revision < OLD.security_revision
     OR (NEW.taken_down IS DISTINCT FROM OLD.taken_down
         AND NEW.security_revision <= OLD.security_revision) THEN
    RAISE EXCEPTION 'Media takedown changes require an increasing security revision'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_memo_revision(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_memo_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'DELETE' AND EXISTS (
        SELECT 1 FROM content.knowledge_memo
        WHERE route = OLD.route AND memo_id = OLD.memo_id
          AND purge_started_at IS NOT NULL AND head_revision_id IS NULL AND NOT legal_hold
    ) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'Memo revisions are immutable' USING ERRCODE = '23514';
END;
$$;


--
-- Name: guard_operation_identity(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_operation_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Operation identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.terminal_proof IS NOT NULL OR num_nonnulls(NEW.native_workflow_id, NEW.source_epoch, NEW.source_partition,
        NEW.source_position, NEW.source_event_index) <> 0 THEN
      RAISE EXCEPTION 'Operation source is bound only after recording' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF NEW.terminal_proof IS DISTINCT FROM OLD.terminal_proof THEN
      IF OLD.terminal_proof IS NOT NULL
        OR (to_jsonb(OLD) - 'terminal_proof') IS DISTINCT FROM (to_jsonb(NEW) - 'terminal_proof')
        OR NOT content.operation_terminal(OLD.native_workflow_id,NEW.terminal_proof,true) THEN
        RAISE EXCEPTION 'Operation needs its original terminal writer proof' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
    IF (to_jsonb(NEW) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index'])
        IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index']) THEN
      IF (to_jsonb(NEW) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index',
          'initiator_account_id','author_account_id','actor_account_id','original_operator_account_id','actor_client_id','actor_requested_by'])
          IS DISTINCT FROM
          (to_jsonb(OLD) - ARRAY['native_workflow_id','source_epoch','source_partition','source_position','source_event_index',
          'initiator_account_id','author_account_id','actor_account_id','original_operator_account_id','actor_client_id','actor_requested_by'])
        OR (NEW.initiator_account_id IS NOT NULL AND NEW.initiator_account_id IS DISTINCT FROM OLD.initiator_account_id)
        OR (NEW.author_account_id IS NOT NULL AND NEW.author_account_id IS DISTINCT FROM OLD.author_account_id)
        OR (NEW.actor_account_id IS NOT NULL AND NEW.actor_account_id IS DISTINCT FROM OLD.actor_account_id)
        OR (NEW.original_operator_account_id IS NOT NULL AND NEW.original_operator_account_id IS DISTINCT FROM OLD.original_operator_account_id)
        OR (NEW.actor_client_id IS NOT NULL AND NEW.actor_client_id IS DISTINCT FROM OLD.actor_client_id)
        OR (NEW.actor_requested_by IS NOT NULL AND NEW.actor_requested_by IS DISTINCT FROM OLD.actor_requested_by)
        OR NOT content.operation_terminal(OLD.native_workflow_id,OLD.terminal_proof,false) THEN
        RAISE EXCEPTION 'Operation identity and source binding are immutable' USING ERRCODE = '23514';
      END IF;
    END IF;
    IF OLD.native_workflow_id IS NOT NULL AND ROW(NEW.native_workflow_id, NEW.source_epoch,
        NEW.source_partition, NEW.source_position, NEW.source_event_index) IS DISTINCT FROM
        ROW(OLD.native_workflow_id, OLD.source_epoch, OLD.source_partition, OLD.source_position, OLD.source_event_index) THEN
      RAISE EXCEPTION 'Operation identity and source binding are immutable' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_post_erasure(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_post_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.author_erased AND NOT NEW.author_erased THEN
    RAISE EXCEPTION 'Author erasure is irreversible' USING ERRCODE = '23514';
  END IF;
  IF OLD.availability = 'erased' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Erased post identity must survive cleanup' USING ERRCODE = '23514';
    END IF;
    IF NEW.head_revision_id IS DISTINCT FROM OLD.head_revision_id
       OR (NEW.availability = 'erased' AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
       OR (NEW.availability <> 'erased' AND
           (OLD.deleted_at IS NULL OR OLD.purge_started_at IS NOT NULL OR OLD.purge_completed)) THEN
      RAISE EXCEPTION 'Purged post erasure is irreversible' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF OLD.purge_started_at IS NOT NULL AND NEW.purge_started_at IS DISTINCT FROM OLD.purge_started_at
     OR OLD.purge_completed AND NOT NEW.purge_completed THEN
    RAISE EXCEPTION 'Post purge is irreversible' USING ERRCODE = '23514';
  END IF;
  IF NEW.availability IS DISTINCT FROM OLD.availability
     AND NEW.security_revision <= OLD.security_revision THEN
    RAISE EXCEPTION 'Post availability requires an increasing security revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_protected_work_placement(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_protected_work_placement() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'A protected placement retains its withdrawal' USING ERRCODE = '23514';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.withdrawn THEN
      RAISE EXCEPTION 'A protected placement must start published' USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.withdrawn OR NOT NEW.withdrawn OR
    (to_jsonb(NEW) - 'withdrawn') IS DISTINCT FROM (to_jsonb(OLD) - 'withdrawn')
  THEN
    RAISE EXCEPTION 'A protected placement may only be withdrawn' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_protected_work_release_source_consent(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_protected_work_release_source_consent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.consent_revision <> 1 OR NEW.state <> 'issued' THEN
      RAISE EXCEPTION 'Invalid initial protected source consent' USING ERRCODE = '23514';
    END IF;
  ELSIF (to_jsonb(NEW) - 'state' - 'consent_revision') IS DISTINCT FROM
        (to_jsonb(OLD) - 'state' - 'consent_revision')
        OR NEW.state = OLD.state OR NEW.consent_revision <> OLD.consent_revision + 1 THEN
    RAISE EXCEPTION 'Protected source consent requires an exact next lifecycle revision' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_reaction_count(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_reaction_count() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route, NEW.target_id, NEW.source_partition, NEW.kind)
       IS DISTINCT FROM ROW(OLD.route, OLD.target_id, OLD.source_partition, OLD.kind)
     OR ROW(NEW.source_epoch, NEW.source_position) < ROW(OLD.source_epoch, OLD.source_position) THEN
    RAISE EXCEPTION 'Reaction count identity and source watermark cannot regress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_reaction_total(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_reaction_total() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route, NEW.target_id, NEW.kind)
       IS DISTINCT FROM ROW(OLD.route, OLD.target_id, OLD.kind)
     OR ROW(NEW.source_epoch, NEW.source_position) < ROW(OLD.source_epoch, OLD.source_position) THEN
    RAISE EXCEPTION 'Reaction total identity and source watermark cannot regress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_realm_media_claim(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_realm_media_claim() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- media_erasure_guard validates this exact, one-way owner de-identification.
  IF TG_OP='UPDATE' AND OLD.uploader_id IS NOT NULL AND NEW.uploader_id IS NULL THEN RETURN NEW; END IF;
  IF OLD.purpose IN ('knowledge-image','blog-image') AND OLD.claimed_at IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Document media claims are permanent' USING ERRCODE = '23514';
    END IF;
    IF ROW(NEW.route, NEW.media_id, NEW.container_id, NEW.uploader_id, NEW.purpose, NEW.claimed_at)
      IS DISTINCT FROM
      ROW(OLD.route, OLD.media_id, OLD.container_id, OLD.uploader_id, OLD.purpose, OLD.claimed_at) THEN
      RAISE EXCEPTION 'Document media claims are permanent' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF OLD.claimed_realm_id IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Realm media claims are permanent' USING ERRCODE = '23514';
    END IF;
    IF ROW(NEW.route, NEW.media_id, NEW.container_id, NEW.uploader_id, NEW.purpose, NEW.claimed_at, NEW.claimed_realm_id)
      IS DISTINCT FROM
      ROW(OLD.route, OLD.media_id, OLD.container_id, OLD.uploader_id, OLD.purpose, OLD.claimed_at, OLD.claimed_realm_id) THEN
      RAISE EXCEPTION 'Realm media claims are permanent' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_report(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_report() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.outcome IS NULL AND NEW.outcome IS NOT NULL
     AND (to_jsonb(NEW) - ARRAY['outcome', 'resolved_at', 'resolved_by', 'decision_id'])
       = (to_jsonb(OLD) - ARRAY['outcome', 'resolved_at', 'resolved_by', 'decision_id']) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NOT OLD.resolver_erased AND OLD.resolved_by IS NOT NULL
     AND OLD.outcome IS NOT NULL AND NEW.resolver_erased AND NEW.resolved_by IS NULL
     AND (to_jsonb(NEW) - ARRAY['resolved_by', 'resolver_erased'])
       = (to_jsonb(OLD) - ARRAY['resolved_by', 'resolver_erased'])
     AND EXISTS (SELECT FROM access.erasure e JOIN access.account a USING (route,account_id)
                 WHERE e.route=(get_byte(uuid_send(OLD.resolved_by),10)*256+get_byte(uuid_send(OLD.resolved_by),11))
                   AND e.account_id=OLD.resolved_by AND e.version=1 AND a.state='deleted' AND a.authn_fenced) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NOT OLD.reporter_erased AND OLD.reporter_account_id IS NOT NULL
     AND NEW.reporter_erased AND NEW.reporter_account_id IS NULL AND NEW.evidence IS NULL
     AND NEW.rule_post_id IS NULL AND NEW.rule_revision_id IS NULL AND NEW.rule_block_id IS NULL
     AND (to_jsonb(NEW) - ARRAY['evidence', 'reporter_account_id', 'reporter_erased', 'rule_post_id', 'rule_revision_id', 'rule_block_id'])
       = (to_jsonb(OLD) - ARRAY['evidence', 'reporter_account_id', 'reporter_erased', 'rule_post_id', 'rule_revision_id', 'rule_block_id']) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Report records and their resolved outcomes are immutable' USING ERRCODE = '23514';
END;
$$;


--
-- Name: guard_review_revision(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_review_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  thread_kind text;
  first_post_id uuid;
  review_subject_id uuid;
BEGIN
  SELECT t.kind, t.first_post_id, t.review_subject_id
    INTO thread_kind, first_post_id, review_subject_id
  FROM content.thread t
  WHERE t.route = NEW.route AND t.thread_id = NEW.thread_id;

  IF thread_kind IS NULL THEN
    RAISE EXCEPTION 'Revision thread is missing' USING ERRCODE = '23503';
  END IF;
  IF (thread_kind <> 'review' OR NEW.post_id <> first_post_id)
     AND (cardinality(NEW.review_tag_ids) > 0 OR cardinality(NEW.platform_review_tag_ids) > 0) THEN
    RAISE EXCEPTION 'Only a review opening can carry review tags' USING ERRCODE = '23514';
  END IF;
  IF thread_kind = 'review' THEN
    IF NEW.post_id = first_post_id AND NEW.subject_ids IS DISTINCT FROM ARRAY[review_subject_id]::uuid[] THEN
      RAISE EXCEPTION 'A review revision must retain exactly its target subject' USING ERRCODE = '23514';
    END IF;
    IF NEW.post_id <> first_post_id AND NEW.vote_citation IS NOT NULL THEN
      RAISE EXCEPTION 'Only a review first post may cite a vote' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.vote_citation IS NOT NULL THEN
    RAISE EXCEPTION 'Only a review may cite a vote' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_review_thread(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_review_thread() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NOT OLD.review_live AND NEW.review_live AND NOT EXISTS (
    SELECT 1 FROM content.post p WHERE p.route = NEW.route AND p.post_id = NEW.first_post_id
      AND p.availability = 'available' AND p.purge_started_at IS NULL
      AND p.visibility <> 'taken_down' AND NEW.availability = 'available' AND NEW.visibility <> 'taken_down'
  ) THEN
    RAISE EXCEPTION 'A removed review cannot become live again' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_revision(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Revision identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.thread_id, NEW.post_id, NEW.revision_id,
         NEW.licence, NEW.subject_ids, NEW.board_id, NEW.recorded_transaction_id, NEW.recorded_at,
         NEW.media_ids, NEW.vote_citation, NEW.review_tag_ids, NEW.platform_review_tag_ids)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.thread_id, OLD.post_id, OLD.revision_id,
         OLD.licence, OLD.subject_ids, OLD.board_id, OLD.recorded_transaction_id, OLD.recorded_at,
         OLD.media_ids, OLD.vote_citation, OLD.review_tag_ids, OLD.platform_review_tag_ids)
     OR OLD.availability <> 'available' OR NEW.availability <> 'erased'
     OR OLD.body IS NULL OR OLD.body_sha256 IS NULL
     OR NEW.body IS NOT NULL OR NEW.body_sha256 IS NOT NULL OR NEW.search_text IS NOT NULL
     OR NOT EXISTS (
       SELECT 1 FROM content.post p
       WHERE p.route = OLD.route AND p.thread_id = OLD.thread_id AND p.post_id = OLD.post_id
         AND ((p.availability = 'erased' AND p.purge_started_at IS NOT NULL) OR
           (p.author_erased AND p.availability = 'available' AND p.visibility = 'published'
            AND p.head_revision_id <> OLD.revision_id))
     ) THEN
    RAISE EXCEPTION 'Revisions are immutable except explicit erasure' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_revision_disclosure(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_revision_disclosure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Revision disclosure identity is retained for source erasure' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.route, NEW.disclosure_id, NEW.operation_id, NEW.thread_id, NEW.post_id, NEW.revision_id,
         NEW.body_sha256, NEW.licence, NEW.catalogue_id, NEW.catalogue_route,
         NEW.source_post_transaction_id, NEW.source_thread_transaction_id,
         NEW.source_post_security_revision, NEW.source_thread_security_revision,
         NEW.issuer_account_id, NEW.issued_transaction_id, NEW.issued_at,
         NEW.audience_kind, NEW.policy_version, NEW.actor_client_id, NEW.actor_scopes,
         NEW.actor_requested_by, NEW.actor_authn_epoch, NEW.original_minimum_authn_epoch,
         NEW.original_operator_account_id, NEW.original_delegation_transaction_id,
         NEW.original_delegation_issued_valid, NEW.source_digest,
         NEW.creation_idempotency_key, NEW.creation_request_digest)
     IS DISTINCT FROM
     ROW(OLD.route, OLD.disclosure_id, OLD.operation_id, OLD.thread_id, OLD.post_id, OLD.revision_id,
         OLD.body_sha256, OLD.licence, OLD.catalogue_id, OLD.catalogue_route,
         OLD.source_post_transaction_id, OLD.source_thread_transaction_id,
         OLD.source_post_security_revision, OLD.source_thread_security_revision,
         OLD.issuer_account_id, OLD.issued_transaction_id, OLD.issued_at,
         OLD.audience_kind, OLD.policy_version, OLD.actor_client_id, OLD.actor_scopes,
         OLD.actor_requested_by, OLD.actor_authn_epoch, OLD.original_minimum_authn_epoch,
         OLD.original_operator_account_id, OLD.original_delegation_transaction_id,
         OLD.original_delegation_issued_valid, OLD.source_digest,
         OLD.creation_idempotency_key, OLD.creation_request_digest)
     OR OLD.revoked_at IS NOT NULL
     OR NEW.revoked_at IS NULL THEN
    RAISE EXCEPTION 'Revision disclosure binding is immutable and revocation is terminal' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_source_fence(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_source_fence() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Source fence identity must survive erasure' USING ERRCODE = '23514';
  END IF;
  IF (NEW.taken_down_at IS NULL) <> (NEW.takedown_id IS NULL)
    OR (NOT NEW.taken_down AND NEW.taken_down_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Source fence takedown time and id must be set together on takedown'
      USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.route, NEW.source, NEW.external_id, NEW.field_group)
        IS DISTINCT FROM ROW(OLD.route, OLD.source, OLD.external_id, OLD.field_group)
      OR NEW.security_revision < OLD.security_revision
      OR (NEW.taken_down IS DISTINCT FROM OLD.taken_down AND NEW.security_revision <= OLD.security_revision) THEN
      RAISE EXCEPTION 'Source fence identity is immutable and takedown requires an increasing security revision'
        USING ERRCODE = '23514';
    END IF;
    IF (OLD.taken_down AND NEW.taken_down)
        AND ROW(NEW.taken_down_at, NEW.takedown_id)
          IS DISTINCT FROM ROW(OLD.taken_down_at, OLD.takedown_id)
      OR (NOT OLD.taken_down AND NEW.taken_down AND NEW.taken_down_at IS NULL) THEN
      RAISE EXCEPTION 'Source fence takedown provenance is immutable and required on transition'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: guard_subject_thread(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.guard_subject_thread() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(NEW.route, NEW.subject_id, NEW.thread_route, NEW.thread_id)
       IS DISTINCT FROM ROW(OLD.route, OLD.subject_id, OLD.thread_route, OLD.thread_id)
     OR ROW(NEW.source_epoch, NEW.source_position) <= ROW(OLD.source_epoch, OLD.source_position)
     OR NEW.last_activity_at < OLD.last_activity_at THEN
    RAISE EXCEPTION 'Subject thread identity, activity and source watermark cannot regress' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: hosted_language_cleanup_allowed(integer, uuid, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.hosted_language_cleanup_allowed(p_route integer, p_catalogue uuid, p_stage uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM content.hosted_publication_staging_cleanup c
    JOIN content.hosted_publication_staging s USING (route,catalogue_id,stage_id)
    WHERE c.route=p_route AND c.catalogue_id=p_catalogue AND c.stage_id=p_stage
      AND c.cleanup_active AND c.completed_at IS NULL
      AND s.status=c.terminal_status AND s.owner_epoch=c.owner_epoch AND s.sealed_at IS NULL
      AND current_setting('content.hosted_publication_staging_cleanup',true)=
          format('%s:%s:%s:%s',c.route,c.catalogue_id,c.stage_id,c.owner_epoch)
  ) OR EXISTS (
    SELECT 1 FROM content.hosted_version_candidate_cleanup c
    JOIN content.hosted_publication_staging s USING (route,catalogue_id,stage_id)
    WHERE c.route=p_route AND c.catalogue_id=p_catalogue AND c.stage_id=p_stage
      AND c.phase='generation' AND c.cleanup_active AND c.completed_at IS NULL
      AND s.status=c.terminal_status AND s.owner_epoch=c.owner_epoch AND s.sealed_at IS NOT NULL
      AND current_setting('content.hosted_version_candidate_cleanup',true)=
          format('%s:%s:%s:%s',c.route,c.catalogue_id,c.stage_id,c.generation_id)
  );
$$;


--
-- Name: hosted_occurrence_subtree_height(jsonb); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.hosted_occurrence_subtree_height(encoded jsonb) RETURNS smallint
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT (
    SELECT (field.value->1->>'value')::smallint
    FROM jsonb_array_elements(
      CASE WHEN encoded->>'kind'='object' THEN encoded->'value' ELSE '[]'::jsonb END
    ) AS field(value)
    WHERE field.value->>0 = 'subtreeHeight'
    LIMIT 1
  )
$$;


--
-- Name: index_hosted_post_subject(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.index_hosted_post_subject() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO content.hosted_post_subject (route, subject_id, thread_id)
  SELECT NEW.route, ref.subject_id, NEW.thread_id
  FROM content.post p
  JOIN content.revision r
    ON (r.route,r.thread_id,r.post_id,r.revision_id) = (p.route,p.thread_id,p.post_id,p.head_revision_id)
  CROSS JOIN LATERAL unnest(r.subject_ids) ref(subject_id)
  WHERE (p.route,p.thread_id,p.post_id) = (NEW.route,NEW.thread_id,NEW.catalogue_id)
    AND NEW.route = get_byte(uuid_send(ref.subject_id), 10) * 256 + get_byte(uuid_send(ref.subject_id), 11)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;


--
-- Name: interactive_intent_usage(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.interactive_intent_usage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    PERFORM content.adjust_interactive_balance(NEW.owner_id,0,0,0,1,NEW.byte_count);
  ELSIF TG_OP='DELETE' THEN
    PERFORM content.adjust_interactive_balance(OLD.owner_id,0,0,0,-(OLD.state='staged')::integer,-OLD.byte_count);
  ELSIF OLD.state='staged' AND NEW.state<>'staged' THEN
    PERFORM content.adjust_interactive_balance(OLD.owner_id,0,0,0,-1,0);
  END IF;
  RETURN NEW;
END $$;


--
-- Name: interactive_package_usage(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.interactive_package_usage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE p content.interactive_package; added integer:=0; uploading integer:=0;
  n integer; complete boolean; stored integer;
BEGIN
  IF TG_OP<>'INSERT' AND OLD.state<>'cancelled' THEN
    added:=-1;
    uploading:=-(OLD.state='uploading')::integer;
  END IF;
  IF TG_OP<>'DELETE' AND NEW.state<>'cancelled' THEN
    p:=NEW;
    added:=added+1;
    uploading:=uploading+(NEW.state='uploading')::integer;
  ELSE
    p:=OLD;
  END IF;
  n:=p.source_bytes+p.output_bytes;
  -- Count cancelled receipts until their TTL too. A succession of cancelled
  -- uploads cannot build an unbounded backlog of metadata or provider bytes.
  PERFORM content.adjust_interactive_balance(p.owner_id,n*added,
    (TG_OP='INSERT')::integer-(TG_OP='DELETE')::integer,uploading,0,0);
  IF TG_OP='DELETE' OR NEW.state='cancelled' THEN
    -- Only committed parts are immediately collectible. Unconfirmed PUTs
    -- keep their original expiry beyond the provider's write deadline.
    UPDATE content.interactive_object SET state='retired',due=statement_timestamp()
      WHERE route=p.route AND package_version_id=p.package_version_id AND state='held';
    PERFORM content.set_file_usage(p.route,'interactive',p.package_version_id,
      NULL,NULL,'post',p.package_version_id,NULL,0,0,0,0);
    RETURN OLD;
  END IF;
  complete:=p.state='sealed';
  stored:=CASE WHEN complete THEN n ELSE least(p.source_bytes,p.next_index*1048576) END;
  PERFORM content.set_file_usage(p.route,'interactive',p.package_version_id,
    'account',p.owner_id,'post',COALESCE(p.post_id,p.package_version_id),NULL,
    CASE WHEN complete THEN n ELSE 0 END,stored,CASE WHEN complete THEN 0 ELSE n END,
    complete::integer,(NOT complete)::integer);
  RETURN NEW;
END $$;


--
-- Name: knowledge_block_ids(bytea); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.knowledge_block_ids(bytes bytea) RETURNS text[]
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  WITH RECURSIVE nodes(value) AS (
    SELECT convert_from(bytes, 'UTF8')::jsonb -> 'doc'
    UNION ALL
    SELECT child.value
    FROM nodes
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(nodes.value -> 'content', '[]'::jsonb)) child(value)
  )
  SELECT COALESCE(array_agg(value -> 'attrs' ->> 'id')
    FILTER (WHERE value -> 'attrs' ->> 'id' IS NOT NULL), '{}'::text[])
  FROM nodes;
$$;


--
-- Name: knowledge_document_eligible(integer, uuid, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.knowledge_document_eligible(selected_route integer, selected_document uuid, include_trashed_target boolean DEFAULT false) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  WITH RECURSIVE retained AS (
    SELECT 1 FROM content.knowledge_document d
    JOIN content.knowledge_publication p
      ON p.route=d.route AND p.document_id=d.document_id AND p.publication_id=d.current_publication_id
     AND p.lifecycle_generation=d.lifecycle_generation
    JOIN content.knowledge_publication_selection s
      ON s.route=p.route AND s.document_id=p.document_id AND s.lifecycle_generation=p.lifecycle_generation
     AND s.revision_id=p.revision_id AND s.publication_id=p.publication_id
    WHERE d.route=selected_route AND d.document_id=selected_document AND d.account_erased
      AND d.retained_public_generation=d.lifecycle_generation AND d.deleted_at IS NULL
      AND d.purge_started_at IS NULL AND NOT d.purge_completed
  ), path AS (
    SELECT p.notebook_id,p.placement_id,p.parent_id,0 AS depth,
      (d.deleted_at IS NULL OR include_trashed_target) AND d.purge_started_at IS NULL AND NOT d.purge_completed AS eligible
    FROM content.knowledge_document d
    JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id AND NOT n.account_erased
    JOIN content.knowledge_placement p ON p.route=d.route AND p.notebook_id=d.notebook_id AND p.document_id=d.document_id
    WHERE d.route=selected_route AND d.document_id=selected_document AND NOT d.account_erased
    UNION ALL
    SELECT p.notebook_id,p.placement_id,p.parent_id,child.depth+1,
      d.deleted_at IS NULL AND d.purge_started_at IS NULL AND NOT d.purge_completed
    FROM path child
    JOIN content.knowledge_placement p
      ON p.route=selected_route AND p.notebook_id=child.notebook_id AND p.placement_id=child.parent_id
    JOIN content.knowledge_document d ON d.route=p.route AND d.notebook_id=p.notebook_id AND d.document_id=p.document_id
    WHERE child.depth<31
  )
  SELECT EXISTS(SELECT 1 FROM retained) OR COALESCE(bool_and(eligible) AND bool_or(parent_id IS NULL),false) FROM path;
$$;


--
-- Name: lock_charge_policy(text); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.lock_charge_policy(p_category text) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM 1 FROM content.file_charge_policy WHERE category=p_category AND scope='default'
    AND scope_id='00000000-0000-0000-0000-000000000000' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unsupported charge policy' USING ERRCODE='RZ400'; END IF;
END $$;


--
-- Name: lock_hosted_language_opening(integer, uuid, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.lock_hosted_language_opening(p_route integer, p_catalogue uuid, terminal boolean) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE source_thread uuid;
BEGIN
  SELECT thread_id INTO source_thread FROM content.hosted_catalogue
    WHERE route=p_route AND catalogue_id=p_catalogue;
  IF NOT FOUND THEN RETURN false; END IF;
  IF source_thread IS NULL THEN
    PERFORM 1 FROM content.manuscript m
      WHERE m.route=p_route AND m.catalogue_id=p_catalogue AND m.document_id=p_catalogue
        AND CASE WHEN terminal THEN m.author_erased AND m.availability='erased'
                 ELSE m.availability='available' AND NOT m.author_erased AND m.visibility<>'taken_down' END
      FOR UPDATE;
  ELSE
    PERFORM 1 FROM content.post p
      WHERE p.route=p_route AND p.thread_id=source_thread AND p.post_id=p_catalogue
        AND CASE WHEN terminal THEN (p.availability='erased' AND p.purge_started_at IS NOT NULL)
                                 OR (p.availability='available' AND p.visibility='published' AND p.author_erased)
                 ELSE p.availability='available' AND NOT p.author_erased END
      FOR UPDATE;
  END IF;
  RETURN FOUND;
END;
$$;


--
-- Name: manuscript_title_terminal(integer, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.manuscript_title_terminal(p_route integer, p_editor uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE STRICT
    AS $$
DECLARE editor_route integer := get_byte(uuid_send(p_editor),10)*256 + get_byte(uuid_send(p_editor),11);
        terminal boolean;
BEGIN
  IF NOT EXISTS (
    SELECT FROM core.partition a,core.partition b
    WHERE a.partition_no=p_route/16 AND b.partition_no=editor_route/16
      AND a.node COLLATE "C"=b.node COLLATE "C" AND a.write_state='active' AND b.write_state='active'
      AND a.moved_to IS NULL AND b.moved_to IS NULL
  ) THEN
    RAISE EXCEPTION 'Manuscript title home unavailable' USING ERRCODE='40001';
  END IF;
  SELECT state='deleted' AND authn_fenced INTO terminal
    FROM access.account WHERE route=editor_route AND account_id=p_editor AND kind='actor';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Missing manuscript title contributor' USING ERRCODE='40001';
  END IF;
  RETURN terminal;
END;
$$;


--
-- Name: manuscript_title_value(integer, uuid, uuid, text, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.manuscript_title_value(p_route integer, p_catalogue uuid, p_revision uuid, p_title text, p_editor uuid) RETURNS text
    LANGUAGE sql STABLE
    AS $$
  SELECT CASE WHEN p_editor IS NULL OR NOT content.manuscript_title_terminal(p_route,p_editor)
    OR content.retain_manuscript_title(p_route,p_catalogue,p_revision) THEN p_title ELSE '' END
$$;


--
-- Name: mark_hosted_locator_pending(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.mark_hosted_locator_pending() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE content.post SET hosted_locator_pending=true
    WHERE route=NEW.route AND thread_id=NEW.thread_id AND post_id=NEW.catalogue_id;
  RETURN NEW;
END;
$$;


--
-- Name: mark_restored_hosted_locator_pending(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.mark_restored_hosted_locator_pending() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.availability='available' AND OLD.availability IS DISTINCT FROM NEW.availability
    AND EXISTS (SELECT 1 FROM content.hosted_catalogue
      WHERE route=NEW.route AND thread_id=NEW.thread_id AND catalogue_id=NEW.post_id) THEN
    NEW.hosted_locator_pending=true;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: media_routes_match(integer, uuid[]); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.media_routes_match(route integer, media_ids uuid[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  SELECT COALESCE(bool_and(media_id IS NOT NULL AND
    route = get_byte(uuid_send(media_id), 10) * 256 + get_byte(uuid_send(media_id), 11)), true)
  FROM unnest(media_ids) AS media_id
$$;


--
-- Name: operation_routable_uuid(uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.operation_routable_uuid(id uuid) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  SELECT id::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
$_$;


--
-- Name: operation_scopes_valid(text[]); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.operation_scopes_valid(scopes text[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  SELECT (cardinality(scopes) = 0 OR array_ndims(scopes) = 1)
    AND cardinality(scopes) <= 512
    AND octet_length(array_to_string(scopes, ' ')) <= 66047
    AND COALESCE(bool_and(scope IS NOT NULL AND scope ~ '^[!-~]{1,128}$'
      AND position('"' in scope) = 0 AND position(chr(92) in scope) = 0), true)
  FROM unnest(scopes) AS scope
$_$;


--
-- Name: operation_terminal(text, jsonb, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.operation_terminal(wid text, proof jsonb, require_live boolean) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF wid IS NULL THEN RETURN false; END IF;
  IF proof IS NOT NULL THEN
    -- The source guard admits a proof only while this exact terminal status
    -- exists. Keep the writer and restore locks through party minimization.
    PERFORM 1 FROM dbos.workflow_writer_fence_domain d
    JOIN dbos.workflow_writer_fences f ON f.workflow_uuid=wid
    WHERE d.singleton AND f.generation=2 AND proof=jsonb_build_object(
      'status',proof->>'status','domain',d.restore_generation,
      'closure',f.closure_id,'closedAt',f.closed_at::text)
      AND proof->>'status' IN ('SUCCESS','ERROR','CANCELLED','MAX_RECOVERY_ATTEMPTS_EXCEEDED')
    FOR SHARE OF d,f;
    IF NOT FOUND THEN RETURN false; END IF;
    IF NOT require_live THEN RETURN true; END IF;
  END IF;
  PERFORM 1 FROM dbos.workflow_status s
  WHERE s.workflow_uuid=wid AND s.application_name='rezics-kernel' AND s.name='content.authorErase'
    AND s.status IN ('SUCCESS','ERROR','CANCELLED','MAX_RECOVERY_ATTEMPTS_EXCEEDED')
    AND (proof IS NULL OR (s.status=proof->>'status' AND s.completed_at IS NOT NULL))
  FOR SHARE OF s;
  RETURN FOUND;
END;
$$;


--
-- Name: prepare_manuscript_estimate(integer, uuid, uuid, bigint, uuid[], uuid[]); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.prepare_manuscript_estimate(home integer, book uuid, generation uuid, next_sequence bigint, documents uuid[], revisions uuid[]) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF cardinality(documents)>20 OR cardinality(documents)<>cardinality(revisions) THEN
    RAISE EXCEPTION 'Invalid manuscript candidate page' USING ERRCODE='23514';
  END IF;
  IF next_sequence=1 THEN
    INSERT INTO content.hosted_manuscript_candidate (route,catalogue_id,generation_id)
    SELECT home,book,generation FROM content.hosted_catalogue
    WHERE route=home AND catalogue_id=book AND manuscript_id=book AND thread_id IS NULL;
  END IF;
  PERFORM FROM content.hosted_manuscript_candidate
  WHERE route=home AND catalogue_id=book AND generation_id=generation
    AND generation_sequence=next_sequence-1 FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  INSERT INTO content.hosted_manuscript_pin AS p
    (route,catalogue_id,selection_id,document_id,revision_id,uses,restricted,counted)
  SELECT home,book,generation,document_id,revision_id,count(*),false,false
  FROM unnest(documents,revisions) AS pins(document_id,revision_id)
  GROUP BY document_id,revision_id
  ON CONFLICT (route,catalogue_id,selection_id,document_id,revision_id)
  DO UPDATE SET uses=p.uses+excluded.uses;

  -- The authority pass must admit every exact target before activation.
  -- A transient hold on the live release must not be copied into the build.
  UPDATE content.hosted_manuscript_candidate
  SET generation_sequence=next_sequence,canonical_uses=canonical_uses+cardinality(documents),
      chapter_count=chapter_count+delta.chapters,character_count=character_count+delta.characters,
      word_count=word_count+delta.words,missing_character_count=missing_character_count+delta.missing_characters,
      missing_word_count=missing_word_count+delta.missing_words
  FROM (
    SELECT coalesce(sum(d.chapters),0) AS chapters,coalesce(sum(d.characters),0) AS characters,
           coalesce(sum(d.words),0) AS words,coalesce(sum(d.missing_characters),0) AS missing_characters,
           coalesce(sum(d.missing_words),0) AS missing_words
    FROM (SELECT DISTINCT unnest(documents) AS doc) page
    CROSS JOIN LATERAL content.select_manuscript_pin(home,book,generation,page.doc,true) d
  ) delta
  WHERE route=home AND catalogue_id=book AND generation_id=generation;
  RETURN true;
END;
$$;


--
-- Name: media; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.media (
    trashed boolean DEFAULT false NOT NULL,
    route integer NOT NULL,
    media_id uuid NOT NULL,
    container_id uuid NOT NULL,
    uploader_id uuid,
    reservation_request_id text,
    purpose text NOT NULL,
    media_type text,
    byte_count bigint,
    declared_sha256 text,
    actual_byte_count bigint,
    sha256 text,
    state text NOT NULL,
    decision text,
    key text NOT NULL,
    claimed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    transaction_id uuid NOT NULL,
    erased boolean DEFAULT false NOT NULL,
    collection_pending boolean DEFAULT false NOT NULL,
    source_url text,
    credit jsonb,
    provenance jsonb,
    taken_down boolean DEFAULT false NOT NULL,
    security_revision bigint DEFAULT 0 NOT NULL,
    width integer,
    height integer,
    thumbhash bytea,
    average_color text,
    crop integer[],
    focal_x real,
    focal_y real,
    claimed_item_id uuid,
    claimed_realm_id uuid,
    knowledge_publication_generation bigint,
    reservation_place_id uuid,
    reservation_subject_id uuid,
    claimed_document_id uuid,
    wiki_adopted boolean DEFAULT false NOT NULL,
    wiki_subject_type text,
    wiki_purpose text,
    wiki_active boolean DEFAULT false NOT NULL,
    wiki_credit_erased boolean DEFAULT false NOT NULL,
    storage_purged boolean DEFAULT false NOT NULL,
    CONSTRAINT media_actual_byte_count_check CHECK (((actual_byte_count IS NULL) OR (actual_byte_count > 0))),
    CONSTRAINT media_avatar_owner_check CHECK (((purpose <> 'avatar'::text) OR ((container_id = uploader_id) AND (source_url IS NULL) AND (credit IS NULL) AND (provenance IS NULL)))),
    CONSTRAINT media_byte_count_check CHECK (((byte_count >= 1) AND (byte_count <= 20971520))),
    CONSTRAINT media_check CHECK ((route = ((get_byte(uuid_send(media_id), 10) * 256) + get_byte(uuid_send(media_id), 11)))),
    CONSTRAINT media_check1 CHECK ((route = ((get_byte(uuid_send(container_id), 10) * 256) + get_byte(uuid_send(container_id), 11)))),
    CONSTRAINT media_check2 CHECK ((key = (('m/'::text || (media_id)::text) || '/original'::text))),
    CONSTRAINT media_check3 CHECK (((sha256 IS NULL) OR (declared_sha256 IS NULL) OR (sha256 = declared_sha256))),
    CONSTRAINT media_check4 CHECK (((NOT wiki_adopted) OR ((purpose = 'cover'::text) AND (claimed_at IS NOT NULL)))),
    CONSTRAINT media_check5 CHECK (((claimed_at IS NULL) OR (state = 'available'::text))),
    CONSTRAINT media_check6 CHECK (((NOT collection_pending) OR (claimed_at IS NULL))),
    CONSTRAINT media_check7 CHECK ((NOT (collection_pending AND erased))),
    CONSTRAINT media_check8 CHECK (((NOT wiki_credit_erased) OR wiki_adopted)),
    CONSTRAINT media_check9 CHECK (((NOT storage_purged) OR ((NOT trashed) AND (erased OR (state = 'rejected'::text))))),
    CONSTRAINT media_claimed_item_check CHECK (((claimed_item_id IS NULL) OR ((purpose = 'post-image'::text) AND (claimed_at IS NOT NULL)))),
    CONSTRAINT media_claimed_item_route_check CHECK ((route = ((get_byte(uuid_send(claimed_item_id), 10) * 256) + get_byte(uuid_send(claimed_item_id), 11)))),
    CONSTRAINT media_collection_state_check CHECK (((NOT collection_pending) OR (state = ANY (ARRAY['reserved'::text, 'rejected'::text])))),
    CONSTRAINT media_cover_metadata_size CHECK (((purpose <> 'cover'::text) OR (((char_length(source_url) >= 1) AND (char_length(source_url) <= 2048)) AND (octet_length(convert_to((credit)::text, 'UTF8'::name)) <= 8192) AND ((char_length((credit ->> 'rightsHolder'::text)) >= 1) AND (char_length((credit ->> 'rightsHolder'::text)) <= 1024)) AND ((char_length(((credit -> 'via'::text) ->> 'name'::text)) >= 1) AND (char_length(((credit -> 'via'::text) ->> 'name'::text)) <= 1024)) AND ((char_length(((credit -> 'via'::text) ->> 'url'::text)) >= 1) AND (char_length(((credit -> 'via'::text) ->> 'url'::text)) <= 1024)) AND ((char_length((credit ->> 'license'::text)) >= 1) AND (char_length((credit ->> 'license'::text)) <= 128)) AND (((credit ->> 'license'::text) ~ '^[A-Za-z0-9.+-]+$'::text) OR ((credit ->> 'license'::text) ~ '^LicenseRef-[A-Za-z0-9.-]+$'::text)) AND (octet_length(convert_to((provenance)::text, 'UTF8'::name)) <= 65536) AND ((jsonb_array_length((provenance -> 'references'::text)) >= 1) AND (jsonb_array_length((provenance -> 'references'::text)) <= 128))))),
    CONSTRAINT media_cover_provenance_check CHECK (((purpose <> 'cover'::text) OR (((source_url IS NOT NULL) AND (source_url ~ '^https://[^[:space:]]+$'::text) AND (char_length(source_url) <= 2048) AND (credit IS NOT NULL) AND (jsonb_typeof(credit) = 'object'::text) AND (jsonb_typeof((credit -> 'rightsHolder'::text)) = 'string'::text) AND ((char_length((credit ->> 'rightsHolder'::text)) >= 1) AND (char_length((credit ->> 'rightsHolder'::text)) <= 1024)) AND (jsonb_typeof((credit -> 'via'::text)) = 'object'::text) AND (jsonb_typeof(((credit -> 'via'::text) -> 'name'::text)) = 'string'::text) AND ((char_length(((credit -> 'via'::text) ->> 'name'::text)) >= 1) AND (char_length(((credit -> 'via'::text) ->> 'name'::text)) <= 1024)) AND (((credit -> 'via'::text) ->> 'url'::text) ~ '^https://[^[:space:]]+$'::text) AND (jsonb_typeof((credit -> 'license'::text)) = 'string'::text) AND (char_length((credit ->> 'license'::text)) > 0) AND (jsonb_typeof((credit -> 'obligations'::text)) = 'array'::text) AND (provenance IS NOT NULL) AND (jsonb_typeof(provenance) = 'object'::text) AND ((provenance ->> 'source'::text) ~ '^[a-z][a-z0-9_-]{0,31}$'::text) AND (char_length((provenance ->> 'external_id'::text)) > 0) AND (char_length((provenance ->> 'record_revision'::text)) > 0) AND ((provenance ->> 'digest'::text) ~ '^[0-9a-f]{64}$'::text) AND (char_length((provenance ->> 'converter_revision'::text)) > 0) AND ((provenance ->> 'field_group'::text) = 'cover'::text) AND (jsonb_typeof((provenance -> 'references'::text)) = 'array'::text) AND ((jsonb_array_length((provenance -> 'references'::text)) >= 1) AND (jsonb_array_length((provenance -> 'references'::text)) <= 128))) IS TRUE))),
    CONSTRAINT media_crop_check CHECK (((crop IS NULL) OR ((array_ndims(crop) = 1) AND (array_lower(crop, 1) = 1) AND (cardinality(crop) = 4) AND (array_position(crop, NULL::integer) IS NULL) AND (crop[1] >= 0) AND (crop[2] >= 0) AND (crop[3] >= 1) AND (crop[4] >= 1)))),
    CONSTRAINT media_decision_check CHECK (((decision IS NULL) OR (char_length(decision) > 0))),
    CONSTRAINT media_declared_measurements_check CHECK (((purpose = 'cover'::text) OR ((byte_count IS NOT NULL) AND (media_type IS NOT NULL)))),
    CONSTRAINT media_declared_sha256_check CHECK ((declared_sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT media_document_browser_provenance_check CHECK (((purpose <> ALL (ARRAY['knowledge-image'::text, 'blog-image'::text])) OR ((source_url IS NULL) AND (credit IS NULL) AND (provenance IS NULL) AND (claimed_item_id IS NULL) AND (claimed_realm_id IS NULL)))),
    CONSTRAINT media_focal_point_check CHECK ((((focal_x IS NULL) AND (focal_y IS NULL)) OR ((focal_x IS NOT NULL) AND (focal_y IS NOT NULL) AND (focal_x >= (0)::double precision) AND (focal_x <= (1)::double precision) AND (focal_y >= (0)::double precision) AND (focal_y <= (1)::double precision)))),
    CONSTRAINT media_knowledge_publication_generation_check CHECK (((knowledge_publication_generation IS NULL) OR ((purpose = 'knowledge-image'::text) AND (claimed_at IS NOT NULL) AND (knowledge_publication_generation >= 0)))),
    CONSTRAINT media_manuscript_claim_check CHECK (
CASE
    WHEN (purpose = 'manuscript-image'::text) THEN ((source_url IS NULL) AND (credit IS NULL) AND (provenance IS NULL) AND (claimed_item_id IS NULL) AND (claimed_realm_id IS NULL) AND ((claimed_at IS NULL) = (claimed_document_id IS NULL)) AND (route = ((get_byte(uuid_send(uploader_id), 10) * 256) + get_byte(uuid_send(uploader_id), 11))))
    ELSE (claimed_document_id IS NULL)
END),
    CONSTRAINT media_measurements_check CHECK (((((state = 'reserved'::text) AND (actual_byte_count IS NULL) AND (sha256 IS NULL) AND (decision IS NULL) AND (claimed_at IS NULL)) OR ((state = ANY (ARRAY['uploaded'::text, 'available'::text, 'rejected'::text])) AND (byte_count IS NOT NULL) AND (media_type IS NOT NULL) AND (actual_byte_count IS NOT NULL) AND (actual_byte_count = byte_count) AND (sha256 IS NOT NULL) AND (((state = 'uploaded'::text) AND (decision IS NULL) AND (claimed_at IS NULL)) OR ((state = 'available'::text) AND (decision IS NULL)) OR ((state = 'rejected'::text) AND (decision IS NOT NULL) AND (claimed_at IS NULL)))) OR ((purpose = 'cover'::text) AND (state = 'rejected'::text) AND (byte_count IS NULL) AND (media_type IS NULL) AND (actual_byte_count IS NULL) AND (sha256 IS NULL) AND (declared_sha256 IS NULL) AND (decision IS NOT NULL) AND (claimed_at IS NULL))) IS TRUE)),
    CONSTRAINT media_media_type_check CHECK ((media_type = ANY (ARRAY['image/avif'::text, 'image/gif'::text, 'image/jpeg'::text, 'image/png'::text, 'image/webp'::text]))),
    CONSTRAINT media_publication_binding_check CHECK ((((reservation_place_id IS NULL) AND (reservation_subject_id IS NULL)) OR ((purpose = 'post-image'::text) AND (reservation_place_id IS NOT NULL)))),
    CONSTRAINT media_purpose_check CHECK ((purpose = ANY (ARRAY['post-image'::text, 'cover'::text, 'avatar'::text, 'realm-icon'::text, 'realm-banner'::text, 'knowledge-image'::text, 'blog-image'::text, 'zone-avatar'::text, 'zone-header-artwork'::text, 'manuscript-image'::text]))),
    CONSTRAINT media_realm_asset_check CHECK (((purpose <> ALL (ARRAY['realm-icon'::text, 'realm-banner'::text])) OR ((source_url IS NULL) AND (credit IS NULL) AND (provenance IS NULL) AND (claimed_item_id IS NULL)))),
    CONSTRAINT media_realm_claim_check CHECK (((claimed_realm_id IS NULL) OR ((purpose = ANY (ARRAY['realm-icon'::text, 'realm-banner'::text])) AND (claimed_realm_id = container_id) AND (claimed_at IS NOT NULL)))),
    CONSTRAINT media_reservation_request_id_check CHECK (((char_length(reservation_request_id) >= 1) AND (char_length(reservation_request_id) <= 255))),
    CONSTRAINT media_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT media_security_revision_check CHECK ((security_revision >= 0)),
    CONSTRAINT media_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT media_state_check CHECK ((state = ANY (ARRAY['reserved'::text, 'uploaded'::text, 'available'::text, 'rejected'::text]))),
    CONSTRAINT media_trashed_check CHECK (((NOT trashed) OR (erased AND (state = ANY (ARRAY['uploaded'::text, 'available'::text]))))),
    CONSTRAINT media_wiki_purpose_check CHECK ((wiki_purpose = ANY (ARRAY['cover'::text, 'screenshot'::text]))),
    CONSTRAINT wiki_subject_use CHECK ((((wiki_subject_type IS NULL) AND (wiki_purpose IS NULL) AND (NOT wiki_active)) OR ((wiki_subject_type IS NOT NULL) AND (wiki_purpose IS NOT NULL) AND wiki_adopted)))
);


--
-- Name: project_image_storage(content.media, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.project_image_storage(m content.media, p_enforce boolean DEFAULT true) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  category text := CASE m.purpose
    WHEN 'post-image' THEN 'post'
    WHEN 'manuscript-image' THEN 'book'
    WHEN 'knowledge-image' THEN 'knowledge'
    WHEN 'blog-image' THEN 'blog'
    WHEN 'avatar' THEN 'avatar'
    WHEN 'cover' THEN 'wiki'
    WHEN 'realm-icon' THEN 'realm'
    WHEN 'realm-banner' THEN 'realm'
    WHEN 'zone-avatar' THEN 'zone'
    WHEN 'zone-header-artwork' THEN 'zone'
  END;
  platform constant uuid := '00000000-0000-0000-0000-000000000000';
  kind text := 'account';
  owner_id uuid;
  resource_id uuid := m.container_id;
  contributor uuid;
  physical bigint := 0;
  reserved bigint := 0;
  active boolean := true;
BEGIN
  IF category IS NULL THEN RAISE EXCEPTION 'Unknown image storage category'; END IF;
  IF NOT m.storage_purged AND m.actual_byte_count IS NOT NULL THEN
    -- At most twelve slots under the media key.
    SELECT m.actual_byte_count+COALESCE(sum(v.byte_count),0) INTO physical
    FROM content.media_variant v WHERE v.route=m.route AND v.media_id=m.media_id;
  END IF;
  IF NOT m.erased AND NOT m.collection_pending THEN
    IF m.state='reserved' THEN reserved := COALESCE(m.byte_count,0); END IF;
    IF m.claimed_at IS NOT NULL THEN
      CASE category
        WHEN 'post' THEN
          resource_id := m.claimed_item_id;
          SELECT CASE WHEN p.author_erased THEN platform ELSE p.author_account_id END,
                 p.availability='available'
          INTO owner_id,active FROM content.post p WHERE p.route=m.route AND p.post_id=resource_id;
        WHEN 'book' THEN
          SELECT CASE WHEN b.author_erased THEN platform ELSE b.author_account_id END,
                 b.availability='available'
          INTO owner_id,active FROM content.manuscript b
          WHERE b.route=m.route AND b.catalogue_id=m.container_id AND b.document_id=m.container_id;
        WHEN 'knowledge' THEN
          SELECT CASE WHEN d.account_erased THEN platform ELSE n.owner_account_id END,
                 d.deleted_at IS NULL AND d.purge_started_at IS NULL AND NOT d.purge_completed
          INTO owner_id,active FROM content.knowledge_document d
          LEFT JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id
          WHERE d.route=m.route AND d.document_id=m.container_id;
        WHEN 'blog' THEN
          -- Private drafts and recoverable revisions stay in Page custody until permanent erasure.
          SELECT p.owner_id INTO STRICT owner_id FROM content.blog_article a
          JOIN content.page p USING(route,page_id)
          WHERE a.route=m.route AND a.article_id=m.container_id;
        WHEN 'avatar' THEN owner_id := m.container_id;
        WHEN 'realm' THEN kind := 'realm'; owner_id := m.claimed_realm_id;
        WHEN 'zone' THEN kind := 'zone'; owner_id := m.container_id;
        WHEN 'wiki' THEN
          IF m.wiki_adopted THEN
            IF NOT m.wiki_credit_erased THEN contributor := m.uploader_id; END IF;
            IF m.wiki_subject_type IS NOT NULL THEN
              -- A crop, a language variant and a gallery entry may all select one native image.
              -- Withdrawn images still have physical custody, but consume no logical allowance.
              active := m.wiki_active AND NOT m.taken_down;
              PERFORM content.set_file_usage(m.route,'image',m.media_id,'subject',m.container_id,'wiki',
                m.media_id,contributor,CASE WHEN active THEN m.actual_byte_count ELSE 0 END,
                physical,0,active::int,p_subject_type=>m.wiki_subject_type,p_purpose=>m.wiki_purpose,
                p_enforce=>active AND p_enforce);
              RETURN;
            END IF;
            owner_id := platform;
          END IF;
      END CASE;
      IF owner_id=platform THEN kind := 'platform'; END IF;
    END IF;
  END IF;
  PERFORM content.set_file_usage(m.route,'image',m.media_id,kind,owner_id,category,resource_id,contributor,
    CASE WHEN owner_id IS NULL THEN 0 ELSE m.actual_byte_count END,physical,reserved,(owner_id IS NOT NULL)::int);
  IF owner_id IS NOT NULL AND NOT active THEN
    PERFORM content.set_file_resource(m.route,category,resource_id,kind,owner_id,false);
  END IF;
END $$;


--
-- Name: project_music_storage(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.project_music_storage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE n bigint; accepted boolean; uploading boolean;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'music',OLD.id,'account',OLD.owner_id,'music',OLD.id,NULL,0,0,0,0);
    RETURN OLD;
  END IF;
  n := (NEW.draft->>'byteCount')::bigint;
  -- Retain every claimed object, even after rejection or expiry. Only live
  -- reservations and accepted files consume the account's logical quota.
  accepted := NEW.deleted_at IS NULL AND NEW.state IN ('pending','published');
  uploading := NEW.deleted_at IS NULL AND NEW.state='uploading';
  PERFORM content.set_file_usage(NEW.route,'music',NEW.id,'account',NEW.owner_id,'music',NEW.id,
    NEW.contributor_principal,
    CASE WHEN accepted THEN n ELSE 0 END,
    least(n,NEW.next_index::bigint*393216),
    CASE WHEN uploading THEN n ELSE 0 END,accepted::int,uploading::int);
  RETURN NEW;
END;
$$;


--
-- Name: project_save_storage(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.project_save_storage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE complete boolean; reserved boolean;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'save',OLD.storage_id,'account',OLD.account_id,'save',OLD.storage_id,NULL,
      0,0,0,0);
    RETURN OLD;
  END IF;
  complete := NEW.state='complete' AND NOT NEW.trashed;
  -- Recovery keeps the full reservation, even for a discounted save. Irreversible
  -- expiry releases it on the first page while remaining chunks stay measured.
  reserved := NEW.trashed OR NEW.state='uploading';
  PERFORM content.set_file_usage(NEW.route,'save',NEW.storage_id,'account',NEW.account_id,'save',NEW.storage_id,NULL,
    CASE WHEN complete THEN NEW.size_bytes ELSE 0 END,
    least(NEW.size_bytes,NEW.next_chunk::bigint*524288),
    CASE WHEN reserved THEN NEW.size_bytes ELSE 0 END,complete::int,reserved::int,
    p_enforce=>NOT NEW.trashed AND NEW.state<>'expiring');
  RETURN NEW;
END;
$$;


--
-- Name: project_video_storage(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.project_video_storage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE ready boolean; proposal boolean;
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'video',OLD.id,NULL,NULL,'video',OLD.id,NULL,0,0,0,0);
    RETURN OLD;
  END IF;
  IF NEW.state='erased' THEN
    -- Transfer existing physical bytes to the cleanup queue without recording a new upload.
    PERFORM content.set_file_usage(NEW.route,'video',NEW.id,NULL,NULL,'video',NEW.id,NULL,
      0,NEW.confirmed_bytes+NEW.playlist_bytes,0,0);
    RETURN NEW;
  END IF;
  IF NEW.gallery_purpose IS NOT NULL THEN
    PERFORM content.set_file_usage(NEW.route,'video',NEW.id,'subject',
      (NEW.draft#>>'{galleryStorage,subjectId}')::uuid,'video',NEW.id,NEW.contributor_principal,
      NEW.confirmed_bytes,NEW.confirmed_bytes+NEW.playlist_bytes,0,1,
      p_subject_type=>NEW.gallery_holder_type,p_purpose=>NEW.gallery_purpose);
    RETURN NEW;
  END IF;
  ready := NEW.state='ready' AND NEW.deleted_at IS NULL;
  proposal := NEW.draft ? 'galleryStorage';
  PERFORM content.set_file_usage(NEW.route,'video',NEW.id,'account',NEW.owner_id,
    CASE WHEN proposal THEN 'gallery_pending' ELSE 'video' END,NEW.id,
    CASE WHEN NOT proposal THEN NEW.contributor_principal END,
    CASE WHEN ready THEN NEW.confirmed_bytes ELSE 0 END,
    NEW.confirmed_bytes+NEW.playlist_bytes,
    CASE WHEN ready OR NEW.deleted_at IS NOT NULL THEN 0 ELSE NEW.reserved_bytes END,
    ready::int,(NEW.deleted_at IS NULL AND NOT ready AND NEW.reserved_bytes>0)::int);
  RETURN NEW;
END;
$$;


--
-- Name: queue_classification_projection(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.queue_classification_projection() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  item record;
BEGIN
  IF TG_OP = 'UPDATE' AND
     ROW(NEW.route, NEW.board_id, NEW.thread_id) IS DISTINCT FROM ROW(OLD.route, OLD.board_id, OLD.thread_id) THEN
    RAISE EXCEPTION 'Classification locator identity is immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN item := OLD; ELSE item := NEW; END IF;
  INSERT INTO content.classification_pending AS work(route, board_id, thread_id, source, dirty)
  VALUES (item.route, item.board_id, item.thread_id, false, true)
  ON CONFLICT (route, board_id, thread_id, source) DO UPDATE SET dirty = true WHERE NOT work.dirty;
  RETURN NULL;
END;
$$;


--
-- Name: queue_classification_source(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.queue_classification_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  item record;
BEGIN
  IF TG_OP = 'DELETE' THEN item := OLD; ELSE item := NEW; END IF;
  IF item.video_comment OR item.kind <> 'discussion' OR item.publication_place_id = '00000000-0000-8000-8000-000000000000'::uuid THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND
     ROW(OLD.classification_revision, OLD.classification_choices, OLD.visibility, OLD.availability, OLD.published_at)
       IS NOT DISTINCT FROM
     ROW(NEW.classification_revision, NEW.classification_choices, NEW.visibility, NEW.availability, NEW.published_at) THEN
    RETURN NULL;
  END IF;
  IF NOT ((TG_OP <> 'INSERT' AND OLD.visibility = 'published' AND OLD.availability = 'available')
       OR (TG_OP <> 'DELETE' AND NEW.visibility = 'published' AND NEW.availability = 'available')) THEN
    RETURN NULL;
  END IF;
  INSERT INTO content.classification_pending(route, board_id, thread_id, source)
  VALUES (item.route, item.board_id, item.thread_id, true)
  ON CONFLICT (route, board_id, thread_id, source) DO UPDATE SET ticket = EXCLUDED.ticket;
  RETURN NULL;
END;
$$;


--
-- Name: queue_realm_subject_source(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.queue_realm_subject_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  item record;
  opening record;
  edited boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN item := OLD; ELSE item := NEW; END IF;
  IF TG_TABLE_NAME = 'thread' THEN
    IF TG_OP = 'UPDATE' AND ROW(OLD.visibility, OLD.availability, OLD.published_at)
        IS NOT DISTINCT FROM ROW(NEW.visibility, NEW.availability, NEW.published_at) THEN
      RETURN NULL;
    END IF;
    opening := item;
    edited := TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.published_at IS NOT NULL);
  ELSE
    SELECT t.* INTO opening FROM content.thread t
    WHERE t.route = item.route AND t.thread_id = item.thread_id AND t.first_post_id = item.post_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    IF TG_TABLE_NAME = 'revision' THEN
      IF NOT EXISTS (
        SELECT 1 FROM content.post p WHERE p.route = item.route AND p.thread_id = item.thread_id
          AND p.post_id = item.post_id AND p.head_revision_id = item.revision_id
      ) THEN RETURN NULL; END IF;
    END IF;
    edited := true;
  END IF;
  IF opening.video_comment OR opening.publication_place_id = '00000000-0000-8000-8000-000000000000'::uuid
     OR (opening.published_at IS NULL AND opening.visibility = 'draft') THEN
    RETURN NULL;
  END IF;
  INSERT INTO content.realm_subject_pending AS work
    (route, thread_id, realm_id, board_id, published_at, edited)
  VALUES (opening.route, opening.thread_id, opening.publication_place_id, opening.board_id,
          COALESCE(opening.published_at, '-infinity'), edited)
  ON CONFLICT (route, thread_id) DO UPDATE SET ticket = EXCLUDED.ticket,
    published_at = EXCLUDED.published_at, edited = work.edited OR EXCLUDED.edited;
  RETURN NULL;
END;
$$;


--
-- Name: read_charge_rule(text, uuid, uuid, integer); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.read_charge_rule(p_category text, p_owner uuid, p_id uuid, p_route integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE
    AS $$
DECLARE k text:=CASE WHEN p_id IS NOT NULL THEN 'resource' WHEN p_owner IS NOT NULL THEN 'account' ELSE 'default' END;
  target uuid:=COALESCE(p_id,p_owner,'00000000-0000-0000-0000-000000000000');
  selector content.file_charge_policy; effective content.file_charge_rule; inherited content.file_charge_rule;
BEGIN
  IF p_id IS NOT NULL AND NOT EXISTS (
    SELECT FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id
      AND owner_kind='account' AND owner_id=p_owner
  ) THEN RAISE EXCEPTION 'Resource unavailable' USING ERRCODE='RZ404'; END IF;
  SELECT * INTO selector FROM content.file_charge_policy WHERE category=p_category AND scope=k AND scope_id=target;
  SELECT * INTO STRICT effective FROM content.file_charge_rule
    WHERE revision=content.file_effective_rule(p_category,p_owner,p_id);
  SELECT * INTO STRICT inherited FROM content.file_charge_rule WHERE revision=CASE WHEN k='default' THEN 0
    ELSE content.file_effective_rule(p_category,CASE WHEN k='resource' THEN p_owner END,NULL) END;
  RETURN jsonb_build_object('revision',COALESCE(selector.revision,0)::text,
    'effectiveRevision',effective.revision::text,'effective',content.file_rule_json(effective),
    'inheritedRevision',inherited.revision::text,'inherited',content.file_rule_json(inherited),
    'settings',CASE WHEN selector.rule_revision IS NOT NULL THEN content.file_rule_json(effective) END);
END $$;


--
-- Name: record_discussion_order_move(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.record_discussion_order_move() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    source_id uuid;
BEGIN
    IF TG_ARGV[0] = 'board' THEN
        source_id := NEW.board_id;
    ELSE
        source_id := NEW.subject_id;
    END IF;
    INSERT INTO content.discussion_order_generation (route, owner_kind, owner_id)
    VALUES (NEW.route, TG_ARGV[0], source_id)
    ON CONFLICT (route, owner_kind, owner_id) DO UPDATE SET generation = EXCLUDED.generation;
    RETURN NULL;
END;
$$;


--
-- Name: record_file_traffic(text, text, bigint, integer); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.record_file_traffic(p_category text, p_op text, p_bytes bigint, p_route integer) RETURNS void
    LANGUAGE sql
    AS $$
  INSERT INTO content.file_traffic VALUES ((statement_timestamp() AT TIME ZONE 'UTC')::date,p_category,p_op,p_route%128,1,p_bytes)
  ON CONFLICT(day,category,operation,stripe) DO UPDATE
   SET requests=content.file_traffic.requests+1,bytes=content.file_traffic.bytes+EXCLUDED.bytes
$$;


--
-- Name: record_review_discovery_dependencies(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.record_review_discovery_dependencies() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.kind = 'review' THEN
    INSERT INTO content.review_discovery_dependency(route,thread_id,gate_kind,gate_key)
    SELECT NEW.route, NEW.thread_id, keys.kind, keys.id
    FROM (SELECT NULLIF(NEW.publication_place_id, '00000000-0000-8000-8000-000000000000') AS realm_id) place
    LEFT JOIN community.realm r ON r.route = get_byte(uuid_send(place.realm_id),10)*256
                                               + get_byte(uuid_send(place.realm_id),11)
      AND r.realm_id = place.realm_id
    CROSS JOIN LATERAL (VALUES ('thread',NEW.thread_id),('post',NEW.first_post_id),
      ('subject',NEW.review_subject_id),('account',NEW.author_account_id),
      ('realm',place.realm_id),('context',r.context_id),
      ('context','00000000-0000-8000-8000-000000000000'::uuid)) AS keys(kind,id)
    WHERE keys.id IS NOT NULL
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: redact_hosted_ordered_title(jsonb, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.redact_hosted_ordered_title(payload jsonb, nested boolean) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE STRICT
    AS $$
DECLARE fields jsonb;
BEGIN
  IF payload->>'kind' IS DISTINCT FROM 'object' OR jsonb_typeof(payload->'value') IS DISTINCT FROM 'array' THEN
    RETURN payload;
  END IF;
  SELECT jsonb_agg(
    CASE
      WHEN nested AND pair->>0='value' THEN
        jsonb_build_array('value',content.redact_hosted_ordered_title(pair->1,false))
      WHEN NOT nested AND pair->>0='title' AND pair->1->>'kind'='primitive'
           AND jsonb_typeof(pair->1->'value')='string' THEN
        jsonb_build_array('title',jsonb_build_object('kind','primitive','value',NULL))
      ELSE pair
    END ORDER BY ordinal
  ) INTO fields
  FROM jsonb_array_elements(payload->'value') WITH ORDINALITY entry(pair,ordinal);
  RETURN jsonb_set(payload,'{value}',COALESCE(fields,'[]'::jsonb));
END;
$$;


--
-- Name: refresh_community_poll_directory(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.refresh_community_poll_directory() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  opening_id uuid;
  thread_published boolean;
BEGIN
  -- Select the immutable opening key first. Joining through the thread prefix alone
  -- can scan every reply during an otherwise point-sized moderation decision.
  SELECT t.first_post_id, t.visibility = 'published' AND t.availability = 'available'
    INTO opening_id, thread_published
  FROM content.thread t
  WHERE (t.route, t.thread_id) = (NEW.route, NEW.thread_id);
  IF NOT FOUND THEN RETURN NEW; END IF;

  UPDATE content.community_poll p
  SET directory_published = thread_published AND opening.visibility = 'published'
    AND opening.availability = 'available' AND NOT opening.author_erased
  FROM content.post opening
  WHERE (p.route, p.thread_id) = (NEW.route, NEW.thread_id)
    AND (opening.route, opening.thread_id, opening.post_id) = (NEW.route, NEW.thread_id, opening_id)
    AND p.realm_id IS NOT NULL AND p.question IS NOT NULL
    AND p.directory_published IS DISTINCT FROM
      (thread_published AND opening.visibility = 'published'
        AND opening.availability = 'available' AND NOT opening.author_erased);
  RETURN NEW;
END;
$$;


--
-- Name: refresh_hosted_manuscript_count(integer, uuid, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.refresh_hosted_manuscript_count(home integer, book uuid, doc uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  selection uuid;
  eligible boolean;
BEGIN
  SELECT e.selection_id INTO selection FROM content.hosted_manuscript_estimate e
  WHERE e.route=home AND e.catalogue_id=book FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT EXISTS (
    SELECT FROM content.manuscript m
    JOIN content.manuscript_revision h ON (h.route,h.catalogue_id,h.document_id,h.revision_id)
      =(m.route,m.catalogue_id,m.document_id,m.head_revision_id)
    WHERE m.route=home AND m.catalogue_id=book AND m.document_id=doc AND m.visibility='draft'
      AND NOT m.author_erased AND m.availability='available' AND h.availability='available'
      AND NOT EXISTS (SELECT FROM content.manuscript_revision_restriction x
        WHERE x.route=home AND x.revision_id=m.head_revision_id AND x.lifted_at IS NULL)
  ) INTO eligible;
  UPDATE content.hosted_manuscript_estimate
  SET chapter_count=chapter_count+d.chapters,character_count=character_count+d.characters,
      word_count=word_count+d.words,missing_character_count=missing_character_count+d.missing_characters,
      missing_word_count=missing_word_count+d.missing_words
  FROM content.select_manuscript_pin(home,book,selection,doc,eligible) d
  WHERE route=home AND catalogue_id=book AND selection_id=selection;
END;
$$;


--
-- Name: refresh_manuscript_disclosure_count(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.refresh_manuscript_disclosure_count() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  selection uuid;
BEGIN
  IF NEW.document_id=NEW.catalogue_id THEN
    IF NEW.availability='erased' OR NEW.author_erased THEN
      DELETE FROM content.hosted_manuscript_estimate
      WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id;
    END IF;
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME='manuscript_revision_restriction' THEN
    SELECT selection_id INTO selection FROM content.hosted_manuscript_estimate
    WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;
    UPDATE content.hosted_manuscript_pin SET restricted=(NEW.lifted_at IS NULL)
    WHERE route=NEW.route AND catalogue_id=NEW.catalogue_id
      AND selection_id=selection AND document_id=NEW.document_id AND revision_id=NEW.revision_id;
  ELSIF OLD.visibility=NEW.visibility AND OLD.availability=NEW.availability
    AND OLD.author_erased=NEW.author_erased AND NOT EXISTS (
      SELECT FROM content.manuscript_revision_restriction x
      WHERE x.route=NEW.route AND x.revision_id IN (OLD.head_revision_id,NEW.head_revision_id)
        AND x.lifted_at IS NULL
    ) THEN
    -- Ordinary private saves never repin a public chapter.
    RETURN NULL;
  END IF;
  PERFORM content.refresh_hosted_manuscript_count(NEW.route,NEW.catalogue_id,NEW.document_id);
  RETURN NULL;
END;
$$;


--
-- Name: refresh_review_question_locator(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.refresh_review_question_locator() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  opening uuid;
  target uuid;
  live boolean;
BEGIN
  SELECT first_post_id, review_subject_id, review_live INTO opening, target, live
  FROM content.thread
  WHERE route=NEW.route AND thread_id=NEW.thread_id AND kind='review';
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME='post' THEN
    IF NEW.post_id IS DISTINCT FROM opening THEN RETURN NULL; END IF;
  END IF;

  DELETE FROM content.review_question_locator
  WHERE route=NEW.route AND thread_id=NEW.thread_id;
  IF live THEN
    INSERT INTO content.review_question_locator(route, thread_id, subject_id, question_id, revision_id)
    SELECT p.route, p.thread_id, target, (citation->>'questionId')::uuid, r.revision_id
    FROM content.post p
    JOIN content.revision r ON (r.route,r.thread_id,r.post_id,r.revision_id) =
                               (p.route,p.thread_id,p.post_id,p.head_revision_id)
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(r.vote_citation)='object' THEN jsonb_build_array(r.vote_citation)
           ELSE r.vote_citation END
    ) AS entries(citation)
    WHERE p.route=NEW.route AND p.thread_id=NEW.thread_id AND p.post_id=opening;
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: register_hosted_publication_retention_pending(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.register_hosted_publication_retention_pending() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO content.hosted_publication_retention_pending(route,catalogue_id,stage_id,available_at)
  VALUES (NEW.route,NEW.catalogue_id,NEW.stage_id,NEW.expires_at)
  ON CONFLICT (route,catalogue_id,stage_id) DO NOTHING;
  RETURN NEW;
END;
$$;


--
-- Name: register_moderation_directory_reference(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.register_moderation_directory_reference() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM 1 FROM content.moderation_directory_install WHERE singleton FOR UPDATE;
  IF TG_OP = 'DELETE' THEN
    DELETE FROM content.moderation_directory_reference WHERE route=OLD.route AND board_id=OLD.board_id;
  ELSE
    IF TG_OP = 'UPDATE' AND ROW(OLD.route,OLD.board_id) IS DISTINCT FROM ROW(NEW.route,NEW.board_id) THEN
      DELETE FROM content.moderation_directory_reference WHERE route=OLD.route AND board_id=OLD.board_id;
    END IF;
    INSERT INTO content.moderation_directory_reference(route,board_id,realm_id)
    VALUES(NEW.route,NEW.board_id,NEW.realm_id)
    ON CONFLICT(route,board_id) DO UPDATE SET realm_id=EXCLUDED.realm_id;
  END IF;
  -- Labels stay in their owner. Even a same-key replacement retires frontiers.
  UPDATE content.moderation_directory_install SET generation=generation+1 WHERE singleton;
  RETURN NULL;
END;
$$;


--
-- Name: release_hosted_publication_retention_pending(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.release_hosted_publication_retention_pending() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- A revision permanently retains its generation, even after the public pointer moves.
  DELETE FROM content.hosted_publication_retention_pending pending
  USING content.hosted_version_release_candidate candidate
  WHERE candidate.route=NEW.route AND candidate.catalogue_id=NEW.catalogue_id
    AND candidate.generation_id=NEW.generation_id
    AND pending.route=candidate.route AND pending.catalogue_id=candidate.catalogue_id
    AND pending.stage_id=candidate.stage_id;
  RETURN NEW;
END;
$$;


--
-- Name: reprice_file_resource(integer, text, uuid, bigint, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.reprice_file_resource(p_route integer, p_category text, p_id uuid, p_revision bigint, p_batch uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE b content.file_resource; r content.file_resource;
BEGIN
  SELECT * INTO STRICT b FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id FOR UPDATE;
  IF b.owner_kind<>'account' OR NOT b.visible OR b.files=0 OR b.reserved_bytes>0 OR b.reserved_files>0 THEN
    RAISE EXCEPTION 'Resource is not settled' USING ERRCODE='RZ409';
  END IF;
  r:=b; r.rule_revision:=p_revision; r.undo_batch:=p_batch;
  r.undo_revision:=CASE WHEN p_batch IS NOT NULL THEN b.rule_revision END;
  -- As with lowering a limit, preserve the accepted data. Only subsequent growth is restricted.
  PERFORM content.settle_file_resource(b,r,false);
END $$;


--
-- Name: retain_manuscript_title(integer, uuid, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.retain_manuscript_title(p_route integer, p_catalogue uuid, p_revision uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  SELECT EXISTS (
    SELECT FROM content.manuscript m
    JOIN content.hosted_catalogue c ON c.route=m.route AND c.catalogue_id=m.catalogue_id
      AND c.manuscript_id=m.document_id AND c.thread_id IS NULL
    JOIN access.account author ON author.route=m.route AND author.account_id=m.author_account_id
    WHERE m.route=p_route AND m.catalogue_id=p_catalogue AND m.document_id=p_catalogue
      AND m.published_revision_id=p_revision AND m.visibility='published'
      AND m.availability='available' AND NOT m.author_erased
      AND author.state='active' AND NOT author.authn_fenced
      AND NOT EXISTS (SELECT FROM content.erasure_fence f
        WHERE f.route=p_route AND f.account_id=m.author_account_id AND f.closed_at IS NOT NULL)
      AND NOT EXISTS (SELECT FROM content.manuscript_revision_restriction h
        WHERE h.route=p_route AND h.revision_id=p_revision AND h.lifted_at IS NULL)
  )
$$;


--
-- Name: retire_chunk(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.retire_chunk() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE custodian uuid;
BEGIN
  IF TG_NARGS=1 THEN
    custodian := (to_jsonb(OLD)->>TG_ARGV[0])::uuid;
  END IF;
  UPDATE content.file_object
  SET state='retired',due=statement_timestamp(),owner_id=COALESCE(custodian,owner_id)
  WHERE id=OLD.object_id AND state='held';
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing retained file object'; END IF;
  RETURN OLD;
END;
$$;


--
-- Name: retire_contribution(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.retire_contribution() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE content.external_contribution SET source_id=NULL
   WHERE route=NEW.route AND post_id=NEW.post_id AND source_id IS NOT NULL;
  RETURN NEW;
END;
$$;


--
-- Name: retire_post_videos(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.retire_post_videos() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.head_revision_id <> OLD.head_revision_id OR NEW.author_erased OR
     (NEW.availability = 'erased' AND (NEW.deleted_at IS NULL OR NEW.purge_started_at IS NOT NULL)) THEN
    DELETE FROM content.post_video WHERE route = OLD.route AND post_id = OLD.post_id;
  ELSIF NEW.availability <> OLD.availability OR NEW.visibility <> OLD.visibility THEN
    UPDATE content.post_video
    SET suspended = NEW.availability <> 'available' OR NEW.visibility <> 'published'
    WHERE route = NEW.route AND post_id = NEW.post_id;
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: select_manuscript_pin(integer, uuid, uuid, uuid, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.select_manuscript_pin(home integer, book uuid, selection uuid, doc uuid, eligible boolean) RETURNS TABLE(chapters integer, characters integer, words integer, missing_characters integer, missing_words integer)
    LANGUAGE plpgsql ROWS 1
    AS $$
DECLARE
  previous_pin uuid;
  next_pin uuid;
  previous_characters integer;
  next_characters integer;
  previous_words integer;
  next_words integer;
BEGIN
  SELECT p.revision_id INTO previous_pin
  FROM content.hosted_manuscript_pin p
  WHERE p.route=home AND p.catalogue_id=book AND p.selection_id=selection AND p.document_id=doc AND p.counted;

  IF eligible THEN
    SELECT p.revision_id INTO next_pin FROM content.hosted_manuscript_pin p
    WHERE p.route=home AND p.catalogue_id=book AND p.selection_id=selection
      AND p.document_id=doc AND p.uses>0 AND NOT p.restricted
    ORDER BY p.revision_id LIMIT 1;
  END IF;
  IF previous_pin IS NOT DISTINCT FROM next_pin THEN RETURN; END IF;
  IF previous_pin IS NOT NULL THEN
    SELECT character_count_v1,word_count_v1 INTO STRICT previous_characters,previous_words
    FROM content.manuscript_revision
    WHERE route=home AND catalogue_id=book AND document_id=doc AND revision_id=previous_pin;
    UPDATE content.hosted_manuscript_pin SET counted=false
    WHERE route=home AND catalogue_id=book AND selection_id=selection AND document_id=doc AND revision_id=previous_pin;
  END IF;
  IF next_pin IS NOT NULL THEN
    SELECT character_count_v1,word_count_v1 INTO STRICT next_characters,next_words
    FROM content.manuscript_revision
    WHERE route=home AND catalogue_id=book AND document_id=doc AND revision_id=next_pin AND availability='available';
    UPDATE content.hosted_manuscript_pin SET counted=true
    WHERE route=home AND catalogue_id=book AND selection_id=selection AND document_id=doc AND revision_id=next_pin;
  END IF;
  RETURN QUERY SELECT
    (next_pin IS NOT NULL)::integer-(previous_pin IS NOT NULL)::integer,
    coalesce(next_characters,0)-coalesce(previous_characters,0),
    coalesce(next_words,0)-coalesce(previous_words,0),
    (next_pin IS NOT NULL AND next_characters IS NULL)::integer
      -(previous_pin IS NOT NULL AND previous_characters IS NULL)::integer,
    (next_pin IS NOT NULL AND next_words IS NULL)::integer
      -(previous_pin IS NOT NULL AND previous_words IS NULL)::integer;
END;
$$;


--
-- Name: set_charge_rule(text, uuid, uuid, integer, text, text, text, jsonb); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.set_charge_rule(p_category text, p_owner uuid, p_id uuid, p_route integer, p_expected text, p_effective text, p_inherited text, p_settings jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE k text:=CASE WHEN p_id IS NOT NULL THEN 'resource' WHEN p_owner IS NOT NULL THEN 'account' ELSE 'default' END;
  target uuid:=COALESCE(p_id,p_owner,'00000000-0000-0000-0000-000000000000');
  next_rule bigint; current_rule jsonb;
BEGIN
  -- Advance the category tuple even for an exception, fencing concurrent stale repricing snapshots.
  UPDATE content.file_charge_policy SET rule_revision=rule_revision WHERE category=p_category AND scope='default'
    AND scope_id='00000000-0000-0000-0000-000000000000';
  IF NOT FOUND THEN RAISE EXCEPTION 'Unsupported charge policy' USING ERRCODE='RZ400'; END IF;
  IF p_id IS NOT NULL THEN
    PERFORM 1 FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id
      AND owner_kind='account' AND owner_id=p_owner FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Resource unavailable' USING ERRCODE='RZ404'; END IF;
  END IF;
  current_rule:=content.read_charge_rule(p_category,p_owner,p_id,p_route);
  IF (current_rule->>'revision',current_rule->>'effectiveRevision',current_rule->>'inheritedRevision')
     IS DISTINCT FROM (p_expected,p_effective,p_inherited) THEN
    RAISE EXCEPTION 'Charge policy changed' USING ERRCODE='RZ409';
  END IF;
  IF p_settings IS NOT NULL THEN
    IF p_category NOT IN ('drive','game','model','package') AND
       (p_settings->>'releaseTarget'<>'owner' OR p_settings->>'historyTarget'<>'owner'
         OR p_settings->>'historyPercent'<>p_settings->>'currentPercent') THEN
      RAISE EXCEPTION 'This product has no release or version pricing' USING ERRCODE='RZ400';
    END IF;
    INSERT INTO content.file_charge_rule(current_percent,history_percent,allowance_bytes,release_target,history_target)
    VALUES((p_settings->>'currentPercent')::smallint,(p_settings->>'historyPercent')::smallint,
      (p_settings->>'allowanceBytes')::bigint,p_settings->>'releaseTarget',p_settings->>'historyTarget')
    RETURNING revision INTO next_rule;
  END IF;
  INSERT INTO content.file_charge_policy(category,scope,scope_id,rule_revision)
    VALUES(p_category,k,target,next_rule)
    ON CONFLICT(category,scope,scope_id) DO UPDATE SET revision=DEFAULT,rule_revision=EXCLUDED.rule_revision;
END $$;


--
-- Name: set_file_policy(uuid, text, text, text, text, bigint, integer); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.set_file_policy(p_account uuid, p_category text, p_expected text, p_default text, p_mode text, p_limit bigint, p_files integer) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE prior record;
BEGIN
  PERFORM 1 FROM content.file_policy_rule WHERE category=p_category AND account_id IS NULL FOR UPDATE;
  IF NOT FOUND OR (p_account IS NULL AND p_mode IS NULL) THEN
    RAISE EXCEPTION 'Invalid quota target' USING ERRCODE='RZ400';
  END IF;
  SELECT * INTO STRICT prior FROM content.file_policy(p_account,p_category);
  IF prior.revision::text IS DISTINCT FROM p_expected OR prior.default_revision::text IS DISTINCT FROM p_default THEN
    RAISE EXCEPTION 'Quota policy changed' USING ERRCODE='RZ409';
  END IF;
  IF p_mode IS NULL THEN
    DELETE FROM content.file_policy_rule WHERE category=p_category AND account_id=p_account;
    RETURN;
  END IF;
  INSERT INTO content.file_policy_rule(category,account_id,mode,limit_bytes,limit_files)
    VALUES(p_category,p_account,p_mode,p_limit,p_files)
    ON CONFLICT(category,account_id) DO UPDATE SET revision=DEFAULT,
      mode=EXCLUDED.mode,limit_bytes=EXCLUDED.limit_bytes,limit_files=EXCLUDED.limit_files;
END $$;


--
-- Name: set_file_resource(integer, text, uuid, text, uuid, boolean, bigint); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.set_file_resource(p_route integer, p_category text, p_id uuid, p_kind text, p_owner uuid, p_visible boolean, p_generation bigint DEFAULT NULL::bigint) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE b content.file_resource; r content.file_resource;
BEGIN
  SELECT * INTO b FROM content.file_resource WHERE route=p_route AND category=p_category AND resource_id=p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF (b.owner_kind,b.owner_id,b.visible,b.release_generation) IS NOT DISTINCT FROM
    (p_kind,p_owner,p_visible,COALESCE(p_generation,b.release_generation)) THEN RETURN; END IF;
  r:=b; r.owner_kind:=p_kind; r.owner_id:=p_owner; r.visible:=p_visible;
  IF p_kind<>'subject' THEN r.subject_type:=NULL; r.purpose:=NULL; END IF;
  -- The former owner's releases cannot survive a transfer or revive on a later return.
  IF p_generation IS NOT NULL AND p_generation<>b.release_generation THEN
    r.released_bytes:=0; r.released_head_bytes:=0; r.release_generation:=p_generation;
  END IF;
  PERFORM content.settle_file_resource(b,r,true);
END $$;


--
-- Name: set_file_usage(integer, text, uuid, text, uuid, text, uuid, uuid, bigint, bigint, bigint, integer, integer, boolean, bigint, bigint, bigint, bigint, boolean, text, text); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.set_file_usage(p_route integer, p_source text, p_id uuid, p_kind text, p_owner uuid, p_category text, p_resource uuid, p_contributor uuid, p_used bigint, p_physical bigint, p_reserved bigint, p_files integer, p_held integer DEFAULT 0, p_track_traffic boolean DEFAULT true, p_head bigint DEFAULT NULL::bigint, p_released bigint DEFAULT 0, p_released_head bigint DEFAULT 0, p_generation bigint DEFAULT 0, p_enforce boolean DEFAULT true, p_subject_type text DEFAULT NULL::text, p_purpose text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE b content.file_binding; m content.file_binding; same_resource boolean; same_credit boolean;
  empty boolean:=(p_used,p_physical,p_reserved,p_files,p_held)=(0,0,0,0,0);
BEGIN
  SELECT * INTO b FROM content.file_binding WHERE route=p_route AND source=p_source AND id=p_id FOR UPDATE;
  IF NOT FOUND AND empty THEN RETURN; END IF;
  IF p_owner IS NULL THEN
    p_kind:='staging'; p_owner:='00000000-0000-0000-0000-000000000000'; p_resource:=p_id;
  END IF;
  IF p_files=0 THEN p_contributor:=NULL; END IF;
  IF NOT empty THEN
    m:=ROW(p_route,p_source,p_id,p_category,p_resource,p_contributor,p_used,p_physical,p_reserved,p_files,p_held,
      COALESCE(p_head,p_used),p_released,p_released_head,p_generation)::content.file_binding;
  END IF;
  same_resource:=b.id IS NOT NULL AND NOT empty AND b.resource_id=p_resource AND b.category=p_category;
  same_credit:=b.id IS NOT NULL AND NOT empty AND b.category=p_category AND b.contributor_id IS NOT DISTINCT FROM p_contributor;
  IF b.id IS NOT NULL AND NOT same_resource THEN
    PERFORM content.adjust_file_resource(b,NULL,NULL,NULL,NULL,NULL,false);
  END IF;
  IF b.id IS NOT NULL AND NOT same_credit THEN
    PERFORM content.adjust_file_credit(b.contributor_id,b.category,-b.files,-b.used_bytes);
  END IF;
  IF empty THEN
    DELETE FROM content.file_binding WHERE route=p_route AND source=p_source AND id=p_id;
  ELSE
    PERFORM content.adjust_file_resource(CASE WHEN same_resource THEN b END,m,p_kind,p_owner,p_subject_type,p_purpose,p_enforce);
    PERFORM content.adjust_file_credit(p_contributor,p_category,
      p_files-CASE WHEN same_credit THEN b.files ELSE 0 END,p_used-CASE WHEN same_credit THEN b.used_bytes ELSE 0 END);
    IF b IS DISTINCT FROM m THEN
      INSERT INTO content.file_binding SELECT m.*
      ON CONFLICT(route,source,id) DO UPDATE SET category=EXCLUDED.category,resource_id=EXCLUDED.resource_id,
        contributor_id=EXCLUDED.contributor_id,used_bytes=EXCLUDED.used_bytes,physical_bytes=EXCLUDED.physical_bytes,
        reserved_bytes=EXCLUDED.reserved_bytes,files=EXCLUDED.files,reserved_files=EXCLUDED.reserved_files,
        head_bytes=EXCLUDED.head_bytes,released_bytes=EXCLUDED.released_bytes,
        released_head_bytes=EXCLUDED.released_head_bytes,release_generation=EXCLUDED.release_generation;
    END IF;
  END IF;
  IF p_track_traffic AND p_physical<>COALESCE(b.physical_bytes,0) THEN
    PERFORM content.record_file_traffic(COALESCE(p_category,b.category),
      CASE WHEN p_physical>COALESCE(b.physical_bytes,0) THEN 'stored' ELSE 'removed' END,
      abs(p_physical-COALESCE(b.physical_bytes,0)),p_route);
  END IF;
END $$;


--
-- Name: set_subject_limits(text, uuid, text, text, jsonb); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.set_subject_limits(p_type text, p_id uuid, p_expected text, p_default text, p_settings jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE prior record; rules jsonb;
BEGIN
  IF p_id='00000000-0000-0000-0000-000000000000' OR (p_id IS NULL AND p_settings IS NULL) THEN
    RAISE EXCEPTION 'Invalid quota target' USING ERRCODE='RZ400';
  END IF;
  -- Lock the type only while editing policies. No shared write on the admission path.
  PERFORM 1 FROM content.file_subject_policy WHERE subject_type=p_type AND
    subject_id='00000000-0000-0000-0000-000000000000' FOR UPDATE;
  SELECT * INTO prior FROM content.file_subject_limits(p_type,p_id);
  IF NOT FOUND OR prior.revision::text IS DISTINCT FROM p_expected OR prior.default_revision::text IS DISTINCT FROM p_default THEN
    RAISE EXCEPTION 'Display allowance changed' USING ERRCODE='RZ409';
  END IF;
  IF p_settings IS NULL THEN
    DELETE FROM content.file_subject_policy WHERE subject_type=p_type AND subject_id=p_id;
    RETURN;
  END IF;
  SELECT jsonb_object_agg(e->>'purpose',e-'purpose') INTO rules FROM jsonb_array_elements(p_settings->'purposes') e;
  IF NOT (rules ?& ARRAY['cover','screenshot','trailer','gameplay']) THEN
    RAISE EXCEPTION 'Each purpose must occur exactly once' USING ERRCODE='RZ400';
  END IF;
  INSERT INTO content.file_subject_policy(subject_type,subject_id,limit_bytes,limits)
    VALUES(p_type,COALESCE(p_id,'00000000-0000-0000-0000-000000000000'),(p_settings->>'limitBytes')::bigint,rules)
    ON CONFLICT(subject_type,subject_id) DO UPDATE
    SET revision=DEFAULT,limit_bytes=EXCLUDED.limit_bytes,limits=EXCLUDED.limits;
END $$;


--
-- Name: settle_file_resource(content.file_resource, content.file_resource, boolean); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.settle_file_resource(b content.file_resource, r content.file_resource, p_enforce boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE changed boolean:=(b.owner_kind,b.owner_id) IS DISTINCT FROM (r.owner_kind,r.owner_id);
  was int:=b.visible::int; now_live int:=r.visible::int;
  prev bigint:=b.used_bytes*was; amount bigint:=r.used_bytes*now_live;
  old_files bigint:=b.files*was; live_files bigint:=r.files*now_live;
  old_count int:=(old_files>0)::int; live_count int:=(live_files>0)::int;
  d bigint; a bigint;
BEGIN
  IF changed THEN
    r.rule_revision:=CASE WHEN r.owner_kind='account' THEN content.file_effective_rule(r.category,r.owner_id,r.resource_id) ELSE 0 END;
    r.undo_batch:=NULL; r.undo_revision:=NULL;
  END IF;
  IF NOT r.visible THEN
    r.charged_bytes:=0; r.distribution_bytes:=0; r.archive_bytes:=0;
  ELSIF r.rule_revision=0 THEN
    r.charged_bytes:=r.used_bytes; r.distribution_bytes:=0; r.archive_bytes:=0;
  ELSIF (b.visible,b.rule_revision,b.used_bytes,b.head_bytes,b.released_bytes,b.released_head_bytes)
        IS DISTINCT FROM (r.visible,r.rule_revision,r.used_bytes,r.head_bytes,r.released_bytes,r.released_head_bytes) THEN
    SELECT charged,distribution,archive INTO STRICT r.charged_bytes,r.distribution_bytes,r.archive_bytes
      FROM content.file_quote(r,r.rule_revision);
  END IF;
  IF r.owner_kind='subject' AND NOT changed AND b.purpose=r.purpose THEN
    PERFORM content.adjust_subject_balance(r.owner_id,r.subject_type,r.purpose,amount-prev,r.reserved_bytes-b.reserved_bytes,
      live_files-old_files,r.reserved_files-b.reserved_files,amount+r.reserved_bytes,p_enforce);
  ELSE
    IF b.owner_kind='subject' THEN
      PERFORM content.adjust_subject_balance(b.owner_id,b.subject_type,b.purpose,-prev,-b.reserved_bytes,
        -old_files,-b.reserved_files,0,false);
    END IF;
    IF r.owner_kind='subject' THEN
      PERFORM content.adjust_subject_balance(r.owner_id,r.subject_type,r.purpose,amount,r.reserved_bytes,
        live_files,r.reserved_files,amount+r.reserved_bytes,p_enforce,
        changed OR amount+r.reserved_bytes>prev+b.reserved_bytes);
    END IF;
  END IF;

  IF changed THEN
    PERFORM content.adjust_file_usage(b.owner_kind,b.owner_id,b.category,b.route,
      -prev,-b.physical_bytes,-b.reserved_bytes,-old_files,-b.reserved_files,-old_count,
      -b.charged_bytes,-b.distribution_bytes,-b.archive_bytes,false);
    PERFORM content.adjust_file_usage(r.owner_kind,r.owner_id,r.category,r.route,
      amount,r.physical_bytes,r.reserved_bytes,live_files,r.reserved_files,live_count,
      r.charged_bytes,r.distribution_bytes,r.archive_bytes,p_enforce);
  ELSE
    PERFORM content.adjust_file_usage(r.owner_kind,r.owner_id,r.category,r.route,
      amount-prev,r.physical_bytes-b.physical_bytes,r.reserved_bytes-b.reserved_bytes,
      live_files-old_files,r.reserved_files-b.reserved_files,live_count-old_count,
      r.charged_bytes-b.charged_bytes,r.distribution_bytes-b.distribution_bytes,r.archive_bytes-b.archive_bytes,p_enforce);
  END IF;
  d:=r.distribution_bytes-b.distribution_bytes; a:=r.archive_bytes-b.archive_bytes;
  IF d<>0 OR a<>0 THEN
    INSERT INTO content.file_public_cost(stripe) VALUES(r.route%128) ON CONFLICT DO NOTHING;
    UPDATE content.file_public_cost SET distribution_bytes=distribution_bytes+d,archive_bytes=archive_bytes+a
      WHERE stripe=r.route%128;
  END IF;
  -- A measured project keeps its pricing and undo history even when its last
  -- child moves into private recovery. Detached children have their own IDs.
  IF r.files=0 AND r.physical_bytes=0 AND r.used_bytes=0 AND r.reserved_bytes=0 AND r.reserved_files=0
     AND NOT (r.category IN ('game','model','package') AND EXISTS (
       SELECT FROM content.drive_node n WHERE n.id=r.resource_id AND n.route=r.route AND n.kind='project'
     )) THEN
    DELETE FROM content.file_resource WHERE route=r.route AND category=r.category AND resource_id=r.resource_id;
    IF r.category NOT IN ('game','model','package','drive') THEN
      DELETE FROM content.file_charge_policy WHERE category=r.category AND scope='resource' AND scope_id=r.resource_id;
    END IF;
    RETURN;
  END IF;
  UPDATE content.file_resource SET owner_kind=r.owner_kind,owner_id=r.owner_id,visible=r.visible,
    subject_type=r.subject_type,purpose=r.purpose,used_bytes=r.used_bytes,physical_bytes=r.physical_bytes,
    reserved_bytes=r.reserved_bytes,files=r.files,reserved_files=r.reserved_files,
    head_bytes=r.head_bytes,released_bytes=r.released_bytes,released_head_bytes=r.released_head_bytes,
    release_generation=r.release_generation,rule_revision=r.rule_revision,charged_bytes=r.charged_bytes,
    distribution_bytes=r.distribution_bytes,archive_bytes=r.archive_bytes,pricing_epoch=pricing_epoch+1,
    undo_batch=r.undo_batch,undo_revision=r.undo_revision
    WHERE route=r.route AND category=r.category AND resource_id=r.resource_id;
END $$;


--
-- Name: sync_authored_storage(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.sync_authored_storage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  category text := TG_ARGV[0];
  platform constant uuid := '00000000-0000-0000-0000-000000000000';
  resource_id uuid;
  kind text;
  owner_id uuid;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.author_account_id,NEW.author_erased,NEW.availability)
       IS NOT DISTINCT FROM (OLD.author_account_id,OLD.author_erased,OLD.availability) THEN
    RETURN NULL;
  END IF;
  IF category='book' THEN
    IF COALESCE(NEW.document_id,OLD.document_id)<>COALESCE(NEW.catalogue_id,OLD.catalogue_id) THEN RETURN NULL; END IF;
    resource_id := COALESCE(NEW.catalogue_id,OLD.catalogue_id);
  ELSE
    resource_id := COALESCE(NEW.post_id,OLD.post_id);
  END IF;
  IF TG_OP<>'INSERT' AND OLD.availability='available' THEN
    PERFORM content.adjust_file_inventory(CASE WHEN OLD.author_erased OR COALESCE(OLD.author_account_id,platform)=platform THEN 'platform' ELSE 'account' END,
      CASE WHEN OLD.author_erased THEN platform ELSE COALESCE(OLD.author_account_id,platform) END,category,OLD.route,-1);
  END IF;
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_resource(OLD.route,category,resource_id,'platform',platform,false);
  ELSE
    kind := CASE WHEN NEW.author_erased OR COALESCE(NEW.author_account_id,platform)=platform THEN 'platform' ELSE 'account' END;
    owner_id := CASE WHEN NEW.author_erased THEN platform ELSE COALESCE(NEW.author_account_id,platform) END;
    IF NEW.availability='available' THEN
      PERFORM content.adjust_file_inventory(kind,owner_id,category,NEW.route,1);
    END IF;
    IF TG_OP='UPDATE' THEN
      PERFORM content.set_file_resource(NEW.route,category,resource_id,kind,owner_id,NEW.availability='available');
    END IF;
  END IF;
  RETURN NULL;
END $$;


--
-- Name: sync_drive_inventory(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.sync_drive_inventory() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP<>'INSERT' AND OLD.kind='project' AND OLD.trashed_at IS NULL THEN
    PERFORM content.adjust_file_inventory('account',OLD.workspace,OLD.category,OLD.route,-1);
  END IF;
  IF TG_OP='DELETE' AND OLD.kind='project' THEN
    -- Terminal disposal has drained every attached file and reservation.
    DELETE FROM content.file_resource WHERE route=OLD.route AND category=OLD.category AND resource_id=OLD.id
      AND files=0 AND physical_bytes=0 AND used_bytes=0 AND reserved_bytes=0 AND reserved_files=0;
  END IF;
  IF TG_OP<>'DELETE' AND NEW.kind='project' AND NEW.trashed_at IS NULL THEN
    PERFORM content.adjust_file_inventory('account',NEW.workspace,NEW.category,NEW.route,1);
  END IF;
  RETURN NULL;
END $$;


--
-- Name: sync_image_storage(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.sync_image_storage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM content.set_file_usage(OLD.route,'image',OLD.media_id,NULL,NULL,NULL,NULL,NULL,0,0,0,0);
  ELSE
    IF TG_OP='UPDATE' AND ((OLD.storage_purged AND NOT NEW.storage_purged)
      OR (OLD.wiki_adopted AND NOT NEW.wiki_adopted)
      OR (OLD.wiki_credit_erased AND NOT NEW.wiki_credit_erased)) THEN
      RAISE EXCEPTION 'Adoption, credit erasure and storage purge are permanent' USING ERRCODE='23514';
    END IF;
    -- A type correction or the loss of a cover does not add bytes to this holder.
    -- A new cover wins over an existing gallery use and must pass the cover limits.
    PERFORM content.project_image_storage(NEW, TG_OP='INSERT' OR NOT (
      OLD.wiki_active AND NOT OLD.taken_down AND OLD.container_id=NEW.container_id
      AND OLD.actual_byte_count=NEW.actual_byte_count
      AND (OLD.wiki_purpose=NEW.wiki_purpose OR NEW.wiki_purpose='screenshot')
    ));
  END IF;
  RETURN NULL;
END $$;


--
-- Name: sync_image_variants(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.sync_image_variants() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE k record; m content.media;
BEGIN
  FOR k IN SELECT DISTINCT route,media_id FROM changed ORDER BY route,media_id LOOP
    SELECT * INTO m FROM content.media WHERE route=k.route AND media_id=k.media_id FOR NO KEY UPDATE;
    IF FOUND THEN PERFORM content.project_image_storage(m); END IF;
  END LOOP;
  RETURN NULL;
END $$;


--
-- Name: sync_knowledge_storage(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.sync_knowledge_storage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE owner_id uuid;
BEGIN
  IF NOT NEW.account_erased THEN
    SELECT n.owner_account_id INTO owner_id FROM content.knowledge_notebook n
      WHERE n.route=NEW.route AND n.notebook_id=NEW.notebook_id;
  END IF;
  PERFORM content.set_file_resource(NEW.route,'knowledge',NEW.document_id,
    CASE WHEN owner_id IS NULL THEN 'platform' ELSE 'account' END,
    COALESCE(owner_id,'00000000-0000-0000-0000-000000000000'::uuid),
    NEW.deleted_at IS NULL AND NEW.purge_started_at IS NULL AND NOT NEW.purge_completed);
  RETURN NULL;
END $$;


--
-- Name: sync_knowledge_subjects(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.sync_knowledge_subjects() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Creation writes the document first. Later revisions become current on the head update.
  IF TG_OP='INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM content.knowledge_document d
      WHERE d.route=NEW.route AND d.document_id=NEW.document_id AND d.head_revision_id=NEW.revision_id)
    THEN RETURN NULL; END IF;
  ELSE
    DELETE FROM content.knowledge_document_subject WHERE route=NEW.route AND document_id=NEW.document_id;
  END IF;
  INSERT INTO content.knowledge_document_subject(route,owner_account_id,subject_id,document_id)
    SELECT d.route,n.owner_account_id,link.subject_id,d.document_id
    FROM content.knowledge_document d
    JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id
    JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=d.head_revision_id
    CROSS JOIN LATERAL unnest(r.subject_ids) link(subject_id)
    WHERE d.route=NEW.route AND d.document_id=NEW.document_id AND NOT d.account_erased AND NOT n.account_erased
      AND d.purge_started_at IS NULL AND NOT d.purge_completed
    ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;


--
-- Name: track_classification_link(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.track_classification_link() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  first_publication boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND
     ROW(OLD.route, OLD.realm_id, OLD.board_id, OLD.original_id, OLD.thread_id, OLD.thread_published_at,
         OLD.kind, OLD.active, OLD.opening_id, OLD.revision_id)
       IS NOT DISTINCT FROM
     ROW(NEW.route, NEW.realm_id, NEW.board_id, NEW.original_id, NEW.thread_id, NEW.thread_published_at,
         NEW.kind, NEW.active, NEW.opening_id, NEW.revision_id) THEN
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.active AND OLD.kind = 'discussion' AND OLD.thread_published_at IS NOT NULL AND
     (TG_OP = 'DELETE' OR NOT NEW.active OR NEW.kind <> 'discussion' OR NEW.thread_published_at IS NULL OR
      ROW(OLD.route, OLD.realm_id, OLD.board_id, OLD.original_id)
        IS DISTINCT FROM ROW(NEW.route, NEW.realm_id, NEW.board_id, NEW.original_id)) THEN
    UPDATE content.classification_link_generation SET continuation = gen_random_uuid()
    WHERE route = OLD.route AND realm_id = OLD.realm_id AND board_id = OLD.board_id AND original_id = OLD.original_id;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.active AND NEW.kind = 'discussion' AND NEW.thread_published_at IS NOT NULL THEN
    -- A structural census can precede first publication of a draft.
    first_publication := TG_OP = 'INSERT' OR OLD.thread_published_at IS NULL;
    INSERT INTO content.classification_link_generation AS prior
      (route, realm_id, board_id, original_id, high_published_at, high_thread_id)
    VALUES (NEW.route, NEW.realm_id, NEW.board_id, NEW.original_id, NEW.thread_published_at, NEW.thread_id)
    ON CONFLICT (route, realm_id, board_id, original_id) DO UPDATE SET
      continuation = CASE WHEN first_publication AND
        (EXCLUDED.high_published_at, EXCLUDED.high_thread_id) > (prior.high_published_at, prior.high_thread_id)
        THEN prior.continuation ELSE gen_random_uuid() END,
      high_published_at = greatest(prior.high_published_at, EXCLUDED.high_published_at),
      high_thread_id = CASE WHEN
        (EXCLUDED.high_published_at, EXCLUDED.high_thread_id) > (prior.high_published_at, prior.high_thread_id)
        THEN EXCLUDED.high_thread_id ELSE prior.high_thread_id END;
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: track_video_playlist(); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.track_video_playlist() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE content.video_submission SET playlist_bytes=playlist_bytes+NEW.byte_count WHERE id=NEW.package_id;
  RETURN NEW;
END;
$$;


--
-- Name: valid_hosted_language_target(uuid, jsonb); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.valid_hosted_language_target(catalogue uuid, target jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT
    AS $_$
  SELECT jsonb_typeof(target->'sha256')='string' AND target->>'sha256' ~ '^[0-9a-f]{64}$'
    AND target->>'revisionId' = (target->>'revisionId')::uuid::text
    AND CASE WHEN target ? 'documentId' THEN
      target - 'revisionId' - 'sha256' =
        jsonb_build_object('catalogueId',catalogue,'documentId',(target->>'documentId')::uuid)
      AND content.valid_hosted_stage_target(catalogue,'book/' || catalogue::text,
                                           (target->>'documentId')::uuid,(target->>'revisionId')::uuid)
    ELSE
      target - 'revisionId' - 'sha256' =
        jsonb_build_object('threadId',(target->>'threadId')::uuid,'postId',(target->>'postId')::uuid)
      AND content.valid_hosted_stage_target(catalogue,'thread/' || (target->>'threadId'),
                                           (target->>'postId')::uuid,(target->>'revisionId')::uuid)
    END;
$_$;


--
-- Name: valid_hosted_stage_target(uuid, text, uuid, uuid); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.valid_hosted_stage_target(catalogue uuid, source_key text, document_id uuid, revision_id uuid) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT
    AS $_$
  SELECT substring(uuid_send(document_id) FROM 11 FOR 2) = substring(uuid_send(revision_id) FROM 11 FOR 2)
    AND CASE
      WHEN source_key = 'book/' || catalogue::text THEN
        document_id <> catalogue AND
        substring(uuid_send(document_id) FROM 11 FOR 2) = substring(uuid_send(catalogue) FROM 11 FOR 2)
      WHEN source_key ~ '^thread/[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN
        substring(uuid_send(document_id) FROM 11 FOR 2) =
        substring(uuid_send(substring(source_key FROM 8)::uuid) FROM 11 FOR 2)
      ELSE false
    END;
$_$;


--
-- Name: valid_review_citations(jsonb); Type: FUNCTION; Schema: content; Owner: -
--

CREATE FUNCTION content.valid_review_citations(stored jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE STRICT
    AS $_$
DECLARE
  citations jsonb := CASE WHEN jsonb_typeof(stored) = 'object' THEN jsonb_build_array(stored) ELSE stored END;
  citation jsonb;
  questions text[] := '{}';
BEGIN
  IF jsonb_typeof(citations) <> 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(citations) NOT BETWEEN 1 AND 5 THEN
    RETURN false;
  END IF;
  FOR citation IN SELECT value FROM jsonb_array_elements(citations) LOOP
    IF jsonb_typeof(citation) <> 'object' THEN RETURN false; END IF;
    IF NOT citation ?& ARRAY['questionId','units','revision']
       OR citation - ARRAY['questionId','units','revision'] <> '{}'::jsonb
       OR jsonb_typeof(citation->'questionId') <> 'string'
       OR citation->>'questionId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR citation->>'questionId' = ANY(questions)
       OR jsonb_typeof(citation->'units') <> 'number' OR citation->>'units' !~ '^(0|[1-9][0-9]{0,3})$'
       OR jsonb_typeof(citation->'revision') <> 'number' OR citation->>'revision' !~ '^[1-9][0-9]{0,9}$' THEN
      RETURN false;
    END IF;
    IF (citation->>'units')::numeric > 4096 OR (citation->>'revision')::numeric > 2147483647 THEN
      RETURN false;
    END IF;
    questions := array_append(questions, citation->>'questionId');
  END LOOP;
  RETURN true;
END;
$_$;


--
-- Name: account_erasure_progress; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.account_erasure_progress (
    job_id uuid DEFAULT gen_random_uuid() NOT NULL,
    route integer NOT NULL,
    account_id uuid NOT NULL,
    step bigint DEFAULT 0 NOT NULL,
    phase text NOT NULL,
    cursor jsonb,
    manuscript_page jsonb,
    authored_page uuid[],
    party_page jsonb,
    erased_at timestamp with time zone NOT NULL,
    content_found boolean DEFAULT false NOT NULL,
    delivery_found boolean DEFAULT false NOT NULL,
    phase_pending boolean DEFAULT false NOT NULL,
    statements_kept_until timestamp with time zone,
    CONSTRAINT account_erasure_progress_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT account_erasure_progress_erased_at_check CHECK (isfinite(erased_at)),
    CONSTRAINT account_erasure_progress_phase_check CHECK ((phase = ANY (ARRAY['close'::text, 'favorites'::text, 'slow-mode'::text, 'publication-shadow'::text, 'authored'::text, 'manuscripts'::text, 'knowledge'::text, 'video'::text, 'uploads'::text, 'reactions'::text, 'poll-ballots'::text, 'moderation'::text, 'notices'::text, 'proof'::text, 'complete'::text]))),
    CONSTRAINT account_erasure_progress_statements_kept_until_check CHECK (((statements_kept_until IS NULL) OR isfinite(statements_kept_until))),
    CONSTRAINT account_erasure_progress_step_check CHECK ((step >= 0))
);


--
-- Name: account_erasure_statement; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.account_erasure_statement (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    due_at timestamp with time zone NOT NULL,
    owner_route integer NOT NULL,
    decision_id uuid NOT NULL,
    CONSTRAINT account_erasure_statement_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT account_erasure_statement_check1 CHECK ((owner_route = ((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)))),
    CONSTRAINT account_erasure_statement_due_at_check CHECK (isfinite(due_at)),
    CONSTRAINT account_erasure_statement_owner_route_check CHECK (((owner_route >= 0) AND (owner_route <= 65535))),
    CONSTRAINT account_erasure_statement_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: account_upload; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.account_upload (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    phase text NOT NULL,
    id uuid NOT NULL,
    CONSTRAINT account_upload_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT account_upload_phase_check CHECK ((phase = ANY (ARRAY['media'::text, 'fields'::text])))
);


--
-- Name: author_erasure_checkpoint; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.author_erasure_checkpoint (
    route integer NOT NULL,
    operation_id uuid NOT NULL,
    restore_generation uuid NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    state jsonb NOT NULL,
    CONSTRAINT author_erasure_checkpoint_state_check CHECK ((octet_length((state)::text) <= 16384))
);


--
-- Name: author_item; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.author_item (
    route integer NOT NULL,
    author_account_id uuid NOT NULL,
    item_kind text NOT NULL,
    item_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    thread_kind text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    draft_state text DEFAULT 'unknown'::text NOT NULL,
    draft_revision_id uuid,
    draft_language text,
    hosted_catalogue boolean DEFAULT false NOT NULL,
    CONSTRAINT author_item_check CHECK ((route = ((get_byte(uuid_send(author_account_id), 10) * 256) + get_byte(uuid_send(author_account_id), 11)))),
    CONSTRAINT author_item_check1 CHECK ((((item_kind = 'thread'::text) AND (item_id = thread_id)) OR ((item_kind = 'post'::text) AND (item_id <> thread_id)))),
    CONSTRAINT author_item_check2 CHECK (((get_byte(uuid_send(item_id), 10) = get_byte(uuid_send(thread_id), 10)) AND (get_byte(uuid_send(item_id), 11) = get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT author_item_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT author_item_draft_language_check CHECK ((octet_length(draft_language) <= 256)),
    CONSTRAINT author_item_draft_state_check CHECK ((draft_state = ANY (ARRAY['unknown'::text, 'draft'::text, 'other'::text]))),
    CONSTRAINT author_item_item_kind_check CHECK ((item_kind = ANY (ARRAY['thread'::text, 'post'::text]))),
    CONSTRAINT author_item_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT author_item_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT author_item_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT author_item_thread_kind_check CHECK ((thread_kind = ANY (ARRAY['discussion'::text, 'review'::text])))
);


--
-- Name: authored_field; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.authored_field (
    route integer NOT NULL,
    id uuid NOT NULL,
    subject uuid NOT NULL,
    candidate uuid NOT NULL,
    revision bigint NOT NULL,
    author_account_id uuid,
    body bytea,
    body_sha256 bytea NOT NULL,
    licence text NOT NULL,
    language text NOT NULL,
    availability text NOT NULL,
    recorded_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    recorded_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    anchor uuid,
    CONSTRAINT authored_field_anchor_route_check CHECK (((anchor IS NULL) OR (route = ((get_byte(uuid_send(anchor), 10) * 256) + get_byte(uuid_send(anchor), 11))))),
    CONSTRAINT authored_field_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT authored_field_body_digest CHECK ((body_sha256 = sha256(body))),
    CONSTRAINT authored_field_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT authored_field_body_size CHECK ((octet_length(body) <= 2097152)),
    CONSTRAINT authored_field_check CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT authored_field_check1 CHECK ((route = ((get_byte(uuid_send(subject), 10) * 256) + get_byte(uuid_send(subject), 11)))),
    CONSTRAINT authored_field_check2 CHECK ((route = ((get_byte(uuid_send(candidate), 10) * 256) + get_byte(uuid_send(candidate), 11)))),
    CONSTRAINT authored_field_check3 CHECK ((((availability = 'available'::text) AND (body IS NOT NULL)) OR ((availability = 'erased'::text) AND (body IS NULL)))),
    CONSTRAINT authored_field_language_check CHECK (((length(language) >= 1) AND (length(language) <= 128))),
    CONSTRAINT authored_field_licence_check CHECK (((length(licence) >= 1) AND (length(licence) <= 128))),
    CONSTRAINT authored_field_revision_check CHECK (((revision >= 1) AND (revision <= '9007199254740991'::bigint))),
    CONSTRAINT authored_field_route_check CHECK (((route >= 0) AND (route <= 65535)))
);
ALTER TABLE ONLY content.authored_field ALTER COLUMN body SET COMPRESSION lz4;


--
-- Name: authored_field_purge; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.authored_field_purge (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    revision bigint NOT NULL,
    deletion_generation text NOT NULL,
    source_version text NOT NULL,
    deletion_transaction_id text NOT NULL,
    deletion_committed_at timestamp with time zone NOT NULL,
    purge_after timestamp with time zone NOT NULL,
    CONSTRAINT authored_field_purge_check CHECK ((purge_after = (deletion_committed_at + '720:00:00'::interval))),
    CONSTRAINT authored_field_purge_check1 CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT authored_field_purge_check2 CHECK ((route = ((get_byte(uuid_send(candidate_id), 10) * 256) + get_byte(uuid_send(candidate_id), 11)))),
    CONSTRAINT authored_field_purge_deletion_committed_at_check CHECK (isfinite(deletion_committed_at)),
    CONSTRAINT authored_field_purge_deletion_generation_check CHECK ((length(deletion_generation) > 0)),
    CONSTRAINT authored_field_purge_deletion_transaction_id_check CHECK ((length(deletion_transaction_id) > 0)),
    CONSTRAINT authored_field_purge_purge_after_check CHECK (isfinite(purge_after)),
    CONSTRAINT authored_field_purge_revision_check CHECK (((revision >= 1) AND (revision <= '9007199254740991'::bigint))),
    CONSTRAINT authored_field_purge_source_version_check CHECK ((length(source_version) > 0))
);


--
-- Name: benchmark_entry; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.benchmark_entry (
    deleted_at timestamp with time zone,
    version_id uuid NOT NULL,
    id uuid NOT NULL,
    author_id uuid NOT NULL,
    task integer NOT NULL,
    state text NOT NULL,
    release_id uuid NOT NULL,
    opponent_id uuid,
    payload jsonb NOT NULL,
    summary jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    CONSTRAINT benchmark_entry_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'running'::text, 'failed'::text, 'ready'::text]))),
    CONSTRAINT benchmark_entry_task_check CHECK (((task >= 0) AND (task <= 31)))
);


--
-- Name: benchmark_report; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.benchmark_report (
    deleted_at timestamp with time zone,
    route integer NOT NULL,
    id uuid NOT NULL,
    owner_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    public boolean NOT NULL,
    evidence jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT benchmark_report_check CHECK ((route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11)))),
    CONSTRAINT benchmark_report_evidence_check CHECK (((evidence ? 'results'::text) AND ((jsonb_array_length((evidence -> 'results'::text)) >= 1) AND (jsonb_array_length((evidence -> 'results'::text)) <= 8))))
);


--
-- Name: benchmark_response; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.benchmark_response (
    version_id uuid NOT NULL,
    target_id uuid NOT NULL,
    task integer NOT NULL,
    account_id uuid NOT NULL,
    value integer NOT NULL,
    CONSTRAINT benchmark_response_task_check CHECK (((task >= 0) AND (task <= 31))),
    CONSTRAINT benchmark_response_value_check CHECK (((value >= 1) AND (value <= 5)))
);


--
-- Name: benchmark_sponsor_call; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.benchmark_sponsor_call (
    id uuid NOT NULL,
    account_id uuid,
    version_id uuid,
    entry_id uuid,
    release_id uuid NOT NULL,
    leg text NOT NULL,
    day date NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    provider text NOT NULL,
    model text NOT NULL,
    output_type text NOT NULL,
    max_input integer,
    max_output integer,
    input_pico_usd bigint,
    output_pico_usd bigint,
    maximum_pico_usd bigint NOT NULL,
    state text DEFAULT 'held'::text NOT NULL,
    input_tokens integer,
    output_tokens integer,
    cost_pico_usd numeric(38,0),
    settled_at timestamp with time zone,
    operator_id uuid,
    evidence_id uuid,
    CONSTRAINT benchmark_sponsor_call_check CHECK ((num_nonnulls(account_id, version_id, entry_id) = ANY (ARRAY[0, 3]))),
    CONSTRAINT benchmark_sponsor_call_check1 CHECK ((day = ((created_at AT TIME ZONE 'UTC'::text))::date)),
    CONSTRAINT benchmark_sponsor_call_check2 CHECK ((((length(provider) >= 1) AND (length(provider) <= 80)) AND ((length(model) >= 1) AND (length(model) <= 256)))),
    CONSTRAINT benchmark_sponsor_call_check3 CHECK ((((output_type = ANY (ARRAY['text'::text, 'code'::text])) AND (num_nonnulls(max_input, max_output, input_pico_usd, output_pico_usd) = 4) AND ((max_input >= 1) AND (max_input <= 1048832)) AND ((max_output >= 1) AND (max_output <= 4096)) AND (input_pico_usd >= 0) AND (output_pico_usd >= 0) AND (maximum_pico_usd = ((max_input * input_pico_usd) + (max_output * output_pico_usd)))) OR ((output_type = ANY (ARRAY['image'::text, 'video'::text])) AND (num_nonnulls(max_input, max_output, input_pico_usd, output_pico_usd) = 0)))),
    CONSTRAINT benchmark_sponsor_call_check4 CHECK (((operator_id IS NULL) OR (evidence_id IS NOT NULL))),
    CONSTRAINT benchmark_sponsor_call_check5 CHECK ((((state = 'held'::text) AND (settled_at IS NULL) AND (evidence_id IS NULL) AND (cost_pico_usd IS NULL) AND (input_tokens IS NULL) AND (output_tokens IS NULL)) OR ((state = 'released'::text) AND (settled_at IS NOT NULL) AND (cost_pico_usd IS NOT NULL) AND (cost_pico_usd = (0)::numeric) AND (input_tokens IS NULL) AND (output_tokens IS NULL)) OR ((state = 'captured'::text) AND (settled_at IS NOT NULL) AND (cost_pico_usd IS NOT NULL) AND (((max_input IS NULL) AND (input_tokens IS NULL) AND (output_tokens IS NULL) AND (cost_pico_usd = (maximum_pico_usd)::numeric)) OR ((max_input IS NOT NULL) AND (input_tokens IS NOT NULL) AND (output_tokens IS NOT NULL) AND (input_tokens >= 0) AND (output_tokens >= 0) AND ((evidence_id IS NOT NULL) OR ((input_tokens <= max_input) AND (output_tokens <= max_output))) AND (cost_pico_usd = (((input_tokens)::numeric * (input_pico_usd)::numeric) + ((output_tokens)::numeric * (output_pico_usd)::numeric)))))))),
    CONSTRAINT benchmark_sponsor_call_leg_check CHECK ((leg = ANY (ARRAY['target'::text, 'opponent'::text, 'judge'::text]))),
    CONSTRAINT benchmark_sponsor_call_maximum_pico_usd_check CHECK (((maximum_pico_usd >= 0) AND (maximum_pico_usd <= '1000000000000000000'::bigint))),
    CONSTRAINT benchmark_sponsor_call_output_type_check CHECK ((output_type = ANY (ARRAY['text'::text, 'code'::text, 'image'::text, 'video'::text]))),
    CONSTRAINT benchmark_sponsor_call_state_check CHECK ((state = ANY (ARRAY['held'::text, 'captured'::text, 'released'::text])))
);


--
-- Name: benchmark_sponsor_day; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.benchmark_sponsor_day (
    scope_id uuid NOT NULL,
    day date NOT NULL,
    calls bigint NOT NULL,
    held bigint NOT NULL,
    released bigint DEFAULT 0 NOT NULL,
    input_tokens bigint DEFAULT 0 NOT NULL,
    output_tokens bigint DEFAULT 0 NOT NULL,
    cost_pico_usd numeric(38,0) DEFAULT 0 NOT NULL,
    held_pico_usd numeric(38,0) NOT NULL,
    CONSTRAINT benchmark_sponsor_day_check CHECK (((held >= 0) AND (released >= 0) AND (calls >= (held + released)))),
    CONSTRAINT benchmark_sponsor_day_check1 CHECK (((input_tokens >= 0) AND (output_tokens >= 0) AND (cost_pico_usd >= (0)::numeric) AND (held_pico_usd >= (0)::numeric)))
);


--
-- Name: benchmark_version; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.benchmark_version (
    deleted_at timestamp with time zone,
    route integer NOT NULL,
    id uuid NOT NULL,
    owner_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    version text NOT NULL,
    public boolean NOT NULL,
    info jsonb NOT NULL,
    tasks jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT benchmark_version_check CHECK ((route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11)))),
    CONSTRAINT benchmark_version_tasks_check CHECK (((jsonb_array_length(tasks) >= 1) AND (jsonb_array_length(tasks) <= 32)))
);


--
-- Name: blog_article; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.blog_article (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    article_id uuid NOT NULL,
    author_id uuid,
    kind text NOT NULL,
    language text NOT NULL,
    slug text NOT NULL,
    head_revision_id uuid NOT NULL,
    version_id uuid NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone NOT NULL,
    removed_at timestamp(3) with time zone,
    removed boolean GENERATED ALWAYS AS ((removed_at IS NOT NULL)) STORED,
    CONSTRAINT blog_article_check CHECK ((route = ((get_byte(uuid_send(article_id), 10) * 256) + get_byte(uuid_send(article_id), 11)))),
    CONSTRAINT blog_article_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT blog_article_kind_check CHECK ((kind = ANY (ARRAY['article'::text, 'page'::text]))),
    CONSTRAINT blog_article_removed_at_check CHECK (isfinite(removed_at)),
    CONSTRAINT blog_article_updated_at_check CHECK (isfinite(updated_at))
);


--
-- Name: blog_comment; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.blog_comment (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    article_id uuid NOT NULL,
    comment_id uuid NOT NULL,
    author_id uuid NOT NULL,
    parent_id uuid,
    body text NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    hidden boolean DEFAULT false NOT NULL,
    CONSTRAINT blog_comment_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 4000))),
    CONSTRAINT blog_comment_check CHECK ((parent_id IS DISTINCT FROM comment_id))
);


--
-- Name: blog_release; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.blog_release (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    article_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    starts_at timestamp(3) with time zone NOT NULL,
    ends_at timestamp(3) with time zone,
    published_at timestamp(3) with time zone NOT NULL,
    visibility text NOT NULL,
    choices uuid[] NOT NULL,
    CONSTRAINT blog_release_check CHECK ((isfinite(ends_at) AND (ends_at > starts_at))),
    CONSTRAINT blog_release_check1 CHECK ((isfinite(published_at) AND (published_at <= starts_at))),
    CONSTRAINT blog_release_starts_at_check CHECK (isfinite(starts_at)),
    CONSTRAINT blog_release_visibility_check CHECK ((visibility = ANY (ARRAY['public'::text, 'unlisted'::text])))
);


--
-- Name: blog_revision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.blog_revision (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    article_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    editor_id uuid,
    created_at timestamp(3) with time zone NOT NULL,
    title text NOT NULL,
    summary text NOT NULL,
    canonical_bytes bytea NOT NULL,
    body_sha256 bytea NOT NULL,
    search_text text NOT NULL,
    licence text NOT NULL,
    subject_ids uuid[] NOT NULL,
    media_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    comments_enabled boolean NOT NULL,
    cover_url text,
    byline text,
    original_date timestamp(3) with time zone,
    filing jsonb NOT NULL,
    CONSTRAINT blog_revision_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT blog_revision_canonical_bytes_check CHECK (((octet_length(canonical_bytes) >= 1) AND (octet_length(canonical_bytes) <= 2097152))),
    CONSTRAINT blog_revision_check CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT blog_revision_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT blog_revision_media_ids_check CHECK ((cardinality(media_ids) <= 32)),
    CONSTRAINT blog_revision_original_date_check CHECK (isfinite(original_date)),
    CONSTRAINT blog_revision_subject_ids_check CHECK ((cardinality(subject_ids) <= 64)),
    CONSTRAINT blog_revision_summary_check CHECK ((char_length(summary) <= 1024)),
    CONSTRAINT blog_revision_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 256)))
);


--
-- Name: catalogue_report_candidate; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.catalogue_report_candidate (
    route integer NOT NULL,
    report_route integer NOT NULL,
    report_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    target_kind text DEFAULT 'subject'::text NOT NULL,
    CONSTRAINT catalogue_report_candidate_check CHECK ((report_route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT catalogue_report_candidate_report_route_check CHECK (((report_route >= 0) AND (report_route <= 65535))),
    CONSTRAINT catalogue_report_candidate_route_check CHECK ((route = 0)),
    CONSTRAINT catalogue_report_candidate_target_kind_check CHECK ((target_kind = ANY (ARRAY['subject'::text, 'realm'::text, 'account'::text, 'manuscript'::text])))
);


--
-- Name: classification_generation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.classification_generation (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    continuation uuid NOT NULL,
    high_published_at timestamp with time zone NOT NULL,
    high_thread_id uuid NOT NULL,
    CONSTRAINT classification_generation_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11))))
);


--
-- Name: classification_link_generation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.classification_link_generation (
    route integer NOT NULL,
    realm_id uuid NOT NULL,
    board_id uuid NOT NULL,
    original_id uuid NOT NULL,
    continuation uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    high_published_at timestamp with time zone NOT NULL,
    high_thread_id uuid NOT NULL
);


--
-- Name: classification_pending; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.classification_pending (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    source boolean NOT NULL,
    ticket uuid DEFAULT gen_random_uuid() NOT NULL,
    dirty boolean DEFAULT false NOT NULL,
    CONSTRAINT classification_pending_check CHECK ((route = ((get_byte(uuid_send(
CASE
    WHEN source THEN thread_id
    ELSE board_id
END), 10) * 256) + get_byte(uuid_send(
CASE
    WHEN source THEN thread_id
    ELSE board_id
END), 11))))
);


--
-- Name: classification_sweep; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.classification_sweep (
    scope uuid NOT NULL,
    pass_id uuid DEFAULT gen_random_uuid() NOT NULL,
    after_thread uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    after_board uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    through_thread uuid
);


--
-- Name: community_poll; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.community_poll (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    question text,
    closes_at timestamp with time zone,
    closed_at timestamp with time zone,
    realm_id uuid,
    directory_published boolean DEFAULT false NOT NULL,
    directory_ends_at timestamp with time zone GENERATED ALWAYS AS (COALESCE(LEAST(closed_at, closes_at), 'infinity'::timestamp with time zone)) STORED,
    CONSTRAINT community_poll_question_check CHECK ((((char_length(question) >= 1) AND (char_length(question) <= 500)) AND (btrim(question) <> ''::text)))
);


--
-- Name: community_poll_ballot; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.community_poll_ballot (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    account_id uuid NOT NULL,
    option_id uuid,
    revision integer NOT NULL,
    CONSTRAINT community_poll_ballot_revision_check CHECK ((revision > 0))
);


--
-- Name: community_poll_ballot_locator; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.community_poll_ballot_locator (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    write_until timestamp with time zone,
    CONSTRAINT community_poll_ballot_locator_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT community_poll_ballot_locator_write_until_check CHECK (((write_until IS NULL) OR isfinite(write_until)))
);


--
-- Name: community_poll_count; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.community_poll_count (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    option_id uuid NOT NULL,
    shard smallint NOT NULL,
    count bigint NOT NULL,
    CONSTRAINT community_poll_count_count_check CHECK ((count >= 0)),
    CONSTRAINT community_poll_count_shard_check CHECK (((shard >= 0) AND (shard <= 31)))
);


--
-- Name: community_poll_option; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.community_poll_option (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    option_id uuid NOT NULL,
    ordinal smallint NOT NULL,
    label text,
    subject_id uuid,
    CONSTRAINT community_poll_option_check CHECK ((num_nonnulls(label, subject_id) <= 1)),
    CONSTRAINT community_poll_option_check1 CHECK ((route = ((get_byte(uuid_send(option_id), 10) * 256) + get_byte(uuid_send(option_id), 11)))),
    CONSTRAINT community_poll_option_label_check CHECK (((label IS NULL) OR (((char_length(label) >= 1) AND (char_length(label) <= 200)) AND (btrim(label) <> ''::text)))),
    CONSTRAINT community_poll_option_ordinal_check CHECK (((ordinal >= 0) AND (ordinal <= 15)))
);


--
-- Name: conversation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.conversation (
    withdrawn_publication jsonb,
    deleted_at timestamp with time zone,
    route integer NOT NULL,
    conversation_id uuid NOT NULL,
    owner_account_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    title text NOT NULL,
    message_count integer NOT NULL,
    draft jsonb NOT NULL,
    public_id uuid,
    publication_id uuid,
    publication jsonb,
    disclosed_title text,
    disclosed_count integer,
    disclosed_subjects uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT conversation_check CHECK ((route = ((get_byte(uuid_send(conversation_id), 10) * 256) + get_byte(uuid_send(conversation_id), 11)))),
    CONSTRAINT conversation_check1 CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT conversation_check2 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT conversation_check3 CHECK ((num_nonnulls(public_id, publication_id, publication, disclosed_title, disclosed_count) = ANY (ARRAY[0, 5]))),
    CONSTRAINT conversation_disclosed_subjects_check CHECK ((cardinality(disclosed_subjects) <= 64)),
    CONSTRAINT conversation_message_count_check CHECK (((message_count >= 1) AND (message_count <= 2000))),
    CONSTRAINT conversation_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: conversation_activity_board_frontier; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.conversation_activity_board_frontier (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    generation bigint NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    source_event_seq integer NOT NULL,
    after_thread_id uuid,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT conversation_activity_board_frontier_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT conversation_activity_board_frontier_generation_check CHECK ((generation > 0)),
    CONSTRAINT conversation_activity_board_frontier_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT conversation_activity_board_frontier_source_event_seq_check CHECK (((source_event_seq >= 0) AND (source_event_seq <= 999))),
    CONSTRAINT conversation_activity_board_frontier_source_position_check CHECK ((source_position > 0))
);


--
-- Name: conversation_activity_episode; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.conversation_activity_episode (
    route integer NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    opening boolean NOT NULL,
    contributed_at timestamp with time zone,
    native_eligible boolean NOT NULL,
    security_revision bigint NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    included_generation bigint,
    source_event_seq integer DEFAULT 0 NOT NULL,
    coverage_state text DEFAULT 'uncovered'::text NOT NULL,
    coverage_generation bigint DEFAULT 1 NOT NULL,
    coverage_epoch integer DEFAULT 0 NOT NULL,
    coverage_position bigint DEFAULT 0 NOT NULL,
    coverage_event_seq integer DEFAULT 0 NOT NULL,
    coverage_reply_count bigint DEFAULT 0 NOT NULL,
    coverage_latest_post_id uuid,
    coverage_latest_at timestamp with time zone,
    coverage_thread_security_revision bigint,
    coverage_board_id uuid,
    coverage_board_security_revision bigint,
    coverage_board_generation bigint DEFAULT 0 CONSTRAINT conversation_activity_episod_coverage_board_generation_not_null NOT NULL,
    repair_generation bigint,
    repair_after_created_at timestamp with time zone,
    repair_after_post_id uuid,
    repair_through_created_at timestamp with time zone,
    repair_through_post_id uuid,
    repair_pending_since timestamp with time zone,
    repair_restarts bigint,
    repair_source_epoch integer,
    repair_source_position bigint,
    CONSTRAINT conversation_activity_episode_check CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT conversation_activity_episode_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT conversation_activity_episode_contributed_at_check CHECK (((contributed_at IS NULL) OR isfinite(contributed_at))),
    CONSTRAINT conversation_activity_episode_coverage_board_generation_check CHECK ((coverage_board_generation >= 0)),
    CONSTRAINT conversation_activity_episode_coverage_count_check CHECK ((coverage_reply_count >= 0)),
    CONSTRAINT conversation_activity_episode_coverage_event_seq_check CHECK (((coverage_event_seq >= 0) AND (coverage_event_seq <= 1000))),
    CONSTRAINT conversation_activity_episode_coverage_generation_check CHECK ((coverage_generation > 0)),
    CONSTRAINT conversation_activity_episode_coverage_latest_check CHECK (((coverage_latest_post_id IS NULL) = (coverage_latest_at IS NULL))),
    CONSTRAINT conversation_activity_episode_coverage_latest_route_check CHECK (((coverage_latest_post_id IS NULL) OR (route = ((get_byte(uuid_send(coverage_latest_post_id), 10) * 256) + get_byte(uuid_send(coverage_latest_post_id), 11))))),
    CONSTRAINT conversation_activity_episode_coverage_position_check CHECK ((coverage_position >= 0)),
    CONSTRAINT conversation_activity_episode_coverage_state_check CHECK ((coverage_state = ANY (ARRAY['uncovered'::text, 'repairing'::text, 'current'::text, 'unrecoverable'::text]))),
    CONSTRAINT conversation_activity_episode_repair_cursor_check CHECK (((repair_after_created_at IS NULL) = (repair_after_post_id IS NULL))),
    CONSTRAINT conversation_activity_episode_repair_end_check CHECK (((repair_through_created_at IS NULL) = (repair_through_post_id IS NULL))),
    CONSTRAINT conversation_activity_episode_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT conversation_activity_episode_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT conversation_activity_episode_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT conversation_activity_episode_source_event_seq_check CHECK (((source_event_seq >= 0) AND (source_event_seq <= 999))),
    CONSTRAINT conversation_activity_episode_source_position_check CHECK ((source_position > 0))
);


--
-- Name: conversation_activity_repair_frontier; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.conversation_activity_repair_frontier (
    partition_no integer NOT NULL,
    cut_epoch integer NOT NULL,
    cut_position bigint NOT NULL,
    after_route integer,
    after_thread_id uuid,
    complete boolean DEFAULT false NOT NULL,
    repair_after_route integer,
    repair_after_thread_id uuid,
    CONSTRAINT conversation_activity_repair_frontier_check CHECK (((after_route IS NULL) = (after_thread_id IS NULL))),
    CONSTRAINT conversation_activity_repair_frontier_check1 CHECK (((repair_after_route IS NULL) = (repair_after_thread_id IS NULL))),
    CONSTRAINT conversation_activity_repair_frontier_check2 CHECK (((after_route IS NULL) OR ((after_route >= (partition_no * 16)) AND (after_route <= ((partition_no * 16) + 15))))),
    CONSTRAINT conversation_activity_repair_frontier_check3 CHECK (((repair_after_route IS NULL) OR ((repair_after_route >= (partition_no * 16)) AND (repair_after_route <= ((partition_no * 16) + 15))))),
    CONSTRAINT conversation_activity_repair_frontier_cut_epoch_check CHECK ((cut_epoch > 0)),
    CONSTRAINT conversation_activity_repair_frontier_cut_position_check CHECK ((cut_position >= 0))
);


--
-- Name: conversation_notice_mute; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.conversation_notice_mute (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    unmuted_at timestamp with time zone,
    mute_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT conversation_notice_mute_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT conversation_notice_mute_unmuted_at_check CHECK (isfinite(unmuted_at))
);


--
-- Name: conversation_subject; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.conversation_subject (
    subject_id uuid NOT NULL,
    public_id uuid NOT NULL,
    role text NOT NULL,
    CONSTRAINT conversation_subject_role_check CHECK ((role = ANY (ARRAY['about'::text, 'generatedBy'::text, 'participant'::text, 'application'::text, 'any'::text])))
);


--
-- Name: creator_edition; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.creator_edition (
    route integer NOT NULL,
    creator_account_id uuid NOT NULL,
    edition_id uuid NOT NULL,
    CONSTRAINT creator_edition_check CHECK ((route = ((get_byte(uuid_send(creator_account_id), 10) * 256) + get_byte(uuid_send(creator_account_id), 11)))),
    CONSTRAINT creator_edition_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: discussion_link; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.discussion_link (
    route integer NOT NULL,
    realm_id uuid NOT NULL,
    source_id uuid NOT NULL,
    target_id uuid NOT NULL,
    duplicate boolean NOT NULL,
    link_id uuid NOT NULL,
    CONSTRAINT discussion_link_check CHECK ((route = ((get_byte(uuid_send(realm_id), 10) * 256) + get_byte(uuid_send(realm_id), 11)))),
    CONSTRAINT discussion_link_check1 CHECK ((route = ((get_byte(uuid_send(link_id), 10) * 256) + get_byte(uuid_send(link_id), 11)))),
    CONSTRAINT discussion_link_check2 CHECK (((source_id <> target_id) AND (duplicate OR (source_id < target_id))))
);


--
-- Name: discussion_list; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.discussion_list (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    slot smallint NOT NULL,
    version uuid NOT NULL,
    title text NOT NULL,
    realm_ids uuid[] NOT NULL,
    deletion_id uuid,
    CONSTRAINT discussion_list_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT discussion_list_realm_ids_check CHECK (((array_ndims(realm_ids) = 1) AND ((cardinality(realm_ids) >= 1) AND (cardinality(realm_ids) <= 4)) AND (array_position(realm_ids, NULL::uuid) IS NULL))),
    CONSTRAINT discussion_list_slot_check CHECK (((slot >= 1) AND (slot <= 8))),
    CONSTRAINT discussion_list_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 64)))
);


--
-- Name: discussion_order_generation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.discussion_order_generation (
    route integer NOT NULL,
    owner_kind text NOT NULL,
    owner_id uuid NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT discussion_order_generation_check CHECK ((route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11)))),
    CONSTRAINT discussion_order_generation_owner_kind_check CHECK ((owner_kind = ANY (ARRAY['board'::text, 'subject'::text])))
);


--
-- Name: discussion_view; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.discussion_view (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    view_id uuid NOT NULL,
    slot smallint NOT NULL,
    name text NOT NULL,
    realm_id uuid NOT NULL,
    board_id uuid NOT NULL,
    selection jsonb NOT NULL,
    revision integer NOT NULL,
    enrolled_at timestamp with time zone,
    trashed boolean DEFAULT false NOT NULL,
    CONSTRAINT discussion_view_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT discussion_view_check1 CHECK ((route = ((get_byte(uuid_send(view_id), 10) * 256) + get_byte(uuid_send(view_id), 11)))),
    CONSTRAINT discussion_view_check2 CHECK (((NOT trashed) OR (enrolled_at IS NULL))),
    CONSTRAINT discussion_view_enrolled_at_check CHECK (((enrolled_at IS NULL) OR isfinite(enrolled_at))),
    CONSTRAINT discussion_view_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 80))),
    CONSTRAINT discussion_view_revision_check CHECK ((revision > 0)),
    CONSTRAINT discussion_view_selection_check CHECK (((jsonb_typeof(selection) = 'object'::text) AND (octet_length((selection)::text) <= 4096))),
    CONSTRAINT discussion_view_slot_check CHECK (((slot >= 1) AND (slot <= 20)))
);


--
-- Name: discussion_view_alert; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.discussion_view_alert (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    view_id uuid NOT NULL,
    board_id uuid NOT NULL,
    anchor_id uuid NOT NULL,
    enrolled_at timestamp with time zone NOT NULL,
    signal text NOT NULL,
    CONSTRAINT discussion_view_alert_enrolled_at_check CHECK (isfinite(enrolled_at)),
    CONSTRAINT discussion_view_alert_signal_check CHECK ((signal = ANY (ARRAY['opening'::text, 'approval'::text, 'reply'::text, 'answer'::text])))
);


--
-- Name: drive_balance; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.drive_balance (
    file_id uuid NOT NULL,
    bytes bigint DEFAULT 0 NOT NULL,
    physical bigint DEFAULT 0 NOT NULL,
    held bigint DEFAULT 0 NOT NULL,
    released_bytes bigint DEFAULT 0 NOT NULL,
    release_file_generation bigint DEFAULT 0 NOT NULL,
    release_project_generation bigint DEFAULT 0 NOT NULL,
    versions integer DEFAULT 0 NOT NULL,
    uploads integer DEFAULT 0 NOT NULL,
    CONSTRAINT drive_balance_bytes_check CHECK ((bytes >= 0)),
    CONSTRAINT drive_balance_check CHECK (((released_bytes >= 0) AND (released_bytes <= bytes))),
    CONSTRAINT drive_balance_held_check CHECK ((held >= 0)),
    CONSTRAINT drive_balance_physical_check CHECK ((physical >= 0)),
    CONSTRAINT drive_balance_uploads_check CHECK ((uploads >= 0)),
    CONSTRAINT drive_balance_versions_check CHECK ((versions >= 0))
);


--
-- Name: drive_change; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.drive_change (
    owner_id uuid NOT NULL,
    seq bigint NOT NULL,
    node_id uuid NOT NULL,
    operation text NOT NULL
);


--
-- Name: drive_clock; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.drive_clock (
    owner_id uuid NOT NULL,
    seq bigint NOT NULL
);


--
-- Name: drive_part; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.drive_part (
    version_id uuid NOT NULL,
    part_index integer NOT NULL,
    object_id uuid NOT NULL,
    owner_id uuid,
    CONSTRAINT drive_part_part_index_check CHECK ((part_index >= 0))
);


--
-- Name: edition; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.edition (
    route integer NOT NULL,
    edition_id uuid NOT NULL,
    creator_account_id uuid NOT NULL,
    target_subject_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    licence text NOT NULL,
    state text NOT NULL,
    security_revision bigint NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT edition_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT edition_check CHECK ((route = ((get_byte(uuid_send(edition_id), 10) * 256) + get_byte(uuid_send(edition_id), 11)))),
    CONSTRAINT edition_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT edition_check2 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT edition_check3 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT edition_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT edition_licence_check CHECK (((char_length(licence) >= 1) AND (char_length(licence) <= 128))),
    CONSTRAINT edition_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT edition_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT edition_state_check CHECK ((state = ANY (ARRAY['draft'::text, 'published'::text, 'unpublished'::text])))
);


--
-- Name: edition_publication; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.edition_publication (
    route integer NOT NULL,
    operation_id uuid NOT NULL,
    edition_id uuid NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    initiator_account_id uuid NOT NULL,
    actor_client_id text NOT NULL,
    actor_scopes text[] NOT NULL,
    actor_requested_by text,
    actor_authn_epoch bigint NOT NULL,
    original_minimum_authn_epoch text NOT NULL,
    original_operator_account_id uuid,
    original_delegation_transaction_id uuid,
    original_delegation_issued_valid text,
    source_digest text NOT NULL,
    creation_idempotency_key text NOT NULL,
    creation_request_digest text NOT NULL,
    CONSTRAINT edition_publication_actor_authn_epoch_check CHECK ((actor_authn_epoch > 0)),
    CONSTRAINT edition_publication_actor_scopes_check CHECK ((cardinality(actor_scopes) <= 512)),
    CONSTRAINT edition_publication_check CHECK ((route = ((get_byte(uuid_send(operation_id), 10) * 256) + get_byte(uuid_send(operation_id), 11)))),
    CONSTRAINT edition_publication_check1 CHECK ((((actor_requested_by IS NULL) AND (original_delegation_transaction_id IS NULL) AND (original_delegation_issued_valid IS NULL)) OR ((actor_requested_by IS NOT NULL) AND (original_delegation_transaction_id IS NOT NULL) AND (original_delegation_issued_valid IS NOT NULL)))),
    CONSTRAINT edition_publication_creation_request_digest_check CHECK ((creation_request_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT edition_publication_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text))
);


--
-- Name: erasure_fence; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.erasure_fence (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    closed_at timestamp with time zone,
    CONSTRAINT erasure_fence_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT erasure_fence_closed_at_check CHECK (((closed_at IS NULL) OR isfinite(closed_at)))
);


--
-- Name: erasure_page_receipt; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.erasure_page_receipt (
    route integer NOT NULL,
    resource_id uuid NOT NULL,
    kind text NOT NULL,
    page_key bytea NOT NULL,
    digest bytea NOT NULL,
    response jsonb NOT NULL,
    CONSTRAINT erasure_page_receipt_check CHECK ((route = ((get_byte(uuid_send(resource_id), 10) * 256) + get_byte(uuid_send(resource_id), 11)))),
    CONSTRAINT erasure_page_receipt_digest_check CHECK ((octet_length(digest) = 32)),
    CONSTRAINT erasure_page_receipt_kind_check CHECK ((kind = ANY (ARRAY['titles'::text, 'links'::text]))),
    CONSTRAINT erasure_page_receipt_page_key_check CHECK ((octet_length(page_key) = 32)),
    CONSTRAINT erasure_page_receipt_response_check CHECK ((octet_length((response)::text) <= 65536))
);


--
-- Name: external_contribution; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.external_contribution (
    route integer NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    publisher_id uuid NOT NULL,
    source_id uuid,
    source_route integer NOT NULL,
    original_transaction_id uuid NOT NULL,
    claimant_id uuid,
    claim_transaction_id uuid,
    CONSTRAINT external_contribution_check CHECK ((source_route = ((get_byte(uuid_send(source_id), 10) * 256) + get_byte(uuid_send(source_id), 11)))),
    CONSTRAINT external_contribution_check1 CHECK (((claimant_id IS NULL) OR ((source_id IS NULL) AND (claimant_id <> publisher_id)))),
    CONSTRAINT external_contribution_check2 CHECK (((claim_transaction_id IS NULL) = (claimant_id IS NULL))),
    CONSTRAINT external_contribution_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT external_contribution_source_route_check CHECK (((source_route >= 0) AND (source_route <= 65535)))
);


--
-- Name: external_contribution_item; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.external_contribution_item (
    route integer NOT NULL,
    source_id uuid NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    CONSTRAINT external_contribution_item_check CHECK ((route = ((get_byte(uuid_send(source_id), 10) * 256) + get_byte(uuid_send(source_id), 11)))),
    CONSTRAINT external_contribution_item_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: favorite; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.favorite (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    favorite_id uuid NOT NULL,
    target_family text NOT NULL,
    target_id uuid NOT NULL,
    note text,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    ranked_at timestamp with time zone NOT NULL,
    audience text DEFAULT 'private'::text NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT favorite_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT favorite_audience_check CHECK ((audience = ANY (ARRAY['public'::text, 'private'::text]))),
    CONSTRAINT favorite_id_route_check CHECK ((route = ((get_byte(uuid_send(favorite_id), 10) * 256) + get_byte(uuid_send(favorite_id), 11)))),
    CONSTRAINT favorite_note_check CHECK ((char_length(note) <= 1000)),
    CONSTRAINT favorite_target_family_check CHECK ((target_family = ANY (ARRAY['subject'::text, 'thread'::text, 'post'::text, 'realm'::text, 'zone'::text, 'collection'::text, 'conversation'::text]))),
    CONSTRAINT favorite_time_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND isfinite(ranked_at) AND (updated_at >= created_at) AND (ranked_at >= created_at)))
);


--
-- Name: feed_activity; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.feed_activity (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    target_type text NOT NULL,
    target_id uuid NOT NULL,
    activity_id text NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    activity jsonb NOT NULL,
    fanout_state text,
    fanout_due_at timestamp with time zone,
    fanout_ticket uuid,
    fanout_attempts integer DEFAULT 0 NOT NULL,
    CONSTRAINT feed_activity_activity_id_check CHECK ((octet_length(activity_id) <= 512)),
    CONSTRAINT feed_activity_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT feed_activity_fanout_check CHECK (((fanout_attempts >= 0) AND
CASE
    WHEN (fanout_state = 'pending'::text) THEN ((fanout_due_at IS NOT NULL) AND (fanout_ticket IS NOT NULL))
    ELSE ((fanout_due_at IS NULL) AND (fanout_ticket IS NULL) AND
    CASE
        WHEN (fanout_state = 'failed'::text) THEN (fanout_attempts > 0)
        ELSE (((fanout_state IS NULL) OR (fanout_state = 'done'::text)) AND (fanout_attempts = 0))
    END)
END)),
    CONSTRAINT feed_activity_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT feed_activity_target_type_check CHECK ((target_type = ANY (ARRAY['subject'::text, 'collection'::text, 'realm'::text, 'realm_category'::text])))
);


--
-- Name: TABLE feed_activity; Type: COMMENT; Schema: content; Owner: -
--

COMMENT ON TABLE content.feed_activity IS 'Body-free retained candidate references. The original owner and current follow authorize every read.';


--
-- Name: feed_inbox; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.feed_inbox (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    account_id uuid NOT NULL,
    activity_id text NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    activity jsonb NOT NULL,
    CONSTRAINT feed_inbox_activity_id_check CHECK ((octet_length(activity_id) <= 512)),
    CONSTRAINT feed_inbox_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT feed_inbox_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: TABLE feed_inbox; Type: COMMENT; Schema: content; Owner: -
--

COMMENT ON TABLE content.feed_inbox IS 'Private recent candidate inbox, capped at 2000 references and read only within 30 days. No discovery authority.';


--
-- Name: file_charge_policy; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_charge_policy (
    category text NOT NULL,
    scope text NOT NULL,
    scope_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    revision bigint NOT NULL,
    rule_revision bigint,
    CONSTRAINT file_charge_policy_category_check CHECK ((category = ANY (ARRAY['post'::text, 'book'::text, 'knowledge'::text, 'blog'::text, 'avatar'::text, 'music'::text, 'video'::text, 'save'::text, 'drive'::text, 'game'::text, 'model'::text, 'package'::text]))),
    CONSTRAINT file_charge_policy_check CHECK (((scope = 'default'::text) = (scope_id = '00000000-0000-0000-0000-000000000000'::uuid))),
    CONSTRAINT file_charge_policy_scope_check CHECK ((scope = ANY (ARRAY['default'::text, 'account'::text, 'resource'::text])))
);


--
-- Name: file_charge_policy_revision_seq; Type: SEQUENCE; Schema: content; Owner: -
--

ALTER TABLE content.file_charge_policy ALTER COLUMN revision ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME content.file_charge_policy_revision_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: file_charge_rule_revision_seq; Type: SEQUENCE; Schema: content; Owner: -
--

ALTER TABLE content.file_charge_rule ALTER COLUMN revision ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME content.file_charge_rule_revision_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: file_contribution; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_contribution (
    contributor_id uuid NOT NULL,
    category text NOT NULL,
    files bigint DEFAULT 0 NOT NULL,
    used_bytes bigint DEFAULT 0 NOT NULL,
    CONSTRAINT file_contribution_files_check CHECK ((files >= 0)),
    CONSTRAINT file_contribution_used_bytes_check CHECK ((used_bytes >= 0))
);


--
-- Name: file_inventory; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_inventory (
    owner_kind text NOT NULL,
    owner_id uuid NOT NULL,
    category text NOT NULL,
    stripe integer NOT NULL,
    resources bigint DEFAULT 0 NOT NULL,
    CONSTRAINT file_inventory_resources_check CHECK ((resources >= 0))
);


--
-- Name: file_object; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_object (
    id uuid NOT NULL,
    route integer NOT NULL,
    owner_id uuid,
    sha256 text NOT NULL,
    size_bytes integer NOT NULL,
    state text NOT NULL,
    due timestamp with time zone,
    CONSTRAINT file_object_check CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT file_object_check1 CHECK (((state = 'held'::text) = (due IS NULL))),
    CONSTRAINT file_object_check2 CHECK (((state = 'held'::text) OR (owner_id IS NOT NULL))),
    CONSTRAINT file_object_sha256_check CHECK ((sha256 ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT file_object_size_bytes_check CHECK (((size_bytes >= 1) AND (size_bytes <= 1048576))),
    CONSTRAINT file_object_state_check CHECK ((state = ANY (ARRAY['staged'::text, 'held'::text, 'retired'::text])))
);


--
-- Name: file_policy_rule; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_policy_rule (
    account_id uuid,
    category text NOT NULL,
    mode text NOT NULL,
    limit_bytes bigint,
    limit_files integer,
    revision bigint NOT NULL,
    CONSTRAINT file_policy_rule_category_check CHECK ((category = ANY (ARRAY['drive'::text, 'game'::text, 'model'::text, 'package'::text, 'video'::text, 'music'::text, 'save'::text, 'gallery_pending'::text, 'avatar'::text, 'book'::text, 'knowledge'::text, 'blog'::text, 'post'::text]))),
    CONSTRAINT file_policy_rule_check CHECK (((mode = 'observe'::text) OR (limit_bytes IS NOT NULL) OR (limit_files IS NOT NULL))),
    CONSTRAINT file_policy_rule_check1 CHECK (((category <> 'gallery_pending'::text) OR ((mode = 'enforce'::text) AND (limit_bytes IS NOT NULL) AND (limit_files IS NOT NULL)))),
    CONSTRAINT file_policy_rule_check2 CHECK (((category <> ALL (ARRAY['avatar'::text, 'book'::text, 'knowledge'::text, 'blog'::text, 'post'::text])) OR (mode <> 'enforce'::text))),
    CONSTRAINT file_policy_rule_limit_bytes_check CHECK (((limit_bytes >= 0) AND (limit_bytes <= '9007199254740991'::bigint))),
    CONSTRAINT file_policy_rule_limit_files_check CHECK ((limit_files >= 0)),
    CONSTRAINT file_policy_rule_mode_check CHECK ((mode = ANY (ARRAY['observe'::text, 'warn'::text, 'enforce'::text])))
);


--
-- Name: file_policy_rule_revision_seq; Type: SEQUENCE; Schema: content; Owner: -
--

ALTER TABLE content.file_policy_rule ALTER COLUMN revision ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME content.file_policy_rule_revision_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: file_public_cost; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_public_cost (
    stripe integer NOT NULL,
    distribution_bytes bigint DEFAULT 0 NOT NULL,
    archive_bytes bigint DEFAULT 0 NOT NULL,
    CONSTRAINT file_public_cost_archive_bytes_check CHECK ((archive_bytes >= 0)),
    CONSTRAINT file_public_cost_distribution_bytes_check CHECK ((distribution_bytes >= 0)),
    CONSTRAINT file_public_cost_stripe_check CHECK (((stripe >= 0) AND (stripe <= 127)))
);


--
-- Name: file_resource_serial_id_seq; Type: SEQUENCE; Schema: content; Owner: -
--

ALTER TABLE content.file_resource ALTER COLUMN serial_id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME content.file_resource_serial_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: file_subject_balance; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_subject_balance (
    subject_id uuid NOT NULL,
    purpose text NOT NULL,
    used_bytes bigint DEFAULT 0 NOT NULL,
    reserved_bytes bigint DEFAULT 0 NOT NULL,
    files bigint DEFAULT 0 NOT NULL,
    reserved_files bigint DEFAULT 0 NOT NULL,
    CONSTRAINT file_subject_balance_files_check CHECK ((files >= 0)),
    CONSTRAINT file_subject_balance_purpose_check CHECK ((purpose = ANY (ARRAY['total'::text, 'cover'::text, 'screenshot'::text, 'trailer'::text, 'gameplay'::text]))),
    CONSTRAINT file_subject_balance_reserved_bytes_check CHECK ((reserved_bytes >= 0)),
    CONSTRAINT file_subject_balance_reserved_files_check CHECK ((reserved_files >= 0)),
    CONSTRAINT file_subject_balance_used_bytes_check CHECK ((used_bytes >= 0))
);


--
-- Name: file_subject_policy; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_subject_policy (
    subject_type text NOT NULL,
    subject_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    revision bigint NOT NULL,
    limit_bytes bigint NOT NULL,
    limits jsonb NOT NULL,
    CONSTRAINT file_subject_policy_limit_bytes_check CHECK (((limit_bytes >= 0) AND (limit_bytes <= '9007199254740991'::bigint))),
    CONSTRAINT file_subject_policy_limits_check CHECK (((jsonb_typeof(limits) = 'object'::text) AND (limits ?& ARRAY['cover'::text, 'screenshot'::text, 'trailer'::text, 'gameplay'::text]) AND ((limits - ARRAY['cover'::text, 'screenshot'::text, 'trailer'::text, 'gameplay'::text]) = '{}'::jsonb))),
    CONSTRAINT file_subject_policy_subject_type_check CHECK ((subject_type = 'schema:VideoGame'::text))
);


--
-- Name: file_subject_policy_revision_seq; Type: SEQUENCE; Schema: content; Owner: -
--

ALTER TABLE content.file_subject_policy ALTER COLUMN revision ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME content.file_subject_policy_revision_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: file_traffic; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_traffic (
    day date NOT NULL,
    category text NOT NULL,
    operation text NOT NULL,
    stripe integer NOT NULL,
    requests bigint NOT NULL,
    bytes bigint NOT NULL
);


--
-- Name: file_usage; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.file_usage (
    owner_kind text NOT NULL,
    owner_id uuid NOT NULL,
    category text NOT NULL,
    stripe integer NOT NULL,
    used_bytes bigint DEFAULT 0 NOT NULL,
    physical_bytes bigint DEFAULT 0 NOT NULL,
    reserved_bytes bigint DEFAULT 0 NOT NULL,
    files bigint DEFAULT 0 NOT NULL,
    reserved_files bigint DEFAULT 0 NOT NULL,
    charged_bytes bigint DEFAULT 0 NOT NULL,
    distribution_bytes bigint DEFAULT 0 NOT NULL,
    archive_bytes bigint DEFAULT 0 NOT NULL,
    resources bigint DEFAULT 0 NOT NULL,
    CONSTRAINT file_usage_archive_bytes_check CHECK ((archive_bytes >= 0)),
    CONSTRAINT file_usage_charged_bytes_check CHECK ((charged_bytes >= 0)),
    CONSTRAINT file_usage_check CHECK ((((charged_bytes + distribution_bytes) + archive_bytes) <= used_bytes)),
    CONSTRAINT file_usage_distribution_bytes_check CHECK ((distribution_bytes >= 0)),
    CONSTRAINT file_usage_files_check CHECK ((files >= 0)),
    CONSTRAINT file_usage_physical_bytes_check CHECK ((physical_bytes >= 0)),
    CONSTRAINT file_usage_reserved_bytes_check CHECK ((reserved_bytes >= 0)),
    CONSTRAINT file_usage_reserved_files_check CHECK ((reserved_files >= 0)),
    CONSTRAINT file_usage_resources_check CHECK ((resources >= 0)),
    CONSTRAINT file_usage_used_bytes_check CHECK ((used_bytes >= 0))
);


--
-- Name: hosted_catalogue; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_catalogue (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    thread_id uuid,
    manuscript_id uuid,
    head_revision_id uuid NOT NULL,
    publication_id uuid,
    CONSTRAINT hosted_catalogue_check CHECK ((((thread_id IS NOT NULL) AND (manuscript_id IS NULL)) OR ((thread_id IS NULL) AND (manuscript_id IS NOT NULL) AND (manuscript_id = catalogue_id)))),
    CONSTRAINT hosted_catalogue_check1 CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_catalogue_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: hosted_catalogue_subject; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_catalogue_subject (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    active boolean NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT hosted_catalogue_subject_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT hosted_catalogue_subject_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT hosted_catalogue_subject_source_position_check CHECK ((source_position > 0))
);


--
-- Name: hosted_chapter_language_binding; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_chapter_language_binding (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    draft_start bigint NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    version bigint NOT NULL,
    title text,
    target jsonb,
    title_redacted boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_chapter_language_binding_check CHECK (((target IS NULL) OR (content.valid_hosted_language_target(catalogue_id, target) IS TRUE))),
    CONSTRAINT hosted_chapter_language_binding_check1 CHECK ((((target IS NULL) AND (title IS NULL) AND (NOT title_redacted)) OR ((target IS NOT NULL) AND (((title IS NOT NULL) AND (NOT title_redacted)) OR ((title IS NULL) AND title_redacted))))),
    CONSTRAINT hosted_chapter_language_binding_title_check CHECK (((length(title) >= 1) AND (length(title) <= 256))),
    CONSTRAINT hosted_chapter_language_binding_version_check CHECK ((version >= draft_start))
);


--
-- Name: hosted_chapter_language_key; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_chapter_language_key (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    draft_start bigint NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    first_version bigint NOT NULL,
    CONSTRAINT hosted_chapter_language_key_first_version_check CHECK (((draft_start > 0) AND (first_version >= draft_start))),
    CONSTRAINT hosted_chapter_language_key_language_check CHECK (((length(language) >= 1) AND (length(language) <= 63)))
);


--
-- Name: hosted_chapter_language_namespace; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_chapter_language_namespace (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    namespace_id uuid NOT NULL,
    stage_id uuid,
    state text DEFAULT 'open'::text NOT NULL,
    publication_id uuid,
    CONSTRAINT hosted_chapter_language_namespace_check CHECK (((stage_id IS NULL) OR (stage_id = namespace_id))),
    CONSTRAINT hosted_chapter_language_namespace_check1 CHECK ((((state = 'published'::text) AND (publication_id IS NOT NULL) AND (stage_id IS NULL)) OR ((state <> 'published'::text) AND (publication_id IS NULL)))),
    CONSTRAINT hosted_chapter_language_namespace_state_check CHECK ((state = ANY (ARRAY['open'::text, 'sealed'::text, 'published'::text])))
);


--
-- Name: hosted_chapter_language_snapshot; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_chapter_language_snapshot (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    namespace_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    first_version bigint NOT NULL,
    title text,
    title_redacted boolean DEFAULT false NOT NULL,
    target jsonb NOT NULL,
    CONSTRAINT hosted_chapter_language_snapshot_check CHECK ((content.valid_hosted_language_target(catalogue_id, target) IS TRUE)),
    CONSTRAINT hosted_chapter_language_snapshot_check1 CHECK (((title_redacted AND (title IS NULL)) OR ((NOT title_redacted) AND (title IS NOT NULL) AND ((length(title) >= 1) AND (length(title) <= 256))))),
    CONSTRAINT hosted_chapter_language_snapshot_first_version_check CHECK ((first_version >= 0)),
    CONSTRAINT hosted_chapter_language_snapshot_language_check CHECK (((length(language) >= 1) AND (length(language) <= 63)))
);


--
-- Name: hosted_chapter_language_version; Type: SEQUENCE; Schema: content; Owner: -
--

CREATE SEQUENCE content.hosted_chapter_language_version
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: hosted_chapter_purchase_binding; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_chapter_purchase_binding (
    route integer NOT NULL,
    benefit_id uuid NOT NULL,
    benefit_kind text NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    withdrawn boolean DEFAULT false NOT NULL,
    chapter_id uuid NOT NULL,
    creator_account_id uuid NOT NULL,
    work_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    publication_revision_id uuid CONSTRAINT hosted_chapter_purchase_bindin_publication_revision_id_not_null NOT NULL,
    occurrence_id uuid NOT NULL,
    body_language text NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    body_revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    CONSTRAINT hosted_chapter_purchase_binding_benefit_kind_check CHECK ((benefit_kind = ANY (ARRAY['content-post'::text, 'content-edition'::text]))),
    CONSTRAINT hosted_chapter_purchase_binding_body_language_check CHECK (((char_length(body_language) >= 1) AND (char_length(body_language) <= 63))),
    CONSTRAINT hosted_chapter_purchase_binding_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT hosted_chapter_purchase_binding_check CHECK (((benefit_kind <> 'content-post'::text) OR (benefit_id = post_id))),
    CONSTRAINT hosted_chapter_purchase_binding_check1 CHECK (((route = ((get_byte(uuid_send(benefit_id), 10) * 256) + get_byte(uuid_send(benefit_id), 11))) AND (SUBSTRING(uuid_send(benefit_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(post_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(body_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(publication_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(occurrence_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(work_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(programme_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(work_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(chapter_id) FROM 11 FOR 2)))),
    CONSTRAINT hosted_chapter_purchase_binding_revision_check CHECK ((revision > 0))
);


--
-- Name: hosted_chapter_release; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_chapter_release (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    set_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    first_publication_id uuid,
    released_at timestamp with time zone,
    candidate_generation_id uuid,
    candidate_sequence bigint,
    namespace_id uuid,
    CONSTRAINT hosted_chapter_release_check CHECK (((released_at IS NULL) = (first_publication_id IS NULL))),
    CONSTRAINT hosted_chapter_release_check1 CHECK (((candidate_generation_id IS NULL) = (candidate_sequence IS NULL))),
    CONSTRAINT hosted_chapter_release_check2 CHECK (((released_at IS NOT NULL) OR (candidate_generation_id IS NOT NULL) OR (namespace_id IS NOT NULL))),
    CONSTRAINT hosted_chapter_release_language_check CHECK ((length(language) <= 63)),
    CONSTRAINT hosted_chapter_release_released_at_check CHECK (isfinite(released_at))
);


--
-- Name: hosted_manuscript_candidate; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_manuscript_candidate (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    generation_sequence bigint DEFAULT 0 NOT NULL,
    canonical_uses bigint DEFAULT 0 NOT NULL,
    chapter_count bigint DEFAULT 0 NOT NULL,
    character_count bigint DEFAULT 0 NOT NULL,
    word_count bigint DEFAULT 0 NOT NULL,
    missing_character_count bigint DEFAULT 0 NOT NULL,
    missing_word_count bigint DEFAULT 0 NOT NULL,
    CONSTRAINT hosted_manuscript_candidate_canonical_uses_check CHECK ((canonical_uses >= 0)),
    CONSTRAINT hosted_manuscript_candidate_character_count_check CHECK ((character_count >= 0)),
    CONSTRAINT hosted_manuscript_candidate_check CHECK (((chapter_count >= 0) AND (chapter_count <= canonical_uses))),
    CONSTRAINT hosted_manuscript_candidate_check1 CHECK (((missing_character_count >= 0) AND (missing_character_count <= chapter_count))),
    CONSTRAINT hosted_manuscript_candidate_check2 CHECK (((missing_word_count >= 0) AND (missing_word_count <= chapter_count))),
    CONSTRAINT hosted_manuscript_candidate_generation_sequence_check CHECK ((generation_sequence >= 0)),
    CONSTRAINT hosted_manuscript_candidate_word_count_check CHECK ((word_count >= 0))
);


--
-- Name: hosted_manuscript_estimate; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_manuscript_estimate (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    selection_id uuid NOT NULL,
    publication_id uuid NOT NULL,
    chapter_count bigint NOT NULL,
    character_count bigint NOT NULL,
    word_count bigint NOT NULL,
    missing_word_count bigint NOT NULL,
    missing_character_count bigint NOT NULL,
    CONSTRAINT hosted_manuscript_estimate_chapter_count_check CHECK ((chapter_count >= 0)),
    CONSTRAINT hosted_manuscript_estimate_character_count_check CHECK ((character_count >= 0)),
    CONSTRAINT hosted_manuscript_estimate_check CHECK (((missing_word_count >= 0) AND (missing_word_count <= chapter_count))),
    CONSTRAINT hosted_manuscript_estimate_check1 CHECK (((missing_character_count >= 0) AND (missing_character_count <= chapter_count))),
    CONSTRAINT hosted_manuscript_estimate_word_count_check CHECK ((word_count >= 0))
);


--
-- Name: hosted_manuscript_pin; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_manuscript_pin (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    document_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    selection_id uuid NOT NULL,
    uses bigint NOT NULL,
    restricted boolean NOT NULL,
    counted boolean NOT NULL,
    CONSTRAINT hosted_manuscript_pin_uses_check CHECK ((uses >= 0))
);


--
-- Name: hosted_occurrence; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_occurrence (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    kind text NOT NULL,
    thread_id uuid,
    post_id uuid,
    document_id uuid,
    CONSTRAINT hosted_occurrence_check CHECK ((((kind = 'part'::text) AND (thread_id IS NULL) AND (post_id IS NULL) AND (document_id IS NULL)) OR ((kind = 'chapter'::text) AND (thread_id IS NOT NULL) AND (post_id IS NOT NULL) AND (document_id IS NULL)) OR ((kind = 'chapter'::text) AND (thread_id IS NULL) AND (post_id IS NULL) AND (document_id IS NOT NULL) AND (document_id <> catalogue_id)))),
    CONSTRAINT hosted_occurrence_check1 CHECK (((thread_id IS NULL) OR (((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)) = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11))))),
    CONSTRAINT hosted_occurrence_check2 CHECK ((route = ((get_byte(uuid_send(occurrence_id), 10) * 256) + get_byte(uuid_send(occurrence_id), 11)))),
    CONSTRAINT hosted_occurrence_kind_check CHECK ((kind = ANY (ARRAY['part'::text, 'chapter'::text])))
);


--
-- Name: hosted_occurrence_state_version; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_occurrence_state_version (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    sequence bigint NOT NULL,
    parent_occurrence_id uuid,
    subtree_size bigint NOT NULL,
    occurrence_state jsonb,
    is_deleted boolean NOT NULL,
    subtree_height smallint,
    title_redacted boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_occurrence_private_title_tombstone CHECK (((NOT title_redacted) OR (NOT (occurrence_state IS DISTINCT FROM content.redact_hosted_ordered_title(occurrence_state, false))))),
    CONSTRAINT hosted_occurrence_state_depth_bounds CHECK (((subtree_height IS NULL) OR ((subtree_height >= 0) AND (subtree_height <= 16)))),
    CONSTRAINT hosted_occurrence_state_version_check CHECK (((is_deleted AND (occurrence_state IS NULL) AND (parent_occurrence_id IS NULL) AND (subtree_size = 0)) OR ((NOT is_deleted) AND (occurrence_state IS NOT NULL) AND (subtree_size > 0)))),
    CONSTRAINT hosted_occurrence_state_version_check1 CHECK ((route = ((get_byte(uuid_send(occurrence_id), 10) * 256) + get_byte(uuid_send(occurrence_id), 11)))),
    CONSTRAINT hosted_occurrence_state_version_check2 CHECK (((parent_occurrence_id IS NULL) OR (route = ((get_byte(uuid_send(parent_occurrence_id), 10) * 256) + get_byte(uuid_send(parent_occurrence_id), 11))))),
    CONSTRAINT hosted_occurrence_state_version_sequence_check CHECK ((sequence >= 0)),
    CONSTRAINT hosted_occurrence_state_version_subtree_size_check CHECK ((subtree_size >= 0))
);


--
-- Name: hosted_order_node_version; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_order_node_version (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    index_kind text NOT NULL,
    node_id uuid NOT NULL,
    sequence bigint NOT NULL,
    tree_parent_id uuid,
    node_state jsonb,
    is_deleted boolean NOT NULL,
    subtree_height smallint,
    maximum_subtree_height smallint,
    maximum_subtree_occurrence_id uuid,
    title_redacted boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_node_private_title_tombstone CHECK (((NOT title_redacted) OR (NOT (node_state IS DISTINCT FROM content.redact_hosted_ordered_title(node_state, true))))),
    CONSTRAINT hosted_order_node_depth_bounds CHECK (((subtree_height IS NULL) OR ((subtree_height >= 0) AND (subtree_height <= 16)))),
    CONSTRAINT hosted_order_node_max_depth_bounds CHECK (((maximum_subtree_height IS NULL) OR ((maximum_subtree_height >= 0) AND (maximum_subtree_height <= 16)))),
    CONSTRAINT hosted_order_node_max_depth_pair CHECK ((((maximum_subtree_height IS NULL) AND (maximum_subtree_occurrence_id IS NULL)) OR ((maximum_subtree_height IS NOT NULL) AND (maximum_subtree_occurrence_id IS NOT NULL)))),
    CONSTRAINT hosted_order_node_version_check CHECK (((is_deleted AND (node_state IS NULL)) OR ((NOT is_deleted) AND (node_state IS NOT NULL)))),
    CONSTRAINT hosted_order_node_version_check1 CHECK ((route = ((get_byte(uuid_send(node_id), 10) * 256) + get_byte(uuid_send(node_id), 11)))),
    CONSTRAINT hosted_order_node_version_check2 CHECK (((tree_parent_id IS NULL) OR (route = ((get_byte(uuid_send(tree_parent_id), 10) * 256) + get_byte(uuid_send(tree_parent_id), 11))))),
    CONSTRAINT hosted_order_node_version_index_kind_check CHECK ((index_kind = ANY (ARRAY['sibling'::text, 'preorder'::text, 'chapter'::text]))),
    CONSTRAINT hosted_order_node_version_sequence_check CHECK ((sequence >= 0))
);


--
-- Name: hosted_owned_progress; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_owned_progress (
    singleton integer NOT NULL,
    after_route integer NOT NULL,
    after_catalogue uuid NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_owned_progress_after_route_check CHECK (((after_route >= 0) AND (after_route <= 65535))),
    CONSTRAINT hosted_owned_progress_singleton_check CHECK ((singleton = 0))
);


--
-- Name: hosted_post_subject; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_post_subject (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    CONSTRAINT hosted_post_subject_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11))))
);


--
-- Name: hosted_publication_activation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_activation (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    initiator_account_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    pass_id uuid NOT NULL,
    activation_revision_id uuid NOT NULL,
    source_revision_id uuid NOT NULL,
    expected_head_revision_id uuid CONSTRAINT hosted_publication_activatio_expected_head_revision_id_not_null NOT NULL,
    expected_publication_id uuid,
    candidate_generation_id uuid NOT NULL,
    candidate_sequence bigint NOT NULL,
    candidate_preorder_root_id uuid,
    candidate_chapter_root_id uuid,
    candidate_placement_count bigint CONSTRAINT hosted_publication_activatio_candidate_placement_count_not_null NOT NULL,
    candidate_chapter_count bigint NOT NULL,
    target_after_source_key text COLLATE pg_catalog."C",
    target_after_document_id uuid,
    target_after_revision_id uuid,
    target_after_sha256 bytea,
    target_checked_count bigint DEFAULT 0 NOT NULL,
    target_total_count bigint NOT NULL,
    opening_source_key text COLLATE pg_catalog."C",
    opening_revision_id uuid,
    opening_sha256 bytea,
    opening_checked boolean DEFAULT false NOT NULL,
    state text NOT NULL,
    publication_id uuid,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT hosted_publication_activation_candidate_placement_count_check CHECK ((candidate_placement_count >= 0)),
    CONSTRAINT hosted_publication_activation_candidate_sequence_check CHECK ((candidate_sequence >= 0)),
    CONSTRAINT hosted_publication_activation_check CHECK (((candidate_chapter_count >= 0) AND (candidate_chapter_count <= candidate_placement_count))),
    CONSTRAINT hosted_publication_activation_check1 CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_activation_check10 CHECK ((route = ((get_byte(uuid_send(candidate_generation_id), 10) * 256) + get_byte(uuid_send(candidate_generation_id), 11)))),
    CONSTRAINT hosted_publication_activation_check11 CHECK (((candidate_preorder_root_id IS NULL) OR (route = ((get_byte(uuid_send(candidate_preorder_root_id), 10) * 256) + get_byte(uuid_send(candidate_preorder_root_id), 11))))),
    CONSTRAINT hosted_publication_activation_check12 CHECK (((candidate_chapter_root_id IS NULL) OR (route = ((get_byte(uuid_send(candidate_chapter_root_id), 10) * 256) + get_byte(uuid_send(candidate_chapter_root_id), 11))))),
    CONSTRAINT hosted_publication_activation_check13 CHECK ((((target_after_source_key IS NULL) AND (target_after_document_id IS NULL) AND (target_after_revision_id IS NULL) AND (target_after_sha256 IS NULL)) OR ((target_after_source_key IS NOT NULL) AND (target_after_document_id IS NOT NULL) AND (target_after_revision_id IS NOT NULL) AND (target_after_sha256 IS NOT NULL) AND (octet_length(target_after_sha256) = 32) AND content.valid_hosted_stage_target(catalogue_id, target_after_source_key, target_after_document_id, target_after_revision_id)))),
    CONSTRAINT hosted_publication_activation_check14 CHECK ((((NOT opening_checked) AND (opening_source_key IS NULL) AND (opening_revision_id IS NULL) AND (opening_sha256 IS NULL)) OR (opening_checked AND (opening_source_key IS NOT NULL) AND (opening_revision_id IS NOT NULL) AND (opening_sha256 IS NOT NULL) AND (octet_length(opening_sha256) = 32) AND (route = ((get_byte(uuid_send(opening_revision_id), 10) * 256) + get_byte(uuid_send(opening_revision_id), 11))) AND ((opening_source_key = ('book/'::text || (catalogue_id)::text)) OR content.valid_hosted_stage_target(catalogue_id, opening_source_key, catalogue_id, opening_revision_id))))),
    CONSTRAINT hosted_publication_activation_check15 CHECK (((publication_id IS NULL) OR (route = ((get_byte(uuid_send(publication_id), 10) * 256) + get_byte(uuid_send(publication_id), 11))))),
    CONSTRAINT hosted_publication_activation_check16 CHECK (((state = 'activated'::text) = ((publication_id IS NOT NULL) AND (completed_at IS NOT NULL)))),
    CONSTRAINT hosted_publication_activation_check2 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_activation_check4 CHECK ((route = ((get_byte(uuid_send(pass_id), 10) * 256) + get_byte(uuid_send(pass_id), 11)))),
    CONSTRAINT hosted_publication_activation_check5 CHECK ((route = ((get_byte(uuid_send(activation_revision_id), 10) * 256) + get_byte(uuid_send(activation_revision_id), 11)))),
    CONSTRAINT hosted_publication_activation_check6 CHECK ((route = ((get_byte(uuid_send(source_revision_id), 10) * 256) + get_byte(uuid_send(source_revision_id), 11)))),
    CONSTRAINT hosted_publication_activation_check7 CHECK ((route = ((get_byte(uuid_send(expected_head_revision_id), 10) * 256) + get_byte(uuid_send(expected_head_revision_id), 11)))),
    CONSTRAINT hosted_publication_activation_check8 CHECK ((expected_head_revision_id = source_revision_id)),
    CONSTRAINT hosted_publication_activation_check9 CHECK (((expected_publication_id IS NULL) OR (route = ((get_byte(uuid_send(expected_publication_id), 10) * 256) + get_byte(uuid_send(expected_publication_id), 11))))),
    CONSTRAINT hosted_publication_activation_completed_at_check CHECK (((completed_at IS NULL) OR isfinite(completed_at))),
    CONSTRAINT hosted_publication_activation_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_activation_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_publication_activation_state_check CHECK ((state = ANY (ARRAY['checking'::text, 'ready'::text, 'restart'::text, 'activated'::text]))),
    CONSTRAINT hosted_publication_activation_target_checked_count_check CHECK ((target_checked_count >= 0)),
    CONSTRAINT hosted_publication_activation_target_total_count_check CHECK ((target_total_count >= 1)),
    CONSTRAINT hosted_publication_activation_updated_at_check CHECK (isfinite(updated_at))
);


--
-- Name: hosted_publication_activation_dependency; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_activation_dependency (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    pass_id uuid NOT NULL,
    home_no integer NOT NULL,
    generation uuid NOT NULL,
    epoch bigint NOT NULL,
    observation_count bigint CONSTRAINT hosted_publication_activation_depend_observation_count_not_null NOT NULL,
    CONSTRAINT hosted_publication_activation_dependenc_observation_count_check CHECK ((observation_count > 0)),
    CONSTRAINT hosted_publication_activation_dependency_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_activation_dependency_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_activation_dependency_check2 CHECK ((route = ((get_byte(uuid_send(pass_id), 10) * 256) + get_byte(uuid_send(pass_id), 11)))),
    CONSTRAINT hosted_publication_activation_dependency_epoch_check CHECK ((epoch >= 0)),
    CONSTRAINT hosted_publication_activation_dependency_home_no_check CHECK (((home_no >= 0) AND (home_no <= 4095)))
);


--
-- Name: hosted_publication_activation_vector; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_activation_vector (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    pass_id uuid NOT NULL,
    home_no integer NOT NULL,
    generation uuid NOT NULL,
    epoch bigint NOT NULL,
    CONSTRAINT hosted_publication_activation_vector_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_activation_vector_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_activation_vector_check2 CHECK ((route = ((get_byte(uuid_send(pass_id), 10) * 256) + get_byte(uuid_send(pass_id), 11)))),
    CONSTRAINT hosted_publication_activation_vector_epoch_check CHECK ((epoch >= 0)),
    CONSTRAINT hosted_publication_activation_vector_home_no_check CHECK (((home_no >= 0) AND (home_no <= 4095)))
);


--
-- Name: hosted_publication_language_progress; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_language_progress (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    after_source_order bigint DEFAULT '-1'::integer CONSTRAINT hosted_publication_language_progres_after_source_order_not_null NOT NULL,
    after_language_version bigint,
    after_language text COLLATE pg_catalog."C",
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_publication_language_progress_check CHECK (((after_language_version IS NULL) = (after_language IS NULL)))
);


--
-- Name: hosted_publication_language_target; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_language_target (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    source_key text NOT NULL COLLATE pg_catalog."C",
    document_id uuid NOT NULL,
    target_revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    occurrence_id uuid NOT NULL
);


--
-- Name: hosted_publication_retention_adoption_cursor; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_retention_adoption_cursor (
    singleton boolean DEFAULT true NOT NULL,
    after_route integer,
    after_catalogue_id uuid,
    after_stage_id uuid,
    complete boolean DEFAULT false NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT hosted_publication_retention_adoption_curso_updated_at_not_null NOT NULL,
    CONSTRAINT hosted_publication_retention_adoption_cursor_check CHECK ((((after_route IS NULL) AND (after_catalogue_id IS NULL) AND (after_stage_id IS NULL)) OR (((after_route >= 0) AND (after_route <= 65535)) AND (after_catalogue_id IS NOT NULL) AND (after_stage_id IS NOT NULL) AND (after_route = ((get_byte(uuid_send(after_catalogue_id), 10) * 256) + get_byte(uuid_send(after_catalogue_id), 11))) AND (after_route = ((get_byte(uuid_send(after_stage_id), 10) * 256) + get_byte(uuid_send(after_stage_id), 11)))))),
    CONSTRAINT hosted_publication_retention_adoption_cursor_singleton_check CHECK (singleton),
    CONSTRAINT hosted_publication_retention_adoption_cursor_updated_at_check CHECK (isfinite(updated_at))
);


--
-- Name: hosted_publication_retention_cursor; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_retention_cursor (
    singleton boolean DEFAULT true NOT NULL,
    after_available_at timestamp with time zone,
    after_route integer,
    after_catalogue_id uuid,
    after_stage_id uuid,
    last_pass_id text,
    last_pass_result jsonb,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_retention_cursor_check CHECK ((((after_available_at IS NULL) AND (after_route IS NULL) AND (after_catalogue_id IS NULL) AND (after_stage_id IS NULL)) OR ((after_available_at IS NOT NULL) AND ((after_route >= 0) AND (after_route <= 65535)) AND (after_catalogue_id IS NOT NULL) AND (after_stage_id IS NOT NULL) AND (after_route = ((get_byte(uuid_send(after_catalogue_id), 10) * 256) + get_byte(uuid_send(after_catalogue_id), 11))) AND (after_route = ((get_byte(uuid_send(after_stage_id), 10) * 256) + get_byte(uuid_send(after_stage_id), 11)))))),
    CONSTRAINT hosted_publication_retention_cursor_check1 CHECK (((last_pass_id IS NULL) = (last_pass_result IS NULL))),
    CONSTRAINT hosted_publication_retention_cursor_last_pass_result_check CHECK (((last_pass_result IS NULL) OR (jsonb_typeof(last_pass_result) = 'object'::text))),
    CONSTRAINT hosted_publication_retention_cursor_singleton_check CHECK (singleton),
    CONSTRAINT hosted_publication_retention_cursor_updated_at_check CHECK (isfinite(updated_at))
);


--
-- Name: hosted_publication_retention_issue; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_retention_issue (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    source_revision_id uuid NOT NULL,
    candidate_generation_id uuid,
    state text NOT NULL,
    observed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_retention_issue_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_retention_issue_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_retention_issue_check2 CHECK ((route = ((get_byte(uuid_send(source_revision_id), 10) * 256) + get_byte(uuid_send(source_revision_id), 11)))),
    CONSTRAINT hosted_publication_retention_issue_check3 CHECK (((candidate_generation_id IS NULL) OR (route = ((get_byte(uuid_send(candidate_generation_id), 10) * 256) + get_byte(uuid_send(candidate_generation_id), 11))))),
    CONSTRAINT hosted_publication_retention_issue_observed_at_check CHECK (isfinite(observed_at)),
    CONSTRAINT hosted_publication_retention_issue_owner_epoch_check CHECK ((owner_epoch >= 0))
);


--
-- Name: hosted_publication_retention_pending; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_retention_pending (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    available_at timestamp with time zone NOT NULL,
    CONSTRAINT hosted_publication_retention_pending_available_at_check CHECK (isfinite(available_at)),
    CONSTRAINT hosted_publication_retention_pending_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_retention_pending_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11))))
);


--
-- Name: hosted_publication_staging; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_staging (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    initiator_account_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    source_revision_id uuid NOT NULL,
    expected_head_revision_id uuid NOT NULL,
    expected_publication_id uuid,
    mode text NOT NULL,
    status text NOT NULL,
    input_version bigint DEFAULT 0 NOT NULL,
    input_count bigint DEFAULT 0 NOT NULL,
    input_frozen_version bigint,
    input_frontier bigint DEFAULT '-1'::integer NOT NULL,
    settled_input_count bigint DEFAULT 0 NOT NULL,
    candidate_count bigint DEFAULT 0 NOT NULL,
    duplicate_input_count bigint DEFAULT 0 NOT NULL,
    unknown_input_count bigint DEFAULT 0 NOT NULL,
    target_observation_count bigint DEFAULT 0 NOT NULL,
    source_frontier bigint DEFAULT '-1'::integer NOT NULL,
    source_exhausted boolean DEFAULT false NOT NULL,
    closure_frontier bigint DEFAULT '-1'::integer NOT NULL,
    closure_checked_count bigint DEFAULT 0 NOT NULL,
    closure_missing_count bigint DEFAULT 0 NOT NULL,
    failure text,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    sealed_at timestamp with time zone,
    source_ordered_generation_id uuid CONSTRAINT hosted_publication_staging_source_ordered_generation_i_not_null NOT NULL,
    source_ordered_sequence bigint NOT NULL,
    language_occurrence_count bigint DEFAULT 0 NOT NULL,
    gamebook_entry_id uuid,
    gamebook_frontier bigint,
    CONSTRAINT hosted_publication_staging_candidate_count_check CHECK ((candidate_count >= 0)),
    CONSTRAINT hosted_publication_staging_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_staging_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_staging_check2 CHECK ((expected_head_revision_id = source_revision_id)),
    CONSTRAINT hosted_publication_staging_check3 CHECK (((expected_publication_id IS NULL) OR (route = ((get_byte(uuid_send(expected_publication_id), 10) * 256) + get_byte(uuid_send(expected_publication_id), 11))))),
    CONSTRAINT hosted_publication_staging_check5 CHECK (((input_frozen_version IS NULL) OR (input_frozen_version <= input_version))),
    CONSTRAINT hosted_publication_staging_check6 CHECK ((settled_input_count <= input_count)),
    CONSTRAINT hosted_publication_staging_check7 CHECK (((duplicate_input_count + unknown_input_count) <= settled_input_count)),
    CONSTRAINT hosted_publication_staging_check8 CHECK ((((mode = 'whole'::text) AND (input_count = 0) AND (input_version = 0) AND (input_frozen_version IS NULL)) OR (mode = 'selection'::text))),
    CONSTRAINT hosted_publication_staging_closure_checked_count_check CHECK ((closure_checked_count >= 0)),
    CONSTRAINT hosted_publication_staging_closure_frontier_check CHECK ((closure_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_closure_missing_count_check CHECK ((closure_missing_count >= 0)),
    CONSTRAINT hosted_publication_staging_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_duplicate_input_count_check CHECK ((duplicate_input_count >= 0)),
    CONSTRAINT hosted_publication_staging_expires_at_check CHECK (isfinite(expires_at)),
    CONSTRAINT hosted_publication_staging_gamebook CHECK ((((gamebook_entry_id IS NULL) OR (route = ((get_byte(uuid_send(gamebook_entry_id), 10) * 256) + get_byte(uuid_send(gamebook_entry_id), 11)))) AND ((gamebook_frontier IS NULL) OR ((gamebook_frontier >= '-1'::integer) AND (gamebook_entry_id IS NOT NULL) AND (status <> 'sealed'::text))))),
    CONSTRAINT hosted_publication_staging_input_count_check CHECK ((input_count >= 0)),
    CONSTRAINT hosted_publication_staging_input_frontier_check CHECK ((input_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_input_version_check CHECK ((input_version >= 0)),
    CONSTRAINT hosted_publication_staging_language_occurrence_count_check CHECK ((language_occurrence_count >= 0)),
    CONSTRAINT hosted_publication_staging_mode_check CHECK ((mode = ANY (ARRAY['whole'::text, 'selection'::text]))),
    CONSTRAINT hosted_publication_staging_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_publication_staging_sealed_at_check CHECK (((sealed_at IS NULL) OR isfinite(sealed_at))),
    CONSTRAINT hosted_publication_staging_settled_input_count_check CHECK ((settled_input_count >= 0)),
    CONSTRAINT hosted_publication_staging_source_frontier_check CHECK ((source_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_status_check CHECK ((status = ANY (ARRAY['collecting'::text, 'building'::text, 'closing'::text, 'ready'::text, 'sealed'::text, 'cancelled'::text, 'expired'::text, 'failed'::text]))),
    CONSTRAINT hosted_publication_staging_target_observation_count_check CHECK ((target_observation_count >= 0)),
    CONSTRAINT hosted_publication_staging_unknown_input_count_check CHECK ((unknown_input_count >= 0))
);


--
-- Name: hosted_publication_staging_batch; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_staging_batch (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    batch_id uuid NOT NULL,
    input_version bigint NOT NULL,
    first_input_position bigint NOT NULL,
    item_count integer NOT NULL,
    payload_sha256 bytea NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_staging_batch_check CHECK ((route = ((get_byte(uuid_send(batch_id), 10) * 256) + get_byte(uuid_send(batch_id), 11)))),
    CONSTRAINT hosted_publication_staging_batch_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_batch_first_input_position_check CHECK ((first_input_position >= 0)),
    CONSTRAINT hosted_publication_staging_batch_input_version_check CHECK ((input_version > 0)),
    CONSTRAINT hosted_publication_staging_batch_item_count_check CHECK (((item_count >= 1) AND (item_count <= 1024))),
    CONSTRAINT hosted_publication_staging_batch_payload_sha256_check CHECK ((octet_length(payload_sha256) = 32))
);


--
-- Name: hosted_publication_staging_candidate; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_staging_candidate (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    source_order bigint NOT NULL,
    occurrence_id uuid NOT NULL,
    parent_id uuid,
    "position" bigint NOT NULL,
    kind text NOT NULL,
    source_key text COLLATE pg_catalog."C",
    document_id uuid,
    target_revision_id uuid,
    body_sha256 bytea,
    body_languages jsonb,
    CONSTRAINT hosted_publication_staging_candidate_check CHECK ((route = ((get_byte(uuid_send(occurrence_id), 10) * 256) + get_byte(uuid_send(occurrence_id), 11)))),
    CONSTRAINT hosted_publication_staging_candidate_check1 CHECK (((parent_id IS NULL) OR (route = ((get_byte(uuid_send(parent_id), 10) * 256) + get_byte(uuid_send(parent_id), 11))))),
    CONSTRAINT hosted_publication_staging_candidate_check2 CHECK ((((kind = 'part'::text) AND (source_key IS NULL) AND (document_id IS NULL) AND (target_revision_id IS NULL) AND (body_sha256 IS NULL)) OR ((kind = 'chapter'::text) AND (source_key IS NOT NULL) AND (document_id IS NOT NULL) AND (target_revision_id IS NOT NULL) AND (body_sha256 IS NOT NULL) AND (octet_length(body_sha256) = 32)))),
    CONSTRAINT hosted_publication_staging_candidate_kind_check CHECK ((kind = ANY (ARRAY['part'::text, 'chapter'::text]))),
    CONSTRAINT hosted_publication_staging_candidate_position_check CHECK (("position" >= 0)),
    CONSTRAINT hosted_publication_staging_candidate_source_order_check CHECK ((source_order >= 0))
);


--
-- Name: hosted_publication_staging_cleanup; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_staging_cleanup (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    terminal_status text NOT NULL,
    phase text DEFAULT 'candidate'::text NOT NULL,
    candidate_frontier bigint DEFAULT '-1'::integer NOT NULL,
    input_frontier bigint DEFAULT '-1'::integer NOT NULL,
    target_source_key text COLLATE pg_catalog."C",
    target_document_id uuid,
    target_revision_id uuid,
    target_sha256 bytea,
    deleted_row_count bigint DEFAULT 0 NOT NULL,
    cleanup_active boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT hosted_publication_staging_cleanup_candidate_frontier_check CHECK ((candidate_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_cleanup_check CHECK ((((target_source_key IS NULL) AND (target_document_id IS NULL) AND (target_revision_id IS NULL) AND (target_sha256 IS NULL)) OR ((target_source_key IS NOT NULL) AND (target_document_id IS NOT NULL) AND (target_revision_id IS NOT NULL) AND (target_sha256 IS NOT NULL) AND (octet_length(target_sha256) = 32) AND content.valid_hosted_stage_target(catalogue_id, target_source_key, target_document_id, target_revision_id)))),
    CONSTRAINT hosted_publication_staging_cleanup_check1 CHECK (((phase = 'done'::text) = (completed_at IS NOT NULL))),
    CONSTRAINT hosted_publication_staging_cleanup_check2 CHECK (((NOT cleanup_active) OR (phase <> 'done'::text))),
    CONSTRAINT hosted_publication_staging_cleanup_check3 CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_publication_staging_cleanup_check4 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_publication_staging_cleanup_completed_at_check CHECK (((completed_at IS NULL) OR isfinite(completed_at))),
    CONSTRAINT hosted_publication_staging_cleanup_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_cleanup_deleted_row_count_check CHECK ((deleted_row_count >= 0)),
    CONSTRAINT hosted_publication_staging_cleanup_input_frontier_check CHECK ((input_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_cleanup_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_publication_staging_cleanup_phase_check CHECK ((phase = ANY (ARRAY['candidate'::text, 'input'::text, 'target'::text, 'done'::text]))),
    CONSTRAINT hosted_publication_staging_cleanup_terminal_status_check CHECK ((terminal_status = ANY (ARRAY['cancelled'::text, 'expired'::text, 'failed'::text])))
);


--
-- Name: hosted_publication_staging_cleanup_step; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_staging_cleanup_step (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    step_id uuid NOT NULL,
    phase text NOT NULL,
    candidate_frontier bigint CONSTRAINT hosted_publication_staging_cleanup__candidate_frontier_not_null NOT NULL,
    input_frontier bigint NOT NULL,
    target_source_key text COLLATE pg_catalog."C",
    target_document_id uuid,
    target_revision_id uuid,
    target_sha256 bytea,
    deleted_row_count bigint CONSTRAINT hosted_publication_staging_cleanup_s_deleted_row_count_not_null NOT NULL,
    deleted_rows integer NOT NULL,
    completed boolean NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_staging_cleanup_ste_candidate_frontier_check CHECK ((candidate_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_cleanup_step_check CHECK ((((target_source_key IS NULL) AND (target_document_id IS NULL) AND (target_revision_id IS NULL) AND (target_sha256 IS NULL)) OR ((target_source_key IS NOT NULL) AND (target_document_id IS NOT NULL) AND (target_revision_id IS NOT NULL) AND (target_sha256 IS NOT NULL) AND (octet_length(target_sha256) = 32) AND content.valid_hosted_stage_target(catalogue_id, target_source_key, target_document_id, target_revision_id)))),
    CONSTRAINT hosted_publication_staging_cleanup_step_check1 CHECK ((completed = (phase = 'done'::text))),
    CONSTRAINT hosted_publication_staging_cleanup_step_check2 CHECK ((route = ((get_byte(uuid_send(step_id), 10) * 256) + get_byte(uuid_send(step_id), 11)))),
    CONSTRAINT hosted_publication_staging_cleanup_step_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_cleanup_step_deleted_row_count_check CHECK ((deleted_row_count >= 0)),
    CONSTRAINT hosted_publication_staging_cleanup_step_deleted_rows_check CHECK (((deleted_rows >= 0) AND (deleted_rows <= 100))),
    CONSTRAINT hosted_publication_staging_cleanup_step_input_frontier_check CHECK ((input_frontier >= '-1'::integer)),
    CONSTRAINT hosted_publication_staging_cleanup_step_phase_check CHECK ((phase = ANY (ARRAY['candidate'::text, 'input'::text, 'target'::text, 'done'::text])))
);


--
-- Name: hosted_publication_staging_input; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_staging_input (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    input_position bigint NOT NULL,
    occurrence_id uuid NOT NULL,
    settlement text DEFAULT 'pending'::text NOT NULL,
    source_order bigint,
    CONSTRAINT hosted_publication_staging_input_check CHECK ((route = ((get_byte(uuid_send(occurrence_id), 10) * 256) + get_byte(uuid_send(occurrence_id), 11)))),
    CONSTRAINT hosted_publication_staging_input_check1 CHECK (((settlement = 'selected'::text) = (source_order IS NOT NULL))),
    CONSTRAINT hosted_publication_staging_input_input_position_check CHECK ((input_position >= 0)),
    CONSTRAINT hosted_publication_staging_input_settlement_check CHECK ((settlement = ANY (ARRAY['pending'::text, 'selected'::text, 'duplicate'::text, 'unknown'::text])))
);


--
-- Name: hosted_publication_staging_seal; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_staging_seal (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    input_version bigint NOT NULL,
    candidate_count bigint NOT NULL,
    sealed_at timestamp with time zone NOT NULL,
    CONSTRAINT hosted_publication_staging_seal_candidate_count_check CHECK ((candidate_count >= 0)),
    CONSTRAINT hosted_publication_staging_seal_input_version_check CHECK ((input_version >= 0)),
    CONSTRAINT hosted_publication_staging_seal_sealed_at_check CHECK (isfinite(sealed_at))
);


--
-- Name: hosted_publication_staging_step; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_staging_step (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    step_id uuid NOT NULL,
    phase text NOT NULL,
    from_frontier bigint NOT NULL,
    to_frontier bigint NOT NULL,
    processed integer NOT NULL,
    result_state text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    result_preparation jsonb,
    result_checkpoint jsonb NOT NULL,
    CONSTRAINT hosted_publication_staging_step_check CHECK ((route = ((get_byte(uuid_send(step_id), 10) * 256) + get_byte(uuid_send(step_id), 11)))),
    CONSTRAINT hosted_publication_staging_step_checkpoint_check CHECK (COALESCE(((jsonb_typeof(result_checkpoint) = 'object'::text) AND (octet_length((result_checkpoint)::text) <= 8192) AND (jsonb_typeof((result_checkpoint -> 'locator'::text)) = 'object'::text) AND (((result_checkpoint -> 'locator'::text) ->> 'catalogueId'::text) = (catalogue_id)::text) AND (((result_checkpoint -> 'locator'::text) ->> 'stageId'::text) = (stage_id)::text) AND ((result_checkpoint ->> 'mode'::text) = ANY (ARRAY['whole'::text, 'selection'::text])) AND ((result_checkpoint ->> 'state'::text) = ANY (ARRAY['collecting'::text, 'building'::text, 'closing'::text, 'ready'::text, 'sealed'::text, 'cancelled'::text, 'expired'::text, 'failed'::text])) AND (((result_state = 'failed'::text) AND ((result_checkpoint ->> 'state'::text) = 'failed'::text)) OR ((result_state = 'ready'::text) AND ((result_checkpoint ->> 'state'::text) = 'ready'::text)) OR ((result_state = 'more'::text) AND ((result_checkpoint ->> 'state'::text) <> ALL (ARRAY['failed'::text, 'ready'::text]))))), false)),
    CONSTRAINT hosted_publication_staging_step_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_publication_staging_step_phase_check CHECK ((phase = ANY (ARRAY['whole'::text, 'selection'::text, 'closure'::text, 'candidate_begin'::text, 'candidate_page'::text, 'exhausted'::text, 'terminal'::text, 'language_targets'::text, 'gamebook'::text]))),
    CONSTRAINT hosted_publication_staging_step_preparation_check CHECK (((result_preparation IS NULL) OR ((jsonb_typeof(result_preparation) = 'object'::text) AND (octet_length((result_preparation)::text) <= 8192) AND ((result_preparation ->> 'catalogueId'::text) = (catalogue_id)::text) AND ((result_preparation ->> 'stageId'::text) = (stage_id)::text)))),
    CONSTRAINT hosted_publication_staging_step_processed_check CHECK (((processed >= 0) AND (processed <= 20))),
    CONSTRAINT hosted_publication_staging_step_result_state_check CHECK ((result_state = ANY (ARRAY['more'::text, 'ready'::text, 'failed'::text])))
);


--
-- Name: hosted_publication_staging_target; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_publication_staging_target (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    source_key text NOT NULL COLLATE pg_catalog."C",
    document_id uuid NOT NULL,
    target_revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    author_account_id uuid NOT NULL,
    licence text NOT NULL,
    observed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_publication_staging_target_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT hosted_publication_staging_target_check CHECK (content.valid_hosted_stage_target(catalogue_id, source_key, document_id, target_revision_id)),
    CONSTRAINT hosted_publication_staging_target_observed_at_check CHECK (isfinite(observed_at))
);


--
-- Name: hosted_serial_start; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_serial_start (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    language text NOT NULL COLLATE pg_catalog."C",
    set_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    publication_id uuid
);


--
-- Name: hosted_sibling_root_version; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_sibling_root_version (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    parent_id uuid,
    parent_is_null boolean NOT NULL,
    parent_key uuid NOT NULL,
    sequence bigint NOT NULL,
    root_node_id uuid,
    CONSTRAINT hosted_sibling_root_version_check CHECK (((parent_is_null AND (parent_id IS NULL) AND (parent_key = '00000000-0000-0000-0000-000000000000'::uuid)) OR ((NOT parent_is_null) AND (parent_id IS NOT NULL) AND (parent_key = parent_id)))),
    CONSTRAINT hosted_sibling_root_version_check1 CHECK ((((parent_id IS NULL) OR (route = ((get_byte(uuid_send(parent_id), 10) * 256) + get_byte(uuid_send(parent_id), 11)))) AND ((root_node_id IS NULL) OR (route = ((get_byte(uuid_send(root_node_id), 10) * 256) + get_byte(uuid_send(root_node_id), 11)))))),
    CONSTRAINT hosted_sibling_root_version_sequence_check CHECK ((sequence >= 0))
);


--
-- Name: hosted_structure_revision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_structure_revision (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    kind text NOT NULL,
    source_revision_id uuid,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT hosted_structure_revision_check CHECK (((kind = 'structure'::text) = (source_revision_id IS NULL))),
    CONSTRAINT hosted_structure_revision_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT hosted_structure_revision_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_structure_revision_kind_check CHECK ((kind = ANY (ARRAY['structure'::text, 'publication'::text])))
);


--
-- Name: hosted_tree_generation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_tree_generation (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    generation_kind text NOT NULL,
    head_sequence bigint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    retirement_claimed boolean DEFAULT false NOT NULL,
    CONSTRAINT hosted_tree_generation_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_tree_generation_check1 CHECK ((route = ((get_byte(uuid_send(generation_id), 10) * 256) + get_byte(uuid_send(generation_id), 11)))),
    CONSTRAINT hosted_tree_generation_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_tree_generation_generation_kind_check CHECK ((generation_kind = ANY (ARRAY['draft'::text, 'candidate'::text]))),
    CONSTRAINT hosted_tree_generation_head_sequence_check CHECK ((head_sequence >= 0)),
    CONSTRAINT hosted_tree_generation_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: hosted_tree_snapshot_version; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_tree_snapshot_version (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    sequence bigint NOT NULL,
    preorder_root_id uuid,
    chapter_root_id uuid,
    placement_count bigint NOT NULL,
    chapter_count bigint NOT NULL,
    CONSTRAINT hosted_tree_snapshot_version_check CHECK (((chapter_count >= 0) AND (chapter_count <= placement_count))),
    CONSTRAINT hosted_tree_snapshot_version_check1 CHECK (((preorder_root_id IS NULL) OR (route = ((get_byte(uuid_send(preorder_root_id), 10) * 256) + get_byte(uuid_send(preorder_root_id), 11))))),
    CONSTRAINT hosted_tree_snapshot_version_check2 CHECK (((chapter_root_id IS NULL) OR (route = ((get_byte(uuid_send(chapter_root_id), 10) * 256) + get_byte(uuid_send(chapter_root_id), 11))))),
    CONSTRAINT hosted_tree_snapshot_version_placement_count_check CHECK ((placement_count >= 0)),
    CONSTRAINT hosted_tree_snapshot_version_sequence_check CHECK ((sequence >= 0))
);


--
-- Name: hosted_version_candidate_cleanup; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_version_candidate_cleanup (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    terminal_status text DEFAULT 'expired'::text NOT NULL,
    phase text DEFAULT 'nodes'::text NOT NULL,
    cursor jsonb DEFAULT 'null'::jsonb NOT NULL,
    deleted_row_count bigint DEFAULT 0 NOT NULL,
    cleanup_active boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT hosted_version_candidate_cleanup_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_version_candidate_cleanup_check1 CHECK ((route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11)))),
    CONSTRAINT hosted_version_candidate_cleanup_check2 CHECK ((route = ((get_byte(uuid_send(generation_id), 10) * 256) + get_byte(uuid_send(generation_id), 11)))),
    CONSTRAINT hosted_version_candidate_cleanup_check3 CHECK (((phase = 'done'::text) = (completed_at IS NOT NULL))),
    CONSTRAINT hosted_version_candidate_cleanup_check4 CHECK (((NOT cleanup_active) OR (completed_at IS NULL))),
    CONSTRAINT hosted_version_candidate_cleanup_completed_at_check CHECK (((completed_at IS NULL) OR isfinite(completed_at))),
    CONSTRAINT hosted_version_candidate_cleanup_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_version_candidate_cleanup_cursor_check CHECK ((jsonb_typeof(cursor) = ANY (ARRAY['object'::text, 'null'::text]))),
    CONSTRAINT hosted_version_candidate_cleanup_deleted_row_count_check CHECK ((deleted_row_count >= 0)),
    CONSTRAINT hosted_version_candidate_cleanup_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_version_candidate_cleanup_phase_check CHECK ((phase = ANY (ARRAY['nodes'::text, 'occurrences'::text, 'sibling_roots'::text, 'snapshots'::text, 'generation'::text, 'done'::text]))),
    CONSTRAINT hosted_version_candidate_cleanup_terminal_status_check CHECK ((terminal_status = ANY (ARRAY['expired'::text, 'cancelled'::text])))
);


--
-- Name: hosted_version_candidate_cleanup_step; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_version_candidate_cleanup_step (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    step_id uuid NOT NULL,
    phase text NOT NULL,
    cursor jsonb NOT NULL,
    deleted_row_count bigint CONSTRAINT hosted_version_candidate_cleanup_ste_deleted_row_count_not_null NOT NULL,
    deleted_rows integer NOT NULL,
    completed boolean NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_version_candidate_cleanup_step_check CHECK ((route = ((get_byte(uuid_send(step_id), 10) * 256) + get_byte(uuid_send(step_id), 11)))),
    CONSTRAINT hosted_version_candidate_cleanup_step_check1 CHECK (((phase = 'done'::text) = completed)),
    CONSTRAINT hosted_version_candidate_cleanup_step_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_version_candidate_cleanup_step_cursor_check CHECK ((jsonb_typeof(cursor) = ANY (ARRAY['object'::text, 'null'::text]))),
    CONSTRAINT hosted_version_candidate_cleanup_step_deleted_row_count_check CHECK ((deleted_row_count >= 0)),
    CONSTRAINT hosted_version_candidate_cleanup_step_deleted_rows_check CHECK (((deleted_rows >= 0) AND (deleted_rows <= 100))),
    CONSTRAINT hosted_version_candidate_cleanup_step_phase_check CHECK ((phase = ANY (ARRAY['nodes'::text, 'occurrences'::text, 'sibling_roots'::text, 'snapshots'::text, 'generation'::text, 'done'::text])))
);


--
-- Name: hosted_version_release_candidate; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_version_release_candidate (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    generation_id uuid,
    initiator_account_id uuid NOT NULL,
    owner_epoch bigint NOT NULL,
    source_revision_id uuid NOT NULL,
    expected_head_revision_id uuid CONSTRAINT hosted_version_release_candi_expected_head_revision_id_not_null NOT NULL,
    expected_publication_id uuid,
    mode text NOT NULL,
    input_version bigint NOT NULL,
    source_candidate_count bigint CONSTRAINT hosted_version_release_candidat_source_candidate_count_not_null NOT NULL,
    source_sealed_at timestamp with time zone NOT NULL,
    after_source_order bigint DEFAULT '-1'::integer NOT NULL,
    placement_count bigint DEFAULT 0 NOT NULL,
    chapter_count bigint DEFAULT 0 NOT NULL,
    root_next_position bigint DEFAULT 0 NOT NULL,
    root_sibling_root_id uuid,
    preorder_root_id uuid,
    chapter_root_id uuid,
    active_path jsonb DEFAULT '[]'::jsonb NOT NULL,
    generation_sequence bigint DEFAULT 0 NOT NULL,
    coverage_complete boolean DEFAULT false NOT NULL,
    status text DEFAULT 'building'::text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    sealed_at timestamp with time zone,
    CONSTRAINT hosted_version_release_candidate_active_path_check CHECK (((jsonb_typeof(active_path) = 'array'::text) AND (jsonb_array_length(active_path) <= 16))),
    CONSTRAINT hosted_version_release_candidate_after_source_order_check CHECK (((after_source_order >= '-1'::integer) AND (after_source_order <= '9007199254740990'::bigint))),
    CONSTRAINT hosted_version_release_candidate_check CHECK (((chapter_count >= 0) AND (chapter_count <= placement_count))),
    CONSTRAINT hosted_version_release_candidate_check1 CHECK (((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11))) AND (route = ((get_byte(uuid_send(stage_id), 10) * 256) + get_byte(uuid_send(stage_id), 11))) AND ((generation_id IS NULL) OR (route = ((get_byte(uuid_send(generation_id), 10) * 256) + get_byte(uuid_send(generation_id), 11)))) AND (route = ((get_byte(uuid_send(source_revision_id), 10) * 256) + get_byte(uuid_send(source_revision_id), 11))) AND (route = ((get_byte(uuid_send(expected_head_revision_id), 10) * 256) + get_byte(uuid_send(expected_head_revision_id), 11))) AND ((expected_publication_id IS NULL) OR (route = ((get_byte(uuid_send(expected_publication_id), 10) * 256) + get_byte(uuid_send(expected_publication_id), 11)))))),
    CONSTRAINT hosted_version_release_candidate_check2 CHECK ((expected_head_revision_id = source_revision_id)),
    CONSTRAINT hosted_version_release_candidate_check4 CHECK (((NOT coverage_complete) OR (placement_count = source_candidate_count))),
    CONSTRAINT hosted_version_release_candidate_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_version_release_candidate_generation_sequence_check CHECK ((generation_sequence >= 0)),
    CONSTRAINT hosted_version_release_candidate_input_version_check CHECK ((input_version >= 0)),
    CONSTRAINT hosted_version_release_candidate_mode_check CHECK ((mode = ANY (ARRAY['whole'::text, 'selection'::text]))),
    CONSTRAINT hosted_version_release_candidate_owner_epoch_check CHECK ((owner_epoch >= 0)),
    CONSTRAINT hosted_version_release_candidate_placement_count_check CHECK (((placement_count >= 0) AND (placement_count <= '9007199254740991'::bigint))),
    CONSTRAINT hosted_version_release_candidate_root_next_position_check CHECK (((root_next_position >= 0) AND (root_next_position <= '9007199254740991'::bigint))),
    CONSTRAINT hosted_version_release_candidate_sealed_at_check CHECK (((sealed_at IS NULL) OR isfinite(sealed_at))),
    CONSTRAINT hosted_version_release_candidate_source_candidate_count_check CHECK (((source_candidate_count >= 0) AND (source_candidate_count <= '9007199254740991'::bigint))),
    CONSTRAINT hosted_version_release_candidate_source_sealed_at_check CHECK (isfinite(source_sealed_at)),
    CONSTRAINT hosted_version_release_candidate_status_check CHECK ((((status = 'building'::text) AND (sealed_at IS NULL) AND (generation_id IS NOT NULL)) OR ((status = 'sealed'::text) AND (sealed_at IS NOT NULL) AND coverage_complete AND (generation_id IS NOT NULL)) OR ((status = 'retiring'::text) AND (generation_id IS NULL) AND ((sealed_at IS NULL) OR ((sealed_at IS NOT NULL) AND coverage_complete))) OR ((status = 'reclaimed'::text) AND (generation_id IS NULL) AND ((sealed_at IS NULL) OR ((sealed_at IS NOT NULL) AND coverage_complete))))),
    CONSTRAINT hosted_version_release_candidate_updated_at_check CHECK (isfinite(updated_at))
);


--
-- Name: hosted_version_release_candidate_page; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_version_release_candidate_page (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    stage_id uuid NOT NULL,
    from_source_order bigint CONSTRAINT hosted_version_release_candidate_pag_from_source_order_not_null NOT NULL,
    to_source_order bigint NOT NULL,
    processed integer NOT NULL,
    to_generation_sequence bigint CONSTRAINT hosted_version_release_candidat_to_generation_sequence_not_null NOT NULL,
    to_placement_count bigint CONSTRAINT hosted_version_release_candidate_pa_to_placement_count_not_null NOT NULL,
    to_root_count bigint NOT NULL,
    to_chapter_count bigint NOT NULL,
    coverage_complete boolean CONSTRAINT hosted_version_release_candidate_pag_coverage_complete_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT hosted_version_release_candidate_p_to_generation_sequence_check CHECK ((to_generation_sequence >= 0)),
    CONSTRAINT hosted_version_release_candidate_page_check CHECK (((to_chapter_count >= 0) AND (to_chapter_count <= to_placement_count))),
    CONSTRAINT hosted_version_release_candidate_page_check1 CHECK ((((processed = 0) AND (to_source_order = from_source_order)) OR ((processed > 0) AND (to_source_order > from_source_order)))),
    CONSTRAINT hosted_version_release_candidate_page_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT hosted_version_release_candidate_page_from_source_order_check CHECK (((from_source_order >= '-1'::integer) AND (from_source_order <= '9007199254740990'::bigint))),
    CONSTRAINT hosted_version_release_candidate_page_processed_check CHECK (((processed >= 0) AND (processed <= 20))),
    CONSTRAINT hosted_version_release_candidate_page_to_placement_count_check CHECK (((to_placement_count >= 0) AND (to_placement_count <= '9007199254740991'::bigint))),
    CONSTRAINT hosted_version_release_candidate_page_to_root_count_check CHECK (((to_root_count >= 0) AND (to_root_count <= '9007199254740991'::bigint))),
    CONSTRAINT hosted_version_release_candidate_page_to_source_order_check CHECK (((to_source_order >= '-1'::integer) AND (to_source_order <= '9007199254740990'::bigint)))
);


--
-- Name: hosted_version_revision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.hosted_version_revision (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    revision_kind text NOT NULL,
    generation_id uuid NOT NULL,
    generation_kind text NOT NULL,
    sequence bigint NOT NULL,
    gamebook_entry_id uuid,
    CONSTRAINT hosted_version_revision_check CHECK ((((revision_kind = 'structure'::text) AND (generation_kind = 'draft'::text)) OR ((revision_kind = 'publication'::text) AND (generation_kind = 'candidate'::text)))),
    CONSTRAINT hosted_version_revision_check1 CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT hosted_version_revision_check2 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT hosted_version_revision_check3 CHECK ((route = ((get_byte(uuid_send(generation_id), 10) * 256) + get_byte(uuid_send(generation_id), 11)))),
    CONSTRAINT hosted_version_revision_gamebook CHECK (((gamebook_entry_id IS NULL) OR ((revision_kind = 'publication'::text) AND (route = ((get_byte(uuid_send(gamebook_entry_id), 10) * 256) + get_byte(uuid_send(gamebook_entry_id), 11)))))),
    CONSTRAINT hosted_version_revision_generation_kind_check CHECK ((generation_kind = ANY (ARRAY['draft'::text, 'candidate'::text]))),
    CONSTRAINT hosted_version_revision_revision_kind_check CHECK ((revision_kind = ANY (ARRAY['structure'::text, 'publication'::text]))),
    CONSTRAINT hosted_version_revision_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT hosted_version_revision_sequence_check CHECK ((sequence >= 0))
);


--
-- Name: imported_field; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.imported_field (
    route integer NOT NULL,
    id uuid NOT NULL,
    subject uuid NOT NULL,
    candidate uuid NOT NULL,
    revision bigint NOT NULL,
    body bytea,
    body_sha256 bytea NOT NULL,
    source jsonb NOT NULL,
    rights jsonb NOT NULL,
    language text NOT NULL,
    availability text NOT NULL,
    recorded_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    recorded_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    CONSTRAINT imported_field_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT imported_field_body_digest CHECK ((body_sha256 = sha256(body))),
    CONSTRAINT imported_field_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT imported_field_body_size CHECK ((octet_length(body) <= 2097152)),
    CONSTRAINT imported_field_check CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT imported_field_check1 CHECK ((route = ((get_byte(uuid_send(subject), 10) * 256) + get_byte(uuid_send(subject), 11)))),
    CONSTRAINT imported_field_check2 CHECK ((route = ((get_byte(uuid_send(candidate), 10) * 256) + get_byte(uuid_send(candidate), 11)))),
    CONSTRAINT imported_field_check3 CHECK ((((availability = 'available'::text) AND (body IS NOT NULL)) OR ((availability = 'erased'::text) AND (body IS NULL)))),
    CONSTRAINT imported_field_language_check CHECK (((length(language) >= 1) AND (length(language) <= 128))),
    CONSTRAINT imported_field_metadata_size CHECK (((octet_length(convert_to((source)::text, 'UTF8'::name)) <= 65536) AND (octet_length(convert_to((rights)::text, 'UTF8'::name)) <= 8192) AND ((char_length((rights ->> 'license'::text)) >= 1) AND (char_length((rights ->> 'license'::text)) <= 128)) AND (((rights ->> 'license'::text) ~ '^[A-Za-z0-9.+-]+$'::text) OR ((rights ->> 'license'::text) ~ '^LicenseRef-[A-Za-z0-9.-]+$'::text)) AND ((char_length((rights ->> 'attribution'::text)) >= 1) AND (char_length((rights ->> 'attribution'::text)) <= 1024)) AND (jsonb_typeof((rights -> 'obligations'::text)) = 'array'::text))),
    CONSTRAINT imported_field_revision_check CHECK (((revision >= 1) AND (revision <= '9007199254740991'::bigint))),
    CONSTRAINT imported_field_rights_check CHECK ((jsonb_typeof(rights) = 'object'::text)),
    CONSTRAINT imported_field_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT imported_field_source_check CHECK ((jsonb_typeof(source) = 'object'::text)),
    CONSTRAINT imported_field_source_check1 CHECK ((NOT ((source ->> 'field_group'::text) IS DISTINCT FROM 'summary'::text))),
    CONSTRAINT imported_field_source_check2 CHECK (((source ? 'references'::text) AND (jsonb_typeof((source -> 'references'::text)) = 'array'::text) AND (jsonb_array_length((source -> 'references'::text)) <= 128)))
);
ALTER TABLE ONLY content.imported_field ALTER COLUMN body SET COMPRESSION lz4;


--
-- Name: interactive_balance; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.interactive_balance (
    owner_id uuid NOT NULL,
    byte_count bigint DEFAULT 0 NOT NULL,
    provider_bytes bigint DEFAULT 0 NOT NULL,
    versions integer DEFAULT 0 NOT NULL,
    uploads integer DEFAULT 0 NOT NULL,
    pending integer DEFAULT 0 NOT NULL,
    CONSTRAINT interactive_balance_byte_count_check CHECK ((byte_count >= 0)),
    CONSTRAINT interactive_balance_pending_check CHECK ((pending >= 0)),
    CONSTRAINT interactive_balance_provider_bytes_check CHECK ((provider_bytes >= 0)),
    CONSTRAINT interactive_balance_uploads_check CHECK ((uploads >= 0)),
    CONSTRAINT interactive_balance_versions_check CHECK ((versions >= 0))
);


--
-- Name: interactive_decision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.interactive_decision (
    route integer NOT NULL,
    approval_id uuid NOT NULL,
    version integer NOT NULL,
    reviewer_id uuid,
    decision text NOT NULL,
    reason text,
    decided_at timestamp with time zone NOT NULL,
    CONSTRAINT interactive_decision_decision_check CHECK ((decision = ANY (ARRAY['approve'::text, 'reject'::text, 'suspend'::text, 'restore'::text, 'withdraw'::text, 'publish'::text]))),
    CONSTRAINT interactive_decision_reason_check CHECK (((length(reason) >= 1) AND (length(reason) <= 1024))),
    CONSTRAINT interactive_decision_version_check CHECK ((version > 1))
);


--
-- Name: interactive_object; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.interactive_object (
    route integer NOT NULL,
    object_id uuid NOT NULL,
    package_version_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    part_index integer NOT NULL,
    byte_count integer NOT NULL,
    sha256 text NOT NULL,
    state text DEFAULT 'staged'::text NOT NULL,
    due timestamp with time zone,
    CONSTRAINT interactive_object_check CHECK (((byte_count >= 1) AND (byte_count <=
CASE
    WHEN (part_index = '-1'::integer) THEN 16777216
    ELSE 1048576
END))),
    CONSTRAINT interactive_object_check1 CHECK (((state = 'held'::text) = (due IS NULL))),
    CONSTRAINT interactive_object_check2 CHECK ((route = ((get_byte(uuid_send(object_id), 10) * 256) + get_byte(uuid_send(object_id), 11)))),
    CONSTRAINT interactive_object_check3 CHECK ((route = ((get_byte(uuid_send(package_version_id), 10) * 256) + get_byte(uuid_send(package_version_id), 11)))),
    CONSTRAINT interactive_object_part_index_check CHECK (((part_index >= '-1'::integer) AND (part_index <= 16))),
    CONSTRAINT interactive_object_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT interactive_object_state_check CHECK ((state = ANY (ARRAY['staged'::text, 'held'::text, 'retired'::text])))
);


--
-- Name: interactive_package; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.interactive_package (
    route integer NOT NULL,
    package_version_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    target jsonb NOT NULL,
    post_id uuid,
    state text DEFAULT 'uploading'::text NOT NULL,
    source_bytes integer NOT NULL,
    source_sha256 text NOT NULL,
    output_bytes integer NOT NULL,
    output_sha256 text NOT NULL,
    next_index integer DEFAULT 0 NOT NULL,
    output_key text,
    script_hashes text[],
    style_hashes text[],
    manifest jsonb,
    created_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone,
    CONSTRAINT interactive_package_check CHECK (((next_index >= 0) AND (next_index <= ((source_bytes + 1048575) / 1048576)))),
    CONSTRAINT interactive_package_check1 CHECK ((route = ((get_byte(uuid_send(package_version_id), 10) * 256) + get_byte(uuid_send(package_version_id), 11)))),
    CONSTRAINT interactive_package_check2 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT interactive_package_check3 CHECK (((post_id IS NULL) OR ((state = 'sealed'::text) AND (expires_at IS NULL) AND (route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))))),
    CONSTRAINT interactive_package_check4 CHECK (((state = 'sealed'::text) OR (expires_at IS NOT NULL))),
    CONSTRAINT interactive_package_check5 CHECK (((state = 'sealed'::text) = (output_key IS NOT NULL))),
    CONSTRAINT interactive_package_check6 CHECK (((state = 'sealed'::text) = (script_hashes IS NOT NULL))),
    CONSTRAINT interactive_package_check7 CHECK (((state = 'sealed'::text) = (style_hashes IS NOT NULL))),
    CONSTRAINT interactive_package_check8 CHECK (((state = 'sealed'::text) = (manifest IS NOT NULL))),
    CONSTRAINT interactive_package_check9 CHECK (((state <> 'sealed'::text) OR ((next_index = ((source_bytes + 1048575) / 1048576)) AND (octet_length(output_key) <= 64) AND ((cardinality(script_hashes) + cardinality(style_hashes)) <= 48) AND (jsonb_typeof(manifest) = 'object'::text) AND (octet_length((manifest)::text) <= 131072)))),
    CONSTRAINT interactive_package_output_bytes_check CHECK (((output_bytes >= 1) AND (output_bytes <= 16777216))),
    CONSTRAINT interactive_package_output_sha256_check CHECK ((output_sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT interactive_package_source_bytes_check CHECK (((source_bytes >= 1) AND (source_bytes <= 16908288))),
    CONSTRAINT interactive_package_source_sha256_check CHECK ((source_sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT interactive_package_state_check CHECK ((state = ANY (ARRAY['uploading'::text, 'sealed'::text, 'cancelled'::text]))),
    CONSTRAINT interactive_package_target_check CHECK (((jsonb_typeof(target) = 'object'::text) AND (octet_length((target)::text) <= 2048)))
);


--
-- Name: interactive_submission; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.interactive_submission (
    route integer NOT NULL,
    approval_id uuid NOT NULL,
    package_version_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    place_id uuid NOT NULL,
    author_id uuid NOT NULL,
    author_principal_id uuid,
    reviewer_id uuid,
    target jsonb NOT NULL,
    title text,
    body bytea NOT NULL,
    body_sha256 bytea GENERATED ALWAYS AS (sha256(body)) STORED,
    excerpt text NOT NULL,
    licence text NOT NULL,
    media_ids uuid[] NOT NULL,
    cover_image_id uuid,
    subject_id uuid,
    subject_ids uuid[] NOT NULL,
    draft boolean NOT NULL,
    state text DEFAULT 'pending'::text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    reason text,
    post_id uuid,
    revision_id uuid,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT interactive_submission_body_check CHECK (((octet_length(body) >= 1) AND (octet_length(body) <= 2097152))),
    CONSTRAINT interactive_submission_check CHECK ((route = ((get_byte(uuid_send(approval_id), 10) * 256) + get_byte(uuid_send(approval_id), 11)))),
    CONSTRAINT interactive_submission_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT interactive_submission_check2 CHECK ((reviewer_id IS DISTINCT FROM author_id)),
    CONSTRAINT interactive_submission_check3 CHECK (((cover_image_id IS NULL) OR (cover_image_id = ANY (media_ids)))),
    CONSTRAINT interactive_submission_check4 CHECK (((subject_id IS NULL) OR (subject_id = ANY (subject_ids)))),
    CONSTRAINT interactive_submission_check5 CHECK (((state = ANY (ARRAY['published'::text, 'suspended'::text])) = (post_id IS NOT NULL))),
    CONSTRAINT interactive_submission_check6 CHECK (((post_id IS NULL) = (revision_id IS NULL))),
    CONSTRAINT interactive_submission_check7 CHECK (((post_id IS NULL) OR (route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11))))),
    CONSTRAINT interactive_submission_check8 CHECK (((revision_id IS NULL) OR (route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11))))),
    CONSTRAINT interactive_submission_excerpt_check CHECK (((length(excerpt) >= 1) AND (length(excerpt) <= 160))),
    CONSTRAINT interactive_submission_licence_check CHECK (((length(licence) >= 1) AND (length(licence) <= 128))),
    CONSTRAINT interactive_submission_media_ids_check CHECK ((cardinality(media_ids) <= 32)),
    CONSTRAINT interactive_submission_reason_check CHECK (((length(reason) >= 1) AND (length(reason) <= 1024))),
    CONSTRAINT interactive_submission_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'published'::text, 'suspended'::text, 'withdrawn'::text]))),
    CONSTRAINT interactive_submission_subject_ids_check CHECK ((cardinality(subject_ids) <= 128)),
    CONSTRAINT interactive_submission_target_check CHECK (((jsonb_typeof(target) = 'object'::text) AND (octet_length((target)::text) <= 2048))),
    CONSTRAINT interactive_submission_title_check CHECK (((length(title) >= 1) AND (length(title) <= 1024))),
    CONSTRAINT interactive_submission_version_check CHECK ((version > 0))
);


--
-- Name: knowledge_document; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_document (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    notebook_id uuid,
    head_revision_id uuid,
    current_publication_id uuid,
    created_transaction_id uuid,
    created_at timestamp with time zone,
    lifecycle_generation bigint DEFAULT 0 NOT NULL,
    deleted_at timestamp with time zone,
    purge_started_at timestamp with time zone,
    purge_completed boolean DEFAULT false NOT NULL,
    legal_hold boolean DEFAULT false NOT NULL,
    account_erased boolean DEFAULT false NOT NULL,
    retained_public_generation bigint,
    title_key bytea,
    CONSTRAINT knowledge_document_active_identity CHECK ((account_erased OR ((title_key IS NOT NULL) AND (notebook_id IS NOT NULL) AND (head_revision_id IS NOT NULL) AND (created_transaction_id IS NOT NULL) AND (created_at IS NOT NULL)))),
    CONSTRAINT knowledge_document_check CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_document_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_document_deleted_at_check CHECK (((deleted_at IS NULL) OR isfinite(deleted_at))),
    CONSTRAINT knowledge_document_lifecycle_generation_check CHECK ((lifecycle_generation >= 0)),
    CONSTRAINT knowledge_document_purge_started_at_check CHECK (((purge_started_at IS NULL) OR isfinite(purge_started_at))),
    CONSTRAINT knowledge_document_retained_public_generation_check CHECK (((retained_public_generation IS NULL) OR (retained_public_generation >= 0))),
    CONSTRAINT knowledge_document_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: knowledge_document_subject; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_document_subject (
    route integer NOT NULL,
    owner_account_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    document_id uuid NOT NULL
);


--
-- Name: knowledge_lifecycle_frontier; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_lifecycle_frontier (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    root_document_id uuid NOT NULL,
    parent_placement_id uuid NOT NULL,
    after_position numeric(38,0),
    after_placement_id uuid,
    exhausted boolean DEFAULT false NOT NULL,
    CONSTRAINT knowledge_lifecycle_frontier_check CHECK (((after_position IS NULL) = (after_placement_id IS NULL)))
);


--
-- Name: knowledge_lifecycle_restore; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_lifecycle_restore (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    root_document_id uuid NOT NULL,
    operation_id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_account_id uuid NOT NULL,
    actor_client_id text,
    actor_scopes text[],
    actor_requested_by text,
    actor_authn_epoch integer,
    root_generation bigint NOT NULL,
    restore_until timestamp with time zone NOT NULL,
    state text NOT NULL,
    processed_documents bigint DEFAULT 0 NOT NULL,
    pending_placements bigint DEFAULT 1 NOT NULL,
    page_number bigint DEFAULT 0 NOT NULL,
    started_at timestamp with time zone NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT knowledge_lifecycle_restore_check CHECK ((route = ((get_byte(uuid_send(notebook_id), 10) * 256) + get_byte(uuid_send(notebook_id), 11)))),
    CONSTRAINT knowledge_lifecycle_restore_check1 CHECK ((route = ((get_byte(uuid_send(root_document_id), 10) * 256) + get_byte(uuid_send(root_document_id), 11)))),
    CONSTRAINT knowledge_lifecycle_restore_check2 CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT knowledge_lifecycle_restore_check3 CHECK ((((actor_client_id IS NULL) AND (actor_scopes IS NULL) AND (actor_requested_by IS NULL) AND (actor_authn_epoch IS NULL)) OR ((actor_client_id IS NOT NULL) AND (actor_scopes IS NOT NULL) AND (actor_authn_epoch IS NOT NULL)))),
    CONSTRAINT knowledge_lifecycle_restore_completed_at_check CHECK (((completed_at IS NULL) OR isfinite(completed_at))),
    CONSTRAINT knowledge_lifecycle_restore_page_number_check CHECK ((page_number >= 0)),
    CONSTRAINT knowledge_lifecycle_restore_pending_placements_check CHECK ((pending_placements >= 0)),
    CONSTRAINT knowledge_lifecycle_restore_processed_documents_check CHECK ((processed_documents >= 0)),
    CONSTRAINT knowledge_lifecycle_restore_restore_until_check CHECK (isfinite(restore_until)),
    CONSTRAINT knowledge_lifecycle_restore_root_generation_check CHECK ((root_generation >= 0)),
    CONSTRAINT knowledge_lifecycle_restore_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT knowledge_lifecycle_restore_started_at_check CHECK (isfinite(started_at)),
    CONSTRAINT knowledge_lifecycle_restore_state_check CHECK ((state = ANY (ARRAY['running'::text, 'complete'::text, 'expired'::text, 'purged'::text, 'superseded'::text])))
);


--
-- Name: knowledge_memo; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_memo (
    route integer NOT NULL,
    memo_id uuid NOT NULL,
    owner_account_id uuid NOT NULL,
    version_id uuid NOT NULL,
    head_revision_id uuid,
    pinned boolean DEFAULT false NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    task_total integer NOT NULL,
    task_open integer NOT NULL,
    folded_text text NOT NULL COLLATE pg_catalog."C",
    created_at timestamp with time zone NOT NULL,
    original_captured_at timestamp with time zone,
    captured_at timestamp with time zone GENERATED ALWAYS AS (COALESCE(original_captured_at, created_at)) STORED NOT NULL,
    deleted_at timestamp with time zone,
    purge_started_at timestamp with time zone,
    legal_hold boolean DEFAULT false NOT NULL,
    CONSTRAINT knowledge_memo_check CHECK (((original_captured_at >= '0001-01-01 00:00:00+00'::timestamp with time zone) AND (original_captured_at <= created_at))),
    CONSTRAINT knowledge_memo_check1 CHECK ((route = ((get_byte(uuid_send(memo_id), 10) * 256) + get_byte(uuid_send(memo_id), 11)))),
    CONSTRAINT knowledge_memo_check2 CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT knowledge_memo_check3 CHECK ((route = ((get_byte(uuid_send(version_id), 10) * 256) + get_byte(uuid_send(version_id), 11)))),
    CONSTRAINT knowledge_memo_check4 CHECK (((head_revision_id IS NOT NULL) OR (purge_started_at IS NOT NULL))),
    CONSTRAINT knowledge_memo_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_memo_deleted_at_check CHECK (isfinite(deleted_at)),
    CONSTRAINT knowledge_memo_folded_text_check CHECK (((octet_length(folded_text) >= 1) AND (octet_length(folded_text) <= 4194304))),
    CONSTRAINT knowledge_memo_purge_started_at_check CHECK (isfinite(purge_started_at)),
    CONSTRAINT knowledge_memo_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT knowledge_memo_tags_check CHECK (((cardinality(tags) <= 12) AND (array_position(tags, NULL::text) IS NULL))),
    CONSTRAINT knowledge_memo_task_counts CHECK (((task_open >= 0) AND (task_open <= task_total)))
);


--
-- Name: knowledge_memo_relation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_memo_relation (
    route integer NOT NULL,
    owner_account_id uuid NOT NULL,
    relation_id uuid NOT NULL,
    source_id uuid NOT NULL,
    target_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT knowledge_memo_relation_check CHECK ((source_id <> target_id)),
    CONSTRAINT knowledge_memo_relation_check1 CHECK ((route = ((get_byte(uuid_send(relation_id), 10) * 256) + get_byte(uuid_send(relation_id), 11)))),
    CONSTRAINT knowledge_memo_relation_created_at_check CHECK (isfinite(created_at))
);


--
-- Name: knowledge_memo_revision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_memo_revision (
    route integer NOT NULL,
    memo_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    canonical_bytes bytea NOT NULL,
    body_sha256 bytea NOT NULL,
    excerpt text NOT NULL,
    subject_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT knowledge_memo_revision_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT knowledge_memo_revision_canonical_bytes_check CHECK (((octet_length(canonical_bytes) >= 1) AND (octet_length(canonical_bytes) <= 2097152))),
    CONSTRAINT knowledge_memo_revision_check CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT knowledge_memo_revision_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_memo_revision_excerpt_check CHECK (((char_length(excerpt) >= 1) AND (char_length(excerpt) <= 160))),
    CONSTRAINT knowledge_memo_revision_subject_ids_check CHECK (((cardinality(subject_ids) <= 16) AND (array_position(subject_ids, NULL::uuid) IS NULL)))
);


--
-- Name: knowledge_memo_tag; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_memo_tag (
    route integer NOT NULL,
    memo_id uuid NOT NULL,
    slot smallint NOT NULL,
    owner_account_id uuid NOT NULL,
    tag_key text NOT NULL COLLATE pg_catalog."C",
    captured_at timestamp with time zone NOT NULL,
    CONSTRAINT knowledge_memo_tag_slot_check CHECK (((slot >= 1) AND (slot <= 12))),
    CONSTRAINT knowledge_memo_tag_tag_key_check CHECK (((char_length(tag_key) >= 1) AND (char_length(tag_key) <= 96)))
);


--
-- Name: knowledge_memo_views; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_memo_views (
    route integer NOT NULL,
    owner_account_id uuid NOT NULL,
    version_id uuid NOT NULL,
    views jsonb NOT NULL,
    CONSTRAINT knowledge_memo_views_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT knowledge_memo_views_views_check CHECK (((jsonb_typeof(views) = 'array'::text) AND (jsonb_array_length(views) <= 24)))
);


--
-- Name: knowledge_notebook; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_notebook (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    owner_account_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    title text NOT NULL,
    structure_revision_id uuid NOT NULL,
    created_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    structure_revision_number bigint DEFAULT 1 NOT NULL,
    account_erased boolean DEFAULT false NOT NULL,
    metadata_revision_id uuid DEFAULT gen_random_uuid() NOT NULL,
    title_revision_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT knowledge_notebook_check CHECK ((route = ((get_byte(uuid_send(notebook_id), 10) * 256) + get_byte(uuid_send(notebook_id), 11)))),
    CONSTRAINT knowledge_notebook_check1 CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT knowledge_notebook_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_notebook_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT knowledge_notebook_structure_revision_number_check CHECK ((structure_revision_number > 0)),
    CONSTRAINT knowledge_notebook_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 256)))
);


--
-- Name: knowledge_placement; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_placement (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    placement_id uuid NOT NULL,
    document_id uuid NOT NULL,
    parent_id uuid,
    "position" numeric(38,0) NOT NULL,
    subtree_height smallint DEFAULT 0 NOT NULL,
    CONSTRAINT knowledge_placement_check CHECK ((route = ((get_byte(uuid_send(placement_id), 10) * 256) + get_byte(uuid_send(placement_id), 11)))),
    CONSTRAINT knowledge_placement_position_check CHECK (("position" >= (0)::numeric)),
    CONSTRAINT knowledge_placement_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT knowledge_placement_subtree_height_check CHECK (((subtree_height >= 0) AND (subtree_height <= 31)))
);


--
-- Name: knowledge_publication; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_publication (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    publication_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL,
    lifecycle_generation bigint DEFAULT 0 NOT NULL,
    CONSTRAINT knowledge_publication_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT knowledge_publication_check CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_publication_check1 CHECK ((route = ((get_byte(uuid_send(publication_id), 10) * 256) + get_byte(uuid_send(publication_id), 11)))),
    CONSTRAINT knowledge_publication_lifecycle_generation_check CHECK ((lifecycle_generation >= 0)),
    CONSTRAINT knowledge_publication_published_at_check CHECK (isfinite(published_at)),
    CONSTRAINT knowledge_publication_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: knowledge_publication_selection; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_publication_selection (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    lifecycle_generation bigint NOT NULL,
    revision_id uuid NOT NULL,
    publication_id uuid NOT NULL,
    CONSTRAINT knowledge_publication_selection_check CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_publication_selection_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT knowledge_publication_selection_check2 CHECK ((route = ((get_byte(uuid_send(publication_id), 10) * 256) + get_byte(uuid_send(publication_id), 11)))),
    CONSTRAINT knowledge_publication_selection_lifecycle_generation_check CHECK ((lifecycle_generation >= 0)),
    CONSTRAINT knowledge_publication_selection_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: knowledge_revision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_revision (
    route integer NOT NULL,
    document_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    title text NOT NULL,
    language text,
    canonical_bytes bytea NOT NULL,
    body_sha256 bytea NOT NULL,
    licence text NOT NULL,
    subject_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    author_account_id uuid,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    reference_manifest jsonb DEFAULT '[]'::jsonb NOT NULL,
    copy_provenance jsonb,
    block_ids text[] GENERATED ALWAYS AS (content.knowledge_block_ids(canonical_bytes)) STORED,
    media_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    private_basis_known boolean DEFAULT false NOT NULL,
    private_basis_document_id uuid,
    private_basis_revision_id uuid,
    CONSTRAINT knowledge_revision_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT knowledge_revision_canonical_bytes_check CHECK ((octet_length(canonical_bytes) <= 2097152)),
    CONSTRAINT knowledge_revision_check CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_revision_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT knowledge_revision_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_revision_language_check CHECK (((language IS NULL) OR ((char_length(language) >= 1) AND (char_length(language) <= 64)))),
    CONSTRAINT knowledge_revision_licence_check CHECK (((char_length(licence) >= 1) AND (char_length(licence) <= 128))),
    CONSTRAINT knowledge_revision_media_ids_check CHECK (((cardinality(media_ids) <= 32) AND (array_position(media_ids, NULL::uuid) IS NULL))),
    CONSTRAINT knowledge_revision_private_basis_check CHECK (((num_nonnulls(private_basis_document_id, private_basis_revision_id) = 0) OR (private_basis_known AND (num_nonnulls(private_basis_document_id, private_basis_revision_id) = 2)))),
    CONSTRAINT knowledge_revision_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT knowledge_revision_subject_ids_check CHECK ((cardinality(subject_ids) <= 64)),
    CONSTRAINT knowledge_revision_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 512)))
);


--
-- Name: knowledge_structure_change; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_structure_change (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    revision_number bigint NOT NULL,
    placement_id uuid NOT NULL,
    action text NOT NULL,
    previous_parent_id uuid,
    previous_position numeric(38,0),
    parent_id uuid,
    "position" numeric(38,0) NOT NULL,
    CONSTRAINT knowledge_structure_change_action_check CHECK ((action = ANY (ARRAY['placement_added'::text, 'placement_moved'::text, 'placement_reordered'::text, 'order_rebalanced'::text]))),
    CONSTRAINT knowledge_structure_change_check CHECK (((action = 'placement_added'::text) = (previous_position IS NULL))),
    CONSTRAINT knowledge_structure_change_check1 CHECK ((route = ((get_byte(uuid_send(placement_id), 10) * 256) + get_byte(uuid_send(placement_id), 11)))),
    CONSTRAINT knowledge_structure_change_position_check CHECK (("position" >= (0)::numeric))
);


--
-- Name: knowledge_structure_page; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_structure_page (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    page_id uuid NOT NULL,
    placement_id uuid NOT NULL,
    document_id uuid NOT NULL,
    parent_id uuid,
    "position" numeric(38,0) NOT NULL,
    tree_height smallint NOT NULL,
    left_page_id uuid,
    right_page_id uuid,
    CONSTRAINT knowledge_structure_page_check CHECK ((route = ((get_byte(uuid_send(page_id), 10) * 256) + get_byte(uuid_send(page_id), 11)))),
    CONSTRAINT knowledge_structure_page_check1 CHECK ((route = ((get_byte(uuid_send(placement_id), 10) * 256) + get_byte(uuid_send(placement_id), 11)))),
    CONSTRAINT knowledge_structure_page_check2 CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT knowledge_structure_page_position_check CHECK (("position" >= (0)::numeric)),
    CONSTRAINT knowledge_structure_page_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT knowledge_structure_page_tree_height_check CHECK (((tree_height >= 1) AND (tree_height <= 63)))
);


--
-- Name: knowledge_structure_parent_root; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_structure_parent_root (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    parent_id uuid,
    revision_number bigint NOT NULL,
    root_page_id uuid
);


--
-- Name: knowledge_structure_revision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_structure_revision (
    route integer NOT NULL,
    notebook_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    revision_number bigint DEFAULT 1 NOT NULL,
    history_complete boolean DEFAULT false NOT NULL,
    change_kind text DEFAULT 'legacy'::text NOT NULL,
    CONSTRAINT knowledge_structure_revision_change_kind_check CHECK ((change_kind = ANY (ARRAY['legacy'::text, 'baseline'::text, 'notebook_created'::text, 'placement_added'::text, 'placement_moved'::text, 'placement_reordered'::text]))),
    CONSTRAINT knowledge_structure_revision_check CHECK ((route = ((get_byte(uuid_send(notebook_id), 10) * 256) + get_byte(uuid_send(notebook_id), 11)))),
    CONSTRAINT knowledge_structure_revision_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT knowledge_structure_revision_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_structure_revision_revision_number_check CHECK ((revision_number > 0)),
    CONSTRAINT knowledge_structure_revision_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: knowledge_table; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.knowledge_table (
    deleted_at timestamp with time zone,
    route integer NOT NULL,
    owner_account_id uuid NOT NULL,
    table_id uuid NOT NULL,
    version_id uuid NOT NULL,
    name text NOT NULL,
    row_count integer NOT NULL,
    table_bytes bytea NOT NULL,
    created_at timestamp with time zone NOT NULL,
    saved_at timestamp with time zone NOT NULL,
    legal_hold boolean DEFAULT false NOT NULL,
    CONSTRAINT knowledge_table_check CHECK ((route = ((get_byte(uuid_send(owner_account_id), 10) * 256) + get_byte(uuid_send(owner_account_id), 11)))),
    CONSTRAINT knowledge_table_check1 CHECK ((route = ((get_byte(uuid_send(table_id), 10) * 256) + get_byte(uuid_send(table_id), 11)))),
    CONSTRAINT knowledge_table_check2 CHECK ((route = ((get_byte(uuid_send(version_id), 10) * 256) + get_byte(uuid_send(version_id), 11)))),
    CONSTRAINT knowledge_table_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT knowledge_table_name_check CHECK ((((char_length(name) >= 1) AND (char_length(name) <= 80)) AND (name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT knowledge_table_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT knowledge_table_row_count_check CHECK (((row_count >= 0) AND (row_count <= 200))),
    CONSTRAINT knowledge_table_saved_at_check CHECK (isfinite(saved_at)),
    CONSTRAINT knowledge_table_table_bytes_check CHECK (((octet_length(table_bytes) >= 1) AND (octet_length(table_bytes) <= 3145728)))
);


--
-- Name: manuscript; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.manuscript (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    document_id uuid NOT NULL,
    author_account_id uuid NOT NULL,
    head_revision_id uuid NOT NULL,
    published_revision_id uuid,
    copy_source_revision_id uuid,
    visibility text DEFAULT 'draft'::text NOT NULL,
    availability text DEFAULT 'available'::text NOT NULL,
    author_erased boolean DEFAULT false NOT NULL,
    security_revision bigint DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    CONSTRAINT manuscript_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT manuscript_check CHECK (((copy_source_revision_id IS NULL) OR (catalogue_id = document_id))),
    CONSTRAINT manuscript_check1 CHECK ((route = ((get_byte(uuid_send(author_account_id), 10) * 256) + get_byte(uuid_send(author_account_id), 11)))),
    CONSTRAINT manuscript_check2 CHECK ((route = ((get_byte(uuid_send(document_id), 10) * 256) + get_byte(uuid_send(document_id), 11)))),
    CONSTRAINT manuscript_check3 CHECK (((visibility <> 'published'::text) OR (catalogue_id = document_id))),
    CONSTRAINT manuscript_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT manuscript_published_check CHECK ((((published_revision_id IS NULL) OR (catalogue_id = document_id)) AND ((visibility = 'taken_down'::text) OR ((visibility = 'published'::text) = (published_revision_id IS NOT NULL))))),
    CONSTRAINT manuscript_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT manuscript_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT manuscript_updated_at_check CHECK (isfinite(updated_at)),
    CONSTRAINT manuscript_visibility_check CHECK ((visibility = ANY (ARRAY['draft'::text, 'published'::text, 'taken_down'::text])))
);


--
-- Name: manuscript_discovery; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.manuscript_discovery (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    decision_id uuid NOT NULL,
    title_key bytea,
    CONSTRAINT manuscript_discovery_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT manuscript_discovery_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT manuscript_discovery_title_key_check CHECK ((octet_length(title_key) = 32))
);


--
-- Name: manuscript_discovery_candidate; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.manuscript_discovery_candidate (
    route integer NOT NULL,
    decision_id uuid NOT NULL,
    title_key bytea,
    catalogue_id uuid,
    CONSTRAINT manuscript_discovery_candidate_check CHECK ((route = ((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)))),
    CONSTRAINT manuscript_discovery_candidate_check1 CHECK (((title_key IS NULL) = (catalogue_id IS NULL))),
    CONSTRAINT manuscript_discovery_candidate_title_key_check CHECK ((octet_length(title_key) = 32))
);


--
-- Name: manuscript_revision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.manuscript_revision (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    document_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    base_security_revision bigint NOT NULL,
    title text,
    body bytea,
    body_sha256 bytea,
    licence text,
    subject_ids uuid[] NOT NULL,
    media_ids uuid[] NOT NULL,
    availability text DEFAULT 'available'::text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    recorded_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    character_count_v1 integer,
    word_count_v1 integer,
    title_editor_id uuid,
    byline_claim_id uuid,
    byline_subject_id uuid,
    byline_label text,
    CONSTRAINT manuscript_byline_check CHECK ((((byline_claim_id IS NULL) AND (byline_subject_id IS NULL) AND (byline_label IS NULL)) OR ((catalogue_id = document_id) AND (availability = 'available'::text) AND (byline_claim_id IS NOT NULL) AND (byline_subject_id IS NOT NULL) AND (byline_label IS NOT NULL) AND ((char_length(byline_label) >= 1) AND (char_length(byline_label) <= 256)) AND (btrim(byline_label) <> ''::text)))),
    CONSTRAINT manuscript_revision_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT manuscript_revision_base_security_revision_check CHECK ((base_security_revision > 0)),
    CONSTRAINT manuscript_revision_body_check CHECK (((octet_length(body) >= 1) AND (octet_length(body) <= 2097152))),
    CONSTRAINT manuscript_revision_check CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT manuscript_revision_check1 CHECK ((NOT (body_sha256 IS DISTINCT FROM sha256(body)))),
    CONSTRAINT manuscript_revision_check2 CHECK ((((availability = 'available'::text) AND (title IS NOT NULL) AND (body IS NOT NULL) AND (licence IS NOT NULL)) OR ((availability = 'erased'::text) AND (title IS NULL) AND (body IS NULL) AND (licence IS NULL) AND (cardinality(subject_ids) = 0) AND (cardinality(media_ids) = 0)))),
    CONSTRAINT manuscript_revision_check3 CHECK (((character_count_v1 IS NULL) OR ((character_count_v1 >= 0) AND (document_id <> catalogue_id) AND (availability = 'available'::text)))),
    CONSTRAINT manuscript_revision_check4 CHECK (((word_count_v1 IS NULL) OR ((word_count_v1 >= 0) AND (document_id <> catalogue_id) AND (availability = 'available'::text)))),
    CONSTRAINT manuscript_revision_licence_check CHECK ((((char_length(licence) >= 1) AND (char_length(licence) <= 128)) AND (licence ~ '^[A-Za-z0-9.+-]+$'::text))),
    CONSTRAINT manuscript_revision_media_ids_check CHECK (((cardinality(media_ids) <= 32) AND (array_position(media_ids, NULL::uuid) IS NULL))),
    CONSTRAINT manuscript_revision_recorded_at_check CHECK (isfinite(recorded_at)),
    CONSTRAINT manuscript_revision_subject_ids_check CHECK (((cardinality(subject_ids) <= 128) AND (array_position(subject_ids, NULL::uuid) IS NULL))),
    CONSTRAINT manuscript_revision_title_check CHECK (((((char_length(title) >= 1) AND (char_length(title) <= 256)) AND (btrim(title) <> ''::text)) OR ((catalogue_id = document_id) AND (title = ''::text) AND (title_editor_id IS NULL)))),
    CONSTRAINT manuscript_title_editor_check CHECK (((title_editor_id IS NULL) OR ((catalogue_id = document_id) AND (availability = 'available'::text))))
);
ALTER TABLE ONLY content.manuscript_revision ALTER COLUMN body SET COMPRESSION lz4;


--
-- Name: manuscript_revision_restriction; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.manuscript_revision_restriction (
    route integer NOT NULL,
    decision_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    document_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    mode text NOT NULL,
    security_revision bigint NOT NULL,
    restricted_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    lifted_at timestamp with time zone,
    CONSTRAINT manuscript_revision_restriction_lifted_at_check CHECK (isfinite(lifted_at)),
    CONSTRAINT manuscript_revision_restriction_mode_check CHECK ((mode = ANY (ARRAY['public'::text, 'hard'::text]))),
    CONSTRAINT manuscript_revision_restriction_restricted_at_check CHECK (isfinite(restricted_at)),
    CONSTRAINT manuscript_revision_restriction_security_revision_check CHECK ((security_revision > 0))
);


--
-- Name: manuscript_title_locator; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.manuscript_title_locator (
    route integer NOT NULL,
    editor_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    CONSTRAINT manuscript_title_locator_check CHECK ((route = ((get_byte(uuid_send(editor_id), 10) * 256) + get_byte(uuid_send(editor_id), 11)))),
    CONSTRAINT manuscript_title_locator_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: manuscript_title_locator_home; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.manuscript_title_locator_home (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    editor_partition integer NOT NULL,
    CONSTRAINT manuscript_title_locator_home_check CHECK ((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT manuscript_title_locator_home_editor_partition_check CHECK (((editor_partition >= 0) AND (editor_partition <= 4095))),
    CONSTRAINT manuscript_title_locator_home_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: media_variant; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.media_variant (
    route integer NOT NULL,
    media_id uuid NOT NULL,
    format text NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL,
    media_type text NOT NULL,
    byte_count bigint NOT NULL,
    sha256 text NOT NULL,
    key text NOT NULL,
    transaction_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT media_variant_byte_count_check CHECK ((byte_count > 0)),
    CONSTRAINT media_variant_check CHECK ((((format = 'avif'::text) AND (media_type = 'image/avif'::text)) OR ((format = 'webp'::text) AND (media_type = 'image/webp'::text)))),
    CONSTRAINT media_variant_check1 CHECK ((key = ((((('m/'::text || (media_id)::text) || '/'::text) || format) || '-'::text) || (width)::text))),
    CONSTRAINT media_variant_format_check CHECK ((format = ANY (ARRAY['avif'::text, 'webp'::text]))),
    CONSTRAINT media_variant_height_check CHECK ((height > 0)),
    CONSTRAINT media_variant_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT media_variant_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT media_variant_width_check CHECK (((width >= 1) AND (width <= 2560))),
    CONSTRAINT media_variant_width_ladder_check CHECK (((width < 320) OR (width = ANY (ARRAY[320, 640, 960, 1280, 1920, 2560]))))
);


--
-- Name: moderation_appeal; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.moderation_appeal (
    route integer NOT NULL,
    appeal_id uuid NOT NULL,
    decision_id uuid NOT NULL,
    appellant_account_id uuid,
    statement text,
    thread_id uuid,
    board_id uuid,
    created_at timestamp with time zone NOT NULL,
    outcome text,
    resolver_account_id uuid,
    resolver_statement text,
    resolved_at timestamp with time zone,
    manuscript_id uuid,
    CONSTRAINT moderation_appeal_check CHECK ((route = ((get_byte(uuid_send(appeal_id), 10) * 256) + get_byte(uuid_send(appeal_id), 11)))),
    CONSTRAINT moderation_appeal_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT moderation_appeal_check2 CHECK (((appellant_account_id IS NULL) = (statement IS NULL))),
    CONSTRAINT moderation_appeal_check3 CHECK (((resolver_account_id IS NULL) = (resolver_statement IS NULL))),
    CONSTRAINT moderation_appeal_check4 CHECK ((((outcome IS NULL) AND (resolver_account_id IS NULL) AND (resolved_at IS NULL)) OR ((outcome IS NOT NULL) AND (resolved_at IS NOT NULL)))),
    CONSTRAINT moderation_appeal_check5 CHECK ((((manuscript_id IS NOT NULL) AND (board_id IS NULL) AND (thread_id IS NULL)) OR ((manuscript_id IS NULL) AND (board_id IS NOT NULL) AND (thread_id IS NOT NULL)))),
    CONSTRAINT moderation_appeal_outcome_check CHECK ((outcome = ANY (ARRAY['upheld'::text, 'reversed'::text]))),
    CONSTRAINT moderation_appeal_resolver_statement_check CHECK (((char_length(resolver_statement) >= 1) AND (char_length(resolver_statement) <= 2000))),
    CONSTRAINT moderation_appeal_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT moderation_appeal_statement_check CHECK (((char_length(statement) >= 1) AND (char_length(statement) <= 2000)))
);


--
-- Name: moderation_appeal_board; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.moderation_appeal_board (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    appeal_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    pending boolean NOT NULL,
    CONSTRAINT moderation_appeal_board_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT moderation_appeal_board_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: moderation_decision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.moderation_decision (
    route integer NOT NULL,
    decision_id uuid NOT NULL,
    target_kind text NOT NULL,
    target_id uuid NOT NULL,
    action text NOT NULL,
    statement text NOT NULL,
    decider_account_id uuid,
    decided_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    security_revision bigint NOT NULL,
    recorded_transaction_id uuid,
    board_id uuid,
    revision_id uuid,
    manuscript_revision_id uuid,
    prior_visibility text,
    manuscript_id uuid GENERATED ALWAYS AS (
CASE
    WHEN (target_kind = 'manuscript'::text) THEN target_id
    ELSE NULL::uuid
END) STORED,
    CONSTRAINT moderation_decision_action_check CHECK ((action = 'takedown'::text)),
    CONSTRAINT moderation_decision_check CHECK ((route = ((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)))),
    CONSTRAINT moderation_decision_check1 CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT moderation_decision_check2 CHECK (
CASE
    WHEN (target_kind = 'manuscript'::text) THEN ((board_id IS NULL) AND (num_nonnulls(manuscript_revision_id, prior_visibility) = 1) AND (prior_visibility IS DISTINCT FROM 'protected'::text))
    WHEN ((target_kind = ANY (ARRAY['thread'::text, 'post'::text])) AND (revision_id IS NULL)) THEN ((manuscript_revision_id IS NULL) AND (prior_visibility IS NOT NULL))
    ELSE ((manuscript_revision_id IS NULL) AND (prior_visibility IS NULL))
END),
    CONSTRAINT moderation_decision_prior_visibility_check CHECK ((prior_visibility = ANY (ARRAY['draft'::text, 'published'::text, 'protected'::text]))),
    CONSTRAINT moderation_decision_revision_target_check CHECK (((revision_id IS NULL) OR (target_kind = 'post'::text))),
    CONSTRAINT moderation_decision_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT moderation_decision_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT moderation_decision_statement_check CHECK (((char_length(statement) >= 0) AND (char_length(statement) <= 1024))),
    CONSTRAINT moderation_decision_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text, 'manuscript'::text])))
);


--
-- Name: moderation_decision_board; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.moderation_decision_board (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    decision_id uuid NOT NULL,
    target_kind text NOT NULL,
    target_id uuid NOT NULL,
    decided_at timestamp with time zone NOT NULL,
    CONSTRAINT moderation_decision_board_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT moderation_decision_board_check1 CHECK ((((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)) = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT moderation_decision_board_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT moderation_decision_board_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text])))
);


--
-- Name: moderation_directory_install; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.moderation_directory_install (
    singleton boolean DEFAULT true NOT NULL,
    generation bigint DEFAULT 1 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    cut_route integer NOT NULL,
    cut_id uuid NOT NULL,
    after_route integer DEFAULT '-1'::integer NOT NULL,
    after_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    CONSTRAINT moderation_directory_install_after_route_check CHECK (((after_route >= '-1'::integer) AND (after_route <= 65535))),
    CONSTRAINT moderation_directory_install_cut_route_check CHECK (((cut_route >= '-1'::integer) AND (cut_route <= 65535))),
    CONSTRAINT moderation_directory_install_generation_check CHECK ((generation > 0)),
    CONSTRAINT moderation_directory_install_singleton_check CHECK (singleton)
);


--
-- Name: moderation_directory_reference; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.moderation_directory_reference (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    realm_id uuid,
    CONSTRAINT moderation_directory_reference_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT moderation_directory_reference_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: music_chunk; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.music_chunk (
    submission_id uuid NOT NULL,
    part_index integer NOT NULL,
    object_id uuid NOT NULL,
    sha256 text NOT NULL,
    size_bytes integer NOT NULL,
    CONSTRAINT music_chunk_part_index_check CHECK (((part_index >= 0) AND (part_index <= 170))),
    CONSTRAINT music_chunk_sha256_check CHECK ((sha256 ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT music_chunk_size_bytes_check CHECK (((size_bytes >= 1) AND (size_bytes <= 393216)))
);


--
-- Name: music_submission; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.music_submission (
    deleted_at timestamp with time zone,
    resumed_at timestamp with time zone,
    id uuid NOT NULL,
    route integer NOT NULL,
    owner_id uuid NOT NULL,
    contributor_principal uuid,
    recording_id uuid NOT NULL,
    version_id uuid NOT NULL,
    draft jsonb NOT NULL,
    state text DEFAULT 'uploading'::text NOT NULL,
    next_index integer DEFAULT 0 NOT NULL,
    details jsonb,
    created_at timestamp with time zone NOT NULL,
    reviewed_at timestamp with time zone,
    reviewed_by uuid,
    reviewer_principal uuid,
    CONSTRAINT music_submission_check CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT music_submission_check1 CHECK ((route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11)))),
    CONSTRAINT music_submission_check2 CHECK (((state <> ALL (ARRAY['pending'::text, 'published'::text])) OR ((details IS NOT NULL) AND (next_index > 0)))),
    CONSTRAINT music_submission_check3 CHECK (((state <> 'published'::text) OR (reviewed_at IS NOT NULL))),
    CONSTRAINT music_submission_next_index_check CHECK (((next_index >= 0) AND (next_index <= 171))),
    CONSTRAINT music_submission_state_check CHECK ((state = ANY (ARRAY['uploading'::text, 'pending'::text, 'published'::text, 'rejected'::text])))
);


--
-- Name: notice; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.notice (
    route integer NOT NULL,
    recipient_id uuid NOT NULL,
    notice_id uuid NOT NULL,
    kind text NOT NULL,
    actor_id uuid,
    thread_id uuid,
    post_id uuid,
    decision_id uuid,
    report_id uuid,
    source_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    geo_context jsonb,
    acknowledged_at timestamp with time zone,
    CONSTRAINT notice_check CHECK ((route = ((get_byte(uuid_send(recipient_id), 10) * 256) + get_byte(uuid_send(recipient_id), 11)))),
    CONSTRAINT notice_check1 CHECK ((route = ((get_byte(uuid_send(notice_id), 10) * 256) + get_byte(uuid_send(notice_id), 11)))),
    CONSTRAINT notice_geo_context_check CHECK ((((kind = 'geo_subscription'::text) AND (geo_context IS NOT NULL) AND (jsonb_typeof(geo_context) = 'object'::text)) OR ((kind <> 'geo_subscription'::text) AND (geo_context IS NULL)))),
    CONSTRAINT notice_kind_check CHECK ((kind = ANY (ARRAY['reply'::text, 'mention'::text, 'thread_watch'::text, 'publication_activity'::text, 'answer_change'::text, 'status_change'::text, 'discussion_view'::text, 'geo_subscription'::text, 'moderation_decision'::text]))),
    CONSTRAINT notice_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: notice_finalization; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.notice_finalization (
    route integer NOT NULL,
    recipient_id uuid NOT NULL,
    kind text NOT NULL,
    source_id uuid NOT NULL,
    sent boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT notice_finalization_check CHECK ((route = ((get_byte(uuid_send(recipient_id), 10) * 256) + get_byte(uuid_send(recipient_id), 11)))),
    CONSTRAINT notice_finalization_kind_check CHECK ((kind = ANY (ARRAY['reply'::text, 'mention'::text, 'thread_watch'::text, 'publication_activity'::text, 'answer_change'::text, 'status_change'::text, 'discussion_view'::text, 'geo_subscription'::text]))),
    CONSTRAINT notice_finalization_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: notice_seen; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.notice_seen (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    seen_notice_id uuid NOT NULL,
    seen_at timestamp with time zone NOT NULL,
    seen_created_at timestamp with time zone NOT NULL,
    CONSTRAINT notice_seen_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT notice_seen_check1 CHECK ((route = ((get_byte(uuid_send(seen_notice_id), 10) * 256) + get_byte(uuid_send(seen_notice_id), 11)))),
    CONSTRAINT notice_seen_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: notice_seen_command; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.notice_seen_command (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    operation text NOT NULL,
    receipt_key text NOT NULL,
    notice_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT notice_seen_command_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT notice_seen_command_check1 CHECK ((route = ((get_byte(uuid_send(notice_id), 10) * 256) + get_byte(uuid_send(notice_id), 11)))),
    CONSTRAINT notice_seen_command_operation_check CHECK ((operation = ANY (ARRAY['notifications.mark_seen'::text, 'notifications.mark_one_seen'::text]))),
    CONSTRAINT notice_seen_command_receipt_key_check CHECK ((receipt_key ~ '^rk1[.](0|[1-9][0-9]{0,2})[.][a-zA-Z0-9_-]{43}$'::text)),
    CONSTRAINT notice_seen_command_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: operation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.operation (
    route integer NOT NULL,
    operation_id uuid NOT NULL,
    initiator_account_id uuid,
    author_account_id uuid,
    thread_id uuid NOT NULL,
    actor_kind text NOT NULL,
    actor_account_id uuid,
    actor_client_id text,
    actor_scopes text[] NOT NULL,
    actor_requested_by text,
    actor_authn_epoch bigint NOT NULL,
    empty_scope boolean NOT NULL,
    upper_created_at timestamp with time zone,
    upper_post_id uuid,
    requested_at timestamp with time zone NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    native_workflow_id text,
    source_epoch integer,
    source_partition integer,
    source_position bigint,
    source_event_index integer,
    source_digest text,
    original_minimum_authn_epoch text,
    original_operator_account_id uuid,
    original_delegation_transaction_id uuid,
    original_delegation_issued_valid text,
    creation_command_kind text,
    creation_idempotency_key text,
    creation_request_digest text,
    creation_target_route integer,
    creation_target_id uuid,
    anchor_post_id uuid NOT NULL,
    terminal_proof jsonb,
    CONSTRAINT operation_actor_authn_epoch_check CHECK (((actor_authn_epoch >= 1) AND (actor_authn_epoch <= '9007199254740991'::bigint))),
    CONSTRAINT operation_actor_client_id_check CHECK (((char_length(actor_client_id) >= 1) AND (char_length(actor_client_id) <= 1024))),
    CONSTRAINT operation_actor_kind_check CHECK ((actor_kind = 'account'::text)),
    CONSTRAINT operation_actor_requested_by_check CHECK ((actor_requested_by ~ '^urn:rezics:request:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)),
    CONSTRAINT operation_actor_scopes_check CHECK (content.operation_scopes_valid(actor_scopes)),
    CONSTRAINT operation_anchor_post_id_check CHECK (content.operation_routable_uuid(anchor_post_id)),
    CONSTRAINT operation_anchor_post_route CHECK ((route = ((get_byte(uuid_send(anchor_post_id), 10) * 256) + get_byte(uuid_send(anchor_post_id), 11)))),
    CONSTRAINT operation_check CHECK ((actor_account_id = initiator_account_id)),
    CONSTRAINT operation_check1 CHECK ((route = ((get_byte(uuid_send(operation_id), 10) * 256) + get_byte(uuid_send(operation_id), 11)))),
    CONSTRAINT operation_check2 CHECK (((route >> 4) = (((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)) >> 4))),
    CONSTRAINT operation_check3 CHECK (((empty_scope AND (upper_created_at IS NULL) AND (upper_post_id IS NULL)) OR ((NOT empty_scope) AND (upper_created_at IS NOT NULL) AND (upper_post_id IS NOT NULL) AND isfinite(upper_created_at) AND (upper_created_at <= requested_at) AND (SUBSTRING(uuid_send(upper_post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2))))),
    CONSTRAINT operation_check4 CHECK (((num_nonnulls(native_workflow_id, source_epoch, source_partition, source_position, source_event_index) = 0) OR ((num_nonnulls(native_workflow_id, source_epoch, source_partition, source_position, source_event_index) = 5) AND (source_epoch > 0) AND (source_partition = (route >> 4)) AND (source_position > 0) AND (source_event_index >= 0) AND (native_workflow_id = ((((((((('fx:'::text || source_epoch) || ':'::text) || source_partition) || ':'::text) || source_position) || ':'::text) || source_event_index) || ':content_author_erase_'::text) || operation_id))))),
    CONSTRAINT operation_creation_command_kind_check CHECK ((creation_command_kind = 'content.author-erasure'::text)),
    CONSTRAINT operation_creation_idempotency_key_check CHECK ((creation_idempotency_key ~ '^[!-~]{1,255}$'::text)),
    CONSTRAINT operation_creation_request_digest_check CHECK ((creation_request_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT operation_creation_target_id_check CHECK (content.operation_routable_uuid(creation_target_id)),
    CONSTRAINT operation_creation_target_route CHECK ((creation_target_route = ((get_byte(uuid_send(creation_target_id), 10) * 256) + get_byte(uuid_send(creation_target_id), 11)))),
    CONSTRAINT operation_creation_target_route_check CHECK (((creation_target_route >= 0) AND (creation_target_route <= 65535))),
    CONSTRAINT operation_initiator_wire CHECK (((source_digest IS NULL) OR (content.operation_routable_uuid(operation_id) AND content.operation_routable_uuid(initiator_account_id) AND content.operation_routable_uuid(recorded_transaction_id) AND content.operation_routable_uuid(thread_id) AND content.operation_routable_uuid(author_account_id) AND content.operation_routable_uuid(upper_post_id) AND (actor_client_id ~ '^[!-~]+$'::text) AND (cardinality(actor_scopes) <= 512) AND ((actor_requested_by IS NULL) OR ((char_length(actor_requested_by) <= 128) AND (actor_requested_by ~ '^urn:rezics:request:[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'::text)))))),
    CONSTRAINT operation_original_delegation_issued_valid_check CHECK (((char_length(original_delegation_issued_valid) >= 1) AND (char_length(original_delegation_issued_valid) <= 256))),
    CONSTRAINT operation_original_delegation_transaction_id_check CHECK (content.operation_routable_uuid(original_delegation_transaction_id)),
    CONSTRAINT operation_original_minimum_authn_epoch_check CHECK ((original_minimum_authn_epoch ~ '^[1-9][0-9]{0,18}$'::text)),
    CONSTRAINT operation_original_operator_account_id_check CHECK (content.operation_routable_uuid(original_operator_account_id)),
    CONSTRAINT operation_requested_at_check CHECK (isfinite(requested_at)),
    CONSTRAINT operation_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT operation_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text))
);


--
-- Name: own_draft_progress; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.own_draft_progress (
    singleton integer NOT NULL,
    after_route integer NOT NULL,
    after_thread uuid NOT NULL,
    after_post uuid NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT own_draft_progress_after_route_check CHECK (((after_route >= 0) AND (after_route <= 65535))),
    CONSTRAINT own_draft_progress_singleton_check CHECK ((singleton = 0))
);


--
-- Name: page; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.page (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    version_id uuid NOT NULL,
    publication_version_id uuid NOT NULL,
    settings jsonb NOT NULL,
    theme jsonb NOT NULL,
    classification jsonb DEFAULT '{"fields": [], "revision": 0}'::jsonb NOT NULL,
    created_at timestamp(3) with time zone NOT NULL,
    updated_at timestamp(3) with time zone NOT NULL,
    deleted_at timestamp(3) with time zone,
    CONSTRAINT page_check CHECK ((route = ((get_byte(uuid_send(page_id), 10) * 256) + get_byte(uuid_send(page_id), 11)))),
    CONSTRAINT page_check1 CHECK ((route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11)))),
    CONSTRAINT page_classification_check CHECK ((jsonb_typeof(classification) = 'object'::text)),
    CONSTRAINT page_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT page_settings_check CHECK (((jsonb_typeof(settings) = 'object'::text) AND ((settings ->> 'visibility'::text) = ANY (ARRAY['public'::text, 'unlisted'::text, 'private'::text])))),
    CONSTRAINT page_theme_check CHECK ((jsonb_typeof(theme) = 'object'::text))
);


--
-- Name: page_engagement; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.page_engagement (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    shard smallint NOT NULL,
    comments bigint DEFAULT 0 NOT NULL,
    CONSTRAINT page_engagement_comments_check CHECK ((comments >= 0)),
    CONSTRAINT page_engagement_shard_check CHECK (((shard >= 0) AND (shard <= 31)))
);


--
-- Name: page_team; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.page_team (
    route integer NOT NULL,
    page_id uuid NOT NULL,
    account_id uuid NOT NULL,
    role text NOT NULL,
    deleted boolean DEFAULT false NOT NULL,
    CONSTRAINT page_team_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'editor'::text, 'author'::text, 'designer'::text, 'analyst'::text])))
);


--
-- Name: party_locator; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.party_locator (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    kind text NOT NULL,
    due_at timestamp with time zone NOT NULL,
    owner_route integer NOT NULL,
    owner_id uuid NOT NULL,
    CONSTRAINT party_locator_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT party_locator_check1 CHECK ((owner_route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11)))),
    CONSTRAINT party_locator_due_at_check CHECK (isfinite(due_at)),
    CONSTRAINT party_locator_kind_check CHECK ((kind = ANY (ARRAY['decision'::text, 'operation'::text, 'appellant'::text, 'resolver'::text]))),
    CONSTRAINT party_locator_owner_route_check CHECK (((owner_route >= 0) AND (owner_route <= 65535))),
    CONSTRAINT party_locator_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: post; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.post (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    reply_to_post_id uuid,
    author_account_id uuid NOT NULL,
    head_revision_id uuid NOT NULL,
    visibility text NOT NULL,
    security_revision bigint NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    availability text DEFAULT 'available'::text NOT NULL,
    deleted_at timestamp with time zone,
    purge_started_at timestamp with time zone,
    purge_completed boolean DEFAULT false NOT NULL,
    author_erased boolean DEFAULT false NOT NULL,
    draft_locator_pending boolean DEFAULT true NOT NULL,
    hosted_locator_pending boolean,
    takedown_revision bigint,
    published_from_draft_at timestamp with time zone,
    published_by_delegate boolean DEFAULT false NOT NULL,
    purge_after_at timestamp with time zone,
    purge_after_revision_id uuid,
    CONSTRAINT post_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT post_check CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT post_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT post_check2 CHECK ((route = ((get_byte(uuid_send(reply_to_post_id), 10) * 256) + get_byte(uuid_send(reply_to_post_id), 11)))),
    CONSTRAINT post_check3 CHECK ((route = ((get_byte(uuid_send(head_revision_id), 10) * 256) + get_byte(uuid_send(head_revision_id), 11)))),
    CONSTRAINT post_check4 CHECK ((reply_to_post_id <> post_id)),
    CONSTRAINT post_deletion_state CHECK (((deleted_at IS NULL) OR (availability = 'erased'::text))),
    CONSTRAINT post_published_from_draft_at_check CHECK (isfinite(published_from_draft_at)),
    CONSTRAINT post_purge_state CHECK ((((purge_started_at IS NULL) OR (availability = 'erased'::text)) AND ((NOT purge_completed) OR (purge_started_at IS NOT NULL)))),
    CONSTRAINT post_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT post_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT post_takedown_revision_check CHECK (((takedown_revision IS NULL) OR ((visibility = 'taken_down'::text) AND (takedown_revision > 0) AND (takedown_revision <= security_revision)))),
    CONSTRAINT post_visibility_check CHECK ((visibility = ANY (ARRAY['published'::text, 'draft'::text, 'protected'::text, 'taken_down'::text])))
);


--
-- Name: post_revision_restriction; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.post_revision_restriction (
    route integer NOT NULL,
    decision_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    mode text NOT NULL,
    security_revision bigint NOT NULL,
    restricted_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    lifted_at timestamp with time zone,
    CONSTRAINT post_revision_restriction_check CHECK ((route = ((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)))),
    CONSTRAINT post_revision_restriction_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT post_revision_restriction_check2 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT post_revision_restriction_check3 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT post_revision_restriction_mode_check CHECK ((mode = ANY (ARRAY['public'::text, 'hard'::text]))),
    CONSTRAINT post_revision_restriction_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT post_revision_restriction_security_revision_check CHECK ((security_revision > 0))
);


--
-- Name: post_video; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.post_video (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    node_key text NOT NULL COLLATE pg_catalog."C",
    ordinal integer NOT NULL,
    citation jsonb NOT NULL,
    subject_id uuid GENERATED ALWAYS AS (((citation ->> 'subjectId'::text))::uuid) STORED NOT NULL,
    concealed boolean NOT NULL,
    suspended boolean DEFAULT false NOT NULL,
    CONSTRAINT post_video_ordinal_check CHECK ((ordinal >= 0))
);


--
-- Name: protected_work_placement; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.protected_work_placement (
    route integer NOT NULL,
    catalogue_id uuid NOT NULL,
    publication_revision_id uuid NOT NULL,
    occurrence_id uuid NOT NULL,
    body_language text NOT NULL,
    work_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    withdrawn boolean DEFAULT false NOT NULL,
    CONSTRAINT protected_work_placement_body_language_check CHECK (((char_length(body_language) >= 1) AND (char_length(body_language) <= 63))),
    CONSTRAINT protected_work_placement_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT protected_work_placement_home CHECK (((route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11))) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(publication_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(occurrence_id) FROM 11 FOR 2)))),
    CONSTRAINT protected_work_placement_target CHECK (((SUBSTRING(uuid_send(work_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(programme_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(post_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(post_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(revision_id) FROM 11 FOR 2))))
);


--
-- Name: protected_work_release_source_consent; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.protected_work_release_source_consent (
    route integer NOT NULL,
    consent_id uuid NOT NULL,
    work_id uuid NOT NULL,
    programme_id uuid NOT NULL,
    catalogue_id uuid NOT NULL,
    publication_revision_id uuid CONSTRAINT protected_work_release_source__publication_revision_id_not_null NOT NULL,
    occurrence_id uuid NOT NULL,
    body_language text NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    source_post_transaction_id uuid CONSTRAINT protected_work_release_sour_source_post_transaction_id_not_null NOT NULL,
    source_thread_transaction_id uuid CONSTRAINT protected_work_release_sour_source_thread_transaction__not_null NOT NULL,
    source_post_security_revision bigint CONSTRAINT protected_work_release_sour_source_post_security_revis_not_null NOT NULL,
    source_thread_security_revision bigint CONSTRAINT protected_work_release_sour_source_thread_security_rev_not_null NOT NULL,
    state text NOT NULL,
    consent_revision bigint NOT NULL,
    CONSTRAINT protected_work_release_sourc_source_post_security_revisio_check CHECK ((source_post_security_revision >= 0)),
    CONSTRAINT protected_work_release_sourc_source_thread_security_revis_check CHECK ((source_thread_security_revision >= 0)),
    CONSTRAINT protected_work_release_source_consent_body_language_check CHECK (((char_length(body_language) >= 1) AND (char_length(body_language) <= 63))),
    CONSTRAINT protected_work_release_source_consent_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT protected_work_release_source_consent_consent_revision_check CHECK ((consent_revision > 0)),
    CONSTRAINT protected_work_release_source_consent_foreign_homes CHECK (((SUBSTRING(uuid_send(work_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(programme_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(publication_revision_id) FROM 11 FOR 2)) AND (SUBSTRING(uuid_send(catalogue_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(occurrence_id) FROM 11 FOR 2)))),
    CONSTRAINT protected_work_release_source_consent_home CHECK (((route = ((get_byte(uuid_send(consent_id), 10) * 256) + get_byte(uuid_send(consent_id), 11))) AND (route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11))) AND (route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11))) AND (route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11))))),
    CONSTRAINT protected_work_release_source_consent_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT protected_work_release_source_consent_state_check CHECK ((state = ANY (ARRAY['issued'::text, 'revoked'::text])))
);


--
-- Name: publication_frequency_shadow_coverage; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_frequency_shadow_coverage (
    route integer NOT NULL,
    bucket timestamp with time zone NOT NULL,
    reason text NOT NULL,
    count bigint NOT NULL,
    CONSTRAINT publication_frequency_shadow_coverage_count_check CHECK ((count > 0)),
    CONSTRAINT publication_frequency_shadow_coverage_reason_check CHECK ((reason = ANY (ARRAY['late'::text, 'future'::text, 'overflow'::text, 'backlog'::text]))),
    CONSTRAINT publication_frequency_shadow_coverage_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: publication_frequency_shadow_group; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_frequency_shadow_group (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    due_at timestamp with time zone,
    settled_at timestamp with time zone,
    gap_from timestamp with time zone,
    gap_until timestamp with time zone,
    blocked_until timestamp with time zone,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_frequency_shadow_group_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_shadow_group_check CHECK ((((gap_from IS NULL) AND (gap_until IS NULL)) OR ((gap_from IS NOT NULL) AND (gap_until IS NOT NULL) AND (gap_until > gap_from)))),
    CONSTRAINT publication_frequency_shadow_group_check1 CHECK (((blocked_until IS NULL) OR (due_at IS NULL))),
    CONSTRAINT publication_frequency_shadow_group_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: publication_frequency_shadow_locator; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_frequency_shadow_locator (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    board_route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    write_until timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_frequency_shadow_locator_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_shadow_locator_board_route_check CHECK (((board_route >= 0) AND (board_route <= 65535))),
    CONSTRAINT publication_frequency_shadow_locator_check CHECK ((expires_at >= write_until)),
    CONSTRAINT publication_frequency_shadow_locator_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: publication_frequency_shadow_observation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_frequency_shadow_observation (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    event_id uuid NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint CONSTRAINT publication_frequency_shadow_observati_source_position_not_null NOT NULL,
    recorded_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_frequency_shadow_observation_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_shadow_observation_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT publication_frequency_shadow_observation_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT publication_frequency_shadow_observation_source_position_check CHECK ((source_position > 0))
);


--
-- Name: publication_frequency_shadow_result; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_frequency_shadow_result (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    terminal_minute timestamp with time zone NOT NULL,
    state text NOT NULL,
    event_id uuid,
    post_id uuid,
    thread_id uuid,
    revision_id uuid,
    recorded_at timestamp with time zone,
    baseline_signal boolean,
    compared_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_frequency_shadow_result_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_shadow_result_check CHECK ((((state = 'signal'::text) AND (event_id IS NOT NULL) AND (post_id IS NOT NULL) AND (thread_id IS NOT NULL) AND (revision_id IS NOT NULL) AND (recorded_at IS NOT NULL)) OR ((state <> 'signal'::text) AND (event_id IS NULL) AND (post_id IS NULL) AND (thread_id IS NULL) AND (revision_id IS NULL) AND (recorded_at IS NULL)))),
    CONSTRAINT publication_frequency_shadow_result_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT publication_frequency_shadow_result_state_check CHECK ((state = ANY (ARRAY['signal'::text, 'incomplete'::text, 'no_signal'::text])))
);


--
-- Name: publication_frequency_signal; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_frequency_signal (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    signal_id uuid NOT NULL,
    post_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    detected_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    assessment jsonb,
    reviewed_at timestamp with time zone,
    assessment_due_at timestamp with time zone,
    assessment_attempt smallint DEFAULT 0 NOT NULL,
    CONSTRAINT publication_frequency_signal_assessment_check CHECK (((assessment IS NULL) OR (octet_length((assessment)::text) <= 2048))),
    CONSTRAINT publication_frequency_signal_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11))))
);


--
-- Name: publication_frequency_window; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_frequency_window (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    actor_key bytea NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    post_ids uuid[] NOT NULL,
    CONSTRAINT publication_frequency_window_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT publication_frequency_window_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT publication_frequency_window_post_ids_check CHECK (((cardinality(post_ids) >= 1) AND (cardinality(post_ids) <= 6)))
);


--
-- Name: publication_policy; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_policy (
    route integer CONSTRAINT board_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_board_id_not_null NOT NULL,
    title text CONSTRAINT board_title_not_null NOT NULL,
    visibility text CONSTRAINT board_visibility_not_null NOT NULL,
    security_revision bigint CONSTRAINT board_security_revision_not_null NOT NULL,
    recorded_transaction_id uuid CONSTRAINT board_recorded_transaction_id_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() CONSTRAINT board_created_at_not_null NOT NULL,
    realm_id uuid,
    purpose text DEFAULT 'discussion'::text CONSTRAINT board_purpose_not_null NOT NULL,
    pin_revision bigint DEFAULT 0 CONSTRAINT board_pin_revision_not_null NOT NULL,
    classification_revision integer DEFAULT 0 NOT NULL,
    classification_fields jsonb DEFAULT '[]'::jsonb NOT NULL,
    status_since_revision integer,
    answer_mode text DEFAULT 'off'::text NOT NULL,
    answer_revision integer DEFAULT 0 NOT NULL,
    CONSTRAINT board_answer_check CHECK (((answer_revision >= 0) AND (answer_mode = ANY (ARRAY['off'::text, 'questions'::text, 'discussions'::text])) AND ((purpose = 'discussion'::text) OR ((answer_mode = 'off'::text) AND (answer_revision = 0))))),
    CONSTRAINT board_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT board_classification_check CHECK (((classification_revision >= 0) AND (jsonb_typeof(classification_fields) = 'array'::text) AND (jsonb_array_length(classification_fields) <= 8) AND (octet_length((classification_fields)::text) <= 65536) AND (((realm_id IS NOT NULL) AND (purpose = 'discussion'::text)) OR ((classification_revision = 0) AND (classification_fields = '[]'::jsonb))))),
    CONSTRAINT board_pin_revision_check CHECK ((pin_revision >= 0)),
    CONSTRAINT board_purpose_check CHECK ((purpose = ANY (ARRAY['discussion'::text, 'reviews'::text]))),
    CONSTRAINT board_realm_id_routed_check CHECK (((realm_id IS NULL) OR (((realm_id)::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'::text) AND (route = ((get_byte(uuid_send(realm_id), 10) * 256) + get_byte(uuid_send(realm_id), 11)))))),
    CONSTRAINT board_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT board_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT board_title_size CHECK (((char_length(title) >= 1) AND (char_length(title) <= 1024))),
    CONSTRAINT board_visibility_check CHECK ((visibility = ANY (ARRAY['published'::text, 'draft'::text, 'protected'::text, 'taken_down'::text]))),
    CONSTRAINT publication_policy_active CHECK ((visibility = 'published'::text)),
    CONSTRAINT publication_policy_check CHECK (((status_since_revision >= 1) AND (status_since_revision <= classification_revision))),
    CONSTRAINT publication_policy_global_route CHECK (((realm_id IS NOT NULL) OR (route = 0)))
);


--
-- Name: publication_policy_choice; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_policy_choice (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    choice_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_policy_choice_route_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT publication_policy_choice_time_check CHECK (isfinite(published_at))
);


--
-- Name: publication_policy_classification; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_policy_classification (
    route integer NOT NULL,
    board_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL,
    classification_revision integer CONSTRAINT publication_policy_classificat_classification_revision_not_null NOT NULL,
    CONSTRAINT publication_policy_classification_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT publication_policy_classification_classification_revision_check CHECK ((classification_revision >= 0)),
    CONSTRAINT publication_policy_classification_published_at_check CHECK (isfinite(published_at))
);


--
-- Name: publication_policy_thread; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_policy_thread (
    route integer CONSTRAINT board_thread_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_thread_board_id_not_null NOT NULL,
    thread_id uuid CONSTRAINT board_thread_thread_id_not_null NOT NULL,
    created_at timestamp with time zone CONSTRAINT board_thread_created_at_not_null NOT NULL,
    source_epoch integer CONSTRAINT board_thread_source_epoch_not_null NOT NULL,
    source_position bigint CONSTRAINT board_thread_source_position_not_null NOT NULL,
    source_revision_id uuid,
    last_activity_at timestamp with time zone DEFAULT transaction_timestamp() CONSTRAINT board_thread_last_activity_at_not_null NOT NULL,
    score integer DEFAULT 0 CONSTRAINT board_thread_score_not_null NOT NULL,
    active_rank double precision DEFAULT 0 CONSTRAINT board_thread_active_rank_not_null NOT NULL,
    rank_refreshed_at timestamp with time zone DEFAULT transaction_timestamp() CONSTRAINT board_thread_rank_refreshed_at_not_null NOT NULL,
    hot_rank double precision DEFAULT 0 CONSTRAINT board_thread_hot_rank_not_null NOT NULL,
    pin_slot smallint,
    published_at timestamp with time zone,
    question boolean DEFAULT false NOT NULL,
    CONSTRAINT board_thread_active_rank_finite CHECK (((active_rank >= (0)::double precision) AND (active_rank < 'Infinity'::double precision))),
    CONSTRAINT board_thread_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT board_thread_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT board_thread_hot_rank_finite CHECK (((hot_rank >= (0)::double precision) AND (hot_rank < 'Infinity'::double precision))),
    CONSTRAINT board_thread_last_activity_finite CHECK (isfinite(last_activity_at)),
    CONSTRAINT board_thread_pin_slot_check CHECK (((pin_slot IS NULL) OR ((pin_slot >= 1) AND (pin_slot <= 5)))),
    CONSTRAINT board_thread_rank_refreshed_finite CHECK (isfinite(rank_refreshed_at)),
    CONSTRAINT board_thread_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT board_thread_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT board_thread_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT publication_policy_thread_publication_finite CHECK (isfinite(published_at))
);


--
-- Name: publication_report_candidate; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_report_candidate (
    route integer CONSTRAINT board_report_candidate_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_report_candidate_board_id_not_null NOT NULL,
    target_kind text CONSTRAINT board_report_candidate_target_kind_not_null NOT NULL,
    target_id uuid CONSTRAINT board_report_candidate_target_id_not_null NOT NULL,
    report_route integer CONSTRAINT board_report_candidate_report_route_not_null NOT NULL,
    report_id uuid CONSTRAINT board_report_candidate_report_id_not_null NOT NULL,
    created_at timestamp with time zone CONSTRAINT board_report_candidate_created_at_not_null NOT NULL,
    CONSTRAINT board_report_candidate_check CHECK ((route = ((get_byte(uuid_send(board_id), 10) * 256) + get_byte(uuid_send(board_id), 11)))),
    CONSTRAINT board_report_candidate_check1 CHECK ((report_route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT board_report_candidate_report_route_check CHECK (((report_route >= 0) AND (report_route <= 65535))),
    CONSTRAINT board_report_candidate_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT board_report_candidate_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text])))
);


--
-- Name: publication_slow_actor; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_slow_actor (
    route integer CONSTRAINT board_slow_actor_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_slow_actor_board_id_not_null NOT NULL,
    actor_key bytea CONSTRAINT board_slow_actor_actor_key_not_null NOT NULL,
    posted_at timestamp with time zone,
    next_episode bigint DEFAULT 0 CONSTRAINT board_slow_actor_next_episode_not_null NOT NULL,
    CONSTRAINT board_slow_actor_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT board_slow_actor_next_episode_check CHECK ((next_episode >= 0))
);


--
-- Name: publication_slow_mode; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_slow_mode (
    route integer CONSTRAINT board_slow_mode_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_slow_mode_board_id_not_null NOT NULL,
    interval_seconds integer CONSTRAINT board_slow_mode_interval_seconds_not_null NOT NULL,
    security_episode bigint DEFAULT 1 CONSTRAINT board_slow_mode_security_episode_not_null NOT NULL,
    in_flight_count integer DEFAULT 0 CONSTRAINT board_slow_mode_in_flight_count_not_null NOT NULL,
    CONSTRAINT board_slow_mode_in_flight_count_check CHECK ((in_flight_count >= 0)),
    CONSTRAINT board_slow_mode_interval_seconds_check CHECK (((interval_seconds >= 0) AND (interval_seconds <= 86400))),
    CONSTRAINT board_slow_mode_security_episode_check CHECK ((security_episode > 0))
);


--
-- Name: publication_slow_permit; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_slow_permit (
    route integer CONSTRAINT board_slow_permit_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_slow_permit_board_id_not_null NOT NULL,
    actor_key bytea CONSTRAINT board_slow_permit_actor_key_not_null NOT NULL,
    command_key bytea CONSTRAINT board_slow_permit_command_key_not_null NOT NULL,
    request_digest bytea CONSTRAINT board_slow_permit_request_digest_not_null NOT NULL,
    thread_route integer CONSTRAINT board_slow_permit_thread_route_not_null NOT NULL,
    command_kind text CONSTRAINT board_slow_permit_command_kind_not_null NOT NULL,
    generation bigint CONSTRAINT board_slow_permit_generation_not_null NOT NULL,
    security_episode bigint CONSTRAINT board_slow_permit_security_episode_not_null NOT NULL,
    interval_seconds integer CONSTRAINT board_slow_permit_interval_seconds_not_null NOT NULL,
    state text CONSTRAINT board_slow_permit_state_not_null NOT NULL,
    recovery_from_state text,
    created_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT board_slow_permit_created_at_not_null NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT board_slow_permit_updated_at_not_null NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT board_slow_permit_actor_key_check CHECK ((octet_length(actor_key) = 32)),
    CONSTRAINT board_slow_permit_command_key_check CHECK ((octet_length(command_key) = 32)),
    CONSTRAINT board_slow_permit_command_kind_check CHECK ((command_kind = ANY (ARRAY['content.thread.create'::text, 'content.post.create'::text, 'content.post.revise'::text]))),
    CONSTRAINT board_slow_permit_generation_check CHECK ((generation > 0)),
    CONSTRAINT board_slow_permit_interval_seconds_check CHECK (((interval_seconds >= 0) AND (interval_seconds <= 86400))),
    CONSTRAINT board_slow_permit_recovery_from_state_check CHECK ((recovery_from_state = ANY (ARRAY['reserved'::text, 'in_flight'::text]))),
    CONSTRAINT board_slow_permit_request_digest_check CHECK ((octet_length(request_digest) = 32)),
    CONSTRAINT board_slow_permit_security_episode_check CHECK ((security_episode > 0)),
    CONSTRAINT board_slow_permit_state_check CHECK ((state = ANY (ARRAY['reserved'::text, 'in_flight'::text, 'reconciling'::text, 'complete'::text, 'cancelled'::text, 'pruning'::text]))),
    CONSTRAINT board_slow_permit_thread_route_check CHECK (((thread_route >= 0) AND (thread_route <= 65535)))
);


--
-- Name: publication_slow_ticket; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_slow_ticket (
    route integer CONSTRAINT board_slow_ticket_route_not_null NOT NULL,
    command_key bytea CONSTRAINT board_slow_ticket_command_key_not_null NOT NULL,
    generation bigint CONSTRAINT board_slow_ticket_generation_not_null NOT NULL,
    board_route integer CONSTRAINT board_slow_ticket_board_route_not_null NOT NULL,
    board_id uuid CONSTRAINT board_slow_ticket_board_id_not_null NOT NULL,
    request_digest bytea CONSTRAINT board_slow_ticket_request_digest_not_null NOT NULL,
    command_kind text CONSTRAINT board_slow_ticket_command_kind_not_null NOT NULL,
    state text CONSTRAINT board_slow_ticket_state_not_null NOT NULL,
    target_post_id uuid,
    revision_id uuid,
    transaction_id uuid,
    posted_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT clock_timestamp() CONSTRAINT board_slow_ticket_updated_at_not_null NOT NULL,
    CONSTRAINT board_slow_ticket_board_route_check CHECK (((board_route >= 0) AND (board_route <= 65535))),
    CONSTRAINT board_slow_ticket_check CHECK (((state <> 'committed'::text) OR ((target_post_id IS NOT NULL) AND (revision_id IS NOT NULL) AND (transaction_id IS NOT NULL) AND (posted_at IS NOT NULL)))),
    CONSTRAINT board_slow_ticket_check1 CHECK (((state <> 'replayed'::text) OR ((target_post_id IS NOT NULL) AND (revision_id IS NOT NULL)))),
    CONSTRAINT board_slow_ticket_command_key_check CHECK ((octet_length(command_key) = 32)),
    CONSTRAINT board_slow_ticket_command_kind_check CHECK ((command_kind = ANY (ARRAY['content.thread.create'::text, 'content.post.create'::text, 'content.post.revise'::text]))),
    CONSTRAINT board_slow_ticket_generation_check CHECK ((generation > 0)),
    CONSTRAINT board_slow_ticket_request_digest_check CHECK ((octet_length(request_digest) = 32)),
    CONSTRAINT board_slow_ticket_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT board_slow_ticket_state_check CHECK ((state = ANY (ARRAY['reserved'::text, 'committed'::text, 'replayed'::text, 'cancelled'::text])))
);


--
-- Name: publication_watch; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_watch (
    route integer CONSTRAINT board_watch_route_not_null NOT NULL,
    watcher_account_id uuid CONSTRAINT board_watch_watcher_account_id_not_null NOT NULL,
    board_id uuid CONSTRAINT board_watch_board_id_not_null NOT NULL,
    watch_id uuid CONSTRAINT board_watch_watch_id_not_null NOT NULL,
    watching boolean CONSTRAINT board_watch_watching_not_null NOT NULL,
    choice_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    revision integer CONSTRAINT board_watch_revision_not_null NOT NULL,
    created_at timestamp with time zone CONSTRAINT board_watch_created_at_not_null NOT NULL,
    CONSTRAINT board_watch_check CHECK ((route = ((get_byte(uuid_send(watcher_account_id), 10) * 256) + get_byte(uuid_send(watcher_account_id), 11)))),
    CONSTRAINT board_watch_check1 CHECK ((route = ((get_byte(uuid_send(watch_id), 10) * 256) + get_byte(uuid_send(watch_id), 11)))),
    CONSTRAINT board_watch_choice_active CHECK (((watching OR (cardinality(choice_ids) = 0)) AND (cardinality(choice_ids) <= 32) AND (array_position(choice_ids, NULL::uuid) IS NULL))),
    CONSTRAINT board_watch_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT board_watch_revision_check CHECK ((revision > 0)),
    CONSTRAINT board_watch_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: publication_watch_choice; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_watch_choice (
    route integer NOT NULL,
    watcher_account_id uuid NOT NULL,
    board_id uuid NOT NULL,
    choice_id uuid NOT NULL,
    watch_id uuid NOT NULL,
    enrolled_at timestamp with time zone NOT NULL,
    CONSTRAINT publication_watch_choice_enrolled_at_check CHECK (isfinite(enrolled_at)),
    CONSTRAINT publication_watch_choice_route_check CHECK ((route = ((get_byte(uuid_send(watcher_account_id), 10) * 256) + get_byte(uuid_send(watcher_account_id), 11)))),
    CONSTRAINT publication_watch_choice_watch_route_check CHECK ((route = ((get_byte(uuid_send(watch_id), 10) * 256) + get_byte(uuid_send(watch_id), 11))))
);


--
-- Name: publication_watch_notice_work; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.publication_watch_notice_work (
    route integer CONSTRAINT board_watch_notice_work_route_not_null NOT NULL,
    post_id uuid CONSTRAINT board_watch_notice_work_post_id_not_null NOT NULL,
    board_id uuid CONSTRAINT board_watch_notice_work_board_id_not_null NOT NULL,
    thread_id uuid CONSTRAINT board_watch_notice_work_thread_id_not_null NOT NULL,
    source_epoch integer CONSTRAINT board_watch_notice_work_source_epoch_not_null NOT NULL,
    source_position bigint CONSTRAINT board_watch_notice_work_source_position_not_null NOT NULL,
    source_id uuid CONSTRAINT board_watch_notice_work_source_id_not_null NOT NULL,
    published_at timestamp with time zone CONSTRAINT board_watch_notice_work_published_at_not_null NOT NULL,
    cursor_created_at timestamp with time zone,
    cursor_watch_id uuid,
    view_cursor_time timestamp with time zone,
    view_cursor_id uuid,
    views_done boolean DEFAULT false NOT NULL,
    view_step bigint DEFAULT 0 NOT NULL,
    view_resume_id uuid,
    reply_before_at timestamp with time zone,
    reply_before_id uuid,
    reply_source text,
    done boolean DEFAULT false CONSTRAINT board_watch_notice_work_done_not_null NOT NULL,
    CONSTRAINT board_watch_notice_work_check CHECK (((cursor_created_at IS NULL) = (cursor_watch_id IS NULL))),
    CONSTRAINT board_watch_notice_work_check1 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT board_watch_notice_work_check2 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT board_watch_notice_work_published_at_check CHECK (isfinite(published_at)),
    CONSTRAINT board_watch_notice_work_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT board_watch_notice_work_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT board_watch_notice_work_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT publication_watch_notice_work_check CHECK ((num_nonnulls(view_resume_id, reply_before_at, reply_before_id, reply_source) = ANY (ARRAY[0, 4]))),
    CONSTRAINT publication_watch_notice_work_check1 CHECK (((view_cursor_time IS NULL) = (view_cursor_id IS NULL))),
    CONSTRAINT publication_watch_notice_work_view_step_check CHECK ((view_step >= 0))
);


--
-- Name: reaction; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.reaction (
    route integer NOT NULL,
    actor_account_id uuid NOT NULL,
    target_kind text NOT NULL,
    target_route integer NOT NULL,
    target_id uuid NOT NULL,
    kind text NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    is_vote boolean GENERATED ALWAYS AS ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text]))) STORED NOT NULL,
    audience text DEFAULT 'private'::text NOT NULL,
    CONSTRAINT reaction_audience_check CHECK ((audience = ANY (ARRAY['private'::text, 'public'::text]))),
    CONSTRAINT reaction_check CHECK ((route = ((get_byte(uuid_send(actor_account_id), 10) * 256) + get_byte(uuid_send(actor_account_id), 11)))),
    CONSTRAINT reaction_check1 CHECK ((target_route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT reaction_check2 CHECK (((audience = 'private'::text) OR (kind = ANY (ARRAY['like'::text, 'love'::text])))),
    CONSTRAINT reaction_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT reaction_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT reaction_target_kind_check CHECK ((target_kind = ANY (ARRAY['thread'::text, 'post'::text, 'subject'::text]))),
    CONSTRAINT reaction_target_route_check CHECK (((target_route >= 0) AND (target_route <= 65535)))
);


--
-- Name: reaction_contribution; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.reaction_contribution (
    route integer NOT NULL,
    target_id uuid NOT NULL,
    actor_account_id uuid NOT NULL,
    kind text,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    cleared_vote boolean DEFAULT false NOT NULL,
    is_vote boolean GENERATED ALWAYS AS (COALESCE((kind = ANY (ARRAY['upvote'::text, 'downvote'::text])), cleared_vote)) STORED NOT NULL,
    CONSTRAINT reaction_contribution_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT reaction_contribution_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT reaction_contribution_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT reaction_contribution_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT reaction_contribution_source_position_check CHECK ((source_position > 0))
);


--
-- Name: reaction_count; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.reaction_count (
    route integer NOT NULL,
    target_id uuid NOT NULL,
    source_partition integer NOT NULL,
    kind text NOT NULL,
    count integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT reaction_count_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT reaction_count_count_check CHECK ((count >= 0)),
    CONSTRAINT reaction_count_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT reaction_count_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT reaction_count_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT reaction_count_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095))),
    CONSTRAINT reaction_count_source_position_check CHECK ((source_position > 0))
);


--
-- Name: reaction_liked_version; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.reaction_liked_version (
    route integer NOT NULL,
    actor_account_id uuid NOT NULL,
    version bigint NOT NULL,
    CONSTRAINT reaction_liked_version_check CHECK ((route = ((get_byte(uuid_send(actor_account_id), 10) * 256) + get_byte(uuid_send(actor_account_id), 11)))),
    CONSTRAINT reaction_liked_version_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT reaction_liked_version_version_check CHECK ((version > 0))
);


--
-- Name: reaction_projection_baseline; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.reaction_projection_baseline (
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT reaction_projection_baseline_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT reaction_projection_baseline_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095))),
    CONSTRAINT reaction_projection_baseline_source_position_check CHECK ((source_position >= 0))
);


--
-- Name: reaction_total; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.reaction_total (
    route integer NOT NULL,
    target_id uuid NOT NULL,
    kind text NOT NULL,
    count integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT reaction_total_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT reaction_total_count_check CHECK ((count >= 0)),
    CONSTRAINT reaction_total_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT reaction_total_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT reaction_total_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT reaction_total_source_position_check CHECK ((source_position > 0))
);


--
-- Name: realm_discovery_contribution; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_discovery_contribution (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    board_id uuid NOT NULL,
    realm_id uuid NOT NULL,
    realm_epoch bigint NOT NULL,
    creation_day date NOT NULL,
    created_at timestamp with time zone NOT NULL,
    source_version bigint DEFAULT 1 NOT NULL,
    contributing boolean DEFAULT true NOT NULL,
    CONSTRAINT realm_discovery_contribution_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT realm_discovery_contribution_check1 CHECK ((creation_day = ((created_at AT TIME ZONE 'UTC'::text))::date)),
    CONSTRAINT realm_discovery_contribution_realm_epoch_check CHECK ((realm_epoch > 0)),
    CONSTRAINT realm_discovery_contribution_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT realm_discovery_contribution_source_version_check CHECK ((source_version > 0))
);


--
-- Name: realm_discovery_operation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_discovery_operation (
    route integer NOT NULL,
    intent text NOT NULL,
    generation bigint NOT NULL,
    target_kind text NOT NULL,
    effect text NOT NULL,
    target_id uuid NOT NULL,
    native_version bigint NOT NULL,
    source_version bigint NOT NULL,
    thread_id uuid,
    board_id uuid NOT NULL,
    realm_id uuid NOT NULL,
    realm_epoch bigint NOT NULL,
    phase text DEFAULT 'prepared'::text NOT NULL,
    fence_generation bigint,
    preparation_transaction_id uuid NOT NULL,
    outcome_transaction_id uuid,
    projected boolean DEFAULT false NOT NULL,
    CONSTRAINT realm_discovery_operation_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT realm_discovery_operation_check1 CHECK (((phase <> 'ready'::text) OR (fence_generation IS NOT NULL))),
    CONSTRAINT realm_discovery_operation_check2 CHECK (((phase = ANY (ARRAY['applied'::text, 'aborted'::text])) = (outcome_transaction_id IS NOT NULL))),
    CONSTRAINT realm_discovery_operation_check3 CHECK (((NOT projected) OR (phase = ANY (ARRAY['applied'::text, 'aborted'::text])))),
    CONSTRAINT realm_discovery_operation_effect_check CHECK ((effect = ANY (ARRAY['retract'::text, 'restore'::text]))),
    CONSTRAINT realm_discovery_operation_generation_check CHECK ((generation > 0)),
    CONSTRAINT realm_discovery_operation_intent_check CHECK ((intent ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT realm_discovery_operation_native_version_check CHECK ((native_version > 0)),
    CONSTRAINT realm_discovery_operation_phase_check CHECK ((phase = ANY (ARRAY['prepared'::text, 'ready'::text, 'applied'::text, 'aborted'::text]))),
    CONSTRAINT realm_discovery_operation_realm_epoch_check CHECK ((realm_epoch > 0)),
    CONSTRAINT realm_discovery_operation_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT realm_discovery_operation_source_version_check CHECK ((source_version >= 0)),
    CONSTRAINT realm_discovery_operation_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text])))
);


--
-- Name: realm_subject_candidate; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_candidate (
    route integer NOT NULL,
    thread_created_at timestamp with time zone NOT NULL,
    thread_published_at timestamp with time zone,
    realm_id uuid NOT NULL,
    original_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    opening_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    board_id uuid NOT NULL,
    kind text NOT NULL,
    terminal_id uuid,
    identity_epoch bigint,
    active boolean NOT NULL,
    live boolean NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    discussion_type text,
    CONSTRAINT realm_subject_candidate_check CHECK (((terminal_id IS NULL) = (identity_epoch IS NULL))),
    CONSTRAINT realm_subject_candidate_identity_epoch_check CHECK (((identity_epoch IS NULL) OR (identity_epoch >= 0))),
    CONSTRAINT realm_subject_candidate_kind_check CHECK ((kind = ANY (ARRAY['discussion'::text, 'review'::text]))),
    CONSTRAINT realm_subject_candidate_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT realm_subject_candidate_source_position_check CHECK ((source_position >= 0)),
    CONSTRAINT realm_subject_candidate_thread_created_at_check CHECK (isfinite(thread_created_at)),
    CONSTRAINT realm_subject_candidate_thread_published_at_check CHECK (isfinite(thread_published_at))
);


--
-- Name: realm_subject_census; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_census (
    route integer NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    cut_epoch integer NOT NULL,
    cut_position bigint NOT NULL,
    upper_id uuid,
    after_id uuid,
    pending jsonb,
    ordinal integer DEFAULT 0 NOT NULL,
    exhausted boolean DEFAULT false NOT NULL,
    CONSTRAINT realm_subject_census_cut_epoch_check CHECK ((cut_epoch > 0)),
    CONSTRAINT realm_subject_census_cut_position_check CHECK ((cut_position >= 0)),
    CONSTRAINT realm_subject_census_ordinal_check CHECK (((ordinal >= 0) AND (ordinal <= 128))),
    CONSTRAINT realm_subject_census_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: realm_subject_generation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_generation (
    opening_changes uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    route integer NOT NULL,
    realm_id uuid NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    unresolved bigint DEFAULT 0 NOT NULL,
    CONSTRAINT realm_subject_generation_revision_check CHECK ((revision >= 0)),
    CONSTRAINT realm_subject_generation_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT realm_subject_generation_unresolved_check CHECK ((unresolved >= 0))
);


--
-- Name: realm_subject_identity_work; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_identity_work (
    route integer NOT NULL,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    event_id uuid NOT NULL,
    original_id uuid NOT NULL,
    after_route integer DEFAULT '-1'::integer NOT NULL,
    after_realm_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    after_thread_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT realm_subject_identity_work_after_route_check CHECK (((after_route >= '-1'::integer) AND (after_route <= 65535))),
    CONSTRAINT realm_subject_identity_work_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT realm_subject_identity_work_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT realm_subject_identity_work_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095))),
    CONSTRAINT realm_subject_identity_work_source_position_check CHECK ((source_position > 0))
);


--
-- Name: realm_subject_pending; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_pending (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    realm_id uuid NOT NULL,
    board_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL,
    edited boolean NOT NULL,
    ticket uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT realm_subject_pending_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11))))
);


--
-- Name: realm_subject_repair; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_repair (
    singleton boolean DEFAULT true NOT NULL,
    after_thread uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    through_thread uuid,
    CONSTRAINT realm_subject_repair_singleton_check CHECK (singleton)
);


--
-- Name: realm_subject_scope_event; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_scope_event (
    route integer NOT NULL,
    scope_kind text NOT NULL,
    scope_id uuid NOT NULL,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    event_id uuid NOT NULL,
    CONSTRAINT realm_subject_scope_event_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT realm_subject_scope_event_scope_kind_check CHECK ((scope_kind = ANY (ARRAY['realm'::text, 'realm-board-set'::text]))),
    CONSTRAINT realm_subject_scope_event_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT realm_subject_scope_event_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095))),
    CONSTRAINT realm_subject_scope_event_source_position_check CHECK ((source_position > 0))
);


--
-- Name: realm_subject_scope_state; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_scope_state (
    route integer NOT NULL,
    scope_kind text NOT NULL,
    scope_id uuid NOT NULL,
    generation bigint NOT NULL,
    CONSTRAINT realm_subject_scope_state_generation_check CHECK ((generation > 0)),
    CONSTRAINT realm_subject_scope_state_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT realm_subject_scope_state_scope_kind_check CHECK ((scope_kind = ANY (ARRAY['realm'::text, 'realm-board-set'::text])))
);


--
-- Name: realm_subject_sweep_state; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_sweep_state (
    singleton boolean DEFAULT true NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    next_route integer DEFAULT 0 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT realm_subject_sweep_state_check CHECK (((complete AND (next_route = 65536)) OR ((NOT complete) AND (next_route < 65536)))),
    CONSTRAINT realm_subject_sweep_state_next_route_check CHECK (((next_route >= 0) AND (next_route <= 65536))),
    CONSTRAINT realm_subject_sweep_state_singleton_check CHECK (singleton)
);


--
-- Name: realm_subject_thread_fence; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.realm_subject_thread_fence (
    route integer NOT NULL,
    realm_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT realm_subject_thread_fence_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT realm_subject_thread_fence_source_position_check CHECK ((source_position > 0))
);


--
-- Name: report; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report (
    route integer NOT NULL,
    report_id uuid NOT NULL,
    target_kind text NOT NULL,
    target_id uuid NOT NULL,
    revision_id uuid,
    reason text NOT NULL,
    evidence text,
    reporter_account_id uuid,
    created_at timestamp with time zone NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    recorded_xid xid8 DEFAULT pg_current_xact_id() NOT NULL,
    outcome text,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    decision_id uuid,
    reporter_erased boolean DEFAULT false NOT NULL,
    resolver_erased boolean DEFAULT false NOT NULL,
    target_witness jsonb,
    rule_post_id uuid,
    rule_revision_id uuid,
    rule_block_id text,
    CONSTRAINT report_check CHECK ((route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT report_check1 CHECK (((octet_length(reason) + COALESCE(octet_length(evidence), 0)) <= 2097152)),
    CONSTRAINT report_check2 CHECK (
CASE
    WHEN (target_kind = 'manuscript'::text) THEN ((revision_id IS NOT NULL) AND (target_witness IS NOT NULL))
    ELSE ((revision_id IS NULL) OR (target_kind = ANY (ARRAY['thread'::text, 'post'::text])))
END),
    CONSTRAINT report_evidence_check CHECK ((char_length(evidence) <= 4096)),
    CONSTRAINT report_outcome_shape CHECK ((((outcome IS NULL) AND (resolved_at IS NULL) AND (resolved_by IS NULL) AND (decision_id IS NULL)) OR ((outcome IS NOT NULL) AND (resolved_at IS NOT NULL) AND (((outcome = 'actioned'::text) AND (((target_kind = 'subject'::text) AND (decision_id IS NULL)) OR ((target_kind <> 'subject'::text) AND (decision_id IS NOT NULL)))) OR ((outcome = 'dismissed'::text) AND (decision_id IS NULL) AND ((resolved_by IS NOT NULL) OR resolver_erased)) OR ((outcome = 'withdrawn'::text) AND (decision_id IS NULL) AND (resolved_by IS NULL) AND ((reporter_account_id IS NOT NULL) OR reporter_erased)))))),
    CONSTRAINT report_reason_check CHECK ((reason = ANY (ARRAY['off_topic'::text, 'inappropriate'::text, 'spam'::text, 'illegal'::text, 'other'::text, 'realm_rule'::text]))),
    CONSTRAINT report_reporter_account_id_check CHECK (((reporter_account_id IS NULL) OR (reporter_account_id <> '00000000-0000-0000-0000-000000000000'::uuid))),
    CONSTRAINT report_reporter_erased_shape CHECK (((NOT reporter_erased) OR ((reporter_account_id IS NULL) AND (evidence IS NULL)))),
    CONSTRAINT report_required_evidence CHECK ((reporter_erased OR (reason <> ALL (ARRAY['illegal'::text, 'other'::text])) OR ((evidence IS NOT NULL) AND (char_length(evidence) > 0)))),
    CONSTRAINT report_resolver_erased_shape CHECK (((NOT resolver_erased) OR ((resolved_by IS NULL) AND (outcome IS NOT NULL) AND (outcome = ANY (ARRAY['actioned'::text, 'dismissed'::text]))))),
    CONSTRAINT report_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT report_rule_reference CHECK ((((reason <> 'realm_rule'::text) OR (target_kind = ANY (ARRAY['thread'::text, 'post'::text]))) AND
CASE
    WHEN ((reason = 'realm_rule'::text) AND (NOT reporter_erased)) THEN ((rule_post_id IS NOT NULL) AND (rule_revision_id IS NOT NULL) AND (rule_block_id IS NOT NULL) AND ((char_length(rule_block_id) >= 1) AND (char_length(rule_block_id) <= 256)))
    ELSE ((rule_post_id IS NULL) AND (rule_revision_id IS NULL) AND (rule_block_id IS NULL))
END)),
    CONSTRAINT report_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text, 'subject'::text, 'realm'::text, 'account'::text, 'manuscript'::text]))),
    CONSTRAINT report_witness_bytes CHECK (((target_witness IS NULL) OR (octet_length((target_witness)::text) <= 16384)))
);


--
-- Name: report_assignment; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_assignment (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    report_id uuid NOT NULL,
    revision bigint NOT NULL,
    active boolean NOT NULL,
    CONSTRAINT report_assignment_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT report_assignment_revision_check CHECK ((revision > 0))
);


--
-- Name: report_locator_coverage; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_locator_coverage (
    route integer NOT NULL,
    expected integer NOT NULL,
    installed integer DEFAULT 0 NOT NULL,
    CONSTRAINT report_locator_coverage_check CHECK (((installed >= 0) AND (installed <= expected))),
    CONSTRAINT report_locator_coverage_expected_check CHECK (((expected >= 1) AND (expected <= 4096))),
    CONSTRAINT report_locator_coverage_route_check CHECK ((route = 0))
);


--
-- Name: report_locator_cut; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_locator_cut (
    partition_no integer NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    expected bigint NOT NULL,
    applied bigint DEFAULT 0 NOT NULL,
    notified boolean DEFAULT false NOT NULL,
    CONSTRAINT report_locator_cut_check CHECK (((applied >= 0) AND (applied <= expected))),
    CONSTRAINT report_locator_cut_check1 CHECK (((NOT notified) OR (applied = expected))),
    CONSTRAINT report_locator_cut_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT report_locator_cut_expected_check CHECK ((expected >= 0)),
    CONSTRAINT report_locator_cut_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT report_locator_cut_position_check CHECK (("position" >= 0))
);


--
-- Name: report_locator_installed; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_locator_installed (
    route integer NOT NULL,
    source_partition integer NOT NULL,
    epoch integer NOT NULL,
    "position" bigint NOT NULL,
    expected bigint NOT NULL,
    CONSTRAINT report_locator_installed_route_check CHECK ((route = 0)),
    CONSTRAINT report_locator_installed_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095)))
);


--
-- Name: report_locator_pending; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_locator_pending (
    partition_no integer NOT NULL,
    report_id uuid NOT NULL,
    route integer NOT NULL,
    CONSTRAINT report_locator_pending_check CHECK ((partition_no = (route >> 4))),
    CONSTRAINT report_locator_pending_check1 CHECK ((route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT report_locator_pending_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT report_locator_pending_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: report_outcome_delivery; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_outcome_delivery (
    route integer NOT NULL,
    recipient_id uuid NOT NULL,
    report_id uuid NOT NULL,
    CONSTRAINT report_outcome_delivery_check CHECK ((route = ((get_byte(uuid_send(recipient_id), 10) * 256) + get_byte(uuid_send(recipient_id), 11)))),
    CONSTRAINT report_outcome_delivery_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: report_outcome_work; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_outcome_work (
    route integer NOT NULL,
    decision_id uuid NOT NULL,
    after_at timestamp with time zone NOT NULL,
    after_id uuid NOT NULL,
    done boolean NOT NULL,
    continuation_id uuid,
    subject_id uuid,
    decided_at timestamp with time zone NOT NULL,
    CONSTRAINT report_outcome_work_check CHECK ((route = ((get_byte(uuid_send(decision_id), 10) * 256) + get_byte(uuid_send(decision_id), 11)))),
    CONSTRAINT report_outcome_work_continuation CHECK ((done = (continuation_id IS NULL))),
    CONSTRAINT report_outcome_work_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: report_reporter; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_reporter (
    route integer NOT NULL,
    reporter_account_id uuid NOT NULL,
    report_route integer NOT NULL,
    report_id uuid NOT NULL,
    created_at timestamp with time zone,
    CONSTRAINT report_reporter_check CHECK ((route = ((get_byte(uuid_send(reporter_account_id), 10) * 256) + get_byte(uuid_send(reporter_account_id), 11)))),
    CONSTRAINT report_reporter_check1 CHECK ((report_route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT report_reporter_report_route_check CHECK (((report_route >= 0) AND (report_route <= 65535))),
    CONSTRAINT report_reporter_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: report_target; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_target (
    route integer NOT NULL,
    target_kind text NOT NULL,
    target_id uuid NOT NULL,
    report_route integer NOT NULL,
    report_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    revision_id uuid,
    pending boolean DEFAULT true NOT NULL,
    CONSTRAINT report_target_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT report_target_check1 CHECK ((report_route = ((get_byte(uuid_send(report_id), 10) * 256) + get_byte(uuid_send(report_id), 11)))),
    CONSTRAINT report_target_report_route_check CHECK (((report_route >= 0) AND (report_route <= 65535))),
    CONSTRAINT report_target_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT report_target_target_kind_check CHECK ((target_kind = ANY (ARRAY['board'::text, 'thread'::text, 'post'::text, 'subject'::text, 'realm'::text, 'account'::text, 'manuscript'::text])))
);


--
-- Name: report_triage; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.report_triage (
    route integer NOT NULL,
    report_id uuid NOT NULL,
    revision integer NOT NULL,
    actor_id uuid,
    actor_erased boolean DEFAULT false NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    assignee_id uuid,
    offered_to uuid,
    urgent boolean NOT NULL,
    note text,
    CONSTRAINT report_triage_actor CHECK ((((actor_id IS NULL) = actor_erased) AND ((NOT actor_erased) OR (note IS NULL)))),
    CONSTRAINT report_triage_check CHECK (((offered_to IS NULL) OR ((assignee_id IS NOT NULL) AND (assignee_id <> offered_to)))),
    CONSTRAINT report_triage_note_check CHECK (((char_length(btrim(note)) >= 1) AND (char_length(btrim(note)) <= 1000))),
    CONSTRAINT report_triage_revision_check CHECK ((revision > 0))
);


--
-- Name: retention_pass; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.retention_pass (
    family text NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    cutoff timestamp with time zone,
    frontier jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT retention_pass_check CHECK (((cutoff IS NOT NULL) OR (frontier = '{}'::jsonb))),
    CONSTRAINT retention_pass_family_check CHECK ((family = ANY (ARRAY['collect'::text, 'notice'::text, 'hosted'::text]))),
    CONSTRAINT retention_pass_frontier_check CHECK ((jsonb_typeof(frontier) = 'object'::text)),
    CONSTRAINT retention_pass_version_check CHECK ((version >= 0))
);


--
-- Name: review_census_contribution; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.review_census_contribution (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    generation uuid NOT NULL,
    source_version text NOT NULL,
    eligible boolean NOT NULL,
    CONSTRAINT review_census_contribution_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: review_census_episode; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.review_census_episode (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    source_version text NOT NULL,
    board_id uuid,
    realm_id uuid,
    subject_id uuid,
    opening_id uuid,
    revision_id uuid,
    eligible boolean NOT NULL,
    CONSTRAINT review_census_episode_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT review_census_episode_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT review_census_episode_source_version_check CHECK ((source_version ~ '^rv1_[A-Za-z0-9_-]{43}$'::text))
);


--
-- Name: review_census_installation; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.review_census_installation (
    route integer NOT NULL,
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    after_route integer,
    after_id uuid,
    after_token text,
    cut jsonb,
    exhausted boolean DEFAULT false NOT NULL,
    observed_public bigint DEFAULT 0 NOT NULL,
    examined bigint DEFAULT 0 NOT NULL,
    CONSTRAINT review_census_installation_after_token_check CHECK ((octet_length(after_token) <= 65536)),
    CONSTRAINT review_census_installation_check CHECK ((((after_route IS NULL) = (after_id IS NULL)) AND ((after_id IS NULL) = (after_token IS NULL)))),
    CONSTRAINT review_census_installation_check1 CHECK (((after_route IS NULL) OR ((after_route / 16) = (route / 16)))),
    CONSTRAINT review_census_installation_check2 CHECK (((NOT exhausted) OR ((cut IS NOT NULL) AND (after_id IS NULL)))),
    CONSTRAINT review_census_installation_cut_check CHECK (((cut IS NULL) OR ((jsonb_typeof(cut) = 'object'::text) AND (jsonb_typeof((cut -> 'homes'::text)) = 'array'::text) AND ((jsonb_array_length((cut -> 'homes'::text)) >= 1) AND (jsonb_array_length((cut -> 'homes'::text)) <= 256))))),
    CONSTRAINT review_census_installation_examined_check CHECK ((examined >= 0)),
    CONSTRAINT review_census_installation_observed_public_check CHECK ((observed_public >= 0)),
    CONSTRAINT review_census_installation_revision_check CHECK ((revision > 0)),
    CONSTRAINT review_census_installation_route_check CHECK ((((route >= 0) AND (route <= 65535)) AND ((route % 16) = 0)))
);


--
-- Name: review_census_source_frontier; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.review_census_source_frontier (
    route integer NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    CONSTRAINT review_census_source_frontier_revision_check CHECK ((revision >= 0)),
    CONSTRAINT review_census_source_frontier_route_check CHECK ((((route >= 0) AND (route <= 65535)) AND ((route % 16) = 0)))
);


--
-- Name: review_discovery_change; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.review_discovery_change (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    partition_no integer NOT NULL,
    "position" bigint NOT NULL,
    origin jsonb NOT NULL,
    origin_id uuid NOT NULL,
    CONSTRAINT review_discovery_change_check CHECK ((partition_no = (route / 16))),
    CONSTRAINT review_discovery_change_check1 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT review_discovery_change_check2 CHECK (((origin ->> 'id'::text) = (origin_id)::text)),
    CONSTRAINT review_discovery_change_position_check CHECK (("position" > 0)),
    CONSTRAINT review_discovery_change_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: review_discovery_dependency; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.review_discovery_dependency (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    gate_kind text NOT NULL,
    gate_key uuid NOT NULL,
    CONSTRAINT review_discovery_dependency_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT review_discovery_dependency_gate_kind_check CHECK ((gate_kind = ANY (ARRAY['thread'::text, 'post'::text, 'board'::text, 'subject'::text, 'account'::text, 'realm'::text, 'context'::text]))),
    CONSTRAINT review_discovery_dependency_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: review_discovery_frontier; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.review_discovery_frontier (
    route integer NOT NULL,
    "position" bigint DEFAULT 0 NOT NULL,
    CONSTRAINT review_discovery_frontier_position_check CHECK (("position" >= 0)),
    CONSTRAINT review_discovery_frontier_route_check CHECK ((((route >= 0) AND (route <= 65535)) AND ((route % 16) = 0)))
);


--
-- Name: review_discovery_work; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.review_discovery_work (
    route integer NOT NULL,
    id uuid NOT NULL,
    origin jsonb NOT NULL,
    scopes jsonb NOT NULL,
    scope_no integer DEFAULT 0 NOT NULL,
    after_route integer DEFAULT '-1'::integer NOT NULL,
    after_id uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    source_subject uuid,
    after_subject uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    version bigint DEFAULT 1 NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    CONSTRAINT review_discovery_work_after_route_check CHECK (((after_route >= '-1'::integer) AND (after_route <= 65535))),
    CONSTRAINT review_discovery_work_route_check CHECK ((((route >= 0) AND (route <= 65535)) AND ((route % 16) = 0))),
    CONSTRAINT review_discovery_work_scope_no_check CHECK (((scope_no >= 0) AND (scope_no <= 8))),
    CONSTRAINT review_discovery_work_scopes_check CHECK (((jsonb_typeof(scopes) = 'array'::text) AND ((jsonb_array_length(scopes) >= 1) AND (jsonb_array_length(scopes) <= 8)))),
    CONSTRAINT review_discovery_work_version_check CHECK ((version > 0))
);


--
-- Name: review_question_locator; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.review_question_locator (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    question_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    CONSTRAINT review_question_locator_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT review_question_locator_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: revision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.revision (
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body bytea,
    translations jsonb,
    translation_body bytea,
    fic jsonb,
    interactive_presentation jsonb,
    body_sha256 bytea,
    search_text text,
    licence text NOT NULL,
    subject_ids uuid[] NOT NULL,
    board_id uuid NOT NULL,
    availability text NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    recorded_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    media_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    review_tag_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    platform_review_tag_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    vote_citation jsonb,
    CONSTRAINT revision_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT revision_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT revision_body_sha256_matches CHECK ((NOT (body_sha256 IS DISTINCT FROM sha256(body)))),
    CONSTRAINT revision_body_size_limit CHECK ((octet_length(body) <= 2097152)),
    CONSTRAINT revision_check CHECK (((availability <> 'erased'::text) OR ((translations IS NULL) AND (translation_body IS NULL)))),
    CONSTRAINT revision_check1 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT revision_check2 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT revision_check3 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT revision_check4 CHECK ((((availability = 'erased'::text) AND (body IS NULL) AND (search_text IS NULL)) OR ((availability = 'available'::text) AND (body IS NOT NULL) AND (search_text IS NOT NULL)))),
    CONSTRAINT revision_fic_available CHECK (((fic IS NULL) OR ((availability = 'available'::text) AND (octet_length((fic)::text) <= 32768)))),
    CONSTRAINT revision_interactive_available CHECK (((interactive_presentation IS NULL) OR ((availability = 'available'::text) AND (fic IS NULL) AND (jsonb_typeof(interactive_presentation) = 'object'::text) AND (octet_length((interactive_presentation)::text) <= 512)))),
    CONSTRAINT revision_licence_size CHECK ((((char_length(licence) >= 1) AND (char_length(licence) <= 128)) AND ((licence ~ '^[A-Za-z0-9.+-]+$'::text) OR (licence ~ '^LicenseRef-[A-Za-z0-9.-]+$'::text)))),
    CONSTRAINT revision_media_ids_limit CHECK ((cardinality(media_ids) <= 32)),
    CONSTRAINT revision_media_routes_check CHECK (content.media_routes_match(route, media_ids)),
    CONSTRAINT revision_review_tags_limit CHECK (((cardinality(review_tag_ids) <= 5) AND (cardinality(platform_review_tag_ids) <= 5))),
    CONSTRAINT revision_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT revision_subject_ids_limit CHECK ((cardinality(subject_ids) <= 128)),
    CONSTRAINT revision_vote_citation_check CHECK (content.valid_review_citations(vote_citation))
)
WITH (fillfactor='50');
ALTER TABLE ONLY content.revision ALTER COLUMN body SET COMPRESSION lz4;
ALTER TABLE ONLY content.revision ALTER COLUMN translation_body SET COMPRESSION lz4;


--
-- Name: revision_disclosure; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.revision_disclosure (
    route integer NOT NULL,
    disclosure_id uuid NOT NULL,
    operation_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    revision_id uuid NOT NULL,
    body_sha256 bytea NOT NULL,
    licence text NOT NULL,
    catalogue_id uuid NOT NULL,
    catalogue_route integer NOT NULL,
    source_post_transaction_id uuid NOT NULL,
    source_thread_transaction_id uuid NOT NULL,
    source_post_security_revision bigint NOT NULL,
    source_thread_security_revision bigint NOT NULL,
    issuer_account_id uuid NOT NULL,
    issued_transaction_id uuid NOT NULL,
    issued_at timestamp with time zone NOT NULL,
    audience_kind text NOT NULL,
    policy_version text NOT NULL,
    actor_client_id text NOT NULL,
    actor_scopes text[] NOT NULL,
    actor_requested_by text,
    actor_authn_epoch bigint NOT NULL,
    original_minimum_authn_epoch text NOT NULL,
    original_operator_account_id uuid,
    original_delegation_transaction_id uuid,
    original_delegation_issued_valid text,
    source_digest text NOT NULL,
    creation_idempotency_key text NOT NULL,
    creation_request_digest text NOT NULL,
    revoked_at timestamp with time zone,
    revocation_transaction_id uuid,
    revoker_account_id uuid,
    CONSTRAINT revision_disclosure_actor_authn_epoch_check CHECK ((actor_authn_epoch > 0)),
    CONSTRAINT revision_disclosure_actor_client_id_check CHECK ((((octet_length(actor_client_id) >= 1) AND (octet_length(actor_client_id) <= 1024)) AND ((actor_client_id COLLATE "C") !~ '[^!-~]'::text))),
    CONSTRAINT revision_disclosure_actor_scopes_check CHECK (content.operation_scopes_valid(actor_scopes)),
    CONSTRAINT revision_disclosure_audience_kind_check CHECK ((audience_kind = 'book-publication'::text)),
    CONSTRAINT revision_disclosure_body_sha256_check CHECK ((octet_length(body_sha256) = 32)),
    CONSTRAINT revision_disclosure_catalogue_route_check CHECK (((catalogue_route >= 0) AND (catalogue_route <= 65535))),
    CONSTRAINT revision_disclosure_check CHECK (((revoked_at IS NULL) OR (isfinite(revoked_at) AND (revoked_at >= issued_at)))),
    CONSTRAINT revision_disclosure_check1 CHECK ((route = ((get_byte(uuid_send(disclosure_id), 10) * 256) + get_byte(uuid_send(disclosure_id), 11)))),
    CONSTRAINT revision_disclosure_check10 CHECK ((catalogue_route = ((get_byte(uuid_send(catalogue_id), 10) * 256) + get_byte(uuid_send(catalogue_id), 11)))),
    CONSTRAINT revision_disclosure_check11 CHECK ((((actor_requested_by IS NULL) AND (original_delegation_transaction_id IS NULL) AND (original_delegation_issued_valid IS NULL)) OR ((actor_requested_by IS NOT NULL) AND (original_delegation_transaction_id IS NOT NULL) AND (original_delegation_issued_valid IS NOT NULL) AND (char_length(actor_requested_by) <= 128) AND (actor_requested_by ~ '^urn:rezics:request:[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'::text)))),
    CONSTRAINT revision_disclosure_check12 CHECK ((((revoked_at IS NULL) = (revocation_transaction_id IS NULL)) AND ((revoked_at IS NULL) = (revoker_account_id IS NULL)))),
    CONSTRAINT revision_disclosure_check2 CHECK ((route = ((get_byte(uuid_send(operation_id), 10) * 256) + get_byte(uuid_send(operation_id), 11)))),
    CONSTRAINT revision_disclosure_check3 CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT revision_disclosure_check4 CHECK ((route = ((get_byte(uuid_send(post_id), 10) * 256) + get_byte(uuid_send(post_id), 11)))),
    CONSTRAINT revision_disclosure_check5 CHECK ((route = ((get_byte(uuid_send(revision_id), 10) * 256) + get_byte(uuid_send(revision_id), 11)))),
    CONSTRAINT revision_disclosure_creation_idempotency_key_check CHECK ((creation_idempotency_key ~ '^[!-~]{1,255}$'::text)),
    CONSTRAINT revision_disclosure_creation_request_digest_check CHECK ((creation_request_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT revision_disclosure_issued_at_check CHECK (isfinite(issued_at)),
    CONSTRAINT revision_disclosure_licence_check CHECK (((char_length(licence) >= 1) AND (char_length(licence) <= 128))),
    CONSTRAINT revision_disclosure_original_delegation_issued_valid_check CHECK (((original_delegation_issued_valid IS NULL) OR ((char_length(original_delegation_issued_valid) >= 1) AND (char_length(original_delegation_issued_valid) <= 256)))),
    CONSTRAINT revision_disclosure_original_delegation_transaction_id_check CHECK (((original_delegation_transaction_id IS NULL) OR content.operation_routable_uuid(original_delegation_transaction_id))),
    CONSTRAINT revision_disclosure_original_minimum_authn_epoch_check CHECK ((original_minimum_authn_epoch ~ '^[1-9][0-9]{0,18}$'::text)),
    CONSTRAINT revision_disclosure_original_operator_account_id_check CHECK (((original_operator_account_id IS NULL) OR content.operation_routable_uuid(original_operator_account_id))),
    CONSTRAINT revision_disclosure_policy_version_check CHECK ((policy_version ~ '^[1-9][0-9]{0,8}$'::text)),
    CONSTRAINT revision_disclosure_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT revision_disclosure_source_digest_check CHECK ((source_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT revision_disclosure_source_post_security_revision_check CHECK ((source_post_security_revision > 0)),
    CONSTRAINT revision_disclosure_source_thread_security_revision_check CHECK ((source_thread_security_revision > 0))
);


--
-- Name: TABLE revision_disclosure; Type: COMMENT; Schema: content; Owner: -
--

COMMENT ON TABLE content.revision_disclosure IS 'Exact Book-scoped source consent for one private opening revision. Consent does not grant read.';


--
-- Name: source_fences; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.source_fences (
    route integer NOT NULL,
    source text NOT NULL COLLATE pg_catalog."C",
    external_id text NOT NULL COLLATE pg_catalog."C",
    field_group text NOT NULL COLLATE pg_catalog."C",
    taken_down boolean NOT NULL,
    security_revision bigint NOT NULL,
    taken_down_at timestamp with time zone,
    takedown_id uuid,
    CONSTRAINT source_fences_external_id_check CHECK ((((octet_length(external_id) >= 1) AND (octet_length(external_id) <= 1024)) AND (external_id !~ '[\u0001-\u001f\u007f-\u009f]'::text))),
    CONSTRAINT source_fences_field_group_check CHECK ((field_group = ANY (ARRAY['facts'::text, 'summary'::text, 'cover'::text]))),
    CONSTRAINT source_fences_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT source_fences_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT source_fences_source_check CHECK ((source ~ '^[a-z][a-z0-9_-]{0,31}$'::text))
);


--
-- Name: subject_reactor; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.subject_reactor (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    actor_account_id uuid NOT NULL,
    kind text NOT NULL,
    is_vote boolean GENERATED ALWAYS AS ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text]))) STORED NOT NULL,
    CONSTRAINT subject_reactor_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT subject_reactor_kind_check CHECK ((kind = ANY (ARRAY['upvote'::text, 'downvote'::text, 'like'::text, 'love'::text, 'laugh'::text, 'insightful'::text, 'sad'::text]))),
    CONSTRAINT subject_reactor_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: subject_report_action; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.subject_report_action (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    security_revision bigint NOT NULL,
    action_id uuid NOT NULL,
    decided_at timestamp with time zone NOT NULL,
    CONSTRAINT subject_report_action_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT subject_report_action_check1 CHECK ((route = ((get_byte(uuid_send(action_id), 10) * 256) + get_byte(uuid_send(action_id), 11)))),
    CONSTRAINT subject_report_action_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT subject_report_action_security_revision_check CHECK ((security_revision > 0))
);


--
-- Name: subject_review_summary; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.subject_review_summary (
    route integer NOT NULL,
    place_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    selection_id uuid NOT NULL,
    post_id uuid,
    CONSTRAINT subject_review_summary_check CHECK ((route = ((get_byte(uuid_send(place_id), 10) * 256) + get_byte(uuid_send(place_id), 11)))),
    CONSTRAINT subject_review_summary_check1 CHECK ((route = ((get_byte(uuid_send(selection_id), 10) * 256) + get_byte(uuid_send(selection_id), 11))))
);


--
-- Name: subject_thread; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.subject_thread (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    thread_route integer NOT NULL,
    thread_id uuid NOT NULL,
    place_id uuid NOT NULL,
    kind text NOT NULL,
    last_activity_at timestamp with time zone NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    published_at timestamp with time zone,
    question boolean DEFAULT false NOT NULL,
    CONSTRAINT subject_thread_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT subject_thread_kind_check CHECK ((kind = ANY (ARRAY['discussion'::text, 'review'::text, 'comment'::text]))),
    CONSTRAINT subject_thread_last_activity_finite CHECK (isfinite(last_activity_at)),
    CONSTRAINT subject_thread_publication_finite CHECK (isfinite(published_at)),
    CONSTRAINT subject_thread_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT subject_thread_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT subject_thread_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT subject_thread_thread_route_check CHECK ((thread_route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT subject_thread_thread_route_range_check CHECK (((thread_route >= 0) AND (thread_route <= 65535)))
);


--
-- Name: thread; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.thread (
    interactive_pilot boolean DEFAULT false NOT NULL,
    route integer NOT NULL,
    thread_id uuid NOT NULL,
    author_account_id uuid NOT NULL,
    board_id uuid NOT NULL,
    title text,
    visibility text NOT NULL,
    security_revision bigint NOT NULL,
    recorded_transaction_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT transaction_timestamp() NOT NULL,
    first_post_id uuid,
    availability text DEFAULT 'available'::text NOT NULL,
    kind text DEFAULT 'discussion'::text NOT NULL,
    review_subject_id uuid,
    review_live boolean DEFAULT true NOT NULL,
    reply_lock_version uuid,
    reply_lock_reason text,
    answer_selection_id uuid,
    status_selection_id uuid,
    status_since_revision integer,
    status_choice_id uuid,
    accepted_answer_post_id uuid,
    accepted_answer_revision_id uuid,
    discussion_subject_id uuid,
    publication_place_id uuid NOT NULL,
    question boolean DEFAULT false NOT NULL,
    video_comment boolean DEFAULT false NOT NULL,
    published_at timestamp with time zone,
    classification_choices uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    classification_revision integer DEFAULT 0 NOT NULL,
    classification_opening uuid,
    publication_choices uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    publication_revision_id uuid,
    publication_lineage jsonb DEFAULT '{}'::jsonb NOT NULL,
    approval_lineage jsonb DEFAULT '{}'::jsonb NOT NULL,
    approval_revisions jsonb DEFAULT '{}'::jsonb NOT NULL,
    publication_title_unchanged boolean DEFAULT true NOT NULL,
    published_by_delegate boolean DEFAULT false NOT NULL,
    CONSTRAINT thread_accepted_answer_check CHECK ((((accepted_answer_post_id IS NULL) AND (accepted_answer_revision_id IS NULL)) OR ((answer_selection_id IS NOT NULL) AND (kind = 'discussion'::text) AND (accepted_answer_post_id IS NOT NULL) AND (accepted_answer_revision_id IS NOT NULL) AND (first_post_id IS NOT NULL) AND (accepted_answer_post_id <> first_post_id)))),
    CONSTRAINT thread_approval_lineage_check CHECK (((jsonb_typeof(approval_lineage) = 'object'::text) AND (octet_length((approval_lineage)::text) <= 5120))),
    CONSTRAINT thread_approval_revisions_check CHECK (((jsonb_typeof(approval_revisions) = 'object'::text) AND (octet_length((approval_revisions)::text) <= 2048))),
    CONSTRAINT thread_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'erased'::text]))),
    CONSTRAINT thread_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11)))),
    CONSTRAINT thread_classification_check CHECK (((classification_revision >= 0) AND (cardinality(classification_choices) <= 32) AND (array_position(classification_choices, NULL::uuid) IS NULL) AND (((kind = 'discussion'::text) AND (classification_revision > 0)) OR ((classification_revision = 0) AND (classification_choices = '{}'::uuid[]) AND (classification_opening IS NULL))))),
    CONSTRAINT thread_discussion_subject_check CHECK (((discussion_subject_id IS NULL) OR (kind = 'discussion'::text))),
    CONSTRAINT thread_interactive_author CHECK (((NOT interactive_pilot) OR (NOT published_by_delegate))),
    CONSTRAINT thread_interactive_pilot_check CHECK (((NOT interactive_pilot) OR ((kind = 'discussion'::text) AND (NOT question) AND (NOT video_comment)))),
    CONSTRAINT thread_kind_check CHECK ((kind = ANY (ARRAY['discussion'::text, 'review'::text]))),
    CONSTRAINT thread_publication_choices_check CHECK (((cardinality(publication_choices) <= 32) AND (array_position(publication_choices, NULL::uuid) IS NULL) AND (publication_choices <@ classification_choices))),
    CONSTRAINT thread_publication_lineage_check CHECK (((jsonb_typeof(publication_lineage) = 'object'::text) AND (octet_length((publication_lineage)::text) <= 5120))),
    CONSTRAINT thread_published_at_finite CHECK (isfinite(published_at)),
    CONSTRAINT thread_question_check CHECK (((NOT question) OR ((kind = 'discussion'::text) AND (discussion_subject_id IS NOT NULL)))),
    CONSTRAINT thread_reply_lock_check CHECK ((((reply_lock_version IS NULL) AND (reply_lock_reason IS NULL)) OR ((kind = 'discussion'::text) AND (reply_lock_version IS NOT NULL) AND ((reply_lock_reason IS NULL) OR (reply_lock_reason = ANY (ARRAY['off_topic'::text, 'safety'::text, 'concluded'::text])))))),
    CONSTRAINT thread_review_route_check CHECK (((kind <> 'review'::text) OR (route = ((get_byte(uuid_send(author_account_id), 10) * 256) + get_byte(uuid_send(author_account_id), 11))))),
    CONSTRAINT thread_review_subject_check CHECK ((((kind = 'review'::text) AND (review_subject_id IS NOT NULL)) OR ((kind = 'discussion'::text) AND (review_subject_id IS NULL)))),
    CONSTRAINT thread_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT thread_security_revision_check CHECK ((security_revision > 0)),
    CONSTRAINT thread_status_selection_check CHECK ((((status_selection_id IS NULL) AND (status_since_revision IS NULL) AND (status_choice_id IS NULL)) OR ((status_selection_id IS NOT NULL) AND (status_since_revision IS NOT NULL) AND (kind = 'discussion'::text)))),
    CONSTRAINT thread_status_since_revision_check CHECK ((status_since_revision > 0)),
    CONSTRAINT thread_title_size CHECK (((title IS NULL) OR ((char_length(title) >= 1) AND (char_length(title) <= 1024)))),
    CONSTRAINT thread_video_comment_check CHECK (((NOT video_comment) OR ((kind = 'discussion'::text) AND (NOT question) AND (title IS NULL) AND (discussion_subject_id IS NOT NULL) AND (visibility = ANY (ARRAY['published'::text, 'taken_down'::text]))))),
    CONSTRAINT thread_visibility_check CHECK ((visibility = ANY (ARRAY['published'::text, 'draft'::text, 'protected'::text, 'taken_down'::text])))
);


--
-- Name: thread_read_frontier; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.thread_read_frontier (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    include_post boolean NOT NULL,
    version uuid NOT NULL,
    deletion_id uuid,
    CONSTRAINT thread_read_frontier_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT thread_read_frontier_post_route_check CHECK ((SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(post_id) FROM 11 FOR 2)))
);


--
-- Name: thread_reading_position; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.thread_reading_position (
    route integer NOT NULL,
    account_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    post_id uuid NOT NULL,
    row_id uuid DEFAULT gen_random_uuid() NOT NULL,
    deletion_id uuid,
    CONSTRAINT thread_reading_position_account_route_check CHECK ((route = ((get_byte(uuid_send(account_id), 10) * 256) + get_byte(uuid_send(account_id), 11)))),
    CONSTRAINT thread_reading_position_post_route_check CHECK ((SUBSTRING(uuid_send(thread_id) FROM 11 FOR 2) = SUBSTRING(uuid_send(post_id) FROM 11 FOR 2)))
);


--
-- Name: thread_watch; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.thread_watch (
    route integer NOT NULL,
    watch_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    watcher_account_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT thread_watch_created_at_check CHECK (isfinite(created_at)),
    CONSTRAINT thread_watch_id_route_check CHECK ((route = ((get_byte(uuid_send(watch_id), 10) * 256) + get_byte(uuid_send(watch_id), 11)))),
    CONSTRAINT thread_watch_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT thread_watch_watcher_route_check CHECK ((route = ((get_byte(uuid_send(watcher_account_id), 10) * 256) + get_byte(uuid_send(watcher_account_id), 11))))
);


--
-- Name: thread_watch_notice_work; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.thread_watch_notice_work (
    route integer NOT NULL,
    source_id uuid NOT NULL,
    thread_id uuid NOT NULL,
    published_at timestamp with time zone NOT NULL,
    cursor_created_at timestamp with time zone,
    cursor_route integer,
    cursor_watch_id uuid,
    done boolean DEFAULT false NOT NULL,
    CONSTRAINT thread_watch_notice_work_cursor_check CHECK ((((cursor_created_at IS NULL) = (cursor_route IS NULL)) AND ((cursor_route IS NULL) = (cursor_watch_id IS NULL)))),
    CONSTRAINT thread_watch_notice_work_cursor_route_check CHECK (((cursor_route IS NULL) OR ((cursor_route >= 0) AND (cursor_route <= 65535)))),
    CONSTRAINT thread_watch_notice_work_cursor_watch_route_check CHECK (((cursor_watch_id IS NULL) OR (cursor_route = ((get_byte(uuid_send(cursor_watch_id), 10) * 256) + get_byte(uuid_send(cursor_watch_id), 11))))),
    CONSTRAINT thread_watch_notice_work_published_at_check CHECK (isfinite(published_at)),
    CONSTRAINT thread_watch_notice_work_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT thread_watch_notice_work_source_route_check CHECK ((route = ((get_byte(uuid_send(source_id), 10) * 256) + get_byte(uuid_send(source_id), 11)))),
    CONSTRAINT thread_watch_notice_work_thread_route_check CHECK ((route = ((get_byte(uuid_send(thread_id), 10) * 256) + get_byte(uuid_send(thread_id), 11))))
);


--
-- Name: video_decision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_decision (
    package_id uuid NOT NULL,
    revision integer NOT NULL,
    actor_id uuid,
    principal_id uuid,
    operation text NOT NULL,
    details jsonb NOT NULL,
    decided_at timestamp with time zone NOT NULL
);


--
-- Name: video_directory; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_directory (
    subject_id uuid NOT NULL,
    package_id uuid NOT NULL,
    changes integer NOT NULL,
    suspended boolean NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT video_directory_changes_check CHECK ((changes > 0))
);


--
-- Name: video_job; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_job (
    package_id uuid NOT NULL,
    route integer NOT NULL,
    phase text NOT NULL,
    available_at timestamp with time zone NOT NULL,
    lease_id uuid,
    erasure_account_id uuid,
    attempts integer DEFAULT 0 NOT NULL,
    progress jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT video_job_phase_check CHECK ((phase = ANY (ARRAY['expire'::text, 'verify'::text, 'playlists'::text, 'purge'::text, 'sweep'::text, 'forget'::text])))
);


--
-- Name: video_part; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_part (
    package_id uuid NOT NULL,
    part_index integer NOT NULL,
    track_id smallint NOT NULL,
    name text NOT NULL,
    byte_count integer NOT NULL,
    sha256 text NOT NULL,
    etag text,
    duration double precision,
    CONSTRAINT video_part_byte_count_check CHECK (((byte_count >= 1) AND (byte_count <= 16777216))),
    CONSTRAINT video_part_part_index_check CHECK (((part_index >= 0) AND (part_index <= 32768))),
    CONSTRAINT video_part_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT video_part_track_id_check CHECK (((track_id >= 1) AND (track_id <= 64)))
);


--
-- Name: video_playlist; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_playlist (
    package_id uuid NOT NULL,
    name text NOT NULL,
    byte_count integer NOT NULL,
    sha256 text NOT NULL,
    etag text NOT NULL,
    CONSTRAINT video_playlist_byte_count_check CHECK ((byte_count > 0))
);


--
-- Name: video_publication; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_publication (
    id uuid NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    package_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    timeline_id uuid NOT NULL,
    context_id uuid NOT NULL,
    realm_id uuid,
    audience text NOT NULL,
    featured boolean NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone,
    withdrawn_at timestamp with time zone,
    CONSTRAINT video_publication_audience_check CHECK ((audience = ANY (ARRAY['public'::text, 'members'::text]))),
    CONSTRAINT video_publication_check CHECK (((audience <> 'members'::text) OR (realm_id IS NOT NULL))),
    CONSTRAINT video_publication_check1 CHECK (((ends_at IS NULL) OR (ends_at > starts_at))),
    CONSTRAINT video_publication_revision_check CHECK ((revision > 0))
);


--
-- Name: video_submission; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_submission (
    deleted_at timestamp with time zone,
    id uuid NOT NULL,
    route integer NOT NULL,
    owner_id uuid,
    contributor_principal uuid,
    gallery_holder_type text,
    gallery_purpose text,
    playlist_bytes bigint DEFAULT 0 NOT NULL,
    subject_id uuid,
    timeline_id uuid NOT NULL,
    draft jsonb NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    state text DEFAULT 'draft'::text NOT NULL,
    review text DEFAULT 'pending'::text NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    reason text,
    appeal text,
    appealed boolean DEFAULT false NOT NULL,
    failure text,
    plan jsonb,
    counts jsonb,
    digest text,
    reserved_parts integer DEFAULT 0 NOT NULL,
    confirmed_parts integer DEFAULT 0 NOT NULL,
    verified_parts integer DEFAULT 0 NOT NULL,
    reserved_bytes bigint DEFAULT 0 NOT NULL,
    confirmed_bytes bigint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone,
    CONSTRAINT video_submission_check CHECK ((route = ((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)))),
    CONSTRAINT video_submission_check1 CHECK (((confirmed_parts >= 0) AND (confirmed_parts <= reserved_parts))),
    CONSTRAINT video_submission_check10 CHECK (((state <> 'ready'::text) OR ((subject_id IS NOT NULL) AND (verified_parts = reserved_parts) AND (verified_parts > 0) AND (digest IS NOT NULL)))),
    CONSTRAINT video_submission_check11 CHECK (((review <> 'approved'::text) OR ((state = 'ready'::text) AND (reviewed_at IS NOT NULL)))),
    CONSTRAINT video_submission_check12 CHECK ((((state = ANY (ARRAY['draft'::text, 'uploading'::text])) OR ((state = 'ready'::text) AND (draft ? 'galleryStorage'::text) AND (review <> 'approved'::text))) = (expires_at IS NOT NULL))),
    CONSTRAINT video_submission_check2 CHECK (((verified_parts >= 0) AND (verified_parts <= confirmed_parts))),
    CONSTRAINT video_submission_check3 CHECK (((confirmed_bytes >= 0) AND (confirmed_bytes <= reserved_bytes))),
    CONSTRAINT video_submission_check4 CHECK (((owner_id IS NOT NULL) OR (state = 'erased'::text) OR (gallery_purpose IS NOT NULL))),
    CONSTRAINT video_submission_check5 CHECK (((owner_id IS NULL) OR (route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11))))),
    CONSTRAINT video_submission_check6 CHECK (((gallery_holder_type IS NULL) = (gallery_purpose IS NULL))),
    CONSTRAINT video_submission_check7 CHECK (((gallery_purpose IS NULL) OR (deleted_at IS NULL))),
    CONSTRAINT video_submission_check8 CHECK (((state = 'erased'::text) OR ((gallery_purpose IS NOT NULL) = ((review = 'approved'::text) AND (draft ? 'galleryStorage'::text))))),
    CONSTRAINT video_submission_check9 CHECK (((NOT (draft ? 'galleryStorage'::text)) OR (((subject_id IS NOT NULL) AND ((draft ->> 'subjectId'::text) = (subject_id)::text) AND ((draft ->> 'context'::text) = '00000000-0000-8000-8000-000000000000'::text) AND ((draft #>> '{galleryStorage,subjectId}'::text[]) IS NOT NULL) AND ((draft #>> '{galleryStorage,statementId}'::text[]) IS NOT NULL) AND (draft @> '{"rights": {"allowEmbed": true, "retainMaster": false}}'::jsonb) AND (NOT COALESCE(((plan -> 'tracks'::text) @> '[{"kind": "master"}]'::jsonb), false))) IS TRUE))),
    CONSTRAINT video_submission_gallery_purpose_check CHECK ((gallery_purpose = ANY (ARRAY['trailer'::text, 'gameplay'::text]))),
    CONSTRAINT video_submission_playlist_bytes_check CHECK ((playlist_bytes >= 0)),
    CONSTRAINT video_submission_reserved_bytes_check CHECK (((reserved_bytes >= 0) AND (reserved_bytes <= '68719476736'::bigint))),
    CONSTRAINT video_submission_reserved_parts_check CHECK (((reserved_parts >= 0) AND (reserved_parts <= 32768))),
    CONSTRAINT video_submission_review_check CHECK ((review = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'appealed'::text]))),
    CONSTRAINT video_submission_revision_check CHECK ((revision > 0)),
    CONSTRAINT video_submission_state_check CHECK ((state = ANY (ARRAY['draft'::text, 'uploading'::text, 'verifying'::text, 'failed'::text, 'ready'::text, 'erased'::text])))
);


--
-- Name: video_timeline; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_timeline (
    subject_id uuid NOT NULL,
    id uuid NOT NULL,
    duration_ms integer NOT NULL,
    source_package_id uuid NOT NULL,
    CONSTRAINT video_timeline_duration_ms_check CHECK (((duration_ms >= 1) AND (duration_ms <= 21600000)))
);


--
-- Name: video_work_decision; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_work_decision (
    id uuid NOT NULL,
    subject_id uuid NOT NULL,
    actor_id uuid,
    principal_id uuid,
    operation text NOT NULL,
    details jsonb NOT NULL,
    decided_at timestamp with time zone NOT NULL,
    CONSTRAINT video_work_decision_check CHECK ((SUBSTRING(uuid_send(id) FROM 11 FOR 2) = SUBSTRING(uuid_send(subject_id) FROM 11 FOR 2))),
    CONSTRAINT video_work_decision_operation_check CHECK ((operation = ANY (ARRAY['publish'::text, 'withdraw'::text, 'moderate'::text, 'restrict'::text])))
);


--
-- Name: video_work_policy; Type: TABLE; Schema: content; Owner: -
--

CREATE TABLE content.video_work_policy (
    subject_id uuid NOT NULL,
    suspended boolean DEFAULT false NOT NULL,
    revision integer DEFAULT 0 NOT NULL
);


--
-- Name: account_erasure_progress account_erasure_progress_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.account_erasure_progress
    ADD CONSTRAINT account_erasure_progress_pkey PRIMARY KEY (route, account_id);


--
-- Name: account_erasure_statement account_erasure_statement_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.account_erasure_statement
    ADD CONSTRAINT account_erasure_statement_pkey PRIMARY KEY (route, account_id, due_at, decision_id);


--
-- Name: account_upload account_upload_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.account_upload
    ADD CONSTRAINT account_upload_pkey PRIMARY KEY (route, account_id, phase, id);


--
-- Name: author_erasure_checkpoint author_erasure_checkpoint_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.author_erasure_checkpoint
    ADD CONSTRAINT author_erasure_checkpoint_pkey PRIMARY KEY (route, operation_id);


--
-- Name: author_item author_item_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.author_item
    ADD CONSTRAINT author_item_pkey PRIMARY KEY (route, author_account_id, item_kind, item_id);


--
-- Name: authored_field authored_field_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.authored_field
    ADD CONSTRAINT authored_field_pkey PRIMARY KEY (route, id);


--
-- Name: authored_field_purge authored_field_purge_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.authored_field_purge
    ADD CONSTRAINT authored_field_purge_pkey PRIMARY KEY (route, document_id);


--
-- Name: benchmark_entry benchmark_entry_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_entry
    ADD CONSTRAINT benchmark_entry_pkey PRIMARY KEY (version_id, id);


--
-- Name: benchmark_report benchmark_report_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_report
    ADD CONSTRAINT benchmark_report_pkey PRIMARY KEY (id);


--
-- Name: benchmark_response benchmark_response_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_response
    ADD CONSTRAINT benchmark_response_pkey PRIMARY KEY (version_id, target_id, task, account_id);


--
-- Name: benchmark_sponsor_call benchmark_sponsor_call_evidence_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_sponsor_call
    ADD CONSTRAINT benchmark_sponsor_call_evidence_id_key UNIQUE (evidence_id);


--
-- Name: benchmark_sponsor_call benchmark_sponsor_call_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_sponsor_call
    ADD CONSTRAINT benchmark_sponsor_call_pkey PRIMARY KEY (id);


--
-- Name: benchmark_sponsor_call benchmark_sponsor_call_version_id_entry_id_leg_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_sponsor_call
    ADD CONSTRAINT benchmark_sponsor_call_version_id_entry_id_leg_key UNIQUE (version_id, entry_id, leg);


--
-- Name: benchmark_sponsor_day benchmark_sponsor_day_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_sponsor_day
    ADD CONSTRAINT benchmark_sponsor_day_pkey PRIMARY KEY (scope_id, day);


--
-- Name: benchmark_version benchmark_version_owner_id_subject_id_version_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_version
    ADD CONSTRAINT benchmark_version_owner_id_subject_id_version_key UNIQUE (owner_id, subject_id, version);


--
-- Name: benchmark_version benchmark_version_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_version
    ADD CONSTRAINT benchmark_version_pkey PRIMARY KEY (id);


--
-- Name: blog_article blog_article_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_article
    ADD CONSTRAINT blog_article_pkey PRIMARY KEY (route, page_id, article_id);


--
-- Name: blog_article blog_article_route_article_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_article
    ADD CONSTRAINT blog_article_route_article_id_key UNIQUE (route, article_id);


--
-- Name: blog_article blog_article_route_page_id_slug_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_article
    ADD CONSTRAINT blog_article_route_page_id_slug_key UNIQUE (route, page_id, slug);


--
-- Name: blog_comment blog_comment_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_comment
    ADD CONSTRAINT blog_comment_pkey PRIMARY KEY (route, page_id, comment_id);


--
-- Name: blog_release blog_release_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_release
    ADD CONSTRAINT blog_release_pkey PRIMARY KEY (route, page_id, article_id, starts_at);


--
-- Name: blog_revision blog_revision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_revision
    ADD CONSTRAINT blog_revision_pkey PRIMARY KEY (route, page_id, article_id, revision_id);


--
-- Name: publication_policy board_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_policy
    ADD CONSTRAINT board_pkey PRIMARY KEY (route, board_id);


--
-- Name: publication_report_candidate board_report_candidate_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_report_candidate
    ADD CONSTRAINT board_report_candidate_pkey PRIMARY KEY (route, board_id, report_id);


--
-- Name: publication_slow_actor board_slow_actor_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_slow_actor
    ADD CONSTRAINT board_slow_actor_pkey PRIMARY KEY (route, board_id, actor_key);


--
-- Name: publication_slow_mode board_slow_mode_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_slow_mode
    ADD CONSTRAINT board_slow_mode_pkey PRIMARY KEY (route, board_id);


--
-- Name: publication_slow_permit board_slow_permit_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_slow_permit
    ADD CONSTRAINT board_slow_permit_pkey PRIMARY KEY (route, board_id, actor_key, command_key);


--
-- Name: publication_slow_ticket board_slow_ticket_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_slow_ticket
    ADD CONSTRAINT board_slow_ticket_pkey PRIMARY KEY (route, command_key);


--
-- Name: publication_policy_thread board_thread_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_policy_thread
    ADD CONSTRAINT board_thread_pkey PRIMARY KEY (route, board_id, thread_id);


--
-- Name: publication_watch_notice_work board_watch_notice_work_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_watch_notice_work
    ADD CONSTRAINT board_watch_notice_work_pkey PRIMARY KEY (route, source_id);


--
-- Name: publication_watch board_watch_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_watch
    ADD CONSTRAINT board_watch_pkey PRIMARY KEY (route, watcher_account_id, board_id);


--
-- Name: publication_watch board_watch_route_watch_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_watch
    ADD CONSTRAINT board_watch_route_watch_id_key UNIQUE (route, watch_id);


--
-- Name: catalogue_report_candidate catalogue_report_candidate_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.catalogue_report_candidate
    ADD CONSTRAINT catalogue_report_candidate_pkey PRIMARY KEY (route, report_id);


--
-- Name: classification_generation classification_generation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.classification_generation
    ADD CONSTRAINT classification_generation_pkey PRIMARY KEY (route, board_id);


--
-- Name: classification_link_generation classification_link_generation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.classification_link_generation
    ADD CONSTRAINT classification_link_generation_pkey PRIMARY KEY (route, realm_id, board_id, original_id);


--
-- Name: classification_pending classification_pending_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.classification_pending
    ADD CONSTRAINT classification_pending_pkey PRIMARY KEY (route, board_id, thread_id, source);


--
-- Name: classification_sweep classification_sweep_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.classification_sweep
    ADD CONSTRAINT classification_sweep_pkey PRIMARY KEY (scope);


--
-- Name: community_poll_ballot_locator community_poll_ballot_locator_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_ballot_locator
    ADD CONSTRAINT community_poll_ballot_locator_pkey PRIMARY KEY (route, account_id, thread_id);


--
-- Name: community_poll_ballot community_poll_ballot_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_ballot
    ADD CONSTRAINT community_poll_ballot_pkey PRIMARY KEY (route, thread_id, account_id);


--
-- Name: community_poll_count community_poll_count_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_count
    ADD CONSTRAINT community_poll_count_pkey PRIMARY KEY (route, thread_id, option_id, shard);


--
-- Name: community_poll_option community_poll_option_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_option
    ADD CONSTRAINT community_poll_option_pkey PRIMARY KEY (route, thread_id, option_id);


--
-- Name: community_poll_option community_poll_option_route_thread_id_ordinal_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_option
    ADD CONSTRAINT community_poll_option_route_thread_id_ordinal_key UNIQUE (route, thread_id, ordinal);


--
-- Name: community_poll_option community_poll_option_route_thread_id_subject_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_option
    ADD CONSTRAINT community_poll_option_route_thread_id_subject_id_key UNIQUE (route, thread_id, subject_id);


--
-- Name: community_poll community_poll_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll
    ADD CONSTRAINT community_poll_pkey PRIMARY KEY (route, thread_id);


--
-- Name: conversation_activity_board_frontier conversation_activity_board_frontier_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.conversation_activity_board_frontier
    ADD CONSTRAINT conversation_activity_board_frontier_pkey PRIMARY KEY (route, board_id);


--
-- Name: conversation_activity_episode conversation_activity_episode_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.conversation_activity_episode
    ADD CONSTRAINT conversation_activity_episode_pkey PRIMARY KEY (route, post_id);


--
-- Name: conversation_activity_repair_frontier conversation_activity_repair_frontier_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.conversation_activity_repair_frontier
    ADD CONSTRAINT conversation_activity_repair_frontier_pkey PRIMARY KEY (partition_no);


--
-- Name: conversation_notice_mute conversation_notice_mute_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.conversation_notice_mute
    ADD CONSTRAINT conversation_notice_mute_pkey PRIMARY KEY (route, account_id, thread_id);


--
-- Name: conversation conversation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.conversation
    ADD CONSTRAINT conversation_pkey PRIMARY KEY (route, conversation_id);


--
-- Name: conversation conversation_public_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.conversation
    ADD CONSTRAINT conversation_public_id_key UNIQUE (public_id);


--
-- Name: conversation_subject conversation_subject_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.conversation_subject
    ADD CONSTRAINT conversation_subject_pkey PRIMARY KEY (subject_id, role, public_id);


--
-- Name: creator_edition creator_edition_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.creator_edition
    ADD CONSTRAINT creator_edition_pkey PRIMARY KEY (route, creator_account_id, edition_id);


--
-- Name: discussion_link discussion_link_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.discussion_link
    ADD CONSTRAINT discussion_link_pkey PRIMARY KEY (route, realm_id, source_id, target_id);


--
-- Name: discussion_list discussion_list_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.discussion_list
    ADD CONSTRAINT discussion_list_pkey PRIMARY KEY (route, account_id, version);


--
-- Name: discussion_order_generation discussion_order_generation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.discussion_order_generation
    ADD CONSTRAINT discussion_order_generation_pkey PRIMARY KEY (route, owner_kind, owner_id);


--
-- Name: discussion_view_alert discussion_view_alert_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.discussion_view_alert
    ADD CONSTRAINT discussion_view_alert_pkey PRIMARY KEY (route, account_id, view_id, signal, anchor_id);


--
-- Name: discussion_view discussion_view_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.discussion_view
    ADD CONSTRAINT discussion_view_pkey PRIMARY KEY (route, account_id, view_id);


--
-- Name: drive_balance drive_balance_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_balance
    ADD CONSTRAINT drive_balance_pkey PRIMARY KEY (file_id);


--
-- Name: drive_change drive_change_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_change
    ADD CONSTRAINT drive_change_pkey PRIMARY KEY (owner_id, seq);


--
-- Name: drive_clock drive_clock_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_clock
    ADD CONSTRAINT drive_clock_pkey PRIMARY KEY (owner_id);


--
-- Name: drive_link drive_link_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_link
    ADD CONSTRAINT drive_link_pkey PRIMARY KEY (id);


--
-- Name: drive_node drive_node_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_node
    ADD CONSTRAINT drive_node_pkey PRIMARY KEY (id);


--
-- Name: drive_part drive_part_object_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_part
    ADD CONSTRAINT drive_part_object_id_key UNIQUE (object_id);


--
-- Name: drive_part drive_part_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_part
    ADD CONSTRAINT drive_part_pkey PRIMARY KEY (version_id, part_index);


--
-- Name: drive_version drive_version_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_version
    ADD CONSTRAINT drive_version_pkey PRIMARY KEY (id);


--
-- Name: edition edition_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.edition
    ADD CONSTRAINT edition_pkey PRIMARY KEY (route, edition_id);


--
-- Name: edition_publication edition_publication_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.edition_publication
    ADD CONSTRAINT edition_publication_pkey PRIMARY KEY (route, operation_id);


--
-- Name: edition_publication edition_publication_route_edition_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.edition_publication
    ADD CONSTRAINT edition_publication_route_edition_id_key UNIQUE (route, edition_id);


--
-- Name: erasure_fence erasure_fence_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.erasure_fence
    ADD CONSTRAINT erasure_fence_pkey PRIMARY KEY (route, account_id);


--
-- Name: erasure_page_receipt erasure_page_receipt_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.erasure_page_receipt
    ADD CONSTRAINT erasure_page_receipt_pkey PRIMARY KEY (route, resource_id, kind, page_key);


--
-- Name: external_contribution_item external_contribution_item_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.external_contribution_item
    ADD CONSTRAINT external_contribution_item_pkey PRIMARY KEY (route, post_id);


--
-- Name: external_contribution external_contribution_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.external_contribution
    ADD CONSTRAINT external_contribution_pkey PRIMARY KEY (route, post_id);


--
-- Name: favorite favorite_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.favorite
    ADD CONSTRAINT favorite_pkey PRIMARY KEY (route, account_id, favorite_id);


--
-- Name: feed_activity feed_activity_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.feed_activity
    ADD CONSTRAINT feed_activity_pkey PRIMARY KEY (route, target_type, target_id, activity_id);


--
-- Name: feed_inbox feed_inbox_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.feed_inbox
    ADD CONSTRAINT feed_inbox_pkey PRIMARY KEY (route, account_id, activity_id);


--
-- Name: file_binding file_binding_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_binding
    ADD CONSTRAINT file_binding_pkey PRIMARY KEY (route, source, id);


--
-- Name: file_charge_policy file_charge_policy_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_charge_policy
    ADD CONSTRAINT file_charge_policy_pkey PRIMARY KEY (category, scope, scope_id);


--
-- Name: file_charge_rule file_charge_rule_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_charge_rule
    ADD CONSTRAINT file_charge_rule_pkey PRIMARY KEY (revision);


--
-- Name: file_contribution file_contribution_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_contribution
    ADD CONSTRAINT file_contribution_pkey PRIMARY KEY (contributor_id, category);


--
-- Name: file_inventory file_inventory_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_inventory
    ADD CONSTRAINT file_inventory_pkey PRIMARY KEY (owner_kind, owner_id, category, stripe);


--
-- Name: file_object file_object_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_object
    ADD CONSTRAINT file_object_pkey PRIMARY KEY (id);


--
-- Name: file_policy_rule file_policy_rule_category_account_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_policy_rule
    ADD CONSTRAINT file_policy_rule_category_account_id_key UNIQUE NULLS NOT DISTINCT (category, account_id);


--
-- Name: file_public_cost file_public_cost_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_public_cost
    ADD CONSTRAINT file_public_cost_pkey PRIMARY KEY (stripe);


--
-- Name: file_resource file_resource_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_resource
    ADD CONSTRAINT file_resource_pkey PRIMARY KEY (route, category, resource_id);


--
-- Name: file_subject_balance file_subject_balance_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_subject_balance
    ADD CONSTRAINT file_subject_balance_pkey PRIMARY KEY (subject_id, purpose);


--
-- Name: file_subject_policy file_subject_policy_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_subject_policy
    ADD CONSTRAINT file_subject_policy_pkey PRIMARY KEY (subject_type, subject_id);


--
-- Name: file_traffic file_traffic_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_traffic
    ADD CONSTRAINT file_traffic_pkey PRIMARY KEY (day, category, operation, stripe);


--
-- Name: file_usage file_usage_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_usage
    ADD CONSTRAINT file_usage_pkey PRIMARY KEY (owner_kind, owner_id, category, stripe);


--
-- Name: hosted_catalogue hosted_catalogue_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_catalogue
    ADD CONSTRAINT hosted_catalogue_pkey PRIMARY KEY (route, catalogue_id);


--
-- Name: hosted_catalogue_subject hosted_catalogue_subject_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_catalogue_subject
    ADD CONSTRAINT hosted_catalogue_subject_pkey PRIMARY KEY (route, subject_id, catalogue_id);


--
-- Name: hosted_chapter_language_binding hosted_chapter_language_binding_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_binding
    ADD CONSTRAINT hosted_chapter_language_binding_pkey PRIMARY KEY (route, catalogue_id, occurrence_id, language, version);


--
-- Name: hosted_chapter_language_key hosted_chapter_language_key_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_key
    ADD CONSTRAINT hosted_chapter_language_key_pkey PRIMARY KEY (route, catalogue_id, occurrence_id, draft_start, language);


--
-- Name: hosted_chapter_language_namespace hosted_chapter_language_namespace_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_namespace
    ADD CONSTRAINT hosted_chapter_language_namespace_pkey PRIMARY KEY (route, catalogue_id, namespace_id);


--
-- Name: hosted_chapter_language_snapshot hosted_chapter_language_snapshot_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_snapshot
    ADD CONSTRAINT hosted_chapter_language_snapshot_pkey PRIMARY KEY (route, catalogue_id, namespace_id, occurrence_id, language);


--
-- Name: hosted_chapter_purchase_binding hosted_chapter_purchase_binding_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_purchase_binding
    ADD CONSTRAINT hosted_chapter_purchase_binding_pkey PRIMARY KEY (route, benefit_id);


--
-- Name: hosted_chapter_release hosted_chapter_release_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_release
    ADD CONSTRAINT hosted_chapter_release_pkey PRIMARY KEY (route, catalogue_id, set_id, language, occurrence_id);


--
-- Name: hosted_manuscript_candidate hosted_manuscript_candidate_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_manuscript_candidate
    ADD CONSTRAINT hosted_manuscript_candidate_pkey PRIMARY KEY (route, catalogue_id, generation_id);


--
-- Name: hosted_manuscript_estimate hosted_manuscript_estimate_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_manuscript_estimate
    ADD CONSTRAINT hosted_manuscript_estimate_pkey PRIMARY KEY (route, catalogue_id);


--
-- Name: hosted_manuscript_pin hosted_manuscript_pin_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_manuscript_pin
    ADD CONSTRAINT hosted_manuscript_pin_pkey PRIMARY KEY (route, catalogue_id, selection_id, document_id, revision_id);


--
-- Name: hosted_occurrence hosted_occurrence_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_occurrence
    ADD CONSTRAINT hosted_occurrence_pkey PRIMARY KEY (route, catalogue_id, occurrence_id);


--
-- Name: hosted_occurrence_state_version hosted_occurrence_state_version_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_occurrence_state_version
    ADD CONSTRAINT hosted_occurrence_state_version_pkey PRIMARY KEY (route, catalogue_id, generation_id, occurrence_id, sequence);


--
-- Name: hosted_order_node_version hosted_order_node_version_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_order_node_version
    ADD CONSTRAINT hosted_order_node_version_pkey PRIMARY KEY (route, catalogue_id, generation_id, index_kind, node_id, sequence);


--
-- Name: hosted_owned_progress hosted_owned_progress_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_owned_progress
    ADD CONSTRAINT hosted_owned_progress_pkey PRIMARY KEY (singleton);


--
-- Name: hosted_post_subject hosted_post_subject_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_post_subject
    ADD CONSTRAINT hosted_post_subject_pkey PRIMARY KEY (route, subject_id, thread_id);


--
-- Name: hosted_publication_activation_dependency hosted_publication_activation_dependency_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation_dependency
    ADD CONSTRAINT hosted_publication_activation_dependency_pkey PRIMARY KEY (route, catalogue_id, stage_id, pass_id, home_no);


--
-- Name: hosted_publication_activation hosted_publication_activation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_pkey PRIMARY KEY (route, catalogue_id, stage_id);


--
-- Name: hosted_publication_activation hosted_publication_activation_route_catalogue_id_pass_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_pass_id_key UNIQUE (route, catalogue_id, pass_id);


--
-- Name: hosted_publication_activation_vector hosted_publication_activation_vector_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation_vector
    ADD CONSTRAINT hosted_publication_activation_vector_pkey PRIMARY KEY (route, catalogue_id, stage_id, pass_id, home_no);


--
-- Name: hosted_publication_language_progress hosted_publication_language_progress_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_language_progress
    ADD CONSTRAINT hosted_publication_language_progress_pkey PRIMARY KEY (route, catalogue_id, stage_id);


--
-- Name: hosted_publication_language_target hosted_publication_language_target_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_language_target
    ADD CONSTRAINT hosted_publication_language_target_pkey PRIMARY KEY (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256, occurrence_id);


--
-- Name: hosted_publication_retention_adoption_cursor hosted_publication_retention_adoption_cursor_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_retention_adoption_cursor
    ADD CONSTRAINT hosted_publication_retention_adoption_cursor_pkey PRIMARY KEY (singleton);


--
-- Name: hosted_publication_retention_cursor hosted_publication_retention_cursor_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_retention_cursor
    ADD CONSTRAINT hosted_publication_retention_cursor_pkey PRIMARY KEY (singleton);


--
-- Name: hosted_publication_retention_issue hosted_publication_retention_issue_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_retention_issue
    ADD CONSTRAINT hosted_publication_retention_issue_pkey PRIMARY KEY (route, catalogue_id, stage_id);


--
-- Name: hosted_publication_retention_pending hosted_publication_retention_pending_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_retention_pending
    ADD CONSTRAINT hosted_publication_retention_pending_pkey PRIMARY KEY (route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_batch hosted_publication_staging_ba_route_catalogue_id_stage_id_i_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_batch
    ADD CONSTRAINT hosted_publication_staging_ba_route_catalogue_id_stage_id_i_key UNIQUE (route, catalogue_id, stage_id, input_version);


--
-- Name: hosted_publication_staging_batch hosted_publication_staging_batch_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_batch
    ADD CONSTRAINT hosted_publication_staging_batch_pkey PRIMARY KEY (route, catalogue_id, stage_id, batch_id);


--
-- Name: hosted_publication_staging_candidate hosted_publication_staging_ca_route_catalogue_id_stage_id_o_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_candidate
    ADD CONSTRAINT hosted_publication_staging_ca_route_catalogue_id_stage_id_o_key UNIQUE (route, catalogue_id, stage_id, occurrence_id);


--
-- Name: hosted_publication_staging_candidate hosted_publication_staging_candidate_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_candidate
    ADD CONSTRAINT hosted_publication_staging_candidate_pkey PRIMARY KEY (route, catalogue_id, stage_id, source_order);


--
-- Name: hosted_publication_staging_cleanup hosted_publication_staging_cleanup_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_cleanup
    ADD CONSTRAINT hosted_publication_staging_cleanup_pkey PRIMARY KEY (route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_cleanup_step hosted_publication_staging_cleanup_step_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_cleanup_step
    ADD CONSTRAINT hosted_publication_staging_cleanup_step_pkey PRIMARY KEY (route, catalogue_id, stage_id, step_id);


--
-- Name: hosted_publication_staging_input hosted_publication_staging_input_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_input
    ADD CONSTRAINT hosted_publication_staging_input_pkey PRIMARY KEY (route, catalogue_id, stage_id, input_position);


--
-- Name: hosted_publication_staging hosted_publication_staging_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_pkey PRIMARY KEY (route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_seal hosted_publication_staging_seal_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_seal
    ADD CONSTRAINT hosted_publication_staging_seal_pkey PRIMARY KEY (route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_step hosted_publication_staging_step_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_step
    ADD CONSTRAINT hosted_publication_staging_step_pkey PRIMARY KEY (route, catalogue_id, stage_id, step_id);


--
-- Name: hosted_publication_staging_target hosted_publication_staging_target_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_target
    ADD CONSTRAINT hosted_publication_staging_target_pkey PRIMARY KEY (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256);


--
-- Name: hosted_serial_start hosted_serial_start_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_serial_start
    ADD CONSTRAINT hosted_serial_start_pkey PRIMARY KEY (route, catalogue_id, language, set_id);


--
-- Name: hosted_sibling_root_version hosted_sibling_root_version_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_sibling_root_version
    ADD CONSTRAINT hosted_sibling_root_version_pkey PRIMARY KEY (route, catalogue_id, generation_id, parent_is_null, parent_key, sequence);


--
-- Name: hosted_structure_revision hosted_structure_revision_identity_kind_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_structure_revision
    ADD CONSTRAINT hosted_structure_revision_identity_kind_key UNIQUE (route, catalogue_id, revision_id, kind);


--
-- Name: hosted_structure_revision hosted_structure_revision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_structure_revision
    ADD CONSTRAINT hosted_structure_revision_pkey PRIMARY KEY (route, catalogue_id, revision_id);


--
-- Name: hosted_tree_generation hosted_tree_generation_identity_kind_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_tree_generation
    ADD CONSTRAINT hosted_tree_generation_identity_kind_key UNIQUE (route, catalogue_id, generation_id, generation_kind);


--
-- Name: hosted_tree_generation hosted_tree_generation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_tree_generation
    ADD CONSTRAINT hosted_tree_generation_pkey PRIMARY KEY (route, catalogue_id, generation_id);


--
-- Name: hosted_tree_snapshot_version hosted_tree_snapshot_version_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_tree_snapshot_version
    ADD CONSTRAINT hosted_tree_snapshot_version_pkey PRIMARY KEY (route, catalogue_id, generation_id, sequence);


--
-- Name: hosted_version_candidate_cleanup hosted_version_candidate_clea_route_catalogue_id_generation_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_candidate_cleanup
    ADD CONSTRAINT hosted_version_candidate_clea_route_catalogue_id_generation_key UNIQUE (route, catalogue_id, generation_id);


--
-- Name: hosted_version_candidate_cleanup hosted_version_candidate_cleanup_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_candidate_cleanup
    ADD CONSTRAINT hosted_version_candidate_cleanup_pkey PRIMARY KEY (route, catalogue_id, stage_id);


--
-- Name: hosted_version_candidate_cleanup_step hosted_version_candidate_cleanup_step_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_candidate_cleanup_step
    ADD CONSTRAINT hosted_version_candidate_cleanup_step_pkey PRIMARY KEY (route, catalogue_id, stage_id, step_id);


--
-- Name: hosted_version_release_candidate hosted_version_release_candid_route_catalogue_id_generation_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candid_route_catalogue_id_generation_key UNIQUE (route, catalogue_id, generation_id);


--
-- Name: hosted_version_release_candidate_page hosted_version_release_candidate_page_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_release_candidate_page
    ADD CONSTRAINT hosted_version_release_candidate_page_pkey PRIMARY KEY (route, catalogue_id, stage_id, from_source_order);


--
-- Name: hosted_version_release_candidate hosted_version_release_candidate_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candidate_pkey PRIMARY KEY (route, catalogue_id, stage_id);


--
-- Name: hosted_version_revision hosted_version_revision_exact_source_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_revision
    ADD CONSTRAINT hosted_version_revision_exact_source_key UNIQUE (route, catalogue_id, revision_id, generation_id, sequence);


--
-- Name: hosted_version_revision hosted_version_revision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_revision
    ADD CONSTRAINT hosted_version_revision_pkey PRIMARY KEY (route, catalogue_id, revision_id);


--
-- Name: hosted_version_revision hosted_version_revision_route_catalogue_id_generation_id_se_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_revision
    ADD CONSTRAINT hosted_version_revision_route_catalogue_id_generation_id_se_key UNIQUE (route, catalogue_id, generation_id, sequence);


--
-- Name: imported_field imported_field_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.imported_field
    ADD CONSTRAINT imported_field_pkey PRIMARY KEY (route, id);


--
-- Name: interactive_balance interactive_balance_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.interactive_balance
    ADD CONSTRAINT interactive_balance_pkey PRIMARY KEY (owner_id);


--
-- Name: interactive_decision interactive_decision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.interactive_decision
    ADD CONSTRAINT interactive_decision_pkey PRIMARY KEY (route, approval_id, version);


--
-- Name: interactive_object interactive_object_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.interactive_object
    ADD CONSTRAINT interactive_object_pkey PRIMARY KEY (route, object_id);


--
-- Name: interactive_package interactive_package_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.interactive_package
    ADD CONSTRAINT interactive_package_pkey PRIMARY KEY (route, package_version_id);


--
-- Name: interactive_submission interactive_submission_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.interactive_submission
    ADD CONSTRAINT interactive_submission_pkey PRIMARY KEY (route, approval_id);


--
-- Name: knowledge_document knowledge_document_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_document
    ADD CONSTRAINT knowledge_document_pkey PRIMARY KEY (route, document_id);


--
-- Name: knowledge_document knowledge_document_route_notebook_id_document_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_document
    ADD CONSTRAINT knowledge_document_route_notebook_id_document_id_key UNIQUE (route, notebook_id, document_id);


--
-- Name: knowledge_document_subject knowledge_document_subject_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_document_subject
    ADD CONSTRAINT knowledge_document_subject_pkey PRIMARY KEY (route, owner_account_id, subject_id, document_id);


--
-- Name: knowledge_lifecycle_frontier knowledge_lifecycle_frontier_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_lifecycle_frontier
    ADD CONSTRAINT knowledge_lifecycle_frontier_pkey PRIMARY KEY (route, notebook_id, root_document_id, parent_placement_id);


--
-- Name: knowledge_lifecycle_restore knowledge_lifecycle_restore_operation_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_lifecycle_restore
    ADD CONSTRAINT knowledge_lifecycle_restore_operation_id_key UNIQUE (operation_id);


--
-- Name: knowledge_lifecycle_restore knowledge_lifecycle_restore_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_lifecycle_restore
    ADD CONSTRAINT knowledge_lifecycle_restore_pkey PRIMARY KEY (route, root_document_id);


--
-- Name: knowledge_lifecycle_restore knowledge_lifecycle_restore_route_notebook_id_root_document_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_lifecycle_restore
    ADD CONSTRAINT knowledge_lifecycle_restore_route_notebook_id_root_document_key UNIQUE (route, notebook_id, root_document_id);


--
-- Name: knowledge_memo knowledge_memo_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo
    ADD CONSTRAINT knowledge_memo_pkey PRIMARY KEY (route, memo_id);


--
-- Name: knowledge_memo_relation knowledge_memo_relation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo_relation
    ADD CONSTRAINT knowledge_memo_relation_pkey PRIMARY KEY (route, relation_id);


--
-- Name: knowledge_memo_relation knowledge_memo_relation_route_owner_account_id_source_id_ta_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo_relation
    ADD CONSTRAINT knowledge_memo_relation_route_owner_account_id_source_id_ta_key UNIQUE (route, owner_account_id, source_id, target_id);


--
-- Name: knowledge_memo_revision knowledge_memo_revision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo_revision
    ADD CONSTRAINT knowledge_memo_revision_pkey PRIMARY KEY (route, memo_id, revision_id);


--
-- Name: knowledge_memo_tag knowledge_memo_tag_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo_tag
    ADD CONSTRAINT knowledge_memo_tag_pkey PRIMARY KEY (route, memo_id, slot);


--
-- Name: knowledge_memo_views knowledge_memo_views_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo_views
    ADD CONSTRAINT knowledge_memo_views_pkey PRIMARY KEY (route, owner_account_id);


--
-- Name: knowledge_notebook knowledge_notebook_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_notebook
    ADD CONSTRAINT knowledge_notebook_pkey PRIMARY KEY (route, notebook_id);


--
-- Name: knowledge_placement knowledge_placement_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_placement
    ADD CONSTRAINT knowledge_placement_pkey PRIMARY KEY (route, notebook_id, placement_id);


--
-- Name: knowledge_placement knowledge_placement_route_notebook_id_document_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_placement
    ADD CONSTRAINT knowledge_placement_route_notebook_id_document_id_key UNIQUE (route, notebook_id, document_id);


--
-- Name: knowledge_placement knowledge_placement_route_notebook_id_parent_id_position_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_placement
    ADD CONSTRAINT knowledge_placement_route_notebook_id_parent_id_position_key UNIQUE NULLS NOT DISTINCT (route, notebook_id, parent_id, "position") DEFERRABLE INITIALLY DEFERRED;


--
-- Name: knowledge_publication knowledge_publication_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_publication
    ADD CONSTRAINT knowledge_publication_pkey PRIMARY KEY (route, document_id, publication_id);


--
-- Name: knowledge_publication knowledge_publication_selection_identity_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_publication
    ADD CONSTRAINT knowledge_publication_selection_identity_key UNIQUE (route, document_id, lifecycle_generation, revision_id, publication_id);


--
-- Name: knowledge_publication_selection knowledge_publication_selection_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_publication_selection
    ADD CONSTRAINT knowledge_publication_selection_pkey PRIMARY KEY (route, document_id, lifecycle_generation, revision_id);


--
-- Name: knowledge_revision knowledge_revision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_revision
    ADD CONSTRAINT knowledge_revision_pkey PRIMARY KEY (route, document_id, revision_id);


--
-- Name: knowledge_structure_change knowledge_structure_change_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_change
    ADD CONSTRAINT knowledge_structure_change_pkey PRIMARY KEY (route, notebook_id, revision_number, placement_id);


--
-- Name: knowledge_structure_page knowledge_structure_page_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_pkey PRIMARY KEY (route, notebook_id, page_id);


--
-- Name: knowledge_structure_parent_root knowledge_structure_parent_ro_route_notebook_id_parent_id_r_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_parent_root
    ADD CONSTRAINT knowledge_structure_parent_ro_route_notebook_id_parent_id_r_key UNIQUE NULLS NOT DISTINCT (route, notebook_id, parent_id, revision_number);


--
-- Name: knowledge_structure_revision knowledge_structure_revision_number_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_revision
    ADD CONSTRAINT knowledge_structure_revision_number_key UNIQUE (route, notebook_id, revision_number);


--
-- Name: knowledge_structure_revision knowledge_structure_revision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_revision
    ADD CONSTRAINT knowledge_structure_revision_pkey PRIMARY KEY (route, notebook_id, revision_id);


--
-- Name: knowledge_table knowledge_table_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_table
    ADD CONSTRAINT knowledge_table_pkey PRIMARY KEY (route, owner_account_id, table_id);


--
-- Name: manuscript_discovery_candidate manuscript_discovery_candidate_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_discovery_candidate
    ADD CONSTRAINT manuscript_discovery_candidate_pkey PRIMARY KEY (route, decision_id);


--
-- Name: manuscript_discovery manuscript_discovery_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_discovery
    ADD CONSTRAINT manuscript_discovery_pkey PRIMARY KEY (route, catalogue_id);


--
-- Name: manuscript manuscript_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript
    ADD CONSTRAINT manuscript_pkey PRIMARY KEY (route, catalogue_id, document_id);


--
-- Name: manuscript_revision manuscript_revision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_revision
    ADD CONSTRAINT manuscript_revision_pkey PRIMARY KEY (route, catalogue_id, document_id, revision_id);


--
-- Name: manuscript_revision_restriction manuscript_revision_restriction_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_revision_restriction
    ADD CONSTRAINT manuscript_revision_restriction_pkey PRIMARY KEY (route, decision_id);


--
-- Name: manuscript_revision manuscript_revision_route_revision_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_revision
    ADD CONSTRAINT manuscript_revision_route_revision_id_key UNIQUE (route, revision_id);


--
-- Name: manuscript manuscript_route_document_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript
    ADD CONSTRAINT manuscript_route_document_id_key UNIQUE (route, document_id);


--
-- Name: manuscript_title_locator_home manuscript_title_locator_home_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_title_locator_home
    ADD CONSTRAINT manuscript_title_locator_home_pkey PRIMARY KEY (route, catalogue_id, editor_partition);


--
-- Name: manuscript_title_locator manuscript_title_locator_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_title_locator
    ADD CONSTRAINT manuscript_title_locator_pkey PRIMARY KEY (route, editor_id, catalogue_id);


--
-- Name: media media_image_display_metadata_check; Type: CHECK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE content.media
    ADD CONSTRAINT media_image_display_metadata_check CHECK (((purpose <> 'cover'::text) OR (state <> 'available'::text) OR ((width IS NOT NULL) AND (width > 0) AND (height IS NOT NULL) AND (height > 0) AND (thumbhash IS NOT NULL) AND (octet_length(thumbhash) <= 32) AND (average_color IS NOT NULL) AND (average_color ~ '^#[0-9a-f]{6}$'::text)))) NOT VALID;


--
-- Name: media media_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.media
    ADD CONSTRAINT media_pkey PRIMARY KEY (route, media_id);


--
-- Name: media media_route_key_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.media
    ADD CONSTRAINT media_route_key_key UNIQUE (route, key);


--
-- Name: media media_route_uploader_id_reservation_request_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.media
    ADD CONSTRAINT media_route_uploader_id_reservation_request_id_key UNIQUE (route, uploader_id, reservation_request_id);


--
-- Name: media_variant media_variant_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.media_variant
    ADD CONSTRAINT media_variant_pkey PRIMARY KEY (route, media_id, format, width);


--
-- Name: media_variant media_variant_route_key_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.media_variant
    ADD CONSTRAINT media_variant_route_key_key UNIQUE (route, key);


--
-- Name: moderation_appeal_board moderation_appeal_board_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_appeal_board
    ADD CONSTRAINT moderation_appeal_board_pkey PRIMARY KEY (route, board_id, appeal_id);


--
-- Name: moderation_appeal moderation_appeal_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_appeal
    ADD CONSTRAINT moderation_appeal_pkey PRIMARY KEY (route, appeal_id);


--
-- Name: moderation_appeal moderation_appeal_route_decision_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_appeal
    ADD CONSTRAINT moderation_appeal_route_decision_id_key UNIQUE (route, decision_id);


--
-- Name: moderation_decision_board moderation_decision_board_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_decision_board
    ADD CONSTRAINT moderation_decision_board_pkey PRIMARY KEY (route, board_id, decision_id);


--
-- Name: moderation_decision moderation_decision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_decision
    ADD CONSTRAINT moderation_decision_pkey PRIMARY KEY (route, decision_id);


--
-- Name: moderation_decision moderation_decision_revision_identity_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_decision
    ADD CONSTRAINT moderation_decision_revision_identity_key UNIQUE (route, decision_id, revision_id, target_id);


--
-- Name: moderation_decision moderation_decision_route_decision_id_manuscript_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_decision
    ADD CONSTRAINT moderation_decision_route_decision_id_manuscript_id_key UNIQUE (route, decision_id, manuscript_id);


--
-- Name: moderation_decision moderation_decision_route_decision_id_manuscript_id_manuscr_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_decision
    ADD CONSTRAINT moderation_decision_route_decision_id_manuscript_id_manuscr_key UNIQUE (route, decision_id, manuscript_id, manuscript_revision_id);


--
-- Name: moderation_decision moderation_decision_route_target_kind_target_id_security_re_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_decision
    ADD CONSTRAINT moderation_decision_route_target_kind_target_id_security_re_key UNIQUE (route, target_kind, target_id, security_revision);


--
-- Name: moderation_directory_install moderation_directory_install_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_directory_install
    ADD CONSTRAINT moderation_directory_install_pkey PRIMARY KEY (singleton);


--
-- Name: moderation_directory_reference moderation_directory_reference_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_directory_reference
    ADD CONSTRAINT moderation_directory_reference_pkey PRIMARY KEY (route, board_id);


--
-- Name: music_chunk music_chunk_object_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.music_chunk
    ADD CONSTRAINT music_chunk_object_id_key UNIQUE (object_id);


--
-- Name: music_chunk music_chunk_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.music_chunk
    ADD CONSTRAINT music_chunk_pkey PRIMARY KEY (submission_id, part_index);


--
-- Name: music_submission music_submission_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.music_submission
    ADD CONSTRAINT music_submission_pkey PRIMARY KEY (id);


--
-- Name: notice_finalization notice_finalization_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.notice_finalization
    ADD CONSTRAINT notice_finalization_pkey PRIMARY KEY (route, recipient_id, kind, source_id);


--
-- Name: notice notice_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.notice
    ADD CONSTRAINT notice_pkey PRIMARY KEY (route, notice_id);


--
-- Name: notice_seen_command notice_seen_command_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.notice_seen_command
    ADD CONSTRAINT notice_seen_command_pkey PRIMARY KEY (route, account_id, operation, receipt_key);


--
-- Name: notice_seen notice_seen_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.notice_seen
    ADD CONSTRAINT notice_seen_pkey PRIMARY KEY (route, account_id);


--
-- Name: operation operation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.operation
    ADD CONSTRAINT operation_pkey PRIMARY KEY (route, operation_id);


--
-- Name: own_draft_progress own_draft_progress_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.own_draft_progress
    ADD CONSTRAINT own_draft_progress_pkey PRIMARY KEY (singleton);


--
-- Name: page_engagement page_engagement_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.page_engagement
    ADD CONSTRAINT page_engagement_pkey PRIMARY KEY (route, page_id, shard);


--
-- Name: page page_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.page
    ADD CONSTRAINT page_pkey PRIMARY KEY (route, page_id);


--
-- Name: page_team page_team_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.page_team
    ADD CONSTRAINT page_team_pkey PRIMARY KEY (route, page_id, account_id);


--
-- Name: party_locator party_locator_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.party_locator
    ADD CONSTRAINT party_locator_pkey PRIMARY KEY (route, account_id, kind, due_at, owner_id);


--
-- Name: post post_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post
    ADD CONSTRAINT post_pkey PRIMARY KEY (route, post_id);


--
-- Name: post_revision_restriction post_revision_restriction_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post_revision_restriction
    ADD CONSTRAINT post_revision_restriction_pkey PRIMARY KEY (route, decision_id);


--
-- Name: post post_route_thread_id_post_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post
    ADD CONSTRAINT post_route_thread_id_post_id_key UNIQUE (route, thread_id, post_id);


--
-- Name: post_video post_video_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post_video
    ADD CONSTRAINT post_video_pkey PRIMARY KEY (route, post_id, node_key);


--
-- Name: post_video post_video_route_revision_id_ordinal_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post_video
    ADD CONSTRAINT post_video_route_revision_id_ordinal_key UNIQUE (route, revision_id, ordinal);


--
-- Name: protected_work_placement protected_work_placement_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.protected_work_placement
    ADD CONSTRAINT protected_work_placement_pkey PRIMARY KEY (route, catalogue_id, publication_revision_id, occurrence_id, body_language);


--
-- Name: protected_work_release_source_consent protected_work_release_source_consent_binding; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.protected_work_release_source_consent
    ADD CONSTRAINT protected_work_release_source_consent_binding UNIQUE (route, work_id, programme_id, catalogue_id, publication_revision_id, occurrence_id, body_language);


--
-- Name: protected_work_release_source_consent protected_work_release_source_consent_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.protected_work_release_source_consent
    ADD CONSTRAINT protected_work_release_source_consent_pkey PRIMARY KEY (route, consent_id);


--
-- Name: publication_frequency_shadow_coverage publication_frequency_shadow_coverage_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_frequency_shadow_coverage
    ADD CONSTRAINT publication_frequency_shadow_coverage_pkey PRIMARY KEY (route, bucket, reason);


--
-- Name: publication_frequency_shadow_group publication_frequency_shadow_group_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_frequency_shadow_group
    ADD CONSTRAINT publication_frequency_shadow_group_pkey PRIMARY KEY (route, board_id, actor_key);


--
-- Name: publication_frequency_shadow_locator publication_frequency_shadow_locator_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_frequency_shadow_locator
    ADD CONSTRAINT publication_frequency_shadow_locator_pkey PRIMARY KEY (route, account_id, board_route, board_id, actor_key);


--
-- Name: publication_frequency_shadow_observation publication_frequency_shadow_observation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_frequency_shadow_observation
    ADD CONSTRAINT publication_frequency_shadow_observation_pkey PRIMARY KEY (route, board_id, actor_key, post_id);


--
-- Name: publication_frequency_shadow_result publication_frequency_shadow_result_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_frequency_shadow_result
    ADD CONSTRAINT publication_frequency_shadow_result_pkey PRIMARY KEY (route, board_id, actor_key, terminal_minute);


--
-- Name: publication_frequency_signal publication_frequency_signal_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_frequency_signal
    ADD CONSTRAINT publication_frequency_signal_pkey PRIMARY KEY (route, board_id, signal_id);


--
-- Name: publication_frequency_window publication_frequency_window_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_frequency_window
    ADD CONSTRAINT publication_frequency_window_pkey PRIMARY KEY (route, board_id, actor_key, starts_at);


--
-- Name: publication_policy_choice publication_policy_choice_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_policy_choice
    ADD CONSTRAINT publication_policy_choice_pkey PRIMARY KEY (route, board_id, thread_id, choice_id);


--
-- Name: publication_policy_classification publication_policy_classification_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_policy_classification
    ADD CONSTRAINT publication_policy_classification_pkey PRIMARY KEY (route, board_id, thread_id);


--
-- Name: publication_policy publication_policy_place_purpose; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_policy
    ADD CONSTRAINT publication_policy_place_purpose UNIQUE NULLS NOT DISTINCT (route, realm_id, purpose);


--
-- Name: publication_watch_choice publication_watch_choice_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_watch_choice
    ADD CONSTRAINT publication_watch_choice_pkey PRIMARY KEY (route, watcher_account_id, board_id, choice_id);


--
-- Name: reaction_contribution reaction_contribution_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.reaction_contribution
    ADD CONSTRAINT reaction_contribution_pkey PRIMARY KEY (route, target_id, actor_account_id, is_vote);


--
-- Name: reaction_count reaction_count_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.reaction_count
    ADD CONSTRAINT reaction_count_pkey PRIMARY KEY (route, target_id, source_partition, kind);


--
-- Name: reaction_liked_version reaction_liked_version_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.reaction_liked_version
    ADD CONSTRAINT reaction_liked_version_pkey PRIMARY KEY (route, actor_account_id);


--
-- Name: reaction reaction_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.reaction
    ADD CONSTRAINT reaction_pkey PRIMARY KEY (route, actor_account_id, target_id, is_vote);


--
-- Name: reaction_projection_baseline reaction_projection_baseline_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.reaction_projection_baseline
    ADD CONSTRAINT reaction_projection_baseline_pkey PRIMARY KEY (source_partition);


--
-- Name: reaction_total reaction_total_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.reaction_total
    ADD CONSTRAINT reaction_total_pkey PRIMARY KEY (route, target_id, kind);


--
-- Name: realm_discovery_contribution realm_discovery_contribution_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_discovery_contribution
    ADD CONSTRAINT realm_discovery_contribution_pkey PRIMARY KEY (route, thread_id);


--
-- Name: realm_discovery_operation realm_discovery_operation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_discovery_operation
    ADD CONSTRAINT realm_discovery_operation_pkey PRIMARY KEY (route, intent, generation);


--
-- Name: realm_subject_candidate realm_subject_candidate_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_candidate
    ADD CONSTRAINT realm_subject_candidate_pkey PRIMARY KEY (route, realm_id, original_id, thread_id);


--
-- Name: realm_subject_census realm_subject_census_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_census
    ADD CONSTRAINT realm_subject_census_pkey PRIMARY KEY (route);


--
-- Name: realm_subject_generation realm_subject_generation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_generation
    ADD CONSTRAINT realm_subject_generation_pkey PRIMARY KEY (route, realm_id);


--
-- Name: realm_subject_identity_work realm_subject_identity_work_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_identity_work
    ADD CONSTRAINT realm_subject_identity_work_pkey PRIMARY KEY (route, source_partition, source_epoch, source_position, event_id);


--
-- Name: realm_subject_pending realm_subject_pending_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_pending
    ADD CONSTRAINT realm_subject_pending_pkey PRIMARY KEY (route, thread_id);


--
-- Name: realm_subject_repair realm_subject_repair_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_repair
    ADD CONSTRAINT realm_subject_repair_pkey PRIMARY KEY (singleton);


--
-- Name: realm_subject_scope_event realm_subject_scope_event_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_scope_event
    ADD CONSTRAINT realm_subject_scope_event_pkey PRIMARY KEY (route, scope_kind, scope_id, source_partition, source_epoch, source_position, event_id);


--
-- Name: realm_subject_scope_state realm_subject_scope_state_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_scope_state
    ADD CONSTRAINT realm_subject_scope_state_pkey PRIMARY KEY (route, scope_kind, scope_id);


--
-- Name: realm_subject_sweep_state realm_subject_sweep_state_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_sweep_state
    ADD CONSTRAINT realm_subject_sweep_state_pkey PRIMARY KEY (singleton);


--
-- Name: realm_subject_thread_fence realm_subject_thread_fence_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_subject_thread_fence
    ADD CONSTRAINT realm_subject_thread_fence_pkey PRIMARY KEY (route, realm_id, thread_id);


--
-- Name: report_assignment report_assignment_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_assignment
    ADD CONSTRAINT report_assignment_pkey PRIMARY KEY (route, account_id, report_id);


--
-- Name: report_locator_coverage report_locator_coverage_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_locator_coverage
    ADD CONSTRAINT report_locator_coverage_pkey PRIMARY KEY (route);


--
-- Name: report_locator_cut report_locator_cut_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_locator_cut
    ADD CONSTRAINT report_locator_cut_pkey PRIMARY KEY (partition_no);


--
-- Name: report_locator_installed report_locator_installed_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_locator_installed
    ADD CONSTRAINT report_locator_installed_pkey PRIMARY KEY (route, source_partition);


--
-- Name: report_locator_pending report_locator_pending_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_locator_pending
    ADD CONSTRAINT report_locator_pending_pkey PRIMARY KEY (partition_no, report_id);


--
-- Name: report_outcome_delivery report_outcome_delivery_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_outcome_delivery
    ADD CONSTRAINT report_outcome_delivery_pkey PRIMARY KEY (route, recipient_id, report_id);


--
-- Name: report_outcome_work report_outcome_work_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_outcome_work
    ADD CONSTRAINT report_outcome_work_pkey PRIMARY KEY (route, decision_id);


--
-- Name: report report_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report
    ADD CONSTRAINT report_pkey PRIMARY KEY (route, report_id);


--
-- Name: report_reporter report_reporter_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_reporter
    ADD CONSTRAINT report_reporter_pkey PRIMARY KEY (route, reporter_account_id, report_id);


--
-- Name: report_target report_target_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_target
    ADD CONSTRAINT report_target_pkey PRIMARY KEY (route, target_kind, target_id, report_route, report_id);


--
-- Name: report_triage report_triage_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_triage
    ADD CONSTRAINT report_triage_pkey PRIMARY KEY (route, report_id, revision);


--
-- Name: retention_pass retention_pass_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.retention_pass
    ADD CONSTRAINT retention_pass_pkey PRIMARY KEY (family);


--
-- Name: review_census_contribution review_census_contribution_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_census_contribution
    ADD CONSTRAINT review_census_contribution_pkey PRIMARY KEY (route, thread_id);


--
-- Name: review_census_episode review_census_episode_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_census_episode
    ADD CONSTRAINT review_census_episode_pkey PRIMARY KEY (route, thread_id, source_version);


--
-- Name: review_census_installation review_census_installation_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_census_installation
    ADD CONSTRAINT review_census_installation_pkey PRIMARY KEY (route);


--
-- Name: review_census_source_frontier review_census_source_frontier_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_census_source_frontier
    ADD CONSTRAINT review_census_source_frontier_pkey PRIMARY KEY (route);


--
-- Name: review_discovery_change review_discovery_change_partition_no_position_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_discovery_change
    ADD CONSTRAINT review_discovery_change_partition_no_position_key UNIQUE (partition_no, "position");


--
-- Name: review_discovery_change review_discovery_change_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_discovery_change
    ADD CONSTRAINT review_discovery_change_pkey PRIMARY KEY (route, thread_id, origin_id);


--
-- Name: review_discovery_dependency review_discovery_dependency_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_discovery_dependency
    ADD CONSTRAINT review_discovery_dependency_pkey PRIMARY KEY (route, thread_id, gate_kind, gate_key);


--
-- Name: review_discovery_frontier review_discovery_frontier_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_discovery_frontier
    ADD CONSTRAINT review_discovery_frontier_pkey PRIMARY KEY (route);


--
-- Name: review_discovery_work review_discovery_work_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_discovery_work
    ADD CONSTRAINT review_discovery_work_pkey PRIMARY KEY (route, id);


--
-- Name: review_question_locator review_question_locator_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_question_locator
    ADD CONSTRAINT review_question_locator_pkey PRIMARY KEY (route, thread_id, question_id);


--
-- Name: revision_disclosure revision_disclosure_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.revision_disclosure
    ADD CONSTRAINT revision_disclosure_pkey PRIMARY KEY (route, disclosure_id);


--
-- Name: revision_disclosure revision_disclosure_route_operation_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.revision_disclosure
    ADD CONSTRAINT revision_disclosure_route_operation_id_key UNIQUE (route, operation_id);


--
-- Name: revision revision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.revision
    ADD CONSTRAINT revision_pkey PRIMARY KEY (route, revision_id);


--
-- Name: revision revision_route_thread_id_post_id_revision_id_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.revision
    ADD CONSTRAINT revision_route_thread_id_post_id_revision_id_key UNIQUE (route, thread_id, post_id, revision_id);


--
-- Name: source_fences source_fences_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.source_fences
    ADD CONSTRAINT source_fences_pkey PRIMARY KEY (route, source, external_id, field_group);


--
-- Name: subject_reactor subject_reactor_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.subject_reactor
    ADD CONSTRAINT subject_reactor_pkey PRIMARY KEY (route, subject_id, actor_account_id, is_vote);


--
-- Name: subject_report_action subject_report_action_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.subject_report_action
    ADD CONSTRAINT subject_report_action_pkey PRIMARY KEY (route, subject_id);


--
-- Name: subject_review_summary subject_review_summary_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.subject_review_summary
    ADD CONSTRAINT subject_review_summary_pkey PRIMARY KEY (route, place_id, subject_id);


--
-- Name: subject_thread subject_thread_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.subject_thread
    ADD CONSTRAINT subject_thread_pkey PRIMARY KEY (route, subject_id, thread_id);


--
-- Name: thread thread_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.thread
    ADD CONSTRAINT thread_pkey PRIMARY KEY (route, thread_id);


--
-- Name: thread_read_frontier thread_read_frontier_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.thread_read_frontier
    ADD CONSTRAINT thread_read_frontier_pkey PRIMARY KEY (route, account_id, version);


--
-- Name: thread_reading_position thread_reading_position_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.thread_reading_position
    ADD CONSTRAINT thread_reading_position_pkey PRIMARY KEY (route, account_id, row_id);


--
-- Name: thread_watch thread_watch_identity_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.thread_watch
    ADD CONSTRAINT thread_watch_identity_key UNIQUE (route, thread_id, watcher_account_id);


--
-- Name: thread_watch_notice_work thread_watch_notice_work_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.thread_watch_notice_work
    ADD CONSTRAINT thread_watch_notice_work_pkey PRIMARY KEY (route, source_id);


--
-- Name: thread_watch thread_watch_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.thread_watch
    ADD CONSTRAINT thread_watch_pkey PRIMARY KEY (route, watch_id);


--
-- Name: video_decision video_decision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_decision
    ADD CONSTRAINT video_decision_pkey PRIMARY KEY (package_id, revision);


--
-- Name: video_directory video_directory_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_directory
    ADD CONSTRAINT video_directory_pkey PRIMARY KEY (subject_id, package_id);


--
-- Name: video_job video_job_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_job
    ADD CONSTRAINT video_job_pkey PRIMARY KEY (package_id);


--
-- Name: video_part video_part_package_id_name_key; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_part
    ADD CONSTRAINT video_part_package_id_name_key UNIQUE (package_id, name);


--
-- Name: video_part video_part_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_part
    ADD CONSTRAINT video_part_pkey PRIMARY KEY (package_id, part_index, track_id);


--
-- Name: video_playlist video_playlist_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_playlist
    ADD CONSTRAINT video_playlist_pkey PRIMARY KEY (package_id, name);


--
-- Name: video_publication video_publication_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_publication
    ADD CONSTRAINT video_publication_pkey PRIMARY KEY (id);


--
-- Name: video_submission video_submission_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_submission
    ADD CONSTRAINT video_submission_pkey PRIMARY KEY (id);


--
-- Name: video_timeline video_timeline_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_timeline
    ADD CONSTRAINT video_timeline_pkey PRIMARY KEY (subject_id, id);


--
-- Name: video_work_decision video_work_decision_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_work_decision
    ADD CONSTRAINT video_work_decision_pkey PRIMARY KEY (id);


--
-- Name: video_work_policy video_work_policy_pkey; Type: CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_work_policy
    ADD CONSTRAINT video_work_policy_pkey PRIMARY KEY (subject_id);


--
-- Name: account_erasure_job; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX account_erasure_job ON content.account_erasure_progress USING btree (job_id);


--
-- Name: author_item_draft_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX author_item_draft_page_idx ON content.author_item USING btree (route, author_account_id, created_at DESC, item_id) INCLUDE (thread_id, draft_revision_id, draft_language) WHERE ((item_kind = 'post'::text) AND (draft_state = 'draft'::text));


--
-- Name: author_item_hosted_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX author_item_hosted_page_idx ON content.author_item USING btree (route, author_account_id, created_at DESC, item_id) INCLUDE (thread_id) WHERE ((item_kind = 'post'::text) AND hosted_catalogue AND (route <> ((get_byte(uuid_send(item_id), 10) * 256) + get_byte(uuid_send(item_id), 11))));


--
-- Name: author_item_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX author_item_page_idx ON content.author_item USING btree (route, author_account_id, item_kind, thread_kind, created_at DESC, item_id);


--
-- Name: author_item_post_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX author_item_post_page_idx ON content.author_item USING btree (route, author_account_id, created_at DESC, item_id) WHERE (item_kind = 'post'::text);


--
-- Name: authored_field_erasure_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX authored_field_erasure_owner ON content.authored_field USING btree (author_account_id, route, id) WHERE (author_account_id IS NOT NULL);


--
-- Name: benchmark_active; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_active ON content.benchmark_version USING btree (owner_id, id DESC) WHERE (deleted_at IS NULL);


--
-- Name: benchmark_author; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_author ON content.benchmark_entry USING btree (author_id, version_id, id);


--
-- Name: benchmark_model; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_model ON content.benchmark_entry USING btree (release_id, version_id DESC, id DESC) WHERE ((state = 'ready'::text) AND (opponent_id IS NULL));


--
-- Name: benchmark_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_owner ON content.benchmark_version USING btree (owner_id, id DESC);


--
-- Name: benchmark_public; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_public ON content.benchmark_version USING btree (id DESC) WHERE (public AND (deleted_at IS NULL));


--
-- Name: benchmark_report_active; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_report_active ON content.benchmark_report USING btree (owner_id, id DESC) WHERE (deleted_at IS NULL);


--
-- Name: benchmark_report_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_report_owner ON content.benchmark_report USING btree (owner_id, id DESC);


--
-- Name: benchmark_report_public; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_report_public ON content.benchmark_report USING btree (id DESC) WHERE (public AND (deleted_at IS NULL));


--
-- Name: benchmark_report_releases; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_report_releases ON content.benchmark_report USING gin (((evidence -> 'results'::text)) jsonb_path_ops);


--
-- Name: benchmark_report_subject; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_report_subject ON content.benchmark_report USING btree (subject_id, id DESC) WHERE (deleted_at IS NULL);


--
-- Name: benchmark_respondent; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_respondent ON content.benchmark_response USING btree (account_id, version_id, target_id, task);


--
-- Name: benchmark_sponsor_account; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_sponsor_account ON content.benchmark_sponsor_call USING btree (account_id, id) WHERE (account_id IS NOT NULL);


--
-- Name: benchmark_sponsor_held; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_sponsor_held ON content.benchmark_sponsor_call USING btree (id) WHERE (state = 'held'::text);


--
-- Name: benchmark_sponsor_operator; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_sponsor_operator ON content.benchmark_sponsor_call USING btree (operator_id, id) WHERE (operator_id IS NOT NULL);


--
-- Name: benchmark_stalled; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_stalled ON content.benchmark_entry USING btree (started_at) WHERE (state = 'running'::text);


--
-- Name: benchmark_subject; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_subject ON content.benchmark_version USING btree (subject_id, id DESC) WHERE (deleted_at IS NULL);


--
-- Name: benchmark_waiting; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX benchmark_waiting ON content.benchmark_entry USING btree (created_at, id) WHERE ((state = 'pending'::text) AND (deleted_at IS NULL));


--
-- Name: blog_article_author_desk; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_article_author_desk ON content.blog_article USING btree (author_id, route, page_id, removed, updated_at DESC, article_id DESC);


--
-- Name: blog_article_desk; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_article_desk ON content.blog_article USING btree (route, page_id, removed, updated_at DESC, article_id DESC);


--
-- Name: blog_comment_article; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_comment_article ON content.blog_comment USING btree (route, page_id, article_id);


--
-- Name: blog_comment_author; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_comment_author ON content.blog_comment USING btree (author_id, route, page_id, comment_id);


--
-- Name: blog_comment_moderation; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_comment_moderation ON content.blog_comment USING btree (route, page_id, created_at DESC, comment_id DESC);


--
-- Name: blog_comment_visible; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_comment_visible ON content.blog_comment USING btree (route, page_id, article_id, created_at DESC, comment_id DESC) WHERE (NOT hidden);


--
-- Name: blog_release_entries; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_release_entries ON content.blog_release USING btree (route, page_id, published_at DESC, article_id DESC, starts_at DESC) WHERE (visibility = 'public'::text);


--
-- Name: blog_release_slots; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX blog_release_slots ON content.blog_release USING btree (route, page_id, article_id, ((ends_at IS NULL)));


--
-- Name: blog_release_stamp; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_release_stamp ON content.blog_release USING btree (route, page_id, starts_at DESC, article_id DESC);


--
-- Name: blog_revision_editor; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_revision_editor ON content.blog_revision USING btree (editor_id, route, page_id, article_id, revision_id);


--
-- Name: blog_revision_history; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX blog_revision_history ON content.blog_revision USING btree (route, page_id, article_id, created_at DESC, revision_id DESC);


--
-- Name: board_discussion_activity_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_discussion_activity_idx ON content.publication_policy_thread USING btree (route, board_id, last_activity_at DESC, thread_id DESC) WHERE (published_at IS NOT NULL);


--
-- Name: board_global_directory_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_global_directory_page ON content.publication_policy USING btree (route, board_id) WHERE ((realm_id IS NULL) AND (visibility = 'published'::text));


--
-- Name: board_global_directory_purpose_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_global_directory_purpose_page ON content.publication_policy USING btree (purpose, route, board_id) WHERE ((realm_id IS NULL) AND (visibility = 'published'::text));


--
-- Name: board_report_candidate_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_report_candidate_page_idx ON content.publication_report_candidate USING btree (route, board_id, created_at DESC, report_id DESC) INCLUDE (report_route, target_kind, target_id);


--
-- Name: board_slow_actor_key_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_slow_actor_key_idx ON content.publication_slow_actor USING btree (actor_key, route, board_id);


--
-- Name: board_slow_actor_no_post_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_slow_actor_no_post_idx ON content.publication_slow_actor USING btree (route, board_id, actor_key) WHERE (posted_at IS NULL);


--
-- Name: board_slow_actor_retention_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_slow_actor_retention_idx ON content.publication_slow_actor USING btree (posted_at, route, board_id, actor_key);


--
-- Name: board_slow_permit_actor_key_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_slow_permit_actor_key_idx ON content.publication_slow_permit USING btree (actor_key, route, board_id, command_key);


--
-- Name: board_slow_permit_one_active_actor_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX board_slow_permit_one_active_actor_idx ON content.publication_slow_permit USING btree (route, board_id, actor_key) WHERE (state = ANY (ARRAY['reserved'::text, 'in_flight'::text, 'reconciling'::text]));


--
-- Name: board_slow_permit_recovery_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_slow_permit_recovery_idx ON content.publication_slow_permit USING btree (updated_at, route, board_id, actor_key, command_key) WHERE (state = ANY (ARRAY['reserved'::text, 'in_flight'::text, 'reconciling'::text]));


--
-- Name: board_slow_permit_retention_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_slow_permit_retention_idx ON content.publication_slow_permit USING btree (completed_at, route, board_id, actor_key, command_key) WHERE (state = ANY (ARRAY['complete'::text, 'cancelled'::text, 'pruning'::text]));


--
-- Name: board_thread_active_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_thread_active_page_idx ON content.publication_policy_thread USING btree (route, board_id, active_rank DESC, thread_id);


--
-- Name: board_thread_hot_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_thread_hot_page_idx ON content.publication_policy_thread USING btree (route, board_id, hot_rank DESC, thread_id);


--
-- Name: board_thread_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_thread_page_idx ON content.publication_policy_thread USING btree (route, board_id, created_at, thread_id);


--
-- Name: board_thread_pin_position_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX board_thread_pin_position_idx ON content.publication_policy_thread USING btree (route, board_id, pin_slot) INCLUDE (thread_id) WHERE (pin_slot IS NOT NULL);


--
-- Name: board_thread_publication_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_thread_publication_idx ON content.publication_policy_thread USING btree (route, board_id, published_at, thread_id) WHERE (published_at IS NOT NULL);


--
-- Name: board_thread_rank_refresh_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_thread_rank_refresh_idx ON content.publication_policy_thread USING btree (route, rank_refreshed_at, board_id, thread_id) WHERE (active_rank <> (0)::double precision);


--
-- Name: board_watch_account_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_watch_account_idx ON content.publication_watch USING btree (route, watcher_account_id, created_at, watch_id) INCLUDE (board_id, revision, choice_ids) WHERE watching;


--
-- Name: board_watch_choice_fanout_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_watch_choice_fanout_idx ON content.publication_watch_choice USING btree (board_id, choice_id, enrolled_at, watch_id) INCLUDE (route, watcher_account_id);


--
-- Name: board_watch_fanout_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_watch_fanout_idx ON content.publication_watch USING btree (board_id, created_at, watch_id) INCLUDE (route, watcher_account_id) WHERE (watching AND (cardinality(choice_ids) = 0));


--
-- Name: board_watch_notice_retention_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_watch_notice_retention_due ON content.publication_watch_notice_work USING btree (published_at, route);


--
-- Name: board_watch_notice_work_expire_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX board_watch_notice_work_expire_idx ON content.publication_watch_notice_work USING btree (route, published_at, post_id);


--
-- Name: catalogue_report_candidate_kind_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX catalogue_report_candidate_kind_page_idx ON content.catalogue_report_candidate USING btree (route, target_kind, created_at DESC, report_id DESC) INCLUDE (report_route, subject_id);


--
-- Name: catalogue_report_candidate_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX catalogue_report_candidate_page_idx ON content.catalogue_report_candidate USING btree (route, created_at DESC, report_id DESC) INCLUDE (report_route, subject_id);


--
-- Name: classification_pending_board_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX classification_pending_board_idx ON content.classification_pending USING btree (board_id, thread_id);


--
-- Name: classification_pending_due_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX classification_pending_due_idx ON content.classification_pending USING btree (thread_id, board_id);


--
-- Name: community_poll_ballot_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX community_poll_ballot_erasure ON content.community_poll_ballot USING btree (account_id, route, thread_id);


--
-- Name: community_poll_public_directory; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX community_poll_public_directory ON content.community_poll USING btree (realm_id, directory_ends_at DESC, thread_id DESC) WHERE ((realm_id IS NOT NULL) AND directory_published AND (question IS NOT NULL));


--
-- Name: conversation_active; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_active ON content.conversation USING btree (route, owner_account_id, conversation_id) WHERE (deleted_at IS NULL);


--
-- Name: conversation_activity_board_frontier_pending_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_activity_board_frontier_pending_idx ON content.conversation_activity_board_frontier USING btree (route, board_id) WHERE (NOT complete);


--
-- Name: conversation_activity_board_members; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_activity_board_members ON content.thread USING btree (board_id, thread_id) INCLUDE (route);


--
-- Name: conversation_activity_live_prefix_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_activity_live_prefix_idx ON content.conversation_activity_episode USING btree (route, thread_id, contributed_at DESC, post_id DESC) INCLUDE (opening) WHERE (native_eligible AND (contributed_at IS NOT NULL));


--
-- Name: conversation_activity_opening_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX conversation_activity_opening_idx ON content.conversation_activity_episode USING btree (route, thread_id) WHERE opening;


--
-- Name: conversation_activity_pending_time_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_activity_pending_time_idx ON content.conversation_activity_episode USING btree (repair_pending_since, route, thread_id) WHERE (opening AND (repair_pending_since IS NOT NULL));


--
-- Name: conversation_activity_public_latest_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_activity_public_latest_idx ON content.conversation_activity_episode USING btree (route, thread_id, included_generation, contributed_at DESC, post_id DESC) WHERE (included_generation IS NOT NULL);


--
-- Name: conversation_activity_public_post_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_activity_public_post_page_idx ON content.post USING btree (route, thread_id, created_at, post_id) WHERE ((availability = 'available'::text) AND (visibility = 'published'::text) AND (NOT author_erased));


--
-- Name: conversation_activity_repair_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_activity_repair_idx ON content.conversation_activity_episode USING btree (route, thread_id, post_id) WHERE (opening AND (coverage_state = ANY (ARRAY['uncovered'::text, 'repairing'::text])));


--
-- Name: conversation_notice_mute_active_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX conversation_notice_mute_active_idx ON content.conversation_notice_mute USING btree (route, account_id, mute_id) WHERE (unmuted_at IS NULL);


--
-- Name: conversation_notice_mute_due_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_notice_mute_due_idx ON content.conversation_notice_mute USING btree (unmuted_at, route) WHERE (unmuted_at IS NOT NULL);


--
-- Name: conversation_notice_mute_expire_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_notice_mute_expire_idx ON content.conversation_notice_mute USING btree (route, unmuted_at, account_id, thread_id) WHERE (unmuted_at IS NOT NULL);


--
-- Name: conversation_owned; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_owned ON content.conversation USING btree (route, owner_account_id, conversation_id);


--
-- Name: conversation_subject_public; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX conversation_subject_public ON content.conversation_subject USING btree (public_id);


--
-- Name: discussion_link_canonical; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX discussion_link_canonical ON content.discussion_link USING btree (route, realm_id, source_id) WHERE duplicate;


--
-- Name: discussion_link_duplicates; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX discussion_link_duplicates ON content.discussion_link USING btree (route, realm_id, target_id) WHERE duplicate;


--
-- Name: discussion_link_pair; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX discussion_link_pair ON content.discussion_link USING btree (route, realm_id, LEAST(source_id, target_id), GREATEST(source_id, target_id));


--
-- Name: discussion_link_reverse; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX discussion_link_reverse ON content.discussion_link USING btree (route, realm_id, target_id, source_id);


--
-- Name: discussion_list_active; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX discussion_list_active ON content.discussion_list USING btree (route, account_id, slot) WHERE (deletion_id IS NULL);


--
-- Name: discussion_reply_activity_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX discussion_reply_activity_idx ON content.post USING btree (route, thread_id, COALESCE(published_from_draft_at, created_at) DESC, post_id DESC) WHERE ((availability = 'available'::text) AND (visibility = ANY (ARRAY['published'::text, 'protected'::text])));


--
-- Name: discussion_view_active_name; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX discussion_view_active_name ON content.discussion_view USING btree (route, account_id, name) WHERE (NOT trashed);


--
-- Name: discussion_view_active_slot; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX discussion_view_active_slot ON content.discussion_view USING btree (route, account_id, slot) WHERE (NOT trashed);


--
-- Name: discussion_view_alert_fanout; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX discussion_view_alert_fanout ON content.discussion_view_alert USING btree (board_id, signal, anchor_id, enrolled_at, view_id) INCLUDE (route, account_id);


--
-- Name: drive_active_workspace; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_active_workspace ON content.drive_node USING btree (workspace, id) WHERE (trashed_at IS NULL);


--
-- Name: drive_attached; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_attached ON content.drive_version USING btree (file_id, id) WHERE (state <> 'withdrawn'::text);


--
-- Name: drive_busy; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_busy ON content.drive_version USING btree (resource_id, id) WHERE (state = ANY (ARRAY['staged'::text, 'removing'::text]));


--
-- Name: drive_due_home; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_due_home ON content.drive_version USING btree (((route >> 4)), due, id) WHERE (due IS NOT NULL);


--
-- Name: drive_links_file; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_links_file ON content.drive_link USING btree (owner_id, node_id, id);


--
-- Name: drive_links_node; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_links_node ON content.drive_link USING btree (node_id, id);


--
-- Name: drive_links_version; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_links_version ON content.drive_link USING btree (version_id, id);


--
-- Name: drive_listing; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_listing ON content.drive_node USING btree (workspace, COALESCE(parent_id, workspace), ((kind = 'file'::text)), lower(name) COLLATE "C", id) WHERE (trashed_at IS NULL);


--
-- Name: drive_modified; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_modified ON content.drive_node USING btree (workspace, COALESCE(parent_id, workspace), modified_at, id) WHERE (trashed_at IS NULL);


--
-- Name: drive_parent; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_parent ON content.drive_node USING btree (parent_id, id) WHERE (trashed_at IS NULL);


--
-- Name: drive_principal; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_principal ON content.drive_link USING btree (principal_id, id) WHERE (principal_id IS NOT NULL);


--
-- Name: drive_received; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_received ON content.drive_link USING btree (recipient_id, id) WHERE (recipient_id IS NOT NULL);


--
-- Name: drive_releases; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_releases ON content.drive_link USING btree (state, id) WHERE (kind = 'release'::text);


--
-- Name: drive_reviewer; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_reviewer ON content.drive_link USING btree (reviewer_id, id) WHERE (reviewer_id IS NOT NULL);


--
-- Name: drive_search; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_search ON content.drive_node USING btree (workspace, lower(name) COLLATE "C", id) WHERE (trashed_at IS NULL);


--
-- Name: drive_sent; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_sent ON content.drive_link USING btree (owner_id, id);


--
-- Name: drive_sibling_name; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX drive_sibling_name ON content.drive_node USING btree (workspace, parent_id, lower(name)) NULLS NOT DISTINCT WHERE (trashed_at IS NULL);


--
-- Name: drive_size; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_size ON content.drive_node USING btree (workspace, COALESCE(parent_id, workspace), head_bytes, id) WHERE (trashed_at IS NULL);


--
-- Name: drive_trash; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_trash ON content.drive_node USING btree (withdrawn_by, workspace, trashed_at, id) WHERE (trashed_at IS NOT NULL);


--
-- Name: drive_upload_parent; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_upload_parent ON content.drive_version USING btree (parent_id, id) WHERE (state = 'staged'::text);


--
-- Name: drive_uploads; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_uploads ON content.drive_version USING btree (owner_id, id) WHERE (state = 'staged'::text);


--
-- Name: drive_version_digest; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_version_digest ON content.drive_version USING btree (file_id, sha256) WHERE (state = 'ready'::text);


--
-- Name: drive_version_expiry; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_version_expiry ON content.drive_version USING btree (due, id) WHERE (due IS NOT NULL);


--
-- Name: drive_version_file; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_version_file ON content.drive_version USING btree (file_id, id);


--
-- Name: drive_version_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_version_owner ON content.drive_version USING btree (owner_id, id) WHERE (owner_id IS NOT NULL);


--
-- Name: drive_version_role; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_version_role ON content.drive_version USING btree (contributor_id, id) WHERE (contributor_id IS NOT NULL);


--
-- Name: drive_versions; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_versions ON content.drive_version USING btree (file_id, state, id);


--
-- Name: drive_withdrawn_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_withdrawn_owner ON content.drive_node USING btree (withdrawn_by, id) WHERE (withdrawn_by IS NOT NULL);


--
-- Name: drive_workspace; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX drive_workspace ON content.drive_node USING btree (workspace, id);


--
-- Name: external_contribution_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX external_contribution_page ON content.external_contribution_item USING btree (route, source_id, post_id DESC);


--
-- Name: favorite_created_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX favorite_created_idx ON content.favorite USING btree (route, account_id, created_at, favorite_id) WHERE (deleted_at IS NULL);


--
-- Name: favorite_ranked_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX favorite_ranked_idx ON content.favorite USING btree (route, account_id, ranked_at, favorite_id) WHERE (deleted_at IS NULL);


--
-- Name: favorite_record_audience_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX favorite_record_audience_page ON content.favorite USING btree (route, account_id, audience, created_at, favorite_id) WHERE (deleted_at IS NULL);


--
-- Name: favorite_target_key; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX favorite_target_key ON content.favorite USING btree (route, account_id, target_family, target_id) WHERE (deleted_at IS NULL);


--
-- Name: feed_activity_expiry; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX feed_activity_expiry ON content.feed_activity USING btree (partition_no, occurred_at, route, target_type, target_id, activity_id);


--
-- Name: feed_activity_fanout_due; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX feed_activity_fanout_due ON content.feed_activity USING btree (fanout_due_at, fanout_ticket) WHERE (fanout_due_at IS NOT NULL);


--
-- Name: feed_activity_recent; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX feed_activity_recent ON content.feed_activity USING btree (route, target_type, target_id, occurred_at DESC, activity_id DESC);


--
-- Name: feed_activity_retention_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX feed_activity_retention_due ON content.feed_activity USING btree (occurred_at, partition_no);


--
-- Name: feed_inbox_expiry; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX feed_inbox_expiry ON content.feed_inbox USING btree (partition_no, occurred_at, route, account_id, activity_id);


--
-- Name: feed_inbox_recent; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX feed_inbox_recent ON content.feed_inbox USING btree (route, account_id, occurred_at DESC, activity_id DESC);


--
-- Name: feed_inbox_retention_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX feed_inbox_retention_due ON content.feed_inbox USING btree (occurred_at, partition_no);


--
-- Name: file_binding_contributor; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_binding_contributor ON content.file_binding USING btree (contributor_id, route, source, id) WHERE (contributor_id IS NOT NULL);


--
-- Name: file_binding_resource; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_binding_resource ON content.file_binding USING btree (route, category, resource_id, source, id);


--
-- Name: file_charge_account; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_charge_account ON content.file_charge_policy USING btree (scope_id) WHERE (scope = 'account'::text);


--
-- Name: file_object_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_object_due ON content.file_object USING btree (due, id) WHERE (due IS NOT NULL);


--
-- Name: file_object_home_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_object_home_due ON content.file_object USING btree (((route >> 4)), due, id) WHERE (due IS NOT NULL);


--
-- Name: file_object_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_object_owner ON content.file_object USING btree (owner_id, id) WHERE (owner_id IS NOT NULL);


--
-- Name: file_policy_account; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_policy_account ON content.file_policy_rule USING btree (account_id, category) WHERE (account_id IS NOT NULL);


--
-- Name: file_reprice_account; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_reprice_account ON content.file_resource USING btree (owner_id, category, serial_id) WHERE (owner_kind = 'account'::text);


--
-- Name: file_reprice_batch; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_reprice_batch ON content.file_resource USING btree (undo_batch, category, serial_id) WHERE ((owner_kind = 'account'::text) AND (undo_batch IS NOT NULL));


--
-- Name: file_reprice_batch_account; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_reprice_batch_account ON content.file_resource USING btree (undo_batch, owner_id, category, serial_id) WHERE ((owner_kind = 'account'::text) AND (undo_batch IS NOT NULL));


--
-- Name: file_reprice_category; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_reprice_category ON content.file_resource USING btree (category, serial_id) WHERE (owner_kind = 'account'::text);


--
-- Name: file_resource_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_resource_erasure ON content.file_resource USING btree (owner_kind, owner_id);


--
-- Name: file_resource_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX file_resource_owner ON content.file_resource USING btree (owner_kind, owner_id, category, resource_id, route) WHERE (visible AND ((files > 0) OR (reserved_files > 0) OR (reserved_bytes > 0)));


--
-- Name: hosted_catalogue_subject_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_catalogue_subject_page_idx ON content.hosted_catalogue_subject USING btree (route, subject_id, catalogue_id) WHERE active;


--
-- Name: hosted_chapter_language_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_chapter_language_page ON content.hosted_chapter_language_key USING btree (route, catalogue_id, occurrence_id, draft_start, first_version, language);


--
-- Name: hosted_chapter_language_snapshot_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_chapter_language_snapshot_page ON content.hosted_chapter_language_snapshot USING btree (route, catalogue_id, namespace_id, occurrence_id, first_version, language);


--
-- Name: hosted_chapter_language_target; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_chapter_language_target ON content.hosted_chapter_language_binding USING btree (((target ->> 'postId'::text)), ((target ->> 'revisionId'::text)), route, catalogue_id, occurrence_id, language, version) WHERE (target IS NOT NULL);


--
-- Name: hosted_manuscript_counted; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX hosted_manuscript_counted ON content.hosted_manuscript_pin USING btree (route, catalogue_id, selection_id, document_id) WHERE counted;


--
-- Name: hosted_manuscript_eligible; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_manuscript_eligible ON content.hosted_manuscript_pin USING btree (route, catalogue_id, selection_id, document_id, revision_id) WHERE ((uses > 0) AND (NOT restricted));


--
-- Name: hosted_manuscript_pin_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_manuscript_pin_erasure ON content.hosted_manuscript_pin USING btree (route, catalogue_id, document_id, revision_id, selection_id);


--
-- Name: hosted_occurrence_child_depth_asof; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_occurrence_child_depth_asof ON content.hosted_occurrence_state_version USING btree (route, catalogue_id, generation_id, parent_occurrence_id, COALESCE(subtree_height, content.hosted_occurrence_subtree_height(occurrence_state)) DESC, occurrence_id, sequence DESC) WHERE ((NOT is_deleted) AND (COALESCE(subtree_height, content.hosted_occurrence_subtree_height(occurrence_state)) IS NOT NULL));


--
-- Name: hosted_occurrence_state_asof; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_occurrence_state_asof ON content.hosted_occurrence_state_version USING btree (route, catalogue_id, generation_id, occurrence_id, sequence DESC);


--
-- Name: hosted_order_node_asof; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_order_node_asof ON content.hosted_order_node_version USING btree (route, catalogue_id, generation_id, index_kind, node_id, sequence DESC);


--
-- Name: hosted_post_census_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_post_census_idx ON content.hosted_catalogue USING btree (route, catalogue_id) WHERE (thread_id IS NOT NULL);


--
-- Name: hosted_publication_activation_state_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_publication_activation_state_idx ON content.hosted_publication_activation USING btree (route, catalogue_id, state, stage_id);


--
-- Name: hosted_publication_retention_pending_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_publication_retention_pending_due ON content.hosted_publication_retention_pending USING btree (available_at, route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_active_ordered_generation; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_publication_staging_active_ordered_generation ON content.hosted_publication_staging USING btree (route, catalogue_id, source_ordered_generation_id) WHERE (status <> ALL (ARRAY['cancelled'::text, 'expired'::text, 'failed'::text]));


--
-- Name: hosted_publication_staging_candidate_parent; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_publication_staging_candidate_parent ON content.hosted_publication_staging_candidate USING btree (route, catalogue_id, stage_id, parent_id);


--
-- Name: hosted_publication_staging_candidate_target; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_publication_staging_candidate_target ON content.hosted_publication_staging_candidate USING btree (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256, occurrence_id) WHERE (kind = 'chapter'::text);


--
-- Name: hosted_publication_staging_expiry; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_publication_staging_expiry ON content.hosted_publication_staging USING btree (route, expires_at, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_input_identity; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_publication_staging_input_identity ON content.hosted_publication_staging_input USING btree (route, catalogue_id, stage_id, occurrence_id, input_position);


--
-- Name: hosted_publication_staging_input_pending; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_publication_staging_input_pending ON content.hosted_publication_staging_input USING btree (route, catalogue_id, stage_id, input_position) WHERE (settlement = 'pending'::text);


--
-- Name: hosted_release_candidate; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_release_candidate ON content.hosted_chapter_release USING btree (route, catalogue_id, candidate_generation_id, occurrence_id, candidate_sequence) WHERE (candidate_generation_id IS NOT NULL);


--
-- Name: hosted_release_first; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_release_first ON content.hosted_chapter_release USING btree (route, catalogue_id, occurrence_id, language, released_at);


--
-- Name: hosted_release_language; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_release_language ON content.hosted_chapter_release USING btree (route, catalogue_id, namespace_id, occurrence_id, language) WHERE (namespace_id IS NOT NULL);


--
-- Name: hosted_release_order; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_release_order ON content.hosted_chapter_release USING btree (route, catalogue_id, set_id, language, released_at DESC, occurrence_id DESC);


--
-- Name: hosted_sibling_root_asof; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_sibling_root_asof ON content.hosted_sibling_root_version USING btree (route, catalogue_id, generation_id, parent_is_null, parent_key, sequence DESC) INCLUDE (root_node_id);


--
-- Name: hosted_staging_language_occurrence; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_staging_language_occurrence ON content.hosted_publication_staging_candidate USING btree (route, catalogue_id, stage_id, source_order) WHERE (body_languages IS NOT NULL);


--
-- Name: hosted_structure_revision_history_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_structure_revision_history_idx ON content.hosted_structure_revision USING btree (route, catalogue_id, created_at DESC, revision_id DESC) INCLUDE (kind, source_revision_id);


--
-- Name: hosted_thread_catalogue_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_thread_catalogue_page_idx ON content.hosted_catalogue USING btree (route, thread_id, catalogue_id) WHERE ((thread_id IS NOT NULL) AND (publication_id IS NOT NULL));


--
-- Name: hosted_version_release_candidate_state_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_version_release_candidate_state_idx ON content.hosted_version_release_candidate USING btree (route, catalogue_id, status, stage_id);


--
-- Name: hosted_version_revision_generation_kind; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX hosted_version_revision_generation_kind ON content.hosted_version_revision USING btree (route, catalogue_id, generation_id, revision_kind);


--
-- Name: interactive_author_principal; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_author_principal ON content.interactive_submission USING btree (author_principal_id, approval_id) WHERE (author_principal_id IS NOT NULL);


--
-- Name: interactive_author_queue; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_author_queue ON content.interactive_submission USING btree (author_id, approval_id);


--
-- Name: interactive_author_state; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_author_state ON content.interactive_submission USING btree (author_id, state, approval_id);


--
-- Name: interactive_decision_reviewer; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_decision_reviewer ON content.interactive_decision USING btree (reviewer_id, approval_id, version) WHERE (reviewer_id IS NOT NULL);


--
-- Name: interactive_object_claim; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX interactive_object_claim ON content.interactive_object USING btree (route, package_version_id, part_index) WHERE (state = 'held'::text);


--
-- Name: interactive_object_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_object_due ON content.interactive_object USING btree (((route >> 4)), due, object_id) WHERE (due IS NOT NULL);


--
-- Name: interactive_object_global_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_object_global_due ON content.interactive_object USING btree (due, object_id) WHERE (due IS NOT NULL);


--
-- Name: interactive_object_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_object_owner ON content.interactive_object USING btree (owner_id, object_id);


--
-- Name: interactive_package_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_package_due ON content.interactive_package USING btree (((route >> 4)), expires_at, package_version_id) WHERE (expires_at IS NOT NULL);


--
-- Name: interactive_package_global_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_package_global_due ON content.interactive_package USING btree (expires_at, package_version_id) WHERE (expires_at IS NOT NULL);


--
-- Name: interactive_package_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_package_owner ON content.interactive_package USING btree (owner_id, package_version_id);


--
-- Name: interactive_package_uploads; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_package_uploads ON content.interactive_package USING btree (owner_id, package_version_id) WHERE ((post_id IS NULL) AND (state <> 'cancelled'::text));


--
-- Name: interactive_review_cleanup; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_review_cleanup ON content.interactive_submission USING btree (route, package_version_id, approval_id);


--
-- Name: interactive_review_current; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX interactive_review_current ON content.interactive_submission USING btree (route, package_version_id) WHERE (state = ANY (ARRAY['pending'::text, 'approved'::text]));


--
-- Name: interactive_review_package; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_review_package ON content.interactive_submission USING btree (route, package_version_id, state);


--
-- Name: interactive_review_queue; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_review_queue ON content.interactive_submission USING btree (approval_id);


--
-- Name: interactive_review_reviewer; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_review_reviewer ON content.interactive_submission USING btree (reviewer_id, approval_id) WHERE (reviewer_id IS NOT NULL);


--
-- Name: interactive_review_state; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX interactive_review_state ON content.interactive_submission USING btree (state, approval_id);


--
-- Name: interactive_revision; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX interactive_revision ON content.interactive_submission USING btree (route, thread_id, post_id, revision_id) WHERE (revision_id IS NOT NULL);


--
-- Name: knowledge_document_hold; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_document_hold ON content.knowledge_document USING btree (route, notebook_id, document_id) WHERE legal_hold;


--
-- Name: knowledge_document_subject_source; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_document_subject_source ON content.knowledge_document_subject USING btree (route, document_id);


--
-- Name: knowledge_document_title; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_document_title ON content.knowledge_document USING btree (route, notebook_id, title_key, document_id) WHERE ((deleted_at IS NULL) AND (purge_started_at IS NULL) AND (NOT purge_completed) AND (NOT account_erased));


--
-- Name: knowledge_document_trash_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_document_trash_page ON content.knowledge_document USING btree (route, notebook_id, deleted_at DESC, document_id DESC) WHERE ((deleted_at IS NOT NULL) AND (purge_started_at IS NULL) AND (NOT purge_completed) AND (NOT account_erased));


--
-- Name: knowledge_lifecycle_frontier_pending; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_lifecycle_frontier_pending ON content.knowledge_lifecycle_frontier USING btree (route, notebook_id, root_document_id, parent_placement_id) WHERE (NOT exhausted);


--
-- Name: knowledge_lifecycle_restore_pending; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_lifecycle_restore_pending ON content.knowledge_lifecycle_restore USING btree (route, started_at, root_document_id) WHERE (state = 'running'::text);


--
-- Name: knowledge_memo_active; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_memo_active ON content.knowledge_memo USING btree (route, owner_account_id, captured_at DESC, memo_id DESC) WHERE ((deleted_at IS NULL) AND (purge_started_at IS NULL));


--
-- Name: knowledge_memo_history; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_memo_history ON content.knowledge_memo_revision USING btree (route, memo_id, created_at DESC, revision_id DESC);


--
-- Name: knowledge_memo_incoming; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_memo_incoming ON content.knowledge_memo_relation USING btree (route, owner_account_id, target_id, created_at DESC, relation_id DESC);


--
-- Name: knowledge_memo_outgoing; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_memo_outgoing ON content.knowledge_memo_relation USING btree (route, owner_account_id, source_id, created_at DESC, relation_id DESC);


--
-- Name: knowledge_memo_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX knowledge_memo_owner ON content.knowledge_memo USING btree (route, owner_account_id, memo_id);


--
-- Name: knowledge_memo_pin; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_memo_pin ON content.knowledge_memo USING btree (route, owner_account_id, pinned, captured_at DESC, memo_id DESC) WHERE ((deleted_at IS NULL) AND (purge_started_at IS NULL));


--
-- Name: knowledge_memo_tag_capture; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX knowledge_memo_tag_capture ON content.knowledge_memo_tag USING btree (route, owner_account_id, tag_key, captured_at DESC, memo_id DESC);


--
-- Name: knowledge_memo_task_status; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_memo_task_status ON content.knowledge_memo USING btree (route, owner_account_id, (
CASE
    WHEN (task_open > 0) THEN 'open'::text
    ELSE 'done'::text
END), captured_at DESC, memo_id DESC) WHERE ((deleted_at IS NULL) AND (purge_started_at IS NULL) AND (task_total > 0));


--
-- Name: knowledge_memo_tasks; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_memo_tasks ON content.knowledge_memo USING btree (route, owner_account_id, captured_at DESC, memo_id DESC) WHERE ((deleted_at IS NULL) AND (purge_started_at IS NULL) AND (task_total > 0));


--
-- Name: knowledge_memo_trash; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_memo_trash ON content.knowledge_memo USING btree (route, owner_account_id, deleted_at DESC, memo_id DESC) WHERE ((deleted_at IS NOT NULL) AND (purge_started_at IS NULL));


--
-- Name: knowledge_memo_unheld; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_memo_unheld ON content.knowledge_memo USING btree (route, owner_account_id, memo_id) WHERE (NOT legal_hold);


--
-- Name: knowledge_notebook_erasure_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_notebook_erasure_owner ON content.knowledge_notebook USING btree (route, owner_account_id, notebook_id);


--
-- Name: knowledge_notebook_owner_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_notebook_owner_page ON content.knowledge_notebook USING btree (route, owner_account_id, created_at DESC, notebook_id);


--
-- Name: knowledge_notebook_owner_subject_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_notebook_owner_subject_page ON content.knowledge_notebook USING btree (route, owner_account_id, subject_id, created_at DESC, notebook_id) WHERE (NOT account_erased);


--
-- Name: knowledge_placement_child_height; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_placement_child_height ON content.knowledge_placement USING btree (route, notebook_id, parent_id, subtree_height DESC, placement_id);


--
-- Name: knowledge_placement_children; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_placement_children ON content.knowledge_placement USING btree (route, notebook_id, parent_id, "position", placement_id);


--
-- Name: knowledge_publication_subject_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_publication_subject_page ON content.knowledge_publication USING btree (route, subject_id, published_at DESC, document_id, publication_id);


--
-- Name: knowledge_revision_author_locator; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_revision_author_locator ON content.knowledge_revision USING btree (author_account_id, route, document_id, revision_id) WHERE (author_account_id IS NOT NULL);


--
-- Name: knowledge_revision_history; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_revision_history ON content.knowledge_revision USING btree (route, document_id, created_at DESC, revision_id DESC);


--
-- Name: knowledge_structure_change_history; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_structure_change_history ON content.knowledge_structure_change USING btree (route, notebook_id, revision_number DESC, placement_id);


--
-- Name: knowledge_structure_parent_root_at; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_structure_parent_root_at ON content.knowledge_structure_parent_root USING btree (route, notebook_id, parent_id, revision_number DESC);


--
-- Name: knowledge_table_created; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_table_created ON content.knowledge_table USING btree (route, owner_account_id, created_at DESC, table_id DESC) WHERE (deleted_at IS NULL);


--
-- Name: knowledge_table_unheld; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX knowledge_table_unheld ON content.knowledge_table USING btree (route, owner_account_id, table_id) WHERE (NOT legal_hold);


--
-- Name: manuscript_author; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_author ON content.manuscript USING btree (route, author_account_id, catalogue_id, document_id);


--
-- Name: manuscript_chapters; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_chapters ON content.manuscript USING btree (route, catalogue_id, updated_at DESC, document_id DESC) WHERE (document_id <> catalogue_id);


--
-- Name: manuscript_discovery_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_discovery_page ON content.manuscript_discovery_candidate USING btree (route, title_key, decision_id) WHERE (title_key IS NOT NULL);


--
-- Name: manuscript_exact_decisions; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_exact_decisions ON content.moderation_decision USING btree (route, target_id, manuscript_revision_id, security_revision DESC) WHERE (target_kind = 'manuscript'::text);


--
-- Name: manuscript_history; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_history ON content.manuscript_revision USING btree (route, catalogue_id, document_id, recorded_at DESC, revision_id DESC);


--
-- Name: manuscript_owned_opening_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_owned_opening_idx ON content.manuscript USING btree (route, author_account_id, created_at DESC, catalogue_id) WHERE ((document_id = catalogue_id) AND (availability = 'available'::text) AND (NOT author_erased) AND (visibility = ANY (ARRAY['draft'::text, 'published'::text])));


--
-- Name: manuscript_pending_appeals; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_pending_appeals ON content.moderation_appeal USING btree (route, manuscript_id, created_at DESC, appeal_id DESC) WHERE ((outcome IS NULL) AND (manuscript_id IS NOT NULL) AND (appellant_account_id IS NOT NULL));


--
-- Name: manuscript_pending_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_pending_erasure ON content.manuscript USING btree (route, author_account_id, catalogue_id, document_id) WHERE ((NOT author_erased) OR (availability <> 'erased'::text));


--
-- Name: manuscript_revision_pending_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_revision_pending_erasure ON content.manuscript_revision USING btree (route, catalogue_id, document_id, revision_id) WHERE (availability = 'available'::text);


--
-- Name: manuscript_revision_restriction_live; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX manuscript_revision_restriction_live ON content.manuscript_revision_restriction USING btree (route, revision_id) WHERE (lifted_at IS NULL);


--
-- Name: manuscript_title_editor; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_title_editor ON content.manuscript_revision USING btree (route, catalogue_id, title_editor_id, revision_id) WHERE (title_editor_id IS NOT NULL);


--
-- Name: manuscript_title_locator_book; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_title_locator_book ON content.manuscript_title_locator USING btree (catalogue_id, route, editor_id);


--
-- Name: manuscript_whole_decisions; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX manuscript_whole_decisions ON content.moderation_decision USING btree (route, target_id, security_revision DESC) WHERE ((target_kind = 'manuscript'::text) AND (prior_visibility IS NOT NULL));


--
-- Name: media_blog_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX media_blog_erasure ON content.media USING btree (route, container_id, media_id) WHERE ((purpose = 'blog-image'::text) AND (NOT storage_purged));


--
-- Name: media_collection_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX media_collection_due ON content.media USING btree (created_at, route) WHERE ((claimed_at IS NULL) AND (state = ANY (ARRAY['reserved'::text, 'rejected'::text])) AND (NOT erased) AND (NOT collection_pending));


--
-- Name: media_collection_eligible_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX media_collection_eligible_idx ON content.media USING btree (route, created_at, media_id) WHERE ((claimed_at IS NULL) AND (state = ANY (ARRAY['reserved'::text, 'rejected'::text])) AND (NOT erased) AND (NOT collection_pending));


--
-- Name: media_collection_pending_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX media_collection_pending_idx ON content.media USING btree (route, created_at, media_id) WHERE collection_pending;


--
-- Name: media_cover_reference_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX media_cover_reference_idx ON content.media USING btree (route, media_id) WHERE ((purpose = 'cover'::text) AND (state = 'available'::text) AND (NOT erased) AND (NOT collection_pending) AND (NOT taken_down));


--
-- Name: media_erasure_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX media_erasure_owner ON content.media USING btree (uploader_id, route, media_id) WHERE (uploader_id IS NOT NULL);


--
-- Name: media_manuscript_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX media_manuscript_erasure ON content.media USING btree (route, container_id, claimed_document_id, media_id) WHERE ((purpose = 'manuscript-image'::text) AND (NOT erased));


--
-- Name: media_variant_slot_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX media_variant_slot_idx ON content.media_variant USING btree (route, media_id, ((
CASE format
    WHEN 'avif'::text THEN 0
    ELSE 6
END +
CASE
    WHEN (width < 320) THEN 1
    ELSE array_position(ARRAY[320, 640, 960, 1280, 1920, 2560], width)
END)));


--
-- Name: media_wiki_active; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX media_wiki_active ON content.media USING btree (route, container_id, media_id) WHERE wiki_active;


--
-- Name: moderation_appeal_board_pending_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX moderation_appeal_board_pending_idx ON content.moderation_appeal_board USING btree (route, board_id, created_at DESC, appeal_id DESC) WHERE pending;


--
-- Name: moderation_appeal_erasure_appellant; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX moderation_appeal_erasure_appellant ON content.moderation_appeal USING btree (appellant_account_id, route, appeal_id);


--
-- Name: moderation_appeal_erasure_resolver; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX moderation_appeal_erasure_resolver ON content.moderation_appeal USING btree (resolver_account_id, route, appeal_id);


--
-- Name: moderation_appeal_thread_pending_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX moderation_appeal_thread_pending_idx ON content.moderation_appeal USING btree (route, thread_id, created_at DESC, appeal_id DESC) WHERE ((outcome IS NULL) AND (appellant_account_id IS NOT NULL));


--
-- Name: moderation_decision_board_kind_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX moderation_decision_board_kind_page_idx ON content.moderation_decision_board USING btree (route, board_id, target_kind, decided_at DESC, decision_id DESC) INCLUDE (target_id);


--
-- Name: moderation_decision_board_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX moderation_decision_board_page_idx ON content.moderation_decision_board USING btree (route, board_id, decided_at DESC, decision_id DESC) INCLUDE (target_kind, target_id);


--
-- Name: moderation_decision_erasure_decider; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX moderation_decision_erasure_decider ON content.moderation_decision USING btree (decider_account_id, route, decision_id);


--
-- Name: moderation_directory_reference_realm; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX moderation_directory_reference_realm ON content.moderation_directory_reference USING btree (realm_id, route, board_id);


--
-- Name: music_contributor; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX music_contributor ON content.music_submission USING btree (contributor_principal, id) WHERE (contributor_principal IS NOT NULL);


--
-- Name: music_expiry; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX music_expiry ON content.music_submission USING btree (((route >> 4)), COALESCE(resumed_at, created_at), id) WHERE ((deleted_at IS NULL) AND (state = 'uploading'::text));


--
-- Name: music_mine; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX music_mine ON content.music_submission USING btree (owner_id, id DESC) WHERE (deleted_at IS NULL);


--
-- Name: music_principal; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX music_principal ON content.music_submission USING btree (reviewer_principal, id) WHERE (reviewer_principal IS NOT NULL);


--
-- Name: music_published; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX music_published ON content.music_submission USING btree (id DESC) WHERE ((deleted_at IS NULL) AND (state = 'published'::text));


--
-- Name: music_recording; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX music_recording ON content.music_submission USING btree (recording_id, id DESC) WHERE ((deleted_at IS NULL) AND (state = 'published'::text));


--
-- Name: music_review; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX music_review ON content.music_submission USING btree (id DESC) WHERE ((deleted_at IS NULL) AND (state = 'pending'::text));


--
-- Name: music_reviewer; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX music_reviewer ON content.music_submission USING btree (reviewed_by, id) WHERE (reviewed_by IS NOT NULL);


--
-- Name: music_version; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX music_version ON content.music_submission USING btree (version_id) WHERE ((deleted_at IS NULL) AND (state = 'published'::text));


--
-- Name: notice_actor_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_actor_erasure ON content.notice USING btree (actor_id, route, notice_id);


--
-- Name: notice_finalization_recipient_created_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_finalization_recipient_created_idx ON content.notice_finalization USING btree (route, recipient_id, created_at, kind, source_id);


--
-- Name: notice_finalization_retention_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_finalization_retention_due ON content.notice_finalization USING btree (created_at, route);


--
-- Name: notice_finalization_route_created_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_finalization_route_created_idx ON content.notice_finalization USING btree (route, created_at, recipient_id, kind, source_id);


--
-- Name: notice_recipient_answer_change_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_answer_change_idx ON content.notice USING btree (route, recipient_id, created_at DESC, notice_id DESC) WHERE (kind = 'answer_change'::text);


--
-- Name: notice_recipient_created_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_created_idx ON content.notice USING btree (route, recipient_id, created_at DESC, notice_id DESC);


--
-- Name: notice_recipient_discussion_view_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_discussion_view_idx ON content.notice USING btree (route, recipient_id, created_at DESC, notice_id DESC) WHERE (kind = 'discussion_view'::text);


--
-- Name: notice_recipient_mention_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_mention_idx ON content.notice USING btree (route, recipient_id, created_at DESC, notice_id DESC) WHERE (kind = 'mention'::text);


--
-- Name: notice_recipient_moderation_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_moderation_idx ON content.notice USING btree (route, recipient_id, created_at DESC, notice_id DESC) WHERE (kind = 'moderation_decision'::text);


--
-- Name: notice_recipient_reply_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_reply_idx ON content.notice USING btree (route, recipient_id, created_at DESC, notice_id DESC) WHERE (kind = 'reply'::text);


--
-- Name: notice_recipient_status_change_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_status_change_idx ON content.notice USING btree (route, recipient_id, created_at DESC, notice_id DESC) WHERE (kind = 'status_change'::text);


--
-- Name: notice_recipient_thread_watch_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_thread_watch_idx ON content.notice USING btree (route, recipient_id, created_at DESC, notice_id DESC) WHERE (kind = 'thread_watch'::text);


--
-- Name: notice_recipient_unread_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_unread_idx ON content.notice USING btree (route, recipient_id, created_at DESC, notice_id DESC) WHERE (acknowledged_at IS NULL);


--
-- Name: notice_recipient_unread_kind_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_recipient_unread_kind_idx ON content.notice USING btree (route, recipient_id, kind, created_at DESC, notice_id DESC) WHERE (acknowledged_at IS NULL);


--
-- Name: notice_retention_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_retention_due ON content.notice USING btree (created_at, route);


--
-- Name: notice_route_created_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_route_created_idx ON content.notice USING btree (route, created_at, notice_id);


--
-- Name: notice_route_kind_source_recipient_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX notice_route_kind_source_recipient_idx ON content.notice USING btree (route, kind, source_id, recipient_id);


--
-- Name: notice_seen_command_retention_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_seen_command_retention_due ON content.notice_seen_command USING btree (created_at, route);


--
-- Name: notice_seen_command_route_created_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX notice_seen_command_route_created_idx ON content.notice_seen_command USING btree (route, created_at, account_id, operation, receipt_key);


--
-- Name: operation_erasure_actor; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX operation_erasure_actor ON content.operation USING btree (actor_account_id, route, operation_id);


--
-- Name: operation_erasure_author; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX operation_erasure_author ON content.operation USING btree (author_account_id, route, operation_id);


--
-- Name: operation_erasure_initiator; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX operation_erasure_initiator ON content.operation USING btree (initiator_account_id, route, operation_id);


--
-- Name: operation_erasure_original_operator; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX operation_erasure_original_operator ON content.operation USING btree (original_operator_account_id, route, operation_id);


--
-- Name: operation_erasure_requested_by; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX operation_erasure_requested_by ON content.operation USING btree (split_part(actor_requested_by, ':'::text, 4), route, operation_id);


--
-- Name: page_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX page_owner ON content.page USING btree (route, owner_id, page_id);


--
-- Name: page_single_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX page_single_owner ON content.page_team USING btree (route, page_id) WHERE (role = 'owner'::text);


--
-- Name: page_team_inventory; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX page_team_inventory ON content.page_team USING btree (account_id, deleted, page_id DESC) INCLUDE (route);


--
-- Name: page_team_member_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX page_team_member_erasure ON content.page_team USING btree (account_id, route, page_id) WHERE (role <> 'owner'::text);


--
-- Name: post_deleted_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_deleted_page_idx ON content.post USING btree (route, deleted_at, post_id) WHERE ((deleted_at IS NOT NULL) AND (NOT purge_completed));


--
-- Name: post_erasure_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_erasure_owner ON content.post USING btree (author_account_id, route, post_id) WHERE (((availability = 'available'::text) AND (NOT author_erased)) OR ((availability = 'erased'::text) AND (purge_started_at IS NULL) AND (NOT purge_completed)));


--
-- Name: post_erasure_purge; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_erasure_purge ON content.post USING btree (author_account_id, route, post_id) WHERE ((availability = 'erased'::text) AND (NOT purge_completed));


--
-- Name: post_hosted_owner_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_hosted_owner_idx ON content.post USING btree (route, author_account_id, created_at DESC, post_id) INCLUDE (thread_id) WHERE ((hosted_locator_pending IS NOT NULL) AND (availability = 'available'::text) AND (NOT author_erased) AND (visibility = ANY (ARRAY['draft'::text, 'published'::text, 'protected'::text])));


--
-- Name: post_hosted_pending_author_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_hosted_pending_author_idx ON content.post USING btree (author_account_id, route, post_id) WHERE hosted_locator_pending;


--
-- Name: post_hosted_pending_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_hosted_pending_page_idx ON content.post USING btree (route, post_id) WHERE hosted_locator_pending;


--
-- Name: post_pending_draft_locator_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_pending_draft_locator_idx ON content.post USING btree (author_account_id, route, post_id) WHERE (draft_locator_pending AND (visibility = 'draft'::text) AND (availability = 'available'::text));


--
-- Name: post_purge_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_purge_due ON content.post USING btree (deleted_at, route) WHERE ((deleted_at IS NOT NULL) AND (NOT purge_completed));


--
-- Name: post_report_decisions; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_report_decisions ON content.moderation_decision USING btree (route, target_id, revision_id, security_revision DESC) WHERE (target_kind = 'post'::text);


--
-- Name: post_revision_restriction_decision_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_revision_restriction_decision_idx ON content.post_revision_restriction USING btree (route, decision_id, revision_id);


--
-- Name: post_revision_restriction_live_revision_key; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX post_revision_restriction_live_revision_key ON content.post_revision_restriction USING btree (route, revision_id) WHERE (lifted_at IS NULL);


--
-- Name: post_thread_author_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_thread_author_page_idx ON content.post USING btree (route, thread_id, author_account_id, created_at, post_id);


--
-- Name: post_thread_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_thread_page_idx ON content.post USING btree (route, thread_id, created_at, post_id);


--
-- Name: post_video_appearances; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX post_video_appearances ON content.post_video USING btree (subject_id, revision_id DESC, ((- ordinal)) DESC) WHERE ((NOT concealed) AND (NOT suspended));


--
-- Name: publication_frequency_assessment_due_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_assessment_due_idx ON content.publication_frequency_signal USING btree (assessment_due_at, route, board_id, signal_id) WHERE (assessment_due_at IS NOT NULL);


--
-- Name: publication_frequency_shadow_coverage_expiry_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_shadow_coverage_expiry_idx ON content.publication_frequency_shadow_coverage USING btree (bucket, route, reason);


--
-- Name: publication_frequency_shadow_group_due_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_shadow_group_due_idx ON content.publication_frequency_shadow_group USING btree (due_at, route, board_id, actor_key) WHERE ((due_at IS NOT NULL) AND (blocked_until IS NULL));


--
-- Name: publication_frequency_shadow_group_expiry_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_shadow_group_expiry_idx ON content.publication_frequency_shadow_group USING btree (expires_at, route, board_id, actor_key) WHERE (due_at IS NULL);


--
-- Name: publication_frequency_shadow_locator_expiry_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_shadow_locator_expiry_idx ON content.publication_frequency_shadow_locator USING btree (expires_at, route, account_id, board_route, board_id, actor_key);


--
-- Name: publication_frequency_shadow_observation_time_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_shadow_observation_time_idx ON content.publication_frequency_shadow_observation USING btree (route, board_id, actor_key, recorded_at, post_id);


--
-- Name: publication_frequency_shadow_result_expiry_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_shadow_result_expiry_idx ON content.publication_frequency_shadow_result USING btree (expires_at, route, board_id, actor_key, terminal_minute);


--
-- Name: publication_frequency_signal_expiry_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_signal_expiry_idx ON content.publication_frequency_signal USING btree (expires_at, route, board_id, signal_id);


--
-- Name: publication_frequency_signal_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_signal_page_idx ON content.publication_frequency_signal USING btree (route, board_id, ((reviewed_at IS NOT NULL)), detected_at DESC, signal_id DESC);


--
-- Name: publication_frequency_signal_route_expiry_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_signal_route_expiry_idx ON content.publication_frequency_signal USING btree (route, expires_at);


--
-- Name: publication_frequency_window_expiry_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_window_expiry_idx ON content.publication_frequency_window USING btree (expires_at, route, board_id, actor_key, starts_at);


--
-- Name: publication_frequency_window_route_expiry_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_frequency_window_route_expiry_idx ON content.publication_frequency_window USING btree (route, expires_at);


--
-- Name: publication_policy_choice_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_policy_choice_page_idx ON content.publication_policy_choice USING btree (route, board_id, choice_id, published_at, thread_id);


--
-- Name: publication_policy_classification_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_policy_classification_page_idx ON content.publication_policy_classification USING btree (route, board_id, published_at, thread_id);


--
-- Name: publication_policy_community_feed_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX publication_policy_community_feed_idx ON content.publication_policy_thread USING btree (route, board_id, published_at DESC, thread_id DESC) WHERE ((published_at IS NOT NULL) AND (NOT question));


--
-- Name: reaction_contribution_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX reaction_contribution_erasure ON content.reaction_contribution USING btree (actor_account_id, route, target_id);


--
-- Name: reaction_liked_subject; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX reaction_liked_subject ON content.reaction USING btree (route, actor_account_id, target_id) WHERE ((target_kind = 'subject'::text) AND (kind = ANY (ARRAY['like'::text, 'love'::text])));


--
-- Name: reaction_likes; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX reaction_likes ON content.reaction USING btree (route, actor_account_id, updated_at, target_id) WHERE (kind = ANY (ARRAY['like'::text, 'love'::text]));


--
-- Name: reaction_likes_audience; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX reaction_likes_audience ON content.reaction USING btree (route, actor_account_id, audience, updated_at, target_id) WHERE (kind = ANY (ARRAY['like'::text, 'love'::text]));


--
-- Name: realm_discovery_operation_recovery; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_discovery_operation_recovery ON content.realm_discovery_operation USING btree (route, intent, generation) WHERE ((NOT projected) AND (phase = ANY (ARRAY['applied'::text, 'aborted'::text])));


--
-- Name: realm_subject_candidate_active_thread; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_candidate_active_thread ON content.realm_subject_candidate USING btree (route, realm_id, thread_id, original_id) WHERE active;


--
-- Name: realm_subject_candidate_original; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_candidate_original ON content.realm_subject_candidate USING btree (original_id, route, realm_id, thread_id);


--
-- Name: realm_subject_candidate_prefix; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_candidate_prefix ON content.realm_subject_candidate USING btree (route, realm_id, terminal_id, original_id, thread_id) WHERE (active AND (terminal_id IS NOT NULL));


--
-- Name: realm_subject_candidate_thread; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_candidate_thread ON content.realm_subject_candidate USING btree (route, realm_id, thread_id, original_id);


--
-- Name: realm_subject_candidate_unresolved; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_candidate_unresolved ON content.realm_subject_candidate USING btree (route, realm_id, original_id, thread_id) WHERE (active AND (terminal_id IS NULL));


--
-- Name: realm_subject_discussion_published; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_discussion_published ON content.realm_subject_candidate USING btree (route, realm_id, board_id, original_id, thread_published_at, thread_id) WHERE (active AND (kind = 'discussion'::text) AND (thread_published_at IS NOT NULL));


--
-- Name: realm_subject_discussion_selection; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_discussion_selection ON content.realm_subject_candidate USING btree (route, realm_id, discussion_type, terminal_id, thread_id) WHERE (active AND (kind = 'discussion'::text) AND (discussion_type IS NOT NULL) AND (original_id = terminal_id));


--
-- Name: realm_subject_identity_work_pending; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_identity_work_pending ON content.realm_subject_identity_work USING btree (route, source_partition, source_epoch, source_position, event_id) WHERE (NOT complete);


--
-- Name: realm_subject_pending_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_pending_due ON content.realm_subject_pending USING btree (thread_id);


--
-- Name: realm_subject_pending_edits; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_pending_edits ON content.realm_subject_pending USING btree (realm_id, board_id, published_at, thread_id) WHERE edited;


--
-- Name: realm_subject_pending_range; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX realm_subject_pending_range ON content.realm_subject_pending USING btree (realm_id, board_id, published_at, thread_id);


--
-- Name: report_assignment_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_assignment_page ON content.report_assignment USING btree (route, account_id, report_id) WHERE active;


--
-- Name: report_erasure_owner; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_erasure_owner ON content.report USING btree (reporter_account_id, route, report_id);


--
-- Name: report_erasure_resolver; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_erasure_resolver ON content.report USING btree (resolved_by, route, report_id);


--
-- Name: report_erasure_target; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_erasure_target ON content.report USING btree (target_kind, target_id, route, report_id);


--
-- Name: report_outcome_continuation_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX report_outcome_continuation_idx ON content.report_outcome_work USING btree (route, continuation_id) WHERE (continuation_id IS NOT NULL);


--
-- Name: report_reporter_received_page; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_reporter_received_page ON content.report_reporter USING btree (route, reporter_account_id, created_at DESC, report_id DESC) WHERE (created_at IS NOT NULL);


--
-- Name: report_target_open_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_target_open_idx ON content.report_target USING btree (route, target_kind, target_id, created_at DESC, report_id DESC) WHERE pending;


--
-- Name: report_target_open_revision_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_target_open_revision_idx ON content.report_target USING btree (route, target_kind, target_id, revision_id, created_at DESC, report_id DESC) WHERE pending;


--
-- Name: report_target_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_target_page_idx ON content.report_target USING btree (route, target_kind, target_id, created_at DESC, report_id DESC) INCLUDE (report_route);


--
-- Name: report_triage_erasure_actor; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_triage_erasure_actor ON content.report_triage USING btree (actor_id, route, report_id, revision);


--
-- Name: report_triage_erasure_assignee; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_triage_erasure_assignee ON content.report_triage USING btree (assignee_id, route, report_id, revision);


--
-- Name: report_triage_erasure_offer; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_triage_erasure_offer ON content.report_triage USING btree (offered_to, route, report_id, revision);


--
-- Name: report_triage_notes; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX report_triage_notes ON content.report_triage USING btree (route, report_id, revision DESC) WHERE (note IS NOT NULL);


--
-- Name: review_discovery_change_latest; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX review_discovery_change_latest ON content.review_discovery_change USING btree (route, thread_id, "position" DESC);


--
-- Name: review_discovery_dependency_all; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX review_discovery_dependency_all ON content.review_discovery_dependency USING btree (route, thread_id) WHERE (gate_kind = 'thread'::text);


--
-- Name: review_discovery_dependency_gate; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX review_discovery_dependency_gate ON content.review_discovery_dependency USING btree (gate_kind, gate_key, route, thread_id);


--
-- Name: review_discovery_dependency_resource; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX review_discovery_dependency_resource ON content.review_discovery_dependency USING btree (gate_key, route, thread_id);


--
-- Name: review_discovery_work_pending; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX review_discovery_work_pending ON content.review_discovery_work USING btree (route, id) WHERE (complete = false);


--
-- Name: review_question_locator_subject; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX review_question_locator_subject ON content.review_question_locator USING btree (subject_id, question_id, route, thread_id) INCLUDE (revision_id);


--
-- Name: revision_disclosure_catalogue_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX revision_disclosure_catalogue_idx ON content.revision_disclosure USING btree (catalogue_route, catalogue_id, route, disclosure_id);


--
-- Name: revision_disclosure_issued_key; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX revision_disclosure_issued_key ON content.revision_disclosure USING btree (route, catalogue_id, thread_id, post_id, revision_id, body_sha256) WHERE (revoked_at IS NULL);


--
-- Name: revision_disclosure_post_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX revision_disclosure_post_idx ON content.revision_disclosure USING btree (route, post_id, disclosure_id);


--
-- Name: revision_disclosure_revision_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX revision_disclosure_revision_idx ON content.revision_disclosure USING btree (route, revision_id, disclosure_id);


--
-- Name: revision_disclosure_thread_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX revision_disclosure_thread_idx ON content.revision_disclosure USING btree (route, thread_id, disclosure_id);


--
-- Name: revision_post_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX revision_post_page_idx ON content.revision USING btree (route, post_id, recorded_at, revision_id);


--
-- Name: subject_community_feed_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX subject_community_feed_idx ON content.subject_thread USING btree (route, subject_id, kind, question, published_at DESC, thread_id DESC) WHERE (published_at IS NOT NULL);


--
-- Name: subject_discussion_activity_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX subject_discussion_activity_idx ON content.subject_thread USING btree (route, subject_id, kind, question, last_activity_at DESC, thread_id DESC) WHERE (published_at IS NOT NULL);


--
-- Name: subject_place_activity_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX subject_place_activity_idx ON content.subject_thread USING btree (route, subject_id, place_id, kind, last_activity_at DESC, thread_id DESC) WHERE (published_at IS NOT NULL);


--
-- Name: subject_reactor_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX subject_reactor_erasure ON content.subject_reactor USING btree (actor_account_id, route, subject_id);


--
-- Name: subject_thread_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX subject_thread_page_idx ON content.subject_thread USING btree (route, subject_id, place_id, kind, last_activity_at DESC, thread_id);


--
-- Name: subject_thread_publication_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX subject_thread_publication_idx ON content.subject_thread USING btree (route, subject_id, place_id, kind, published_at DESC, thread_id DESC) WHERE (published_at IS NOT NULL);


--
-- Name: thread_author_work_reviews_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX thread_author_work_reviews_idx ON content.thread USING btree (route, author_account_id, review_subject_id, created_at DESC, thread_id DESC) WHERE ((kind = 'review'::text) AND review_live AND (availability = 'available'::text) AND (visibility <> 'taken_down'::text));


--
-- Name: thread_one_live_review_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX thread_one_live_review_idx ON content.thread USING btree (route, publication_place_id, author_account_id, review_subject_id) WHERE ((kind = 'review'::text) AND review_live AND (availability = 'available'::text) AND (visibility <> 'taken_down'::text));


--
-- Name: thread_read_frontier_active; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX thread_read_frontier_active ON content.thread_read_frontier USING btree (route, account_id, thread_id) WHERE (deletion_id IS NULL);


--
-- Name: thread_reading_position_active; Type: INDEX; Schema: content; Owner: -
--

CREATE UNIQUE INDEX thread_reading_position_active ON content.thread_reading_position USING btree (route, account_id, thread_id) WHERE (deletion_id IS NULL);


--
-- Name: thread_review_discovery_page_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX thread_review_discovery_page_idx ON content.thread USING btree (route, thread_id) WHERE ((kind = 'review'::text) AND review_live AND (availability = 'available'::text) AND (visibility = 'published'::text));


--
-- Name: thread_review_discovery_population_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX thread_review_discovery_population_idx ON content.thread USING btree (route, thread_id) WHERE (kind = 'review'::text);


--
-- Name: thread_review_discovery_recent_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX thread_review_discovery_recent_idx ON content.thread USING btree (published_at DESC, thread_id) INCLUDE (review_subject_id) WHERE ((kind = 'review'::text) AND review_live AND (availability = 'available'::text) AND (visibility = 'published'::text) AND (published_at IS NOT NULL));


--
-- Name: thread_watch_account_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX thread_watch_account_idx ON content.thread_watch USING btree (route, watcher_account_id, created_at, thread_id) INCLUDE (watch_id);


--
-- Name: thread_watch_fanout_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX thread_watch_fanout_idx ON content.thread_watch USING btree (thread_id, created_at, watch_id) INCLUDE (route, watcher_account_id);


--
-- Name: thread_watch_management_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX thread_watch_management_idx ON content.thread_watch USING btree (route, watcher_account_id, created_at, watch_id) INCLUDE (thread_id);


--
-- Name: thread_watch_notice_retention_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX thread_watch_notice_retention_due ON content.thread_watch_notice_work USING btree (published_at, route);


--
-- Name: thread_watch_notice_work_expire_idx; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX thread_watch_notice_work_expire_idx ON content.thread_watch_notice_work USING btree (route, published_at, source_id);


--
-- Name: video_decision_actor; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_decision_actor ON content.video_decision USING btree (actor_id, package_id, revision);


--
-- Name: video_decision_principal; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_decision_principal ON content.video_decision USING btree (principal_id, package_id, revision);


--
-- Name: video_decision_review; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_decision_review ON content.video_decision USING btree (package_id, revision) WHERE (operation = 'review'::text);


--
-- Name: video_job_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_job_due ON content.video_job USING btree (available_at, package_id);


--
-- Name: video_job_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_job_erasure ON content.video_job USING btree (erasure_account_id) WHERE (erasure_account_id IS NOT NULL);


--
-- Name: video_job_home_due; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_job_home_due ON content.video_job USING btree (((route >> 4)), available_at, package_id);


--
-- Name: video_part_sequence; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_part_sequence ON content.video_part USING btree (package_id, track_id, part_index);


--
-- Name: video_publication_cut; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_publication_cut ON content.video_publication USING btree (subject_id, context_id, COALESCE(realm_id, '00000000-0000-0000-0000-000000000000'::uuid), timeline_id, featured DESC, id DESC) WHERE (withdrawn_at IS NULL);


--
-- Name: video_publication_package; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_publication_package ON content.video_publication USING btree (subject_id, package_id, id DESC);


--
-- Name: video_publication_selection; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_publication_selection ON content.video_publication USING btree (subject_id, context_id, COALESCE(realm_id, '00000000-0000-0000-0000-000000000000'::uuid), audience, starts_at DESC) WHERE ((withdrawn_at IS NULL) AND featured);


--
-- Name: video_publication_work; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_publication_work ON content.video_publication USING btree (subject_id, context_id, COALESCE(realm_id, '00000000-0000-0000-0000-000000000000'::uuid), featured DESC, id DESC) WHERE (withdrawn_at IS NULL);


--
-- Name: video_submission_account_erasure; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_account_erasure ON content.video_submission USING btree (owner_id, id);


--
-- Name: video_submission_contributor; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_contributor ON content.video_submission USING btree (contributor_principal, id) WHERE (contributor_principal IS NOT NULL);


--
-- Name: video_submission_inflight; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_inflight ON content.video_submission USING btree (owner_id, id) WHERE ((deleted_at IS NULL) AND (state = ANY (ARRAY['draft'::text, 'uploading'::text, 'verifying'::text])));


--
-- Name: video_submission_managed; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_managed ON content.video_submission USING btree (id DESC) WHERE ((deleted_at IS NULL) AND (state = 'ready'::text));


--
-- Name: video_submission_managed_work; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_managed_work ON content.video_submission USING btree (subject_id, id DESC) WHERE ((deleted_at IS NULL) AND (state = 'ready'::text));


--
-- Name: video_submission_mine; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_mine ON content.video_submission USING btree (owner_id, id DESC) WHERE ((deleted_at IS NULL) AND (state <> 'erased'::text));


--
-- Name: video_submission_mine_work; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_mine_work ON content.video_submission USING btree (owner_id, subject_id, id DESC) WHERE ((deleted_at IS NULL) AND (state <> 'erased'::text));


--
-- Name: video_submission_review; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_review ON content.video_submission USING btree (id DESC) WHERE ((deleted_at IS NULL) AND (state = 'ready'::text) AND (review = ANY (ARRAY['pending'::text, 'appealed'::text])));


--
-- Name: video_submission_review_work; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_review_work ON content.video_submission USING btree (subject_id, id DESC) WHERE ((deleted_at IS NULL) AND (state = 'ready'::text) AND (review = ANY (ARRAY['pending'::text, 'appealed'::text])));


--
-- Name: video_submission_reviewer; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_reviewer ON content.video_submission USING btree (reviewed_by, id);


--
-- Name: video_submission_subject; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_submission_subject ON content.video_submission USING btree (subject_id, id DESC);


--
-- Name: video_work_decision_actor; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_work_decision_actor ON content.video_work_decision USING btree (actor_id, id);


--
-- Name: video_work_decision_principal; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_work_decision_principal ON content.video_work_decision USING btree (principal_id, id);


--
-- Name: video_work_decision_work; Type: INDEX; Schema: content; Owner: -
--

CREATE INDEX video_work_decision_work ON content.video_work_decision USING btree (subject_id, id DESC);


--
-- Name: author_item author_item_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER author_item_identity BEFORE UPDATE ON content.author_item FOR EACH ROW EXECUTE FUNCTION content.guard_author_item();


--
-- Name: authored_field authored_field_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER authored_field_immutable BEFORE INSERT OR DELETE OR UPDATE ON content.authored_field FOR EACH ROW EXECUTE FUNCTION content.guard_authored_field();


--
-- Name: authored_field_purge authored_field_purge_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER authored_field_purge_immutable BEFORE DELETE OR UPDATE ON content.authored_field_purge FOR EACH ROW EXECUTE FUNCTION content.guard_authored_field_purge();


--
-- Name: blog_comment blog_comment_engagement; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER blog_comment_engagement AFTER INSERT OR DELETE OR UPDATE OF hidden ON content.blog_comment FOR EACH ROW EXECUTE FUNCTION content.adjust_page_engagement();


--
-- Name: blog_revision blog_revision_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER blog_revision_immutable BEFORE DELETE OR UPDATE ON content.blog_revision FOR EACH ROW EXECUTE FUNCTION content.guard_blog_revision();


--
-- Name: publication_policy_thread board_discussion_order_move; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER board_discussion_order_move AFTER UPDATE OF last_activity_at ON content.publication_policy_thread FOR EACH ROW WHEN (((old.published_at IS NOT NULL) AND (new.last_activity_at IS DISTINCT FROM old.last_activity_at))) EXECUTE FUNCTION content.record_discussion_order_move('board');


--
-- Name: publication_policy board_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER board_identity BEFORE UPDATE ON content.publication_policy FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'board_id', 'realm_id', 'subject_id', 'created_at', 'purpose');


--
-- Name: publication_policy board_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER board_publication_authority AFTER INSERT OR DELETE OR UPDATE OF visibility, security_revision, realm_id ON content.publication_policy FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: publication_policy_thread board_thread_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER board_thread_identity BEFORE UPDATE ON content.publication_policy_thread FOR EACH ROW EXECUTE FUNCTION content.guard_board_thread();


--
-- Name: publication_policy_choice classification_choice_projection; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER classification_choice_projection AFTER INSERT OR DELETE OR UPDATE ON content.publication_policy_choice FOR EACH ROW EXECUTE FUNCTION content.queue_classification_projection();


--
-- Name: realm_subject_candidate classification_link_projection; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER classification_link_projection AFTER INSERT OR DELETE OR UPDATE ON content.realm_subject_candidate FOR EACH ROW EXECUTE FUNCTION content.track_classification_link();


--
-- Name: publication_policy_classification classification_projection; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER classification_projection AFTER INSERT OR DELETE OR UPDATE ON content.publication_policy_classification FOR EACH ROW EXECUTE FUNCTION content.queue_classification_projection();


--
-- Name: thread classification_source; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER classification_source AFTER INSERT OR DELETE OR UPDATE OF classification_revision, classification_choices, visibility, availability, published_at ON content.thread FOR EACH ROW EXECUTE FUNCTION content.queue_classification_source();


--
-- Name: source_fences collection_change_source_fences; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER collection_change_source_fences AFTER INSERT OR DELETE OR UPDATE ON content.source_fences FOR EACH ROW EXECUTE FUNCTION semantic.capture_collection_change('source');

ALTER TABLE content.source_fences ENABLE ALWAYS TRIGGER collection_change_source_fences;


--
-- Name: source_fences collection_change_source_fences_truncate; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER collection_change_source_fences_truncate AFTER TRUNCATE ON content.source_fences FOR EACH STATEMENT EXECUTE FUNCTION semantic.rotate_collection_changes();

ALTER TABLE content.source_fences ENABLE ALWAYS TRIGGER collection_change_source_fences_truncate;


--
-- Name: drive_node drive_inventory; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER drive_inventory AFTER INSERT OR DELETE OR UPDATE OF workspace, trashed_at ON content.drive_node FOR EACH ROW EXECUTE FUNCTION content.sync_drive_inventory();


--
-- Name: drive_version drive_measure; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER drive_measure AFTER INSERT OR DELETE OR UPDATE OF state, next_index, contributor_id, release_count ON content.drive_version FOR EACH ROW EXECUTE FUNCTION content.drive_measure();


--
-- Name: drive_link drive_release_change; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER drive_release_change AFTER DELETE OR UPDATE OF state ON content.drive_link FOR EACH ROW WHEN ((old.kind = 'release'::text)) EXECUTE FUNCTION content.drive_release_change();


--
-- Name: edition edition_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER edition_identity BEFORE DELETE OR UPDATE ON content.edition FOR EACH ROW EXECUTE FUNCTION content.guard_edition();


--
-- Name: edition_publication edition_publication_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER edition_publication_identity BEFORE DELETE OR UPDATE ON content.edition_publication FOR EACH ROW EXECUTE FUNCTION content.guard_edition_publication();


--
-- Name: erasure_fence erasure_fence_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER erasure_fence_publication_authority AFTER INSERT OR DELETE OR UPDATE OF closed_at ON content.erasure_fence FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: external_contribution external_contribution_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER external_contribution_identity BEFORE INSERT OR DELETE OR UPDATE ON content.external_contribution FOR EACH ROW EXECUTE FUNCTION content.guard_external_contribution();


--
-- Name: moderation_appeal guard_appeal_parties; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER guard_appeal_parties BEFORE INSERT OR UPDATE ON content.moderation_appeal FOR EACH ROW EXECUTE FUNCTION content.guard_appeal_parties();


--
-- Name: hosted_chapter_language_binding hosted_chapter_language_binding_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_chapter_language_binding_guard BEFORE INSERT OR DELETE OR UPDATE ON content.hosted_chapter_language_binding FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_language_title();


--
-- Name: hosted_chapter_language_namespace hosted_chapter_language_namespace_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_chapter_language_namespace_guard BEFORE INSERT OR DELETE OR UPDATE ON content.hosted_chapter_language_namespace FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_language_namespace();


--
-- Name: hosted_chapter_language_snapshot hosted_chapter_language_snapshot_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_chapter_language_snapshot_guard BEFORE INSERT OR DELETE OR UPDATE ON content.hosted_chapter_language_snapshot FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_language_title();


--
-- Name: hosted_chapter_purchase_binding hosted_chapter_purchase_binding_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_chapter_purchase_binding_guard BEFORE INSERT OR DELETE OR UPDATE ON content.hosted_chapter_purchase_binding FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_chapter_purchase_binding();


--
-- Name: hosted_catalogue hosted_locator_pending; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_locator_pending AFTER INSERT ON content.hosted_catalogue FOR EACH ROW WHEN ((new.thread_id IS NOT NULL)) EXECUTE FUNCTION content.mark_hosted_locator_pending();


--
-- Name: hosted_occurrence hosted_occurrence_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_occurrence_immutable BEFORE DELETE OR UPDATE ON content.hosted_occurrence FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_snapshot();


--
-- Name: hosted_occurrence_state_version hosted_occurrence_state_terminal_insert; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_occurrence_state_terminal_insert BEFORE INSERT ON content.hosted_occurrence_state_version FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();


--
-- Name: hosted_occurrence_state_version hosted_occurrence_state_version_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_occurrence_state_version_immutable BEFORE DELETE OR UPDATE ON content.hosted_occurrence_state_version FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();


--
-- Name: hosted_order_node_version hosted_order_node_terminal_insert; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_order_node_terminal_insert BEFORE INSERT ON content.hosted_order_node_version FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();


--
-- Name: hosted_order_node_version hosted_order_node_version_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_order_node_version_immutable BEFORE DELETE OR UPDATE ON content.hosted_order_node_version FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();


--
-- Name: hosted_catalogue hosted_post_subject_first_release; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_post_subject_first_release AFTER UPDATE OF publication_id ON content.hosted_catalogue FOR EACH ROW WHEN (((new.thread_id IS NOT NULL) AND (old.publication_id IS NULL) AND (new.publication_id IS NOT NULL))) EXECUTE FUNCTION content.index_hosted_post_subject();


--
-- Name: hosted_publication_staging hosted_publication_retention_pending_insert; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_retention_pending_insert AFTER INSERT ON content.hosted_publication_staging FOR EACH ROW EXECUTE FUNCTION content.register_hosted_publication_retention_pending();


--
-- Name: hosted_publication_staging_batch hosted_publication_staging_batch_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_staging_batch_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_batch FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();


--
-- Name: hosted_publication_staging hosted_publication_staging_binding_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_staging_binding_immutable BEFORE UPDATE ON content.hosted_publication_staging FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_binding();


--
-- Name: hosted_publication_staging_candidate hosted_publication_staging_candidate_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_staging_candidate_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_candidate FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();


--
-- Name: hosted_publication_staging_cleanup hosted_publication_staging_cleanup_insert_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_staging_cleanup_insert_guard BEFORE INSERT ON content.hosted_publication_staging_cleanup FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_cleanup_insert();


--
-- Name: hosted_publication_staging_cleanup hosted_publication_staging_cleanup_progress_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_staging_cleanup_progress_guard BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_cleanup FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_cleanup_progress();


--
-- Name: hosted_publication_staging_cleanup_step hosted_publication_staging_cleanup_step_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_staging_cleanup_step_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_cleanup_step FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();


--
-- Name: hosted_publication_staging_seal hosted_publication_staging_seal_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_staging_seal_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_seal FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();


--
-- Name: hosted_publication_staging_step hosted_publication_staging_step_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_staging_step_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_step FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();


--
-- Name: hosted_publication_staging_target hosted_publication_staging_target_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_publication_staging_target_immutable BEFORE DELETE OR UPDATE ON content.hosted_publication_staging_target FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_publication_staging_fact();


--
-- Name: hosted_sibling_root_version hosted_sibling_root_version_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_sibling_root_version_immutable BEFORE DELETE OR UPDATE ON content.hosted_sibling_root_version FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();


--
-- Name: hosted_structure_revision hosted_structure_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_structure_immutable BEFORE DELETE OR UPDATE ON content.hosted_structure_revision FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_snapshot();


--
-- Name: hosted_tree_generation hosted_tree_generation_candidate_cleanup_delete; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_tree_generation_candidate_cleanup_delete BEFORE DELETE ON content.hosted_tree_generation FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_candidate_generation_delete();


--
-- Name: hosted_tree_generation hosted_tree_generation_head_step; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_tree_generation_head_step BEFORE UPDATE ON content.hosted_tree_generation FOR EACH ROW EXECUTE FUNCTION content.advance_hosted_version_head();


--
-- Name: hosted_tree_snapshot_version hosted_tree_snapshot_version_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_tree_snapshot_version_immutable BEFORE DELETE OR UPDATE ON content.hosted_tree_snapshot_version FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_version_rows();


--
-- Name: hosted_version_release_candidate hosted_version_release_candidate_cleanup_fence; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_version_release_candidate_cleanup_fence BEFORE INSERT OR UPDATE ON content.hosted_version_release_candidate FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_candidate_checkpoint_claim();


--
-- Name: hosted_version_revision hosted_version_revision_candidate_cleanup_fence; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_version_revision_candidate_cleanup_fence BEFORE INSERT ON content.hosted_version_revision FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_candidate_revision_claim();


--
-- Name: hosted_version_revision hosted_version_revision_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_version_revision_immutable BEFORE DELETE OR UPDATE ON content.hosted_version_revision FOR EACH ROW EXECUTE FUNCTION content.guard_hosted_snapshot();


--
-- Name: hosted_version_revision hosted_version_revision_retention_release; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER hosted_version_revision_retention_release AFTER INSERT ON content.hosted_version_revision FOR EACH ROW WHEN ((new.generation_kind = 'candidate'::text)) EXECUTE FUNCTION content.release_hosted_publication_retention_pending();


--
-- Name: media_variant image_variant_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER image_variant_identity BEFORE UPDATE OF route, media_id ON content.media_variant FOR EACH ROW WHEN (((old.route IS DISTINCT FROM new.route) OR (old.media_id IS DISTINCT FROM new.media_id))) EXECUTE FUNCTION content.guard_image_variant_parent();


--
-- Name: imported_field imported_field_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER imported_field_immutable BEFORE DELETE OR UPDATE ON content.imported_field FOR EACH ROW EXECUTE FUNCTION content.guard_imported_field();


--
-- Name: interactive_object interactive_intent_usage; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER interactive_intent_usage AFTER INSERT OR DELETE OR UPDATE OF state ON content.interactive_object FOR EACH ROW EXECUTE FUNCTION content.interactive_intent_usage();


--
-- Name: interactive_package interactive_package_usage; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER interactive_package_usage AFTER INSERT OR DELETE OR UPDATE OF state, next_index, post_id ON content.interactive_package FOR EACH ROW EXECUTE FUNCTION content.interactive_package_usage();


--
-- Name: knowledge_document knowledge_document_account_fence; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_document_account_fence BEFORE INSERT OR UPDATE ON content.knowledge_document FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_account_fence();


--
-- Name: knowledge_memo_revision knowledge_memo_revision_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_memo_revision_immutable BEFORE DELETE OR UPDATE ON content.knowledge_memo_revision FOR EACH ROW EXECUTE FUNCTION content.guard_memo_revision();


--
-- Name: knowledge_notebook knowledge_notebook_account_fence; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_notebook_account_fence BEFORE INSERT OR UPDATE ON content.knowledge_notebook FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_account_fence();


--
-- Name: knowledge_publication knowledge_publication_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_publication_immutable BEFORE DELETE OR UPDATE ON content.knowledge_publication FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();


--
-- Name: knowledge_publication knowledge_publication_terminal_insert; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_publication_terminal_insert BEFORE INSERT ON content.knowledge_publication FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();


--
-- Name: knowledge_revision knowledge_revision_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_revision_immutable BEFORE DELETE OR UPDATE ON content.knowledge_revision FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();


--
-- Name: knowledge_revision knowledge_revision_terminal_insert; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_revision_terminal_insert BEFORE INSERT ON content.knowledge_revision FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();


--
-- Name: knowledge_structure_change knowledge_structure_change_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_structure_change_immutable BEFORE DELETE OR UPDATE ON content.knowledge_structure_change FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();


--
-- Name: knowledge_structure_change knowledge_structure_change_terminal_insert; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_structure_change_terminal_insert BEFORE INSERT ON content.knowledge_structure_change FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();


--
-- Name: knowledge_structure_page knowledge_structure_page_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_structure_page_immutable BEFORE DELETE OR UPDATE ON content.knowledge_structure_page FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();


--
-- Name: knowledge_structure_page knowledge_structure_page_terminal_insert; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_structure_page_terminal_insert BEFORE INSERT ON content.knowledge_structure_page FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();


--
-- Name: knowledge_structure_revision knowledge_structure_revision_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_structure_revision_immutable BEFORE DELETE OR UPDATE ON content.knowledge_structure_revision FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();


--
-- Name: knowledge_structure_revision knowledge_structure_revision_terminal_insert; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_structure_revision_terminal_insert BEFORE INSERT ON content.knowledge_structure_revision FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_snapshot();


--
-- Name: knowledge_structure_parent_root knowledge_structure_root_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_structure_root_immutable BEFORE DELETE OR UPDATE ON content.knowledge_structure_parent_root FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();


--
-- Name: knowledge_structure_parent_root knowledge_structure_root_terminal_insert; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER knowledge_structure_root_terminal_insert BEFORE INSERT ON content.knowledge_structure_parent_root FOR EACH ROW EXECUTE FUNCTION content.guard_knowledge_structure();


--
-- Name: manuscript manuscript_estimate_disclosure; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER manuscript_estimate_disclosure AFTER UPDATE OF visibility, availability, author_erased, head_revision_id ON content.manuscript FOR EACH ROW WHEN (((old.visibility IS DISTINCT FROM new.visibility) OR (old.availability IS DISTINCT FROM new.availability) OR (old.author_erased IS DISTINCT FROM new.author_erased) OR (old.head_revision_id IS DISTINCT FROM new.head_revision_id))) EXECUTE FUNCTION content.refresh_manuscript_disclosure_count();


--
-- Name: manuscript_revision_restriction manuscript_estimate_restriction; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER manuscript_estimate_restriction AFTER INSERT OR UPDATE OF lifted_at ON content.manuscript_revision_restriction FOR EACH ROW WHEN ((new.document_id <> new.catalogue_id)) EXECUTE FUNCTION content.refresh_manuscript_disclosure_count();


--
-- Name: manuscript manuscript_lifecycle; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER manuscript_lifecycle BEFORE INSERT OR DELETE OR UPDATE ON content.manuscript FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript();


--
-- Name: manuscript manuscript_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER manuscript_publication_authority AFTER INSERT OR UPDATE OF visibility, security_revision, availability, author_erased, head_revision_id ON content.manuscript FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: manuscript_revision_restriction manuscript_restriction_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER manuscript_restriction_immutable BEFORE DELETE OR UPDATE ON content.manuscript_revision_restriction FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript_restriction();


--
-- Name: manuscript_revision_restriction manuscript_restriction_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER manuscript_restriction_publication_authority AFTER INSERT OR DELETE OR UPDATE ON content.manuscript_revision_restriction FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: manuscript_revision manuscript_revision_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER manuscript_revision_immutable BEFORE INSERT OR DELETE OR UPDATE ON content.manuscript_revision FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript_revision();


--
-- Name: manuscript_revision manuscript_revision_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER manuscript_revision_publication_authority AFTER INSERT OR UPDATE ON content.manuscript_revision FOR EACH ROW EXECUTE FUNCTION content.bump_manuscript_revision_authority();


--
-- Name: media media_erasure_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER media_erasure_guard BEFORE INSERT OR DELETE OR UPDATE ON content.media FOR EACH ROW EXECUTE FUNCTION content.guard_media_erasure();


--
-- Name: media media_manuscript_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER media_manuscript_guard BEFORE DELETE OR UPDATE ON content.media FOR EACH ROW EXECUTE FUNCTION content.guard_manuscript_media();


--
-- Name: media media_realm_claim_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER media_realm_claim_guard BEFORE DELETE OR UPDATE ON content.media FOR EACH ROW EXECUTE FUNCTION content.guard_realm_media_claim();


--
-- Name: media media_security_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER media_security_guard BEFORE UPDATE ON content.media FOR EACH ROW EXECUTE FUNCTION content.guard_media_security();


--
-- Name: moderation_decision moderation_decision_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER moderation_decision_publication_authority AFTER INSERT OR DELETE OR UPDATE ON content.moderation_decision FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: publication_policy moderation_directory_registration; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER moderation_directory_registration AFTER INSERT OR DELETE OR UPDATE ON content.publication_policy FOR EACH ROW EXECUTE FUNCTION content.register_moderation_directory_reference();


--
-- Name: music_submission music_storage; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER music_storage AFTER INSERT OR DELETE OR UPDATE OF state, next_index, contributor_principal, deleted_at ON content.music_submission FOR EACH ROW EXECUTE FUNCTION content.project_music_storage();


--
-- Name: operation operation_discard_checkpoint; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER operation_discard_checkpoint AFTER UPDATE OF terminal_proof, initiator_account_id, author_account_id ON content.operation FOR EACH ROW EXECUTE FUNCTION content.discard_author_erasure_checkpoint();


--
-- Name: operation operation_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER operation_identity BEFORE INSERT OR DELETE OR UPDATE ON content.operation FOR EACH ROW EXECUTE FUNCTION content.guard_operation_identity();


--
-- Name: post post_claim_owner; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER post_claim_owner BEFORE UPDATE OF author_account_id ON content.post FOR EACH ROW EXECUTE FUNCTION content.guard_contribution_owner();


--
-- Name: post post_erase_community_poll; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER post_erase_community_poll AFTER UPDATE OF availability, purge_started_at, author_erased ON content.post FOR EACH ROW WHEN (((new.reply_to_post_id IS NULL) AND ((new.author_erased AND (NOT old.author_erased)) OR ((new.availability = 'erased'::text) AND ((new.deleted_at IS NULL) OR (new.purge_started_at IS NOT NULL)) AND (NOT ((old.availability = 'erased'::text) AND ((old.deleted_at IS NULL) OR (old.purge_started_at IS NOT NULL)))))))) EXECUTE FUNCTION content.erase_community_poll_opening();


--
-- Name: post post_erasure_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER post_erasure_guard BEFORE DELETE OR UPDATE ON content.post FOR EACH ROW EXECUTE FUNCTION content.guard_post_erasure();


--
-- Name: post post_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER post_identity BEFORE UPDATE ON content.post FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'post_id', 'reply_to_post_id', 'created_at', 'recorded_transaction_id', 'published_by_delegate');


--
-- Name: post post_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER post_publication_authority AFTER INSERT OR DELETE OR UPDATE OF visibility, security_revision, availability, author_erased, author_account_id, thread_id, head_revision_id, reply_to_post_id ON content.post FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: post post_refresh_community_poll_directory; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER post_refresh_community_poll_directory AFTER UPDATE OF visibility, availability, author_erased ON content.post FOR EACH ROW WHEN (((new.reply_to_post_id IS NULL) AND ((new.visibility IS DISTINCT FROM old.visibility) OR (new.availability IS DISTINCT FROM old.availability) OR (new.author_erased IS DISTINCT FROM old.author_erased)))) EXECUTE FUNCTION content.refresh_community_poll_directory();


--
-- Name: post post_restored_hosted_locator; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER post_restored_hosted_locator BEFORE UPDATE OF availability ON content.post FOR EACH ROW EXECUTE FUNCTION content.mark_restored_hosted_locator_pending();


--
-- Name: post post_retire_contribution; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER post_retire_contribution AFTER UPDATE OF availability, head_revision_id, author_erased ON content.post FOR EACH ROW WHEN (((new.availability = 'erased'::text) OR new.author_erased OR (old.head_revision_id <> new.head_revision_id))) EXECUTE FUNCTION content.retire_contribution();


--
-- Name: post post_retire_videos; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER post_retire_videos AFTER UPDATE OF head_revision_id, availability, visibility, author_erased, purge_started_at ON content.post FOR EACH ROW EXECUTE FUNCTION content.retire_post_videos();


--
-- Name: protected_work_placement protected_work_placement_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER protected_work_placement_guard BEFORE INSERT OR DELETE OR UPDATE ON content.protected_work_placement FOR EACH ROW EXECUTE FUNCTION content.guard_protected_work_placement();


--
-- Name: protected_work_release_source_consent protected_work_release_source_consent_guard; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER protected_work_release_source_consent_guard BEFORE INSERT OR UPDATE ON content.protected_work_release_source_consent FOR EACH ROW EXECUTE FUNCTION content.guard_protected_work_release_source_consent();


--
-- Name: reaction_count reaction_count_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER reaction_count_identity BEFORE UPDATE ON content.reaction_count FOR EACH ROW EXECUTE FUNCTION content.guard_reaction_count();


--
-- Name: reaction reaction_liked_version; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER reaction_liked_version AFTER INSERT OR DELETE OR UPDATE ON content.reaction FOR EACH ROW EXECUTE FUNCTION content.bump_reaction_liked_version();


--
-- Name: reaction_total reaction_total_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER reaction_total_identity BEFORE UPDATE ON content.reaction_total FOR EACH ROW EXECUTE FUNCTION content.guard_reaction_total();


--
-- Name: post realm_subject_opening_source; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER realm_subject_opening_source AFTER DELETE OR UPDATE OF head_revision_id, visibility, availability, deleted_at, author_erased ON content.post FOR EACH ROW EXECUTE FUNCTION content.queue_realm_subject_source();


--
-- Name: revision realm_subject_revision_source; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER realm_subject_revision_source AFTER DELETE OR UPDATE OF availability, subject_ids ON content.revision FOR EACH ROW EXECUTE FUNCTION content.queue_realm_subject_source();


--
-- Name: thread realm_subject_thread_source; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER realm_subject_thread_source AFTER INSERT OR DELETE OR UPDATE OF visibility, availability, published_at ON content.thread FOR EACH ROW EXECUTE FUNCTION content.queue_realm_subject_source();


--
-- Name: report report_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER report_immutable BEFORE DELETE OR UPDATE ON content.report FOR EACH ROW EXECUTE FUNCTION content.guard_report();


--
-- Name: drive_part retire_drive_chunk; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER retire_drive_chunk AFTER DELETE ON content.drive_part FOR EACH ROW EXECUTE FUNCTION content.retire_chunk('owner_id');


--
-- Name: music_chunk retire_music_chunk; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER retire_music_chunk AFTER DELETE ON content.music_chunk FOR EACH ROW EXECUTE FUNCTION content.retire_chunk();


--
-- Name: publication_policy review_census_board_source; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER review_census_board_source AFTER INSERT OR DELETE OR UPDATE OF route, board_id, realm_id, purpose, visibility, security_revision ON content.publication_policy FOR EACH ROW EXECUTE FUNCTION content.advance_review_census_source_frontier();


--
-- Name: review_discovery_dependency review_census_dependency_source; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER review_census_dependency_source AFTER INSERT OR DELETE OR UPDATE ON content.review_discovery_dependency FOR EACH ROW EXECUTE FUNCTION content.advance_review_census_source_frontier();


--
-- Name: post review_census_post_source; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER review_census_post_source AFTER INSERT OR DELETE OR UPDATE OF route, thread_id, post_id, head_revision_id, security_revision, availability, visibility, deleted_at ON content.post FOR EACH ROW EXECUTE FUNCTION content.advance_review_census_source_frontier();


--
-- Name: thread review_census_thread_source; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER review_census_thread_source AFTER INSERT OR DELETE OR UPDATE OF route, thread_id, kind, author_account_id, board_id, review_subject_id, title, security_revision, first_post_id, review_live, availability, visibility ON content.thread FOR EACH ROW EXECUTE FUNCTION content.advance_review_census_source_frontier();


--
-- Name: thread review_discovery_dependencies; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER review_discovery_dependencies AFTER INSERT OR UPDATE OF board_id, review_subject_id, first_post_id, author_account_id ON content.thread FOR EACH ROW EXECUTE FUNCTION content.record_review_discovery_dependencies();


--
-- Name: post review_question_head; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER review_question_head AFTER UPDATE OF head_revision_id ON content.post FOR EACH ROW WHEN (((new.reply_to_post_id IS NULL) AND (new.head_revision_id IS DISTINCT FROM old.head_revision_id))) EXECUTE FUNCTION content.refresh_review_question_locator();


--
-- Name: thread review_question_live; Type: TRIGGER; Schema: content; Owner: -
--

CREATE CONSTRAINT TRIGGER review_question_live AFTER INSERT OR UPDATE OF review_live ON content.thread DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((new.kind = 'review'::text)) EXECUTE FUNCTION content.refresh_review_question_locator();


--
-- Name: revision_disclosure revision_disclosure_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER revision_disclosure_identity BEFORE DELETE OR UPDATE ON content.revision_disclosure FOR EACH ROW EXECUTE FUNCTION content.guard_revision_disclosure();


--
-- Name: revision_disclosure revision_disclosure_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER revision_disclosure_publication_authority AFTER INSERT OR DELETE OR UPDATE OF revoked_at ON content.revision_disclosure FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: revision revision_immutable; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER revision_immutable BEFORE DELETE OR UPDATE ON content.revision FOR EACH ROW EXECUTE FUNCTION content.guard_revision();


--
-- Name: revision revision_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER revision_publication_authority AFTER INSERT OR DELETE OR UPDATE OF availability, body, body_sha256, licence, subject_ids, board_id ON content.revision FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: revision revision_review_contract; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER revision_review_contract BEFORE INSERT ON content.revision FOR EACH ROW EXECUTE FUNCTION content.guard_review_revision();


--
-- Name: source_fences source_fence_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER source_fence_identity BEFORE INSERT OR DELETE OR UPDATE ON content.source_fences FOR EACH ROW EXECUTE FUNCTION content.guard_source_fence();


--
-- Name: source_fences source_fence_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER source_fence_publication_authority AFTER INSERT OR DELETE OR UPDATE ON content.source_fences FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: subject_thread subject_discussion_order_move; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER subject_discussion_order_move AFTER UPDATE OF last_activity_at ON content.subject_thread FOR EACH ROW WHEN (((old.kind = 'discussion'::text) AND (old.published_at IS NOT NULL) AND (new.last_activity_at IS DISTINCT FROM old.last_activity_at))) EXECUTE FUNCTION content.record_discussion_order_move('subject');


--
-- Name: subject_thread subject_thread_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER subject_thread_identity BEFORE UPDATE ON content.subject_thread FOR EACH ROW EXECUTE FUNCTION content.guard_subject_thread();


--
-- Name: manuscript sync_book_storage; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER sync_book_storage AFTER INSERT OR DELETE OR UPDATE OF author_account_id, author_erased, availability ON content.manuscript FOR EACH ROW EXECUTE FUNCTION content.sync_authored_storage('book');


--
-- Name: media sync_image_storage; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER sync_image_storage AFTER INSERT OR DELETE OR UPDATE OF purpose, state, byte_count, actual_byte_count, claimed_at, claimed_item_id, claimed_document_id, claimed_realm_id, erased, collection_pending, taken_down, wiki_adopted, wiki_subject_type, wiki_purpose, wiki_active, wiki_credit_erased, storage_purged ON content.media FOR EACH ROW EXECUTE FUNCTION content.sync_image_storage();


--
-- Name: media_variant sync_image_variants_added; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER sync_image_variants_added AFTER INSERT ON content.media_variant REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION content.sync_image_variants();


--
-- Name: media_variant sync_image_variants_removed; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER sync_image_variants_removed AFTER DELETE ON content.media_variant REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION content.sync_image_variants();


--
-- Name: media_variant sync_image_variants_updated; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER sync_image_variants_updated AFTER UPDATE ON content.media_variant REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION content.sync_image_variants();


--
-- Name: knowledge_document sync_knowledge_storage; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER sync_knowledge_storage AFTER UPDATE OF deleted_at, purge_started_at, purge_completed, account_erased, notebook_id ON content.knowledge_document FOR EACH ROW EXECUTE FUNCTION content.sync_knowledge_storage();


--
-- Name: knowledge_document sync_knowledge_subjects_head; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER sync_knowledge_subjects_head AFTER UPDATE OF head_revision_id, account_erased, purge_started_at, purge_completed, notebook_id ON content.knowledge_document FOR EACH ROW EXECUTE FUNCTION content.sync_knowledge_subjects();


--
-- Name: knowledge_revision sync_knowledge_subjects_initial; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER sync_knowledge_subjects_initial AFTER INSERT ON content.knowledge_revision FOR EACH ROW EXECUTE FUNCTION content.sync_knowledge_subjects();


--
-- Name: post sync_post_storage; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER sync_post_storage AFTER INSERT OR DELETE OR UPDATE OF author_account_id, author_erased, availability ON content.post FOR EACH ROW EXECUTE FUNCTION content.sync_authored_storage('post');


--
-- Name: thread thread_claim_owner; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER thread_claim_owner BEFORE UPDATE OF author_account_id ON content.thread FOR EACH ROW EXECUTE FUNCTION content.guard_contribution_owner();


--
-- Name: thread thread_identity; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER thread_identity BEFORE UPDATE ON content.thread FOR EACH ROW EXECUTE FUNCTION content.guard_identity('route', 'thread_id', 'board_id', 'first_post_id', 'kind', 'review_subject_id', 'created_at', 'discussion_subject_id', 'publication_place_id', 'question', 'interactive_pilot', 'video_comment', 'recorded_transaction_id', 'published_by_delegate');


--
-- Name: thread thread_publication_authority; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER thread_publication_authority AFTER INSERT OR DELETE OR UPDATE OF visibility, security_revision, availability, board_id, first_post_id ON content.thread FOR EACH ROW EXECUTE FUNCTION core.bump_publication_authority_route_row();


--
-- Name: thread thread_refresh_community_poll_directory; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER thread_refresh_community_poll_directory AFTER UPDATE OF visibility, availability ON content.thread FOR EACH ROW WHEN (((new.kind = 'discussion'::text) AND ((new.visibility IS DISTINCT FROM old.visibility) OR (new.availability IS DISTINCT FROM old.availability)))) EXECUTE FUNCTION content.refresh_community_poll_directory();


--
-- Name: thread thread_review_live; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER thread_review_live BEFORE UPDATE ON content.thread FOR EACH ROW EXECUTE FUNCTION content.guard_review_thread();


--
-- Name: video_playlist video_playlist_storage; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER video_playlist_storage AFTER INSERT ON content.video_playlist FOR EACH ROW EXECUTE FUNCTION content.track_video_playlist();


--
-- Name: video_submission video_storage; Type: TRIGGER; Schema: content; Owner: -
--

CREATE TRIGGER video_storage AFTER INSERT OR DELETE OR UPDATE OF state, owner_id, contributor_principal, gallery_purpose, deleted_at, reserved_bytes, confirmed_bytes, playlist_bytes ON content.video_submission FOR EACH ROW EXECUTE FUNCTION content.project_video_storage();


--
-- Name: authored_field_purge authored_field_purge_route_document_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.authored_field_purge
    ADD CONSTRAINT authored_field_purge_route_document_id_fkey FOREIGN KEY (route, document_id) REFERENCES content.authored_field(route, id);


--
-- Name: benchmark_entry benchmark_entry_version_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_entry
    ADD CONSTRAINT benchmark_entry_version_id_fkey FOREIGN KEY (version_id) REFERENCES content.benchmark_version(id) ON DELETE CASCADE;


--
-- Name: benchmark_response benchmark_response_version_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.benchmark_response
    ADD CONSTRAINT benchmark_response_version_id_fkey FOREIGN KEY (version_id) REFERENCES content.benchmark_version(id) ON DELETE CASCADE;


--
-- Name: blog_article blog_article_head; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_article
    ADD CONSTRAINT blog_article_head FOREIGN KEY (route, page_id, article_id, head_revision_id) REFERENCES content.blog_revision(route, page_id, article_id, revision_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: blog_article blog_article_route_page_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_article
    ADD CONSTRAINT blog_article_route_page_id_fkey FOREIGN KEY (route, page_id) REFERENCES content.page(route, page_id);


--
-- Name: blog_comment blog_comment_route_page_id_article_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_comment
    ADD CONSTRAINT blog_comment_route_page_id_article_id_fkey FOREIGN KEY (route, page_id, article_id) REFERENCES content.blog_article(route, page_id, article_id);


--
-- Name: blog_release blog_release_route_page_id_article_id_revision_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_release
    ADD CONSTRAINT blog_release_route_page_id_article_id_revision_id_fkey FOREIGN KEY (route, page_id, article_id, revision_id) REFERENCES content.blog_revision(route, page_id, article_id, revision_id);


--
-- Name: blog_revision blog_revision_route_page_id_article_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.blog_revision
    ADD CONSTRAINT blog_revision_route_page_id_article_id_fkey FOREIGN KEY (route, page_id, article_id) REFERENCES content.blog_article(route, page_id, article_id);


--
-- Name: publication_policy board_realm_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_policy
    ADD CONSTRAINT board_realm_fk FOREIGN KEY (route, realm_id) REFERENCES community.realm(route, realm_id);


--
-- Name: publication_slow_actor board_slow_actor_route_board_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_slow_actor
    ADD CONSTRAINT board_slow_actor_route_board_id_fkey FOREIGN KEY (route, board_id) REFERENCES content.publication_policy(route, board_id) ON DELETE CASCADE;


--
-- Name: publication_slow_mode board_slow_mode_route_board_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_slow_mode
    ADD CONSTRAINT board_slow_mode_route_board_id_fkey FOREIGN KEY (route, board_id) REFERENCES content.publication_policy(route, board_id) ON DELETE CASCADE;


--
-- Name: publication_slow_permit board_slow_permit_route_board_id_actor_key_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_slow_permit
    ADD CONSTRAINT board_slow_permit_route_board_id_actor_key_fkey FOREIGN KEY (route, board_id, actor_key) REFERENCES content.publication_slow_actor(route, board_id, actor_key) ON DELETE CASCADE;


--
-- Name: publication_slow_permit board_slow_permit_route_board_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_slow_permit
    ADD CONSTRAINT board_slow_permit_route_board_id_fkey FOREIGN KEY (route, board_id) REFERENCES content.publication_policy(route, board_id) ON DELETE CASCADE;


--
-- Name: community_poll_ballot community_poll_ballot_route_thread_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_ballot
    ADD CONSTRAINT community_poll_ballot_route_thread_id_fkey FOREIGN KEY (route, thread_id) REFERENCES content.community_poll(route, thread_id);


--
-- Name: community_poll_ballot community_poll_ballot_route_thread_id_option_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_ballot
    ADD CONSTRAINT community_poll_ballot_route_thread_id_option_id_fkey FOREIGN KEY (route, thread_id, option_id) REFERENCES content.community_poll_option(route, thread_id, option_id);


--
-- Name: community_poll_count community_poll_count_route_thread_id_option_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_count
    ADD CONSTRAINT community_poll_count_route_thread_id_option_id_fkey FOREIGN KEY (route, thread_id, option_id) REFERENCES content.community_poll_option(route, thread_id, option_id);


--
-- Name: community_poll_option community_poll_option_route_thread_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll_option
    ADD CONSTRAINT community_poll_option_route_thread_id_fkey FOREIGN KEY (route, thread_id) REFERENCES content.community_poll(route, thread_id);


--
-- Name: community_poll community_poll_route_thread_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.community_poll
    ADD CONSTRAINT community_poll_route_thread_id_fkey FOREIGN KEY (route, thread_id) REFERENCES content.thread(route, thread_id);


--
-- Name: conversation_activity_repair_frontier conversation_activity_repair_frontier_partition_no_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.conversation_activity_repair_frontier
    ADD CONSTRAINT conversation_activity_repair_frontier_partition_no_fkey FOREIGN KEY (partition_no) REFERENCES core.partition(partition_no);


--
-- Name: conversation_subject conversation_subject_public_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.conversation_subject
    ADD CONSTRAINT conversation_subject_public_id_fkey FOREIGN KEY (public_id) REFERENCES content.conversation(public_id) ON DELETE CASCADE;


--
-- Name: discussion_view_alert discussion_view_alert_route_account_id_view_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.discussion_view_alert
    ADD CONSTRAINT discussion_view_alert_route_account_id_view_id_fkey FOREIGN KEY (route, account_id, view_id) REFERENCES content.discussion_view(route, account_id, view_id) ON DELETE CASCADE;


--
-- Name: drive_part drive_part_object_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_part
    ADD CONSTRAINT drive_part_object_id_fkey FOREIGN KEY (object_id) REFERENCES content.file_object(id);


--
-- Name: drive_part drive_part_version_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.drive_part
    ADD CONSTRAINT drive_part_version_id_fkey FOREIGN KEY (version_id) REFERENCES content.drive_version(id);


--
-- Name: edition_publication edition_publication_route_edition_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.edition_publication
    ADD CONSTRAINT edition_publication_route_edition_id_fkey FOREIGN KEY (route, edition_id) REFERENCES content.edition(route, edition_id);


--
-- Name: file_charge_policy file_charge_policy_rule_revision_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.file_charge_policy
    ADD CONSTRAINT file_charge_policy_rule_revision_fkey FOREIGN KEY (rule_revision) REFERENCES content.file_charge_rule(revision);


--
-- Name: hosted_catalogue hosted_catalogue_route_catalogue_id_head_revision_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_catalogue
    ADD CONSTRAINT hosted_catalogue_route_catalogue_id_head_revision_id_fkey FOREIGN KEY (route, catalogue_id, head_revision_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: hosted_catalogue hosted_catalogue_route_catalogue_id_manuscript_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_catalogue
    ADD CONSTRAINT hosted_catalogue_route_catalogue_id_manuscript_id_fkey FOREIGN KEY (route, catalogue_id, manuscript_id) REFERENCES content.manuscript(route, catalogue_id, document_id);


--
-- Name: hosted_catalogue hosted_catalogue_route_catalogue_id_publication_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_catalogue
    ADD CONSTRAINT hosted_catalogue_route_catalogue_id_publication_id_fkey FOREIGN KEY (route, catalogue_id, publication_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: hosted_catalogue hosted_catalogue_route_thread_id_catalogue_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_catalogue
    ADD CONSTRAINT hosted_catalogue_route_thread_id_catalogue_id_fkey FOREIGN KEY (route, thread_id, catalogue_id) REFERENCES content.post(route, thread_id, post_id);


--
-- Name: hosted_chapter_language_binding hosted_chapter_language_bindi_route_catalogue_id_occurrenc_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_binding
    ADD CONSTRAINT hosted_chapter_language_bindi_route_catalogue_id_occurrenc_fkey FOREIGN KEY (route, catalogue_id, occurrence_id, draft_start, language) REFERENCES content.hosted_chapter_language_key(route, catalogue_id, occurrence_id, draft_start, language) ON DELETE CASCADE;


--
-- Name: hosted_chapter_language_key hosted_chapter_language_key_route_catalogue_id_occurrence__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_key
    ADD CONSTRAINT hosted_chapter_language_key_route_catalogue_id_occurrence__fkey FOREIGN KEY (route, catalogue_id, occurrence_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id) ON DELETE CASCADE;


--
-- Name: hosted_chapter_language_namespace hosted_chapter_language_names_route_catalogue_id_publicati_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_namespace
    ADD CONSTRAINT hosted_chapter_language_names_route_catalogue_id_publicati_fkey FOREIGN KEY (route, catalogue_id, publication_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_chapter_language_namespace hosted_chapter_language_namesp_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_namespace
    ADD CONSTRAINT hosted_chapter_language_namesp_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id) ON DELETE CASCADE;


--
-- Name: hosted_chapter_language_namespace hosted_chapter_language_namespace_route_catalogue_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_namespace
    ADD CONSTRAINT hosted_chapter_language_namespace_route_catalogue_id_fkey FOREIGN KEY (route, catalogue_id) REFERENCES content.hosted_catalogue(route, catalogue_id);


--
-- Name: hosted_chapter_language_snapshot hosted_chapter_language_snaps_route_catalogue_id_namespace_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_snapshot
    ADD CONSTRAINT hosted_chapter_language_snaps_route_catalogue_id_namespace_fkey FOREIGN KEY (route, catalogue_id, namespace_id) REFERENCES content.hosted_chapter_language_namespace(route, catalogue_id, namespace_id) ON DELETE CASCADE;


--
-- Name: hosted_chapter_language_snapshot hosted_chapter_language_snaps_route_catalogue_id_occurrenc_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_language_snapshot
    ADD CONSTRAINT hosted_chapter_language_snaps_route_catalogue_id_occurrenc_fkey FOREIGN KEY (route, catalogue_id, occurrence_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_manuscript_candidate hosted_manuscript_candidate_route_catalogue_id_generation__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_manuscript_candidate
    ADD CONSTRAINT hosted_manuscript_candidate_route_catalogue_id_generation__fkey FOREIGN KEY (route, catalogue_id, generation_id) REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);


--
-- Name: hosted_manuscript_estimate hosted_manuscript_estimate_route_catalogue_id_publication__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_manuscript_estimate
    ADD CONSTRAINT hosted_manuscript_estimate_route_catalogue_id_publication__fkey FOREIGN KEY (route, catalogue_id, publication_id) REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_manuscript_pin hosted_manuscript_pin_route_catalogue_id_document_id_revis_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_manuscript_pin
    ADD CONSTRAINT hosted_manuscript_pin_route_catalogue_id_document_id_revis_fkey FOREIGN KEY (route, catalogue_id, document_id, revision_id) REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id);


--
-- Name: hosted_occurrence hosted_occurrence_route_catalogue_id_document_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_occurrence
    ADD CONSTRAINT hosted_occurrence_route_catalogue_id_document_id_fkey FOREIGN KEY (route, catalogue_id, document_id) REFERENCES content.manuscript(route, catalogue_id, document_id);


--
-- Name: hosted_occurrence hosted_occurrence_route_catalogue_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_occurrence
    ADD CONSTRAINT hosted_occurrence_route_catalogue_id_fkey FOREIGN KEY (route, catalogue_id) REFERENCES content.hosted_catalogue(route, catalogue_id);


--
-- Name: hosted_occurrence_state_version hosted_occurrence_state_versi_route_catalogue_id_generatio_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_occurrence_state_version
    ADD CONSTRAINT hosted_occurrence_state_versi_route_catalogue_id_generatio_fkey FOREIGN KEY (route, catalogue_id, generation_id) REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);


--
-- Name: hosted_occurrence_state_version hosted_occurrence_state_versi_route_catalogue_id_occurrenc_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_occurrence_state_version
    ADD CONSTRAINT hosted_occurrence_state_versi_route_catalogue_id_occurrenc_fkey FOREIGN KEY (route, catalogue_id, occurrence_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_occurrence_state_version hosted_occurrence_state_versi_route_catalogue_id_parent_oc_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_occurrence_state_version
    ADD CONSTRAINT hosted_occurrence_state_versi_route_catalogue_id_parent_oc_fkey FOREIGN KEY (route, catalogue_id, parent_occurrence_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_order_node_version hosted_order_node_version_route_catalogue_id_generation_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_order_node_version
    ADD CONSTRAINT hosted_order_node_version_route_catalogue_id_generation_id_fkey FOREIGN KEY (route, catalogue_id, generation_id) REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);


--
-- Name: hosted_order_node_version hosted_order_node_version_route_catalogue_id_node_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_order_node_version
    ADD CONSTRAINT hosted_order_node_version_route_catalogue_id_node_id_fkey FOREIGN KEY (route, catalogue_id, node_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_order_node_version hosted_order_node_version_route_catalogue_id_tree_parent_i_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_order_node_version
    ADD CONSTRAINT hosted_order_node_version_route_catalogue_id_tree_parent_i_fkey FOREIGN KEY (route, catalogue_id, tree_parent_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_post_subject hosted_post_subject_route_thread_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_post_subject
    ADD CONSTRAINT hosted_post_subject_route_thread_id_fkey FOREIGN KEY (route, thread_id) REFERENCES content.thread(route, thread_id);


--
-- Name: hosted_publication_activation hosted_publication_activatio_route_catalogue_id_expected__fkey1; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activatio_route_catalogue_id_expected__fkey1 FOREIGN KEY (route, catalogue_id, expected_publication_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_publication_activation_vector hosted_publication_activation__route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation_vector
    ADD CONSTRAINT hosted_publication_activation__route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_activation(route, catalogue_id, stage_id) ON DELETE CASCADE;


--
-- Name: hosted_publication_activation hosted_publication_activation_route_catalogue_id_expected__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_expected__fkey FOREIGN KEY (route, catalogue_id, expected_head_revision_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_publication_activation hosted_publication_activation_route_catalogue_id_publicati_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_publicati_fkey FOREIGN KEY (route, catalogue_id, publication_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_publication_activation hosted_publication_activation_route_catalogue_id_source_re_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_source_re_fkey FOREIGN KEY (route, catalogue_id, source_revision_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_publication_activation_dependency hosted_publication_activation_route_catalogue_id_stage_id__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation_dependency
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_stage_id__fkey FOREIGN KEY (route, catalogue_id, stage_id, pass_id, home_no) REFERENCES content.hosted_publication_activation_vector(route, catalogue_id, stage_id, pass_id, home_no);


--
-- Name: hosted_publication_activation hosted_publication_activation_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_version_release_candidate(route, catalogue_id, stage_id);


--
-- Name: hosted_publication_activation_dependency hosted_publication_activation_route_catalogue_id_stage_id_fkey1; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation_dependency
    ADD CONSTRAINT hosted_publication_activation_route_catalogue_id_stage_id_fkey1 FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_activation(route, catalogue_id, stage_id) ON DELETE CASCADE;


--
-- Name: hosted_publication_activation_vector hosted_publication_activation_vector_home_no_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_activation_vector
    ADD CONSTRAINT hosted_publication_activation_vector_home_no_fkey FOREIGN KEY (home_no) REFERENCES core.publication_authority_epoch(home_no);


--
-- Name: hosted_publication_language_target hosted_publication_language__route_catalogue_id_stage_id__fkey1; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_language_target
    ADD CONSTRAINT hosted_publication_language__route_catalogue_id_stage_id__fkey1 FOREIGN KEY (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256) REFERENCES content.hosted_publication_staging_target(route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256);


--
-- Name: hosted_publication_language_progress hosted_publication_language_pr_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_language_progress
    ADD CONSTRAINT hosted_publication_language_pr_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id) ON DELETE CASCADE;


--
-- Name: hosted_publication_language_target hosted_publication_language_t_route_catalogue_id_stage_id__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_language_target
    ADD CONSTRAINT hosted_publication_language_t_route_catalogue_id_stage_id__fkey FOREIGN KEY (route, catalogue_id, stage_id, occurrence_id) REFERENCES content.hosted_publication_staging_candidate(route, catalogue_id, stage_id, occurrence_id) ON DELETE CASCADE;


--
-- Name: hosted_publication_retention_issue hosted_publication_retention__route_catalogue_id_source_re_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_retention_issue
    ADD CONSTRAINT hosted_publication_retention__route_catalogue_id_source_re_fkey FOREIGN KEY (route, catalogue_id, source_revision_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_publication_retention_issue hosted_publication_retention_i_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_retention_issue
    ADD CONSTRAINT hosted_publication_retention_i_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_retention_pending(route, catalogue_id, stage_id) ON DELETE CASCADE;


--
-- Name: hosted_publication_retention_pending hosted_publication_retention_p_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_retention_pending
    ADD CONSTRAINT hosted_publication_retention_p_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_batch hosted_publication_staging_bat_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_batch
    ADD CONSTRAINT hosted_publication_staging_bat_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_candidate hosted_publication_staging_ca_route_catalogue_id_occurrenc_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_candidate
    ADD CONSTRAINT hosted_publication_staging_ca_route_catalogue_id_occurrenc_fkey FOREIGN KEY (route, catalogue_id, occurrence_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_publication_staging_candidate hosted_publication_staging_ca_route_catalogue_id_stage_id__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_candidate
    ADD CONSTRAINT hosted_publication_staging_ca_route_catalogue_id_stage_id__fkey FOREIGN KEY (route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256) REFERENCES content.hosted_publication_staging_target(route, catalogue_id, stage_id, source_key, document_id, target_revision_id, body_sha256);


--
-- Name: hosted_publication_staging_candidate hosted_publication_staging_can_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_candidate
    ADD CONSTRAINT hosted_publication_staging_can_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_cleanup_step hosted_publication_staging_cl_route_catalogue_id_stage_id_fkey1; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_cleanup_step
    ADD CONSTRAINT hosted_publication_staging_cl_route_catalogue_id_stage_id_fkey1 FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging_cleanup(route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_cleanup hosted_publication_staging_cle_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_cleanup
    ADD CONSTRAINT hosted_publication_staging_cle_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_input hosted_publication_staging_inp_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_input
    ADD CONSTRAINT hosted_publication_staging_inp_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging hosted_publication_staging_ordered_source_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_ordered_source_fkey FOREIGN KEY (route, catalogue_id, source_revision_id, source_ordered_generation_id, source_ordered_sequence) REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id, generation_id, sequence);


--
-- Name: hosted_publication_staging hosted_publication_staging_route_catalogue_id_expected_hea_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_route_catalogue_id_expected_hea_fkey FOREIGN KEY (route, catalogue_id, expected_head_revision_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_publication_staging hosted_publication_staging_route_catalogue_id_expected_pub_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_route_catalogue_id_expected_pub_fkey FOREIGN KEY (route, catalogue_id, expected_publication_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_publication_staging hosted_publication_staging_route_catalogue_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_route_catalogue_id_fkey FOREIGN KEY (route, catalogue_id) REFERENCES content.hosted_catalogue(route, catalogue_id);


--
-- Name: hosted_publication_staging hosted_publication_staging_route_catalogue_id_source_revis_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging
    ADD CONSTRAINT hosted_publication_staging_route_catalogue_id_source_revis_fkey FOREIGN KEY (route, catalogue_id, source_revision_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_publication_staging_seal hosted_publication_staging_sea_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_seal
    ADD CONSTRAINT hosted_publication_staging_sea_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_step hosted_publication_staging_ste_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_step
    ADD CONSTRAINT hosted_publication_staging_ste_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);


--
-- Name: hosted_publication_staging_target hosted_publication_staging_tar_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_publication_staging_target
    ADD CONSTRAINT hosted_publication_staging_tar_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);


--
-- Name: hosted_chapter_release hosted_release_candidate_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_release
    ADD CONSTRAINT hosted_release_candidate_fk FOREIGN KEY (route, catalogue_id, candidate_generation_id, occurrence_id, candidate_sequence) REFERENCES content.hosted_occurrence_state_version(route, catalogue_id, generation_id, occurrence_id, sequence) ON DELETE CASCADE;


--
-- Name: hosted_chapter_release hosted_release_language_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_release
    ADD CONSTRAINT hosted_release_language_fk FOREIGN KEY (route, catalogue_id, namespace_id, occurrence_id, language) REFERENCES content.hosted_chapter_language_snapshot(route, catalogue_id, namespace_id, occurrence_id, language) ON DELETE CASCADE;


--
-- Name: hosted_chapter_release hosted_release_occurrence_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_release
    ADD CONSTRAINT hosted_release_occurrence_fk FOREIGN KEY (route, catalogue_id, occurrence_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_chapter_release hosted_release_publication_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_chapter_release
    ADD CONSTRAINT hosted_release_publication_fk FOREIGN KEY (route, catalogue_id, first_publication_id) REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_serial_start hosted_serial_start_publication_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_serial_start
    ADD CONSTRAINT hosted_serial_start_publication_fk FOREIGN KEY (route, catalogue_id, publication_id) REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_serial_start hosted_serial_start_release_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_serial_start
    ADD CONSTRAINT hosted_serial_start_release_fk FOREIGN KEY (route, catalogue_id, set_id, language, occurrence_id) REFERENCES content.hosted_chapter_release(route, catalogue_id, set_id, language, occurrence_id) ON DELETE CASCADE;


--
-- Name: hosted_sibling_root_version hosted_sibling_root_version_route_catalogue_id_generation__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_sibling_root_version
    ADD CONSTRAINT hosted_sibling_root_version_route_catalogue_id_generation__fkey FOREIGN KEY (route, catalogue_id, generation_id) REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);


--
-- Name: hosted_sibling_root_version hosted_sibling_root_version_route_catalogue_id_parent_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_sibling_root_version
    ADD CONSTRAINT hosted_sibling_root_version_route_catalogue_id_parent_id_fkey FOREIGN KEY (route, catalogue_id, parent_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_sibling_root_version hosted_sibling_root_version_route_catalogue_id_root_node_i_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_sibling_root_version
    ADD CONSTRAINT hosted_sibling_root_version_route_catalogue_id_root_node_i_fkey FOREIGN KEY (route, catalogue_id, root_node_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_structure_revision hosted_structure_revision_ordered_snapshot_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_structure_revision
    ADD CONSTRAINT hosted_structure_revision_ordered_snapshot_fkey FOREIGN KEY (route, catalogue_id, revision_id) REFERENCES content.hosted_version_revision(route, catalogue_id, revision_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: hosted_structure_revision hosted_structure_revision_route_catalogue_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_structure_revision
    ADD CONSTRAINT hosted_structure_revision_route_catalogue_id_fkey FOREIGN KEY (route, catalogue_id) REFERENCES content.hosted_catalogue(route, catalogue_id);


--
-- Name: hosted_structure_revision hosted_structure_revision_route_catalogue_id_source_revisi_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_structure_revision
    ADD CONSTRAINT hosted_structure_revision_route_catalogue_id_source_revisi_fkey FOREIGN KEY (route, catalogue_id, source_revision_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_tree_generation hosted_tree_generation_route_catalogue_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_tree_generation
    ADD CONSTRAINT hosted_tree_generation_route_catalogue_id_fkey FOREIGN KEY (route, catalogue_id) REFERENCES content.hosted_catalogue(route, catalogue_id);


--
-- Name: hosted_tree_snapshot_version hosted_tree_snapshot_version_route_catalogue_id_chapter_ro_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_tree_snapshot_version
    ADD CONSTRAINT hosted_tree_snapshot_version_route_catalogue_id_chapter_ro_fkey FOREIGN KEY (route, catalogue_id, chapter_root_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_tree_snapshot_version hosted_tree_snapshot_version_route_catalogue_id_generation_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_tree_snapshot_version
    ADD CONSTRAINT hosted_tree_snapshot_version_route_catalogue_id_generation_fkey FOREIGN KEY (route, catalogue_id, generation_id) REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);


--
-- Name: hosted_tree_snapshot_version hosted_tree_snapshot_version_route_catalogue_id_preorder_r_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_tree_snapshot_version
    ADD CONSTRAINT hosted_tree_snapshot_version_route_catalogue_id_preorder_r_fkey FOREIGN KEY (route, catalogue_id, preorder_root_id) REFERENCES content.hosted_occurrence(route, catalogue_id, occurrence_id);


--
-- Name: hosted_version_candidate_cleanup_step hosted_version_candidate_clea_route_catalogue_id_stage_id_fkey1; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_candidate_cleanup_step
    ADD CONSTRAINT hosted_version_candidate_clea_route_catalogue_id_stage_id_fkey1 FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_version_candidate_cleanup(route, catalogue_id, stage_id);


--
-- Name: hosted_version_candidate_cleanup hosted_version_candidate_clean_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_candidate_cleanup
    ADD CONSTRAINT hosted_version_candidate_clean_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging(route, catalogue_id, stage_id);


--
-- Name: hosted_version_release_candidate hosted_version_release_candi_route_catalogue_id_expected__fkey1; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candi_route_catalogue_id_expected__fkey1 FOREIGN KEY (route, catalogue_id, expected_publication_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_version_release_candidate hosted_version_release_candid_route_catalogue_id_expected__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candid_route_catalogue_id_expected__fkey FOREIGN KEY (route, catalogue_id, expected_head_revision_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_version_release_candidate hosted_version_release_candid_route_catalogue_id_generatio_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candid_route_catalogue_id_generatio_fkey FOREIGN KEY (route, catalogue_id, generation_id) REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id);


--
-- Name: hosted_version_release_candidate hosted_version_release_candid_route_catalogue_id_source_re_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candid_route_catalogue_id_source_re_fkey FOREIGN KEY (route, catalogue_id, source_revision_id) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id);


--
-- Name: hosted_version_release_candidate_page hosted_version_release_candid_route_catalogue_id_stage_id_fkey1; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_release_candidate_page
    ADD CONSTRAINT hosted_version_release_candid_route_catalogue_id_stage_id_fkey1 FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_version_release_candidate(route, catalogue_id, stage_id);


--
-- Name: hosted_version_release_candidate hosted_version_release_candida_route_catalogue_id_stage_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_release_candidate
    ADD CONSTRAINT hosted_version_release_candida_route_catalogue_id_stage_id_fkey FOREIGN KEY (route, catalogue_id, stage_id) REFERENCES content.hosted_publication_staging_seal(route, catalogue_id, stage_id);


--
-- Name: hosted_version_revision hosted_version_revision_generation_kind_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_revision
    ADD CONSTRAINT hosted_version_revision_generation_kind_fkey FOREIGN KEY (route, catalogue_id, generation_id, generation_kind) REFERENCES content.hosted_tree_generation(route, catalogue_id, generation_id, generation_kind);


--
-- Name: hosted_version_revision hosted_version_revision_route_catalogue_id_revision_id_rev_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_revision
    ADD CONSTRAINT hosted_version_revision_route_catalogue_id_revision_id_rev_fkey FOREIGN KEY (route, catalogue_id, revision_id, revision_kind) REFERENCES content.hosted_structure_revision(route, catalogue_id, revision_id, kind);


--
-- Name: hosted_version_revision hosted_version_revision_snapshot_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.hosted_version_revision
    ADD CONSTRAINT hosted_version_revision_snapshot_fkey FOREIGN KEY (route, catalogue_id, generation_id, sequence) REFERENCES content.hosted_tree_snapshot_version(route, catalogue_id, generation_id, sequence);


--
-- Name: interactive_decision interactive_decision_route_approval_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.interactive_decision
    ADD CONSTRAINT interactive_decision_route_approval_id_fkey FOREIGN KEY (route, approval_id) REFERENCES content.interactive_submission(route, approval_id) ON DELETE CASCADE;


--
-- Name: interactive_submission interactive_submission_route_package_version_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.interactive_submission
    ADD CONSTRAINT interactive_submission_route_package_version_id_fkey FOREIGN KEY (route, package_version_id) REFERENCES content.interactive_package(route, package_version_id) ON DELETE CASCADE;


--
-- Name: knowledge_document knowledge_document_current_publication_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_document
    ADD CONSTRAINT knowledge_document_current_publication_fk FOREIGN KEY (route, document_id, current_publication_id) REFERENCES content.knowledge_publication(route, document_id, publication_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: knowledge_document knowledge_document_head_revision_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_document
    ADD CONSTRAINT knowledge_document_head_revision_fk FOREIGN KEY (route, document_id, head_revision_id) REFERENCES content.knowledge_revision(route, document_id, revision_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: knowledge_document knowledge_document_notebook_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_document
    ADD CONSTRAINT knowledge_document_notebook_fk FOREIGN KEY (route, notebook_id) REFERENCES content.knowledge_notebook(route, notebook_id);


--
-- Name: knowledge_document_subject knowledge_document_subject_source_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_document_subject
    ADD CONSTRAINT knowledge_document_subject_source_fk FOREIGN KEY (route, document_id) REFERENCES content.knowledge_document(route, document_id) ON DELETE CASCADE;


--
-- Name: knowledge_lifecycle_frontier knowledge_lifecycle_frontier_route_notebook_id_root_docume_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_lifecycle_frontier
    ADD CONSTRAINT knowledge_lifecycle_frontier_route_notebook_id_root_docume_fkey FOREIGN KEY (route, notebook_id, root_document_id) REFERENCES content.knowledge_lifecycle_restore(route, notebook_id, root_document_id) ON DELETE CASCADE;


--
-- Name: knowledge_lifecycle_restore knowledge_lifecycle_restore_route_notebook_id_root_documen_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_lifecycle_restore
    ADD CONSTRAINT knowledge_lifecycle_restore_route_notebook_id_root_documen_fkey FOREIGN KEY (route, notebook_id, root_document_id) REFERENCES content.knowledge_document(route, notebook_id, document_id) ON DELETE CASCADE;


--
-- Name: knowledge_memo knowledge_memo_head_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo
    ADD CONSTRAINT knowledge_memo_head_fk FOREIGN KEY (route, memo_id, head_revision_id) REFERENCES content.knowledge_memo_revision(route, memo_id, revision_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: knowledge_memo_relation knowledge_memo_relation_route_owner_account_id_source_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo_relation
    ADD CONSTRAINT knowledge_memo_relation_route_owner_account_id_source_id_fkey FOREIGN KEY (route, owner_account_id, source_id) REFERENCES content.knowledge_memo(route, owner_account_id, memo_id);


--
-- Name: knowledge_memo_relation knowledge_memo_relation_route_owner_account_id_target_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo_relation
    ADD CONSTRAINT knowledge_memo_relation_route_owner_account_id_target_id_fkey FOREIGN KEY (route, owner_account_id, target_id) REFERENCES content.knowledge_memo(route, owner_account_id, memo_id);


--
-- Name: knowledge_memo_revision knowledge_memo_revision_route_memo_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo_revision
    ADD CONSTRAINT knowledge_memo_revision_route_memo_id_fkey FOREIGN KEY (route, memo_id) REFERENCES content.knowledge_memo(route, memo_id);


--
-- Name: knowledge_memo_tag knowledge_memo_tag_route_memo_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_memo_tag
    ADD CONSTRAINT knowledge_memo_tag_route_memo_id_fkey FOREIGN KEY (route, memo_id) REFERENCES content.knowledge_memo(route, memo_id) ON DELETE CASCADE;


--
-- Name: knowledge_notebook knowledge_notebook_structure_revision_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_notebook
    ADD CONSTRAINT knowledge_notebook_structure_revision_fk FOREIGN KEY (route, notebook_id, structure_revision_id) REFERENCES content.knowledge_structure_revision(route, notebook_id, revision_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: knowledge_placement knowledge_placement_document_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_placement
    ADD CONSTRAINT knowledge_placement_document_fk FOREIGN KEY (route, notebook_id, document_id) REFERENCES content.knowledge_document(route, notebook_id, document_id);


--
-- Name: knowledge_placement knowledge_placement_notebook_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_placement
    ADD CONSTRAINT knowledge_placement_notebook_fk FOREIGN KEY (route, notebook_id) REFERENCES content.knowledge_notebook(route, notebook_id);


--
-- Name: knowledge_placement knowledge_placement_parent_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_placement
    ADD CONSTRAINT knowledge_placement_parent_fk FOREIGN KEY (route, notebook_id, parent_id) REFERENCES content.knowledge_placement(route, notebook_id, placement_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: knowledge_publication knowledge_publication_document_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_publication
    ADD CONSTRAINT knowledge_publication_document_fk FOREIGN KEY (route, document_id) REFERENCES content.knowledge_document(route, document_id);


--
-- Name: knowledge_publication knowledge_publication_revision_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_publication
    ADD CONSTRAINT knowledge_publication_revision_fk FOREIGN KEY (route, document_id, revision_id) REFERENCES content.knowledge_revision(route, document_id, revision_id);


--
-- Name: knowledge_publication_selection knowledge_publication_selection_publication_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_publication_selection
    ADD CONSTRAINT knowledge_publication_selection_publication_fk FOREIGN KEY (route, document_id, lifecycle_generation, revision_id, publication_id) REFERENCES content.knowledge_publication(route, document_id, lifecycle_generation, revision_id, publication_id);


--
-- Name: knowledge_revision knowledge_revision_route_document_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_revision
    ADD CONSTRAINT knowledge_revision_route_document_id_fkey FOREIGN KEY (route, document_id) REFERENCES content.knowledge_document(route, document_id);


--
-- Name: knowledge_structure_change knowledge_structure_change_route_notebook_id_parent_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_change
    ADD CONSTRAINT knowledge_structure_change_route_notebook_id_parent_id_fkey FOREIGN KEY (route, notebook_id, parent_id) REFERENCES content.knowledge_placement(route, notebook_id, placement_id);


--
-- Name: knowledge_structure_change knowledge_structure_change_route_notebook_id_placement_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_change
    ADD CONSTRAINT knowledge_structure_change_route_notebook_id_placement_id_fkey FOREIGN KEY (route, notebook_id, placement_id) REFERENCES content.knowledge_placement(route, notebook_id, placement_id);


--
-- Name: knowledge_structure_change knowledge_structure_change_route_notebook_id_previous_pare_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_change
    ADD CONSTRAINT knowledge_structure_change_route_notebook_id_previous_pare_fkey FOREIGN KEY (route, notebook_id, previous_parent_id) REFERENCES content.knowledge_placement(route, notebook_id, placement_id);


--
-- Name: knowledge_structure_change knowledge_structure_change_route_notebook_id_revision_numb_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_change
    ADD CONSTRAINT knowledge_structure_change_route_notebook_id_revision_numb_fkey FOREIGN KEY (route, notebook_id, revision_number) REFERENCES content.knowledge_structure_revision(route, notebook_id, revision_number);


--
-- Name: knowledge_structure_page knowledge_structure_page_route_notebook_id_document_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_document_id_fkey FOREIGN KEY (route, notebook_id, document_id) REFERENCES content.knowledge_document(route, notebook_id, document_id);


--
-- Name: knowledge_structure_page knowledge_structure_page_route_notebook_id_left_page_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_left_page_id_fkey FOREIGN KEY (route, notebook_id, left_page_id) REFERENCES content.knowledge_structure_page(route, notebook_id, page_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: knowledge_structure_page knowledge_structure_page_route_notebook_id_parent_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_parent_id_fkey FOREIGN KEY (route, notebook_id, parent_id) REFERENCES content.knowledge_placement(route, notebook_id, placement_id);


--
-- Name: knowledge_structure_page knowledge_structure_page_route_notebook_id_placement_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_placement_id_fkey FOREIGN KEY (route, notebook_id, placement_id) REFERENCES content.knowledge_placement(route, notebook_id, placement_id);


--
-- Name: knowledge_structure_page knowledge_structure_page_route_notebook_id_right_page_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_page
    ADD CONSTRAINT knowledge_structure_page_route_notebook_id_right_page_id_fkey FOREIGN KEY (route, notebook_id, right_page_id) REFERENCES content.knowledge_structure_page(route, notebook_id, page_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: knowledge_structure_parent_root knowledge_structure_parent_ro_route_notebook_id_revision_n_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_parent_root
    ADD CONSTRAINT knowledge_structure_parent_ro_route_notebook_id_revision_n_fkey FOREIGN KEY (route, notebook_id, revision_number) REFERENCES content.knowledge_structure_revision(route, notebook_id, revision_number);


--
-- Name: knowledge_structure_parent_root knowledge_structure_parent_ro_route_notebook_id_root_page__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_parent_root
    ADD CONSTRAINT knowledge_structure_parent_ro_route_notebook_id_root_page__fkey FOREIGN KEY (route, notebook_id, root_page_id) REFERENCES content.knowledge_structure_page(route, notebook_id, page_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: knowledge_structure_parent_root knowledge_structure_parent_roo_route_notebook_id_parent_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_parent_root
    ADD CONSTRAINT knowledge_structure_parent_roo_route_notebook_id_parent_id_fkey FOREIGN KEY (route, notebook_id, parent_id) REFERENCES content.knowledge_placement(route, notebook_id, placement_id);


--
-- Name: knowledge_structure_revision knowledge_structure_revision_notebook_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.knowledge_structure_revision
    ADD CONSTRAINT knowledge_structure_revision_notebook_fk FOREIGN KEY (route, notebook_id) REFERENCES content.knowledge_notebook(route, notebook_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: manuscript manuscript_head_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript
    ADD CONSTRAINT manuscript_head_fk FOREIGN KEY (route, catalogue_id, document_id, head_revision_id) REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: manuscript manuscript_published_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript
    ADD CONSTRAINT manuscript_published_fk FOREIGN KEY (route, catalogue_id, document_id, published_revision_id) REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id);


--
-- Name: manuscript_revision_restriction manuscript_revision_restricti_route_catalogue_id_document__fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_revision_restriction
    ADD CONSTRAINT manuscript_revision_restricti_route_catalogue_id_document__fkey FOREIGN KEY (route, catalogue_id, document_id, revision_id) REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id);


--
-- Name: manuscript_revision_restriction manuscript_revision_restricti_route_decision_id_document_i_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_revision_restriction
    ADD CONSTRAINT manuscript_revision_restricti_route_decision_id_document_i_fkey FOREIGN KEY (route, decision_id, document_id, revision_id) REFERENCES content.moderation_decision(route, decision_id, manuscript_id, manuscript_revision_id);


--
-- Name: manuscript_revision_restriction manuscript_revision_restriction_route_decision_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_revision_restriction
    ADD CONSTRAINT manuscript_revision_restriction_route_decision_id_fkey FOREIGN KEY (route, decision_id) REFERENCES content.moderation_decision(route, decision_id);


--
-- Name: manuscript_revision manuscript_revision_route_catalogue_id_document_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript_revision
    ADD CONSTRAINT manuscript_revision_route_catalogue_id_document_id_fkey FOREIGN KEY (route, catalogue_id, document_id) REFERENCES content.manuscript(route, catalogue_id, document_id);


--
-- Name: manuscript manuscript_route_catalogue_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript
    ADD CONSTRAINT manuscript_route_catalogue_id_fkey FOREIGN KEY (route, catalogue_id) REFERENCES content.manuscript(route, document_id);


--
-- Name: manuscript manuscript_withdrawal_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.manuscript
    ADD CONSTRAINT manuscript_withdrawal_fk FOREIGN KEY (route, catalogue_id, document_id, copy_source_revision_id) REFERENCES content.manuscript_revision(route, catalogue_id, document_id, revision_id);


--
-- Name: media media_manuscript_claim_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.media
    ADD CONSTRAINT media_manuscript_claim_fk FOREIGN KEY (route, container_id, claimed_document_id) REFERENCES content.manuscript(route, catalogue_id, document_id);


--
-- Name: media_variant media_variant_route_media_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.media_variant
    ADD CONSTRAINT media_variant_route_media_id_fkey FOREIGN KEY (route, media_id) REFERENCES content.media(route, media_id) ON DELETE CASCADE;


--
-- Name: moderation_appeal moderation_appeal_route_decision_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_appeal
    ADD CONSTRAINT moderation_appeal_route_decision_id_fkey FOREIGN KEY (route, decision_id) REFERENCES content.moderation_decision(route, decision_id);


--
-- Name: moderation_appeal moderation_appeal_route_decision_id_manuscript_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_appeal
    ADD CONSTRAINT moderation_appeal_route_decision_id_manuscript_id_fkey FOREIGN KEY (route, decision_id, manuscript_id) REFERENCES content.moderation_decision(route, decision_id, manuscript_id);


--
-- Name: moderation_decision moderation_decision_revision_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_decision
    ADD CONSTRAINT moderation_decision_revision_fk FOREIGN KEY (route, revision_id) REFERENCES content.revision(route, revision_id);


--
-- Name: moderation_decision moderation_decision_route_manuscript_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_decision
    ADD CONSTRAINT moderation_decision_route_manuscript_id_fkey FOREIGN KEY (route, manuscript_id) REFERENCES content.manuscript(route, document_id);


--
-- Name: moderation_decision moderation_decision_route_manuscript_revision_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.moderation_decision
    ADD CONSTRAINT moderation_decision_route_manuscript_revision_id_fkey FOREIGN KEY (route, manuscript_revision_id) REFERENCES content.manuscript_revision(route, revision_id);


--
-- Name: music_chunk music_chunk_submission_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.music_chunk
    ADD CONSTRAINT music_chunk_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES content.music_submission(id) ON DELETE CASCADE;


--
-- Name: music_chunk music_object; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.music_chunk
    ADD CONSTRAINT music_object FOREIGN KEY (object_id) REFERENCES content.file_object(id);


--
-- Name: page_engagement page_engagement_route_page_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.page_engagement
    ADD CONSTRAINT page_engagement_route_page_id_fkey FOREIGN KEY (route, page_id) REFERENCES content.page(route, page_id) ON DELETE CASCADE;


--
-- Name: page_team page_team_route_page_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.page_team
    ADD CONSTRAINT page_team_route_page_id_fkey FOREIGN KEY (route, page_id) REFERENCES content.page(route, page_id) ON DELETE CASCADE;


--
-- Name: post post_head_revision_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post
    ADD CONSTRAINT post_head_revision_fk FOREIGN KEY (route, thread_id, post_id, head_revision_id) REFERENCES content.revision(route, thread_id, post_id, revision_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: post_revision_restriction post_revision_restriction_route_decision_id_revision_id_po_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post_revision_restriction
    ADD CONSTRAINT post_revision_restriction_route_decision_id_revision_id_po_fkey FOREIGN KEY (route, decision_id, revision_id, post_id) REFERENCES content.moderation_decision(route, decision_id, revision_id, target_id);


--
-- Name: post_revision_restriction post_revision_restriction_route_thread_id_post_id_revision_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post_revision_restriction
    ADD CONSTRAINT post_revision_restriction_route_thread_id_post_id_revision_fkey FOREIGN KEY (route, thread_id, post_id, revision_id) REFERENCES content.revision(route, thread_id, post_id, revision_id);


--
-- Name: post post_route_thread_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post
    ADD CONSTRAINT post_route_thread_id_fkey FOREIGN KEY (route, thread_id) REFERENCES content.thread(route, thread_id);


--
-- Name: post post_route_thread_id_reply_to_post_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post
    ADD CONSTRAINT post_route_thread_id_reply_to_post_id_fkey FOREIGN KEY (route, thread_id, reply_to_post_id) REFERENCES content.post(route, thread_id, post_id);


--
-- Name: post_video post_video_route_thread_id_post_id_revision_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.post_video
    ADD CONSTRAINT post_video_route_thread_id_post_id_revision_id_fkey FOREIGN KEY (route, thread_id, post_id, revision_id) REFERENCES content.revision(route, thread_id, post_id, revision_id);


--
-- Name: protected_work_release_source_consent protected_work_release_source_consent_revision_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.protected_work_release_source_consent
    ADD CONSTRAINT protected_work_release_source_consent_revision_fkey FOREIGN KEY (route, revision_id) REFERENCES content.revision(route, revision_id) ON DELETE CASCADE;


--
-- Name: publication_watch_choice publication_watch_choice_watch_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.publication_watch_choice
    ADD CONSTRAINT publication_watch_choice_watch_fkey FOREIGN KEY (route, watcher_account_id, board_id) REFERENCES content.publication_watch(route, watcher_account_id, board_id) ON DELETE CASCADE;


--
-- Name: realm_discovery_contribution realm_discovery_contribution_route_thread_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.realm_discovery_contribution
    ADD CONSTRAINT realm_discovery_contribution_route_thread_id_fkey FOREIGN KEY (route, thread_id) REFERENCES content.thread(route, thread_id);


--
-- Name: report_triage report_triage_route_report_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.report_triage
    ADD CONSTRAINT report_triage_route_report_id_fkey FOREIGN KEY (route, report_id) REFERENCES content.report(route, report_id);


--
-- Name: review_census_contribution review_census_contribution_route_thread_id_source_version_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.review_census_contribution
    ADD CONSTRAINT review_census_contribution_route_thread_id_source_version_fkey FOREIGN KEY (route, thread_id, source_version) REFERENCES content.review_census_episode(route, thread_id, source_version);


--
-- Name: revision revision_route_thread_id_post_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.revision
    ADD CONSTRAINT revision_route_thread_id_post_id_fkey FOREIGN KEY (route, thread_id, post_id) REFERENCES content.post(route, thread_id, post_id);


--
-- Name: thread thread_accepted_answer_revision_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.thread
    ADD CONSTRAINT thread_accepted_answer_revision_fk FOREIGN KEY (route, thread_id, accepted_answer_post_id, accepted_answer_revision_id) REFERENCES content.revision(route, thread_id, post_id, revision_id);


--
-- Name: thread thread_first_post_fk; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.thread
    ADD CONSTRAINT thread_first_post_fk FOREIGN KEY (route, thread_id, first_post_id) REFERENCES content.post(route, thread_id, post_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: video_decision video_decision_package_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_decision
    ADD CONSTRAINT video_decision_package_id_fkey FOREIGN KEY (package_id) REFERENCES content.video_submission(id);


--
-- Name: video_job video_job_package_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_job
    ADD CONSTRAINT video_job_package_id_fkey FOREIGN KEY (package_id) REFERENCES content.video_submission(id);


--
-- Name: video_part video_part_package_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_part
    ADD CONSTRAINT video_part_package_id_fkey FOREIGN KEY (package_id) REFERENCES content.video_submission(id);


--
-- Name: video_playlist video_playlist_package_id_fkey; Type: FK CONSTRAINT; Schema: content; Owner: -
--

ALTER TABLE ONLY content.video_playlist
    ADD CONSTRAINT video_playlist_package_id_fkey FOREIGN KEY (package_id) REFERENCES content.video_submission(id);


--
-- PostgreSQL database dump complete
--


