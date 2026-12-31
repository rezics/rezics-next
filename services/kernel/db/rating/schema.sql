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
-- Name: rating; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA rating;


--
-- Name: advance_deleted_merge_anchor(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.advance_deleted_merge_anchor() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE successor record;
BEGIN
  PERFORM 1 FROM rating.merge_anchor a
   WHERE a.route=OLD.route AND a.target_id=OLD.target_id
     AND (a.voter_id,a.question_id)=(OLD.voter_id,OLD.question_id)
   FOR UPDATE;
  IF NOT FOUND THEN RETURN OLD; END IF;
  SELECT v.voter_id,v.question_id INTO successor FROM rating.population_vote v
   WHERE v.route=OLD.route AND v.population_id=OLD.population_id AND v.target_id=OLD.target_id
     AND (v.voter_id,v.question_id)>(OLD.voter_id,OLD.question_id)
   ORDER BY v.voter_id,v.question_id LIMIT 1 FOR KEY SHARE;
  UPDATE rating.merge_anchor SET voter_id=successor.voter_id, question_id=successor.question_id,
    done=successor.voter_id IS NULL, revision=revision+1
   WHERE route=OLD.route AND target_id=OLD.target_id;
  RETURN OLD;
END $$;


--
-- Name: bump_realm_rank_publication_generation(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.bump_realm_rank_publication_generation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM nextval('rating.realm_rank_publication_generation');
  RETURN NULL;
END;
$$;


--
-- Name: capture_collection_figure(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.capture_collection_figure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  standard CONSTANT uuid := '00000000-0000-7000-8000-000000000001';
BEGIN
  -- The figure and rank share the Subject home. Never use the population route here.
  IF TG_OP='UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN RETURN NULL; END IF;
  IF OLD.question_id IS DISTINCT FROM standard AND NEW.question_id IS DISTINCT FROM standard THEN RETURN NULL; END IF;
  INSERT INTO rating.collection_change AS current_key(route,population_id,subject_id,stamp)
  SELECT get_byte(uuid_send(subject_id),10)*256+get_byte(uuid_send(subject_id),11),
         population_id,subject_id,semantic.collection_change_stamp()
  FROM (
    SELECT OLD.population_id,OLD.subject_id WHERE OLD.question_id=standard
    UNION
    SELECT NEW.population_id,NEW.subject_id WHERE NEW.question_id=standard
  ) AS keys(population_id,subject_id)
  ORDER BY population_id,subject_id
  ON CONFLICT (route,population_id,subject_id) DO UPDATE
    SET stamp=GREATEST(current_key.stamp,EXCLUDED.stamp);
  RETURN NULL;
END;
$$;


--
-- Name: capture_collection_reset(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.capture_collection_reset() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  standard CONSTANT uuid := '00000000-0000-7000-8000-000000000001';
  global_id CONSTANT uuid := '00000000-0000-8000-8000-000000000000';
BEGIN
  IF TG_OP='TRUNCATE' THEN
    -- Even a truncation of the markers themselves must retire pre-truncate watermarks.
    IF TG_TABLE_NAME IN ('partition_subjects','realm_rank','realm_rank_generation','realm_rank_canonical_state') THEN
      PERFORM rating.mark_collection_reset(0,'canonical',global_id);
    ELSE
      PERFORM rating.mark_collection_reset(0,'standard',global_id);
    END IF;
    RETURN NULL;
  END IF;

  CASE TG_TABLE_NAME
    WHEN 'partition_subjects', 'realm_rank_canonical_state' THEN
      -- An unrelated Subject can invalidate the canonical certificate of an unseen rank.
      IF TG_TABLE_NAME='partition_subjects' AND TG_OP='UPDATE' THEN
        IF ROW(OLD.partition_no,OLD.canonical_generation,OLD.canonical_populated)
           IS NOT DISTINCT FROM ROW(NEW.partition_no,NEW.canonical_generation,NEW.canonical_populated)
        THEN RETURN NULL; END IF;
      END IF;
      IF TG_OP<>'INSERT' THEN
        PERFORM rating.mark_collection_reset(OLD.partition_no,'canonical',global_id);
      END IF;
      IF TG_OP='INSERT' OR (TG_OP='UPDATE' AND OLD.partition_no<>NEW.partition_no) THEN
        PERFORM rating.mark_collection_reset(NEW.partition_no,'canonical',global_id);
      END IF;
    WHEN 'question' THEN
      IF OLD.id=standard OR NEW.id=standard THEN
        PERFORM rating.mark_collection_reset(0,'standard',global_id);
      END IF;
    WHEN 'question_label_head', 'question_lifecycle' THEN
      IF OLD.question_id=standard OR NEW.question_id=standard THEN
        PERFORM rating.mark_collection_reset(0,'standard',global_id);
      END IF;
    WHEN 'realm_rank_generation' THEN
      -- First publication and a normal counter advance already have exact affected
      -- figure/rank keys. A lost or replaced generation invalidates the whole selection.
      IF TG_OP='INSERT' THEN RETURN NULL; END IF;
      IF TG_OP='UPDATE' AND NEW.generation>OLD.generation AND
         (NEW.partition_no,NEW.question_id,NEW.population_id)=(OLD.partition_no,OLD.question_id,OLD.population_id)
      THEN RETURN NULL; END IF;
      IF OLD.question_id=standard THEN
        PERFORM rating.mark_collection_reset(OLD.partition_no,'population',OLD.population_id);
      END IF;
      IF NEW.question_id=standard AND (OLD.question_id IS DISTINCT FROM standard OR
         (NEW.partition_no,NEW.population_id)<>(OLD.partition_no,OLD.population_id)) THEN
        PERFORM rating.mark_collection_reset(NEW.partition_no,'population',NEW.population_id);
      END IF;
    WHEN 'population_prior_epoch' THEN
      IF OLD.question_id=standard THEN
        PERFORM rating.mark_collection_reset(OLD.partition_no,'population',OLD.population_id);
      END IF;
      IF NEW.question_id=standard AND (OLD.question_id IS DISTINCT FROM standard OR NEW.population_id<>OLD.population_id) THEN
        PERFORM rating.mark_collection_reset(NEW.partition_no,'population',NEW.population_id);
      END IF;
    WHEN 'collection_reset' THEN
      -- A removed population marker cannot silently release readers of the old cut.
      PERFORM rating.mark_collection_reset(OLD.partition_no,'standard',global_id);
    WHEN 'population_pending', 'collection_change' THEN
      -- Jobs can finish between two reads. Pruning a key must leave a local loss floor.
      IF TG_OP<>'INSERT' THEN
        PERFORM rating.mark_collection_reset(OLD.route/16,'population',OLD.population_id);
      END IF;
      IF TG_OP='INSERT' OR (TG_OP='UPDATE' AND NEW.population_id<>OLD.population_id) THEN
        PERFORM rating.mark_collection_reset(NEW.route/16,'population',NEW.population_id);
      END IF;
    ELSE
      RAISE EXCEPTION 'Unrecognized Collection rating input';
  END CASE;
  RETURN NULL;
END;
$$;


--
-- Name: capture_realm_rank_canonical_name(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.capture_realm_rank_canonical_name() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Serialize with Semantic's committed generation, without writing Semantic or selecting labels.
  -- A stale repeatable-read/serializable snapshot must fail instead of certifying an old key.
  PERFORM 1 FROM semantic.partition_subjects WHERE partition_no=NEW.partition_no FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Realm rank canonical population is unavailable'; END IF;
  SELECT subject.canonical_name INTO NEW.canonical_name FROM semantic.subject AS subject
    WHERE subject.route=get_byte(uuid_send(NEW.subject_id),10)*256+get_byte(uuid_send(NEW.subject_id),11)
      AND subject.subject_id=NEW.subject_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Realm rank canonical Subject is unavailable'; END IF;
  -- The successor is in the entire Semantic home, including hidden Subjects.
  -- Check its membership by primary key, never by a possibly rebuilding rank name.
  NEW.run_continues := EXISTS (
    SELECT FROM (
      SELECT s.subject_id FROM semantic.subject s
      WHERE s.route/16=NEW.partition_no
        AND ROW(s.canonical_name IS NULL,COALESCE(s.canonical_name,'') COLLATE "C",s.subject_id)
          > ROW(NEW.canonical_name IS NULL,COALESCE(NEW.canonical_name,'') COLLATE "C",NEW.subject_id)
      ORDER BY (s.canonical_name IS NULL),COALESCE(s.canonical_name,'') COLLATE "C",s.subject_id LIMIT 1
    ) successor
    JOIN rating.realm_rank r ON r.partition_no=NEW.partition_no AND r.question_id=NEW.question_id
      AND r.population_id=NEW.population_id AND r.subject_id=successor.subject_id
      AND r.question_identity=NEW.question_identity AND r.prior_generation=NEW.prior_generation
      AND r.prior_epoch=NEW.prior_epoch
  );
  RETURN NEW;
END;
$$;


--
-- Name: initialize_question_label(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.initialize_question_label() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.realm_id IS NOT NULL THEN
    INSERT INTO rating.question_label_head (question_id, revision, label, realm_id, grain)
      VALUES (NEW.id, 1, NEW.label, NEW.realm_id, NEW.grain);
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: initialize_vote_counting(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.initialize_vote_counting() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.personal OR NEW.personal) AND
      (NEW.personal, NEW.voter_id, NEW.question_id, NEW.target_id) IS DISTINCT FROM
      (OLD.personal, OLD.voter_id, OLD.question_id, OLD.target_id) THEN
    RAISE EXCEPTION 'Personal answer identity is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.personal THEN
    PERFORM 1 FROM rating.question
      WHERE id = NEW.question_id AND personal AND owner_id = NEW.voter_id
        AND (NEW.units IS NULL OR personal_state = 'active') FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Personal answer requires the owner and an available question' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_OP = 'INSERT' AND NEW.counted_target IS NULL THEN
    NEW.counted_target := NEW.target_id;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.counted_revision := GREATEST(NEW.counted_revision, NEW.revision);
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: keep_question_definition(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.keep_question_definition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.owner_erased THEN
      RAISE EXCEPTION 'A new question cannot claim erasure' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  -- Erasure removes only the actor reference. All definition fields, the
  -- Realm, existing captions and keyed population measurements survive.
  IF (OLD.owner_id, OLD.owner_erased) IS DISTINCT FROM (NEW.owner_id, NEW.owner_erased) THEN
    IF NOT OLD.personal AND OLD.owner_id IS NOT NULL AND NEW.owner_id IS NULL AND NEW.owner_erased
        AND (NEW.id, NEW.personal, NEW.realm_id, NEW.revision, NEW.label, NEW.meaning,
             NEW.grain, NEW.minimum_units, NEW.maximum_units, NEW.step_units) IS NOT DISTINCT FROM
            (OLD.id, OLD.personal, OLD.realm_id, OLD.revision, OLD.label, OLD.meaning,
             OLD.grain, OLD.minimum_units, OLD.maximum_units, OLD.step_units)
        AND EXISTS (SELECT FROM core.history_seal
          WHERE partition_no=OLD.erasure_home AND account_id=OLD.owner_id
            AND account_route=get_byte(uuid_send(OLD.owner_id),10)*256+get_byte(uuid_send(OLD.owner_id),11)
            AND barrier_id=OLD.owner_id AND phase IN ('sealed','complete') FOR SHARE) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Question author changes require sealed erasure' USING ERRCODE = '23514';
  END IF;
  -- A BEFORE trigger cannot compare the generated shared_id. Only authored definition fields are immutable.
  IF (OLD.personal OR NEW.personal OR OLD.realm_id IS NOT NULL OR NEW.realm_id IS NOT NULL) AND
      (NEW.id, NEW.owner_id, NEW.personal, NEW.realm_id, NEW.revision, NEW.label, NEW.meaning,
       NEW.grain, NEW.minimum_units, NEW.maximum_units, NEW.step_units) IS DISTINCT FROM
      (OLD.id, OLD.owner_id, OLD.personal, OLD.realm_id, OLD.revision, OLD.label, OLD.meaning,
       OLD.grain, OLD.minimum_units, OLD.maximum_units, OLD.step_units) THEN
    RAISE EXCEPTION 'Authored question definitions are immutable; create another question';
  END IF;
  IF OLD.personal AND (NEW.personal_state, NEW.personal_lifecycle_revision) IS DISTINCT FROM
      (OLD.personal_state, OLD.personal_lifecycle_revision) AND
      (NEW.personal_state = OLD.personal_state OR NEW.personal_lifecycle_revision <> OLD.personal_lifecycle_revision + 1) THEN
    RAISE EXCEPTION 'Invalid personal question transition' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: keep_question_label_revision(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.keep_question_label_revision() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.author_id IS NULL OR NEW.author_erased THEN
      RAISE EXCEPTION 'A new caption requires its author' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.author_id IS NOT NULL AND NEW.author_id IS NULL AND NEW.author_erased
      AND (NEW.question_id, NEW.revision, NEW.label, NEW.changed_at) IS NOT DISTINCT FROM
          (OLD.question_id, OLD.revision, OLD.label, OLD.changed_at)
      AND EXISTS (SELECT FROM core.history_seal
        WHERE partition_no=OLD.erasure_home AND account_id=OLD.author_id
          AND account_route=get_byte(uuid_send(OLD.author_id),10)*256+get_byte(uuid_send(OLD.author_id),11)
          AND barrier_id=OLD.author_id AND phase IN ('sealed','complete') FOR SHARE) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Question caption revisions are immutable';
END;
$$;


--
-- Name: mark_collection_reset(integer, text, uuid); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.mark_collection_reset(home integer, kind text, population uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO rating.collection_reset AS current_reset(partition_no,scope,population_id,stamp)
    VALUES (home,kind,population,semantic.collection_change_stamp())
  ON CONFLICT (partition_no,scope,population_id) DO UPDATE
    SET stamp=GREATEST(current_reset.stamp,EXCLUDED.stamp);
END;
$$;


--
-- Name: nonnegative_histogram(bigint[]); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.nonnegative_histogram(histogram_values bigint[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  SELECT cardinality(histogram_values) > 0
     AND array_position(histogram_values, NULL::bigint) IS NULL
     AND 0::bigint <= ALL(histogram_values)
$$;


--
-- Name: publish_realm_rank(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.publish_realm_rank() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  changed integer;
  home integer := COALESCE(NEW.partition_no,OLD.partition_no);
  target uuid := COALESCE(NEW.subject_id,OLD.subject_id);
  target_name text;
  predecessor uuid;
BEGIN
  IF TG_OP <> 'DELETE' AND NEW.population_id <> '00000000-0000-8000-8000-000000000000'::uuid
     AND NEW.score IS NOT NULL AND NEW.as_of IS NOT NULL THEN
    INSERT INTO rating.realm_rank
      (partition_no,question_id,population_id,subject_id,count,mean,score,prior_epoch,prior_generation,revision,as_of,question_identity)
    VALUES (NEW.partition_no,NEW.question_id,NEW.population_id,NEW.subject_id,NEW.count,NEW.mean,NEW.score,
            NEW.prior_epoch,NEW.published_prior_generation,NEW.revision,NEW.as_of,NEW.question_identity)
    ON CONFLICT (partition_no,question_id,population_id,subject_id) DO UPDATE
      SET count=EXCLUDED.count,mean=EXCLUDED.mean,score=EXCLUDED.score,prior_epoch=EXCLUDED.prior_epoch,
          prior_generation=EXCLUDED.prior_generation,revision=EXCLUDED.revision,as_of=EXCLUDED.as_of,question_identity=EXCLUDED.question_identity
      WHERE (realm_rank.count,realm_rank.mean,realm_rank.score,realm_rank.prior_epoch,
             realm_rank.prior_generation,realm_rank.revision,realm_rank.as_of,realm_rank.question_identity)
        IS DISTINCT FROM (EXCLUDED.count,EXCLUDED.mean,EXCLUDED.score,EXCLUDED.prior_epoch,
                          EXCLUDED.prior_generation,EXCLUDED.revision,EXCLUDED.as_of,EXCLUDED.question_identity);
  ELSE
    DELETE FROM rating.realm_rank
      WHERE partition_no=OLD.partition_no AND question_id=OLD.question_id
        AND population_id=OLD.population_id AND subject_id=OLD.subject_id;
  END IF;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed > 0 THEN
    INSERT INTO rating.realm_rank_generation(partition_no,question_id,population_id,generation)
    VALUES (COALESCE(NEW.partition_no,OLD.partition_no),COALESCE(NEW.question_id,OLD.question_id),
            COALESCE(NEW.population_id,OLD.population_id),1)
    ON CONFLICT (partition_no,question_id,population_id) DO UPDATE
      SET generation=realm_rank_generation.generation+1;

    -- The generation write serializes this question/population in the home.
    -- Recompute *after* it, including our own edge on insert. A stale fixed
    -- snapshot loses that write. A fresh snapshot sees the preceding publisher.
    -- Deletion, including erasure, must repair the surviving predecessor too.
    IF TG_OP <> 'UPDATE' OR
       ROW(OLD.question_identity,OLD.published_prior_generation,OLD.prior_epoch,OLD.score IS NOT NULL AND OLD.as_of IS NOT NULL)
       IS DISTINCT FROM
       ROW(NEW.question_identity,NEW.published_prior_generation,NEW.prior_epoch,NEW.score IS NOT NULL AND NEW.as_of IS NOT NULL) THEN
      PERFORM 1 FROM semantic.partition_subjects WHERE partition_no=home FOR SHARE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Realm rank canonical population is unavailable'; END IF;
      SELECT s.canonical_name INTO target_name FROM semantic.subject s
        WHERE s.route=get_byte(uuid_send(target),10)*256+get_byte(uuid_send(target),11)
          AND s.subject_id=target;
      -- Physical Subject removal already invalidated the entire home's coverage.
      IF FOUND THEN
        SELECT s.subject_id INTO predecessor FROM semantic.subject s
          WHERE s.route/16=home
            AND ROW(s.canonical_name IS NULL,COALESCE(s.canonical_name,'') COLLATE "C",s.subject_id)
              < ROW(target_name IS NULL,COALESCE(target_name,'') COLLATE "C",target)
          ORDER BY (s.canonical_name IS NULL) DESC,COALESCE(s.canonical_name,'') COLLATE "C" DESC,s.subject_id DESC LIMIT 1;
        UPDATE rating.realm_rank r SET canonical_name=r.canonical_name
          WHERE r.partition_no=home AND r.question_id=COALESCE(NEW.question_id,OLD.question_id)
            AND r.population_id=COALESCE(NEW.population_id,OLD.population_id)
            AND r.subject_id IN (target,predecessor);
      END IF;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: rebuild_realm_rank_canonical_order(integer, integer, boolean); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.rebuild_realm_rank_canonical_order(p_partition integer, p_limit integer, p_restart boolean DEFAULT false) RETURNS TABLE(complete boolean, consumed integer, canonical_generation bigint, revision bigint)
    LANGUAGE plpgsql
    AS $$
DECLARE
  current_generation bigint;
  build rating.realm_rank_canonical_state%ROWTYPE;
  keys refcursor;
  candidate record;
  consumed_count integer := 0;
BEGIN
  IF p_partition IS NULL OR p_partition NOT BETWEEN 0 AND 4095 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 200
     OR p_restart IS NULL THEN
    RAISE EXCEPTION 'Invalid Realm rank canonical rebuild page';
  END IF;
  PERFORM 1 FROM core.partition WHERE partition_no=p_partition AND write_state='active' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Realm rank canonical home is unavailable'; END IF;
  SELECT population.canonical_generation INTO current_generation FROM semantic.partition_subjects AS population
    WHERE population.partition_no=p_partition FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Realm rank canonical population is unavailable'; END IF;
  INSERT INTO rating.realm_rank_canonical_state(partition_no) VALUES(p_partition) ON CONFLICT DO NOTHING;
  SELECT state.* INTO build FROM rating.realm_rank_canonical_state AS state
    WHERE state.partition_no=p_partition FOR UPDATE;
  IF NOT p_restart AND build.canonical_generation=current_generation THEN
    RETURN QUERY SELECT true,0,current_generation,build.revision;
    RETURN;
  END IF;
  IF p_restart OR build.building_generation IS DISTINCT FROM current_generation THEN
    UPDATE rating.realm_rank_canonical_state AS state
      SET canonical_generation=NULL,building_generation=current_generation,
          after_question=NULL,after_population=NULL,after_subject=NULL,revision=state.revision+1
      WHERE state.partition_no=p_partition RETURNING state.* INTO build;
  END IF;
  IF build.after_question IS NULL THEN
    OPEN keys FOR SELECT question_id,population_id,subject_id FROM rating.realm_rank
      WHERE partition_no=p_partition ORDER BY question_id,population_id,subject_id LIMIT p_limit FOR UPDATE;
  ELSE
    OPEN keys FOR SELECT question_id,population_id,subject_id FROM rating.realm_rank
      WHERE partition_no=p_partition
        AND (question_id,population_id,subject_id)>(build.after_question,build.after_population,build.after_subject)
      ORDER BY question_id,population_id,subject_id LIMIT p_limit FOR UPDATE;
  END IF;
  LOOP
    FETCH keys INTO candidate;
    EXIT WHEN NOT FOUND;
    -- The installed native capture trigger refreshes the current Semantic key and its successor edge.
    UPDATE rating.realm_rank AS rank SET canonical_name=rank.canonical_name
      WHERE rank.partition_no=p_partition AND rank.question_id=candidate.question_id
        AND rank.population_id=candidate.population_id AND rank.subject_id=candidate.subject_id;
    consumed_count := consumed_count+1;
    build.after_question := candidate.question_id;
    build.after_population := candidate.population_id;
    build.after_subject := candidate.subject_id;
  END LOOP;
  CLOSE keys;
  UPDATE rating.realm_rank_canonical_state AS state
    SET canonical_generation=CASE WHEN consumed_count<p_limit THEN current_generation ELSE NULL END,
        building_generation=CASE WHEN consumed_count<p_limit THEN NULL ELSE current_generation END,
        after_question=CASE WHEN consumed_count<p_limit THEN NULL ELSE build.after_question END,
        after_population=CASE WHEN consumed_count<p_limit THEN NULL ELSE build.after_population END,
        after_subject=CASE WHEN consumed_count<p_limit THEN NULL ELSE build.after_subject END,
        revision=state.revision+1
    WHERE state.partition_no=p_partition RETURNING state.* INTO build;
  RETURN QUERY SELECT build.canonical_generation IS NOT DISTINCT FROM current_generation,
                      consumed_count,current_generation,build.revision;
END;
$$;


--
-- Name: require_population_total_delivery(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.require_population_total_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (TG_OP = 'INSERT' OR (NEW.count, NEW.sum) IS DISTINCT FROM (OLD.count, OLD.sum))
     AND current_setting('rating.population_total_writer', true) IS DISTINCT FROM 'population-home-v1' THEN
    RAISE EXCEPTION 'Rating population totals require population-home delivery';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: touch_identity_rating_repair_later_vote(); Type: FUNCTION; Schema: rating; Owner: -
--

CREATE FUNCTION rating.touch_identity_rating_repair_later_vote() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM semantic.mark_identity_rating_repair_later_vote(NEW.route / 16, NEW.voter_id, NEW.question_id, NEW.target_id);
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: aggregate_component; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.aggregate_component (
    route integer NOT NULL,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    target_id uuid NOT NULL,
    shard smallint NOT NULL,
    count bigint NOT NULL,
    sum bigint NOT NULL,
    histogram bigint[] NOT NULL,
    applied_at timestamp with time zone NOT NULL,
    CONSTRAINT aggregate_component_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT aggregate_component_count_check CHECK ((count >= 0)),
    CONSTRAINT aggregate_component_histogram_check CHECK (rating.nonnegative_histogram(histogram)),
    CONSTRAINT aggregate_component_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT aggregate_component_shard_check CHECK (((shard >= 0) AND (shard <= 15))),
    CONSTRAINT aggregate_component_sum_check CHECK ((sum >= 0))
);


--
-- Name: classification_aggregate; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.classification_aggregate (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    association_id uuid NOT NULL,
    binding_hash bytea NOT NULL,
    support_count integer NOT NULL,
    oppose_count integer NOT NULL,
    false_positive_count integer NOT NULL,
    generation bigint NOT NULL,
    as_of timestamp with time zone NOT NULL,
    CONSTRAINT classification_aggregate_binding_hash_check CHECK ((octet_length(binding_hash) = 32)),
    CONSTRAINT classification_aggregate_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT classification_aggregate_check1 CHECK ((route = ((get_byte(uuid_send(association_id), 10) * 256) + get_byte(uuid_send(association_id), 11)))),
    CONSTRAINT classification_aggregate_check2 CHECK ((false_positive_count <= (support_count + oppose_count))),
    CONSTRAINT classification_aggregate_false_positive_count_check CHECK ((false_positive_count >= 0)),
    CONSTRAINT classification_aggregate_generation_check CHECK ((generation > 0)),
    CONSTRAINT classification_aggregate_oppose_count_check CHECK ((oppose_count >= 0)),
    CONSTRAINT classification_aggregate_support_count_check CHECK ((support_count >= 0))
);


--
-- Name: classification_aggregate_source; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.classification_aggregate_source (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    association_id uuid NOT NULL,
    binding_hash bytea NOT NULL,
    source_partition integer NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT classification_aggregate_source_binding_hash_check CHECK ((octet_length(binding_hash) = 32)),
    CONSTRAINT classification_aggregate_source_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT classification_aggregate_source_check1 CHECK ((route = ((get_byte(uuid_send(association_id), 10) * 256) + get_byte(uuid_send(association_id), 11)))),
    CONSTRAINT classification_aggregate_source_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT classification_aggregate_source_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095))),
    CONSTRAINT classification_aggregate_source_source_position_check CHECK ((source_position > 0))
);


--
-- Name: classification_ballot; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.classification_ballot (
    route integer NOT NULL,
    actor_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    association_id uuid NOT NULL,
    binding_hash bytea NOT NULL,
    assessment text,
    false_positive boolean NOT NULL,
    revision bigint NOT NULL,
    eligibility_generation bigint NOT NULL,
    eligible boolean NOT NULL,
    CONSTRAINT classification_ballot_assessment_check CHECK ((assessment = ANY (ARRAY['support'::text, 'oppose'::text]))),
    CONSTRAINT classification_ballot_binding_hash_check CHECK ((octet_length(binding_hash) = 32)),
    CONSTRAINT classification_ballot_check CHECK ((route = ((get_byte(uuid_send(actor_id), 10) * 256) + get_byte(uuid_send(actor_id), 11)))),
    CONSTRAINT classification_ballot_check1 CHECK (((get_byte(uuid_send(subject_id), 10) = get_byte(uuid_send(association_id), 10)) AND (get_byte(uuid_send(subject_id), 11) = get_byte(uuid_send(association_id), 11)))),
    CONSTRAINT classification_ballot_check2 CHECK (((assessment IS NOT NULL) OR (NOT false_positive))),
    CONSTRAINT classification_ballot_eligibility_generation_check CHECK ((eligibility_generation > 0)),
    CONSTRAINT classification_ballot_revision_check CHECK ((revision > 0))
);


--
-- Name: classification_ballot_actor; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.classification_ballot_actor (
    route integer NOT NULL,
    actor_id uuid NOT NULL,
    eligible boolean NOT NULL,
    generation bigint NOT NULL,
    tombstoned boolean NOT NULL,
    cleanup_pending boolean NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    cleanup_epoch integer DEFAULT 0 NOT NULL,
    cleanup_position bigint DEFAULT 0 NOT NULL,
    cleanup_event_seq integer DEFAULT 0 NOT NULL,
    CONSTRAINT classification_ballot_actor_check CHECK ((route = ((get_byte(uuid_send(actor_id), 10) * 256) + get_byte(uuid_send(actor_id), 11)))),
    CONSTRAINT classification_ballot_actor_check1 CHECK (((NOT eligible) OR (NOT tombstoned))),
    CONSTRAINT classification_ballot_actor_cleanup_check CHECK (((cleanup_epoch >= 0) AND (cleanup_position >= 0) AND ((cleanup_event_seq >= 0) AND (cleanup_event_seq <= 999)))),
    CONSTRAINT classification_ballot_actor_generation_check CHECK ((generation > 0)),
    CONSTRAINT classification_ballot_actor_source_epoch_check CHECK ((source_epoch >= 0)),
    CONSTRAINT classification_ballot_actor_source_position_check CHECK ((source_position >= 0))
);


--
-- Name: classification_contribution; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.classification_contribution (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    association_id uuid NOT NULL,
    binding_hash bytea NOT NULL,
    actor_route integer NOT NULL,
    actor_id uuid NOT NULL,
    assessment text,
    false_positive boolean NOT NULL,
    revision bigint NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    eligibility_generation bigint NOT NULL,
    eligible boolean NOT NULL,
    CONSTRAINT classification_contribution_assessment_check CHECK ((assessment = ANY (ARRAY['support'::text, 'oppose'::text]))),
    CONSTRAINT classification_contribution_binding_hash_check CHECK ((octet_length(binding_hash) = 32)),
    CONSTRAINT classification_contribution_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT classification_contribution_check1 CHECK ((route = ((get_byte(uuid_send(association_id), 10) * 256) + get_byte(uuid_send(association_id), 11)))),
    CONSTRAINT classification_contribution_check2 CHECK ((actor_route = ((get_byte(uuid_send(actor_id), 10) * 256) + get_byte(uuid_send(actor_id), 11)))),
    CONSTRAINT classification_contribution_check3 CHECK (((assessment IS NOT NULL) OR (NOT false_positive))),
    CONSTRAINT classification_contribution_eligibility_generation_check CHECK ((eligibility_generation > 0)),
    CONSTRAINT classification_contribution_revision_check CHECK ((revision > 0)),
    CONSTRAINT classification_contribution_source_epoch_check CHECK ((source_epoch > 0)),
    CONSTRAINT classification_contribution_source_position_check CHECK ((source_position > 0))
);


--
-- Name: collection_change; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.collection_change (
    route integer NOT NULL,
    population_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    stamp bigint NOT NULL,
    CONSTRAINT collection_change_route_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT collection_change_stamp_check CHECK ((stamp > 0))
);


--
-- Name: collection_reset; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.collection_reset (
    partition_no integer NOT NULL,
    scope text NOT NULL,
    population_id uuid NOT NULL,
    stamp bigint NOT NULL,
    CONSTRAINT collection_reset_partition_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT collection_reset_stamp_check CHECK ((stamp > 0))
);


--
-- Name: delivery; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.delivery (
    partition_no integer NOT NULL,
    "position" bigint NOT NULL,
    event_seq integer NOT NULL,
    consumer text NOT NULL COLLATE pg_catalog."C",
    epoch integer NOT NULL,
    event_id uuid NOT NULL,
    progress jsonb,
    CONSTRAINT delivery_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT delivery_progress_check CHECK (((jsonb_typeof(progress) = 'object'::text) AND (octet_length((progress)::text) <= 8192)))
);


--
-- Name: delivery_lane; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.delivery_lane (
    partition_no integer NOT NULL,
    consumer text NOT NULL COLLATE pg_catalog."C",
    lease uuid,
    next_run timestamp with time zone DEFAULT clock_timestamp(),
    CONSTRAINT delivery_lane_consumer_check CHECK ((consumer = ANY (ARRAY['rating_aggregate'::text, 'rating_population_total'::text, 'rating_public_figure'::text, 'rating_voter_realms'::text, 'rating_voter_eligibility'::text, 'rating_segment_job'::text, 'rating_subject_merge_job'::text]))),
    CONSTRAINT delivery_lane_lease CHECK (((lease IS NULL) OR (next_run IS NOT NULL))),
    CONSTRAINT delivery_lane_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095)))
);


--
-- Name: erasure_dispatch; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.erasure_dispatch (
    route integer NOT NULL,
    voter_id uuid NOT NULL,
    transition_id uuid NOT NULL,
    dispatch_id uuid DEFAULT gen_random_uuid() NOT NULL,
    populations uuid[] NOT NULL,
    phase text DEFAULT 'starting'::text NOT NULL,
    population_index integer DEFAULT 0 NOT NULL,
    delivery jsonb,
    delivery_at timestamp with time zone,
    due timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    turn bigint DEFAULT 0 NOT NULL,
    CONSTRAINT erasure_dispatch_delivery_check CHECK ((((delivery IS NULL) = (delivery_at IS NULL)) AND ((delivery IS NULL) OR ((phase = 'paging'::text) AND (octet_length((delivery)::text) <= 1048576))))),
    CONSTRAINT erasure_dispatch_phase_check CHECK ((phase = ANY (ARRAY['starting'::text, 'paging'::text, 'finishing'::text]))),
    CONSTRAINT erasure_dispatch_population_check CHECK ((((cardinality(populations) >= 1) AND (cardinality(populations) <= 101)) AND (population_index >= 0) AND (population_index < cardinality(populations)))),
    CONSTRAINT erasure_dispatch_route_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11))))
);


--
-- Name: erasure_page; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.erasure_page (
    route integer NOT NULL,
    voter_id uuid NOT NULL,
    page_id uuid NOT NULL,
    terminal boolean NOT NULL,
    had_votes boolean DEFAULT false NOT NULL,
    role_partition integer DEFAULT 0 NOT NULL,
    role_generation bigint,
    role_due timestamp with time zone DEFAULT statement_timestamp(),
    dispatch_turn bigint DEFAULT 0 NOT NULL,
    CONSTRAINT erasure_page_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11)))),
    CONSTRAINT erasure_page_role_partition_check CHECK (((role_partition >= 0) AND (role_partition <= 4096))),
    CONSTRAINT erasure_page_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: erasure_population; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.erasure_population (
    route integer NOT NULL,
    population_id uuid NOT NULL,
    dispatch_id uuid NOT NULL,
    finished boolean DEFAULT false NOT NULL,
    CONSTRAINT erasure_population_route_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11))))
);


--
-- Name: identity_repair_receipt; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.identity_repair_receipt (
    route integer NOT NULL,
    voter_id uuid NOT NULL,
    page_id uuid NOT NULL,
    work_id uuid NOT NULL,
    generation bigint NOT NULL,
    digest text NOT NULL,
    transaction_id uuid NOT NULL,
    obligation_id text,
    mapping_digest text,
    checkpoint jsonb,
    terminal boolean NOT NULL,
    mode text NOT NULL,
    CONSTRAINT identity_repair_receipt_authority_check CHECK ((((mode = 'repair'::text) AND (obligation_id IS NOT NULL) AND (mapping_digest IS NOT NULL)) OR ((mode = 'withdrawal'::text) AND (obligation_id IS NULL) AND (mapping_digest IS NULL)))),
    CONSTRAINT identity_repair_receipt_digest_check CHECK ((digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT identity_repair_receipt_generation_check CHECK ((generation > 0)),
    CONSTRAINT identity_repair_receipt_mapping_digest_check CHECK ((mapping_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT identity_repair_receipt_mode_check CHECK ((mode = ANY (ARRAY['repair'::text, 'withdrawal'::text]))),
    CONSTRAINT identity_repair_receipt_obligation_id_check CHECK ((octet_length(obligation_id) <= 255)),
    CONSTRAINT identity_repair_receipt_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT identity_repair_receipt_voter_route_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11))))
);


--
-- Name: identity_work_frame; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.identity_work_frame (
    route integer NOT NULL,
    voter_id uuid NOT NULL,
    generation bigint NOT NULL,
    work_id uuid NOT NULL,
    state text NOT NULL,
    mode text NOT NULL,
    cursor jsonb,
    through_key jsonb,
    selected jsonb,
    CONSTRAINT identity_work_frame_generation_check CHECK ((generation > 0)),
    CONSTRAINT identity_work_frame_mode_check CHECK ((mode = ANY (ARRAY['repair'::text, 'withdrawal'::text]))),
    CONSTRAINT identity_work_frame_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT identity_work_frame_selected_check CHECK ((octet_length(jsonb_send(selected)) <= 65537)),
    CONSTRAINT identity_work_frame_state_check CHECK ((state = ANY (ARRAY['active'::text, 'complete'::text, 'cancelled'::text]))),
    CONSTRAINT identity_work_frame_voter_route_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11))))
);


--
-- Name: merge_anchor; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.merge_anchor (
    route integer NOT NULL,
    target_id uuid NOT NULL,
    population_id uuid NOT NULL,
    partition_no integer NOT NULL,
    "position" bigint NOT NULL,
    event_seq integer NOT NULL,
    consumer text NOT NULL COLLATE pg_catalog."C",
    token uuid DEFAULT gen_random_uuid() NOT NULL,
    revision bigint DEFAULT 1 NOT NULL,
    voter_id uuid,
    question_id uuid,
    done boolean DEFAULT false NOT NULL,
    CONSTRAINT merge_anchor_consumer_check CHECK ((consumer = 'rating_subject_merge_job'::text)),
    CONSTRAINT merge_anchor_pair CHECK (((voter_id IS NULL) = (question_id IS NULL))),
    CONSTRAINT merge_anchor_phase CHECK (((voter_id IS NULL) = (done OR (revision = 1)))),
    CONSTRAINT merge_anchor_population_id_check CHECK ((population_id = '00000000-0000-8000-8000-000000000000'::uuid)),
    CONSTRAINT merge_anchor_revision_check CHECK ((revision > 0)),
    CONSTRAINT merge_anchor_route CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11))))
);


--
-- Name: population_pending; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_pending (
    route integer NOT NULL,
    population_id uuid NOT NULL,
    pending_jobs integer NOT NULL,
    CONSTRAINT population_pending_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT population_pending_pending_jobs_check CHECK ((pending_jobs >= 0)),
    CONSTRAINT population_pending_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: population_prior_epoch; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_prior_epoch (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    epoch integer DEFAULT 0 NOT NULL,
    generation bigint DEFAULT 0 NOT NULL,
    start_count bigint,
    m numeric(12,4),
    c bigint,
    question_identity text DEFAULT '[1,"work",0,20,1]'::text,
    CONSTRAINT population_prior_epoch_c_check CHECK (((c IS NULL) OR (c >= 1))),
    CONSTRAINT population_prior_epoch_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT population_prior_epoch_check1 CHECK ((((start_count IS NULL) AND (m IS NULL) AND (c IS NULL)) OR ((start_count IS NOT NULL) AND (m IS NOT NULL) AND (c IS NOT NULL)))),
    CONSTRAINT population_prior_epoch_check2 CHECK ((((epoch = 0) AND (start_count IS NULL)) OR (epoch >= 1))),
    CONSTRAINT population_prior_epoch_epoch_check CHECK ((epoch >= 0)),
    CONSTRAINT population_prior_epoch_generation_check CHECK ((generation >= 0)),
    CONSTRAINT population_prior_epoch_m_check CHECK (((m IS NULL) OR ((m >= (0)::numeric) AND (m <= (10)::numeric)))),
    CONSTRAINT population_prior_epoch_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT population_prior_epoch_start_count_check CHECK (((start_count IS NULL) OR (start_count >= 50)))
);


--
-- Name: population_prior_republish; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_prior_republish (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    generation bigint NOT NULL,
    after_subject_id uuid,
    CONSTRAINT population_prior_republish_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT population_prior_republish_generation_check CHECK ((generation >= 1)),
    CONSTRAINT population_prior_republish_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: population_total_clock; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_total_clock (
    partition_no integer NOT NULL,
    generation bigint NOT NULL,
    pending bigint NOT NULL,
    CONSTRAINT population_total_clock_generation_check CHECK ((generation > 0)),
    CONSTRAINT population_total_clock_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT population_total_clock_pending_check CHECK ((pending >= 0))
);


--
-- Name: population_total_component; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_total_component (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    shard smallint NOT NULL,
    count bigint NOT NULL,
    sum bigint NOT NULL,
    needs_epoch_check boolean DEFAULT false NOT NULL,
    CONSTRAINT population_total_component_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT population_total_component_count_check CHECK ((count >= 0)),
    CONSTRAINT population_total_component_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT population_total_component_shard_check CHECK (((shard >= 0) AND (shard <= 15))),
    CONSTRAINT population_total_component_sum_check CHECK ((sum >= 0))
);


--
-- Name: population_total_delivery; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_total_delivery (
    partition_no integer NOT NULL,
    population_id uuid NOT NULL,
    serial bigint NOT NULL,
    payload jsonb NOT NULL,
    pending boolean DEFAULT true NOT NULL,
    CONSTRAINT population_total_delivery_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT population_total_delivery_payload_check CHECK (((jsonb_typeof(payload) = 'object'::text) AND (octet_length((payload)::text) <= 65536))),
    CONSTRAINT population_total_delivery_serial_check CHECK ((serial > 0))
);


--
-- Name: population_total_inbox; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_total_inbox (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    population_id uuid NOT NULL,
    source_partition integer NOT NULL,
    serial bigint NOT NULL,
    payload jsonb NOT NULL,
    applied boolean DEFAULT false NOT NULL,
    CONSTRAINT population_total_inbox_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT population_total_inbox_payload_check CHECK (((jsonb_typeof(payload) = 'object'::text) AND (octet_length((payload)::text) <= 65536))),
    CONSTRAINT population_total_inbox_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT population_total_inbox_serial_check CHECK ((serial > 0)),
    CONSTRAINT population_total_inbox_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095)))
);


--
-- Name: population_total_received; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_total_received (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    population_id uuid NOT NULL,
    source_partition integer NOT NULL,
    serial bigint DEFAULT 0 NOT NULL,
    CONSTRAINT population_total_received_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT population_total_received_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT population_total_received_serial_check CHECK ((serial >= 0)),
    CONSTRAINT population_total_received_source_partition_check CHECK (((source_partition >= 0) AND (source_partition <= 4095)))
);


--
-- Name: population_total_source; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_total_source (
    partition_no integer NOT NULL,
    population_id uuid NOT NULL,
    serial bigint NOT NULL,
    CONSTRAINT population_total_source_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT population_total_source_serial_check CHECK ((serial > 0))
);


--
-- Name: population_vote; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_vote (
    route integer NOT NULL,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    target_id uuid NOT NULL,
    voter_id uuid NOT NULL,
    counting_key text NOT NULL,
    units integer,
    at timestamp with time zone NOT NULL,
    revision integer NOT NULL,
    CONSTRAINT population_vote_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT population_vote_counting_key_check CHECK ((counting_key ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT population_vote_revision_check CHECK ((revision >= 1)),
    CONSTRAINT population_vote_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT population_vote_units_check CHECK (((units IS NULL) OR ((units >= 0) AND (units <= 4096))))
);


--
-- Name: population_vote_removal; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.population_vote_removal (
    route integer NOT NULL,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    target_id uuid NOT NULL,
    voter_id uuid NOT NULL,
    revision integer NOT NULL,
    CONSTRAINT population_vote_removal_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT population_vote_removal_revision_check CHECK ((revision >= 1)),
    CONSTRAINT population_vote_removal_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: public_figure; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.public_figure (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    count bigint DEFAULT 0 NOT NULL,
    mean numeric(12,4),
    score numeric(12,4),
    m numeric(12,4),
    c bigint,
    prior_epoch integer,
    revision bigint DEFAULT 0 NOT NULL,
    as_of timestamp with time zone,
    "position" bigint DEFAULT 0 NOT NULL,
    pending_position bigint,
    pending_prior_generation bigint,
    published_prior_generation bigint DEFAULT 0 NOT NULL,
    question_identity text DEFAULT '[1,"work",0,20,1]'::text,
    CONSTRAINT public_figure_check CHECK (((pending_position IS NULL) OR (pending_position > "position"))),
    CONSTRAINT public_figure_check1 CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT public_figure_check2 CHECK ((((mean IS NULL) OR ((mean >= (0)::numeric) AND (mean <= (10)::numeric))) AND ((m IS NULL) OR ((m >= (0)::numeric) AND (m <= (10)::numeric))))),
    CONSTRAINT public_figure_check3 CHECK ((((score IS NULL) OR ((score >= (0)::numeric) AND (score <= (10)::numeric))) AND ((c IS NULL) OR (c >= 1)))),
    CONSTRAINT public_figure_count_check CHECK ((count >= 0)),
    CONSTRAINT public_figure_pending_prior_generation_check CHECK (((pending_prior_generation IS NULL) OR (pending_prior_generation > 0))),
    CONSTRAINT public_figure_position_check CHECK (("position" >= 0)),
    CONSTRAINT public_figure_prior_epoch_check CHECK (((prior_epoch IS NULL) OR (prior_epoch >= 1))),
    CONSTRAINT public_figure_published_prior_generation_check CHECK ((published_prior_generation >= 0)),
    CONSTRAINT public_figure_revision_check CHECK ((revision >= 0)),
    CONSTRAINT public_figure_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: question; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.question (
    id uuid NOT NULL,
    owner_id uuid,
    revision integer NOT NULL,
    label text NOT NULL,
    grain text NOT NULL,
    minimum_units integer NOT NULL,
    maximum_units integer NOT NULL,
    step_units integer NOT NULL,
    realm_id uuid,
    meaning text,
    personal boolean DEFAULT false NOT NULL,
    personal_state text,
    personal_lifecycle_revision integer,
    owner_erased boolean DEFAULT false NOT NULL,
    erasure_home integer GENERATED ALWAYS AS ((((get_byte(uuid_send(id), 10) * 256) + get_byte(uuid_send(id), 11)) / 16)) STORED,
    shared_id uuid GENERATED ALWAYS AS (
CASE
    WHEN (NOT personal) THEN id
    ELSE NULL::uuid
END) STORED,
    CONSTRAINT question_check CHECK (((minimum_units >= 0) AND (maximum_units >= minimum_units) AND (step_units > 0))),
    CONSTRAINT question_check1 CHECK ((((maximum_units - minimum_units) % step_units) = 0)),
    CONSTRAINT question_grain_check CHECK ((grain = ANY (ARRAY['work'::text, 'release'::text, 'episode'::text, 'character'::text]))),
    CONSTRAINT question_label_check CHECK (((char_length(label) >= 1) AND (char_length(label) <= 200))),
    CONSTRAINT question_personal_check CHECK (((NOT personal) OR ((owner_id IS NOT NULL) AND (realm_id IS NULL) AND (meaning IS NOT NULL) AND ((char_length(btrim(meaning)) >= 1) AND (char_length(btrim(meaning)) <= 2000)) AND (char_length(meaning) <= 2000) AND (char_length(btrim(label)) > 0) AND (grain = 'work'::text) AND (revision = 1) AND (minimum_units = 0) AND (maximum_units = 10) AND (step_units = 1) AND (get_byte(uuid_send(id), 10) = get_byte(uuid_send(owner_id), 10)) AND (get_byte(uuid_send(id), 11) = get_byte(uuid_send(owner_id), 11))))),
    CONSTRAINT question_personal_lifecycle_check CHECK (((personal AND (personal_state IS NOT NULL) AND (personal_state = ANY (ARRAY['active'::text, 'retired'::text])) AND (personal_lifecycle_revision IS NOT NULL) AND (personal_lifecycle_revision >= 1)) OR ((NOT personal) AND (personal_state IS NULL) AND (personal_lifecycle_revision IS NULL)))),
    CONSTRAINT question_realm_definition_check CHECK ((personal OR ((realm_id IS NULL) AND (meaning IS NULL)) OR ((realm_id IS NOT NULL) AND ((owner_id IS NOT NULL) OR owner_erased) AND (meaning IS NOT NULL) AND ((char_length(btrim(meaning)) >= 1) AND (char_length(btrim(meaning)) <= 2000)) AND ((char_length(btrim(label)) >= 1) AND (char_length(btrim(label)) <= 200)) AND (minimum_units >= 0) AND (maximum_units <= 4096) AND (maximum_units > minimum_units) AND (get_byte(uuid_send(id), 10) = get_byte(uuid_send(realm_id), 10)) AND (get_byte(uuid_send(id), 11) = get_byte(uuid_send(realm_id), 11))))),
    CONSTRAINT question_revision_check CHECK ((revision >= 1))
);


--
-- Name: question_label_head; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.question_label_head (
    question_id uuid NOT NULL,
    revision integer NOT NULL,
    label text NOT NULL,
    realm_id uuid,
    grain text,
    selectable boolean DEFAULT true NOT NULL,
    CONSTRAINT question_label_head_label_check CHECK ((((char_length(label) >= 1) AND (char_length(label) <= 200)) AND (length(btrim(label)) > 0))),
    CONSTRAINT question_label_head_revision_check CHECK ((revision >= 1))
);


--
-- Name: question_label_revision; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.question_label_revision (
    question_id uuid NOT NULL,
    revision integer NOT NULL,
    label text NOT NULL,
    author_id uuid,
    changed_at timestamp with time zone NOT NULL,
    author_erased boolean DEFAULT false NOT NULL,
    erasure_home integer GENERATED ALWAYS AS ((((get_byte(uuid_send(question_id), 10) * 256) + get_byte(uuid_send(question_id), 11)) / 16)) STORED,
    CONSTRAINT question_label_revision_author_check CHECK (((author_id IS NULL) = author_erased)),
    CONSTRAINT question_label_revision_label_check CHECK ((((char_length(label) >= 1) AND (char_length(label) <= 200)) AND (length(btrim(label)) > 0))),
    CONSTRAINT question_label_revision_revision_check CHECK ((revision >= 2))
);


--
-- Name: question_lifecycle; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.question_lifecycle (
    question_id uuid NOT NULL,
    revision integer NOT NULL,
    state text NOT NULL,
    CONSTRAINT question_lifecycle_revision_check CHECK (((revision >= 2) AND (revision <= 2147483647))),
    CONSTRAINT question_lifecycle_state_check CHECK ((state = ANY (ARRAY['active'::text, 'retired'::text])))
);


--
-- Name: question_lifecycle_generation; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.question_lifecycle_generation (
    realm_id uuid NOT NULL,
    generation bigint NOT NULL,
    label_generation bigint DEFAULT 0 NOT NULL,
    CONSTRAINT question_lifecycle_generation_generation_check CHECK (((generation >= 0) AND (label_generation >= 0)))
);


--
-- Name: realm_rank; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.realm_rank (
    partition_no integer NOT NULL,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    count bigint NOT NULL,
    mean numeric(12,4) NOT NULL,
    score numeric(12,4) NOT NULL,
    prior_epoch integer NOT NULL,
    prior_generation bigint NOT NULL,
    revision bigint NOT NULL,
    as_of timestamp with time zone NOT NULL,
    question_identity text DEFAULT '[1,"work",0,20,1]'::text NOT NULL,
    canonical_name text COLLATE pg_catalog."C",
    run_continues boolean NOT NULL,
    CONSTRAINT realm_rank_check CHECK ((partition_no = (((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)) >> 4))),
    CONSTRAINT realm_rank_count_check CHECK ((count >= 5)),
    CONSTRAINT realm_rank_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095)))
);


--
-- Name: realm_rank_canonical_state; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.realm_rank_canonical_state (
    partition_no integer NOT NULL,
    canonical_generation bigint,
    building_generation bigint,
    after_question uuid,
    after_population uuid,
    after_subject uuid,
    revision bigint DEFAULT 1 NOT NULL,
    CONSTRAINT realm_rank_canonical_state_building_generation_check CHECK ((building_generation > 0)),
    CONSTRAINT realm_rank_canonical_state_canonical_generation_check CHECK ((canonical_generation > 0)),
    CONSTRAINT realm_rank_canonical_state_check CHECK ((((after_question IS NULL) AND (after_population IS NULL) AND (after_subject IS NULL)) OR ((after_question IS NOT NULL) AND (after_population IS NOT NULL) AND (after_subject IS NOT NULL)))),
    CONSTRAINT realm_rank_canonical_state_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT realm_rank_canonical_state_revision_check CHECK ((revision > 0))
);


--
-- Name: realm_rank_delivery; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.realm_rank_delivery (
    route integer NOT NULL,
    consumer text NOT NULL,
    key uuid[] NOT NULL,
    epoch bigint NOT NULL,
    "position" bigint NOT NULL,
    revision integer NOT NULL,
    CONSTRAINT realm_rank_delivery_consumer_check CHECK ((consumer = ANY (ARRAY['membership'::text, 'eligibility'::text, 'aggregate'::text]))),
    CONSTRAINT realm_rank_delivery_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT realm_rank_delivery_key_check CHECK ((((cardinality(key) >= 1) AND (cardinality(key) <= 4)) AND (array_position(key, NULL::uuid) IS NULL))),
    CONSTRAINT realm_rank_delivery_position_check CHECK (("position" > 0)),
    CONSTRAINT realm_rank_delivery_revision_check CHECK ((revision >= 0)),
    CONSTRAINT realm_rank_delivery_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: realm_rank_generation; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.realm_rank_generation (
    partition_no integer NOT NULL,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    generation bigint NOT NULL,
    CONSTRAINT realm_rank_generation_generation_check CHECK ((generation > 0))
);


--
-- Name: realm_rank_publication_generation; Type: SEQUENCE; Schema: rating; Owner: -
--

CREATE SEQUENCE rating.realm_rank_publication_generation
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: source_classification_observation; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.source_classification_observation (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    association_key text NOT NULL,
    digest text NOT NULL,
    association jsonb NOT NULL,
    payload jsonb NOT NULL,
    as_of timestamp with time zone NOT NULL,
    transaction_id uuid NOT NULL,
    CONSTRAINT source_classification_observation_association_check CHECK ((jsonb_typeof(association) = 'object'::text)),
    CONSTRAINT source_classification_observation_association_key_check CHECK ((association_key ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT source_classification_observation_check CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT source_classification_observation_check1 CHECK (((association ->> 'subjectId'::text) = (subject_id)::text)),
    CONSTRAINT source_classification_observation_digest_check CHECK ((digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT source_classification_observation_payload_check CHECK (((jsonb_typeof(payload) = 'object'::text) AND (octet_length((payload)::text) <= 8192))),
    CONSTRAINT source_classification_observation_route_check CHECK (((route >= 0) AND (route <= 65535)))
);


--
-- Name: source_classification_slot; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.source_classification_slot (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    association_key text NOT NULL,
    digest text
);


--
-- Name: source_statistic; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.source_statistic (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    source text NOT NULL,
    source_record_id text NOT NULL,
    scale_min integer NOT NULL,
    scale_max integer NOT NULL,
    mean numeric NOT NULL,
    count integer NOT NULL,
    as_of date NOT NULL,
    licence text NOT NULL,
    attribution text NOT NULL,
    transaction_id uuid NOT NULL,
    source_alias text DEFAULT 'vndb'::text NOT NULL,
    observation_digest text,
    figures jsonb,
    CONSTRAINT source_statistic_attribution_check CHECK (((char_length(attribution) >= 1) AND (char_length(attribution) <= 2000))),
    CONSTRAINT source_statistic_check CHECK ((scale_max > scale_min)),
    CONSTRAINT source_statistic_check1 CHECK (((mean >= (scale_min)::numeric) AND (mean <= (scale_max)::numeric))),
    CONSTRAINT source_statistic_check2 CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT source_statistic_count_check CHECK ((count > 0)),
    CONSTRAINT source_statistic_figures_check CHECK (((figures IS NULL) OR ((source = 'bangumi'::text) AND (jsonb_typeof(figures) = 'object'::text) AND ((figures ->> 'schemaVersion'::text) = '1'::text) AND (octet_length((figures)::text) <= 4096)))),
    CONSTRAINT source_statistic_licence_check CHECK (((char_length(licence) >= 1) AND (char_length(licence) <= 1024))),
    CONSTRAINT source_statistic_observation_digest_check CHECK ((observation_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT source_statistic_provider_check CHECK (((scale_max <= 4096) AND ((source = 'vndb'::text) OR ((scale_min = 0) AND (scale_max = 10) AND (source_record_id ~ '^[1-9][0-9]*$'::text) AND (length(source_record_id) <= 16) AND
CASE
    WHEN (source_record_id ~ '^[1-9][0-9]{0,15}$'::text) THEN ((source_record_id)::numeric <= ('9007199254740991'::bigint)::numeric)
    ELSE false
END)))),
    CONSTRAINT source_statistic_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT source_statistic_scale_min_check CHECK ((scale_min >= 0)),
    CONSTRAINT source_statistic_source_alias_check CHECK ((((octet_length(source_alias) >= 1) AND (octet_length(source_alias) <= 32)) AND (source_alias ~ '^[a-z][a-z0-9_-]{0,31}$'::text) AND (source_alias !~ '[^a-z0-9_-]'::text))),
    CONSTRAINT source_statistic_source_check CHECK ((source = ANY (ARRAY['vndb'::text, 'bangumi'::text]))),
    CONSTRAINT source_statistic_source_record_id_check CHECK (((char_length(source_record_id) >= 1) AND (char_length(source_record_id) <= 1024)))
);


--
-- Name: source_statistic_head; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.source_statistic_head (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    source text NOT NULL,
    digest text NOT NULL,
    last_order bigint DEFAULT 0 NOT NULL,
    last_seek_order bigint DEFAULT 0 NOT NULL,
    CONSTRAINT source_statistic_head_last_order_check CHECK ((last_order >= 0)),
    CONSTRAINT source_statistic_head_last_seek_order_check CHECK ((last_seek_order >= 0))
);


--
-- Name: source_statistic_observation; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.source_statistic_observation (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    source text NOT NULL,
    digest text NOT NULL,
    source_alias text NOT NULL,
    source_record_id text NOT NULL,
    as_of date NOT NULL,
    payload jsonb NOT NULL,
    transaction_id uuid NOT NULL,
    payload_version smallint DEFAULT 1 NOT NULL,
    local_order bigint,
    seek_order bigint NOT NULL,
    CONSTRAINT source_observation_bytes_check CHECK ((octet_length((payload)::text) <= 32768)),
    CONSTRAINT source_statistic_observation_check CHECK (((source = 'vndb'::text) OR ((source_record_id ~ '^[1-9][0-9]{0,15}$'::text) AND
CASE
    WHEN (source_record_id ~ '^[1-9][0-9]{0,15}$'::text) THEN ((source_record_id)::numeric <= ('9007199254740991'::bigint)::numeric)
    ELSE false
END))),
    CONSTRAINT source_statistic_observation_check1 CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT source_statistic_observation_check2 CHECK ((((payload ->> 'sourceAlias'::text) = source_alias) AND ((payload ->> 'sourceRecordId'::text) = source_record_id) AND ((payload ->> 'asOf'::text) = (as_of)::text))),
    CONSTRAINT source_statistic_observation_digest_check1 CHECK ((digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT source_statistic_observation_local_order_check CHECK (((local_order IS NULL) OR (local_order > 0))),
    CONSTRAINT source_statistic_observation_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT source_statistic_observation_payload_version_check CHECK ((payload_version > 0)),
    CONSTRAINT source_statistic_observation_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT source_statistic_observation_seek_order_check CHECK ((seek_order > 0)),
    CONSTRAINT source_statistic_observation_source_alias_check CHECK (((source_alias ~ '^[a-z][a-z0-9_-]{0,31}$'::text) AND (source_alias !~ '[^a-z0-9_-]'::text))),
    CONSTRAINT source_statistic_observation_source_check CHECK ((source = ANY (ARRAY['vndb'::text, 'bangumi'::text]))),
    CONSTRAINT source_statistic_observation_source_record_id_check CHECK (((octet_length(source_record_id) >= 1) AND (octet_length(source_record_id) <= 1024)))
);


--
-- Name: subject_home_prior_input; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.subject_home_prior_input (
    partition_no integer NOT NULL,
    population_route integer NOT NULL,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    generation bigint NOT NULL,
    epoch integer,
    status text NOT NULL,
    m numeric(12,4),
    c bigint,
    question_identity text DEFAULT '[1,"work",0,20,1]'::text,
    CONSTRAINT subject_home_prior_input_c_check CHECK ((c >= 1)),
    CONSTRAINT subject_home_prior_input_check CHECK ((population_route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT subject_home_prior_input_check1 CHECK ((((status = 'absent'::text) AND (generation = 0) AND (epoch IS NULL) AND (m IS NULL) AND (c IS NULL)) OR ((status = 'inactive'::text) AND (generation > 0) AND (epoch IS NOT NULL) AND (m IS NULL) AND (c IS NULL)) OR ((status = 'active'::text) AND (generation > 0) AND (epoch IS NOT NULL) AND (m IS NOT NULL) AND (c IS NOT NULL)))),
    CONSTRAINT subject_home_prior_input_epoch_check CHECK ((epoch >= 1)),
    CONSTRAINT subject_home_prior_input_generation_check CHECK ((generation >= 0)),
    CONSTRAINT subject_home_prior_input_m_check CHECK (((m >= (0)::numeric) AND (m <= (10)::numeric))),
    CONSTRAINT subject_home_prior_input_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT subject_home_prior_input_population_route_check CHECK (((population_route >= 0) AND (population_route <= 65535))),
    CONSTRAINT subject_home_prior_input_status_check CHECK ((status = ANY (ARRAY['absent'::text, 'inactive'::text, 'active'::text])))
);


--
-- Name: vote; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.vote (
    route integer NOT NULL,
    voter_id uuid NOT NULL,
    question_id uuid NOT NULL,
    target_id uuid NOT NULL,
    units integer,
    revision integer NOT NULL,
    changed_at timestamp with time zone NOT NULL,
    transaction_id uuid NOT NULL,
    counted_target uuid,
    counted_revision integer DEFAULT 1 NOT NULL,
    audience text DEFAULT 'private'::text NOT NULL,
    personal boolean DEFAULT false NOT NULL,
    CONSTRAINT vote_audience_check CHECK ((audience = ANY (ARRAY['private'::text, 'public'::text]))),
    CONSTRAINT vote_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11)))),
    CONSTRAINT vote_counted_revision_check CHECK ((counted_revision >= 1)),
    CONSTRAINT vote_personal_check CHECK (((NOT personal) OR ((audience = 'private'::text) AND (counted_target IS NULL) AND ((units IS NULL) OR ((units >= 0) AND (units <= 10)))))),
    CONSTRAINT vote_revision_check CHECK ((revision >= 1)),
    CONSTRAINT vote_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT vote_units_check CHECK (((units IS NULL) OR ((units >= 0) AND (units <= 4096))))
);


--
-- Name: voter_realm; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.voter_realm (
    route integer NOT NULL,
    voter_id uuid NOT NULL,
    realm_id uuid NOT NULL,
    joined_at timestamp with time zone NOT NULL,
    state text NOT NULL,
    cursor_question_id uuid,
    cursor_target_id uuid,
    limit_question_id uuid,
    limit_target_id uuid,
    rejoin boolean DEFAULT false NOT NULL,
    transition_id uuid DEFAULT gen_random_uuid() NOT NULL,
    CONSTRAINT voter_realm_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11)))),
    CONSTRAINT voter_realm_check1 CHECK (((cursor_question_id IS NULL) = (cursor_target_id IS NULL))),
    CONSTRAINT voter_realm_check2 CHECK (((limit_question_id IS NULL) = (limit_target_id IS NULL))),
    CONSTRAINT voter_realm_check3 CHECK (((state = ANY (ARRAY['adding'::text, 'removing'::text])) OR (cursor_question_id IS NULL))),
    CONSTRAINT voter_realm_check4 CHECK (((state = 'removing'::text) OR ((limit_question_id IS NULL) AND (NOT rejoin)))),
    CONSTRAINT voter_realm_check5 CHECK (((cursor_question_id IS NULL) OR (limit_question_id IS NULL) OR (ROW(cursor_question_id, cursor_target_id) <= ROW(limit_question_id, limit_target_id)))),
    CONSTRAINT voter_realm_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT voter_realm_state_check CHECK ((state = ANY (ARRAY['adding'::text, 'counted'::text, 'removing'::text, 'uncounted'::text])))
);


--
-- Name: voter_state; Type: TABLE; Schema: rating; Owner: -
--

CREATE TABLE rating.voter_state (
    route integer NOT NULL,
    voter_id uuid NOT NULL,
    state text DEFAULT 'eligible'::text NOT NULL,
    cursor_question_id uuid,
    cursor_target_id uuid,
    transition_id uuid DEFAULT gen_random_uuid() NOT NULL,
    purge_votes boolean DEFAULT false NOT NULL,
    populations uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT voter_state_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11)))),
    CONSTRAINT voter_state_check1 CHECK (((cursor_question_id IS NULL) = (cursor_target_id IS NULL))),
    CONSTRAINT voter_state_check2 CHECK (((state = ANY (ARRAY['leaving'::text, 'returning'::text])) OR (cursor_question_id IS NULL))),
    CONSTRAINT voter_state_check3 CHECK (((NOT purge_votes) OR (state = 'leaving'::text))),
    CONSTRAINT voter_state_populations_check CHECK ((cardinality(populations) <= 101)),
    CONSTRAINT voter_state_route_check CHECK (((route >= 0) AND (route <= 65535))),
    CONSTRAINT voter_state_state_check CHECK ((state = ANY (ARRAY['eligible'::text, 'leaving'::text, 'ineligible'::text, 'returning'::text])))
);


--
-- Name: aggregate_component aggregate_component_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.aggregate_component
    ADD CONSTRAINT aggregate_component_pkey PRIMARY KEY (route, question_id, population_id, target_id, shard);


--
-- Name: classification_aggregate classification_aggregate_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.classification_aggregate
    ADD CONSTRAINT classification_aggregate_pkey PRIMARY KEY (route, subject_id, association_id, binding_hash);


--
-- Name: classification_aggregate_source classification_aggregate_source_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.classification_aggregate_source
    ADD CONSTRAINT classification_aggregate_source_pkey PRIMARY KEY (route, subject_id, association_id, binding_hash, source_partition);


--
-- Name: classification_ballot_actor classification_ballot_actor_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.classification_ballot_actor
    ADD CONSTRAINT classification_ballot_actor_pkey PRIMARY KEY (route, actor_id);


--
-- Name: classification_ballot classification_ballot_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.classification_ballot
    ADD CONSTRAINT classification_ballot_pkey PRIMARY KEY (route, actor_id, subject_id, association_id);


--
-- Name: classification_contribution classification_contribution_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.classification_contribution
    ADD CONSTRAINT classification_contribution_pkey PRIMARY KEY (route, subject_id, association_id, actor_route, actor_id);


--
-- Name: collection_change collection_change_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.collection_change
    ADD CONSTRAINT collection_change_pkey PRIMARY KEY (route, population_id, subject_id);


--
-- Name: collection_reset collection_reset_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.collection_reset
    ADD CONSTRAINT collection_reset_pkey PRIMARY KEY (partition_no, scope, population_id);


--
-- Name: delivery_lane delivery_lane_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.delivery_lane
    ADD CONSTRAINT delivery_lane_pkey PRIMARY KEY (partition_no, consumer);


--
-- Name: delivery delivery_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.delivery
    ADD CONSTRAINT delivery_pkey PRIMARY KEY (partition_no, "position", event_seq, consumer);


--
-- Name: erasure_dispatch erasure_dispatch_dispatch_id_key; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.erasure_dispatch
    ADD CONSTRAINT erasure_dispatch_dispatch_id_key UNIQUE (dispatch_id);


--
-- Name: erasure_dispatch erasure_dispatch_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.erasure_dispatch
    ADD CONSTRAINT erasure_dispatch_pkey PRIMARY KEY (route, voter_id);


--
-- Name: erasure_page erasure_page_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.erasure_page
    ADD CONSTRAINT erasure_page_pkey PRIMARY KEY (route, voter_id, page_id);


--
-- Name: erasure_population erasure_population_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.erasure_population
    ADD CONSTRAINT erasure_population_pkey PRIMARY KEY (route, population_id, dispatch_id);


--
-- Name: identity_repair_receipt identity_repair_receipt_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.identity_repair_receipt
    ADD CONSTRAINT identity_repair_receipt_pkey PRIMARY KEY (route, voter_id, page_id);


--
-- Name: identity_work_frame identity_work_frame_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.identity_work_frame
    ADD CONSTRAINT identity_work_frame_pkey PRIMARY KEY (route, voter_id);


--
-- Name: merge_anchor merge_anchor_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.merge_anchor
    ADD CONSTRAINT merge_anchor_pkey PRIMARY KEY (route, target_id);


--
-- Name: merge_anchor merge_anchor_slot; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.merge_anchor
    ADD CONSTRAINT merge_anchor_slot UNIQUE (partition_no, "position", event_seq, consumer);


--
-- Name: population_pending population_pending_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_pending
    ADD CONSTRAINT population_pending_pkey PRIMARY KEY (route, population_id);


--
-- Name: population_prior_epoch population_prior_epoch_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_prior_epoch
    ADD CONSTRAINT population_prior_epoch_pkey PRIMARY KEY (route, question_id, population_id);


--
-- Name: population_prior_republish population_prior_republish_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_prior_republish
    ADD CONSTRAINT population_prior_republish_pkey PRIMARY KEY (route, question_id, population_id);


--
-- Name: population_total_clock population_total_clock_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_total_clock
    ADD CONSTRAINT population_total_clock_pkey PRIMARY KEY (partition_no);


--
-- Name: population_total_component population_total_component_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_total_component
    ADD CONSTRAINT population_total_component_pkey PRIMARY KEY (route, question_id, population_id, shard);


--
-- Name: population_total_delivery population_total_delivery_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_total_delivery
    ADD CONSTRAINT population_total_delivery_pkey PRIMARY KEY (partition_no, population_id, serial);


--
-- Name: population_total_inbox population_total_inbox_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_total_inbox
    ADD CONSTRAINT population_total_inbox_pkey PRIMARY KEY (route, population_id, source_partition, serial);


--
-- Name: population_total_received population_total_received_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_total_received
    ADD CONSTRAINT population_total_received_pkey PRIMARY KEY (route, population_id, source_partition);


--
-- Name: population_total_source population_total_source_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_total_source
    ADD CONSTRAINT population_total_source_pkey PRIMARY KEY (partition_no, population_id);


--
-- Name: population_vote population_vote_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_vote
    ADD CONSTRAINT population_vote_pkey PRIMARY KEY (route, question_id, population_id, target_id, voter_id);


--
-- Name: population_vote_removal population_vote_removal_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_vote_removal
    ADD CONSTRAINT population_vote_removal_pkey PRIMARY KEY (route, question_id, population_id, target_id, voter_id);


--
-- Name: public_figure public_figure_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.public_figure
    ADD CONSTRAINT public_figure_pkey PRIMARY KEY (route, question_id, population_id, subject_id);


--
-- Name: question_label_head question_label_head_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question_label_head
    ADD CONSTRAINT question_label_head_pkey PRIMARY KEY (question_id);


--
-- Name: question_label_revision question_label_revision_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question_label_revision
    ADD CONSTRAINT question_label_revision_pkey PRIMARY KEY (question_id, revision);


--
-- Name: question_lifecycle_generation question_lifecycle_generation_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question_lifecycle_generation
    ADD CONSTRAINT question_lifecycle_generation_pkey PRIMARY KEY (realm_id);


--
-- Name: question_lifecycle question_lifecycle_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question_lifecycle
    ADD CONSTRAINT question_lifecycle_pkey PRIMARY KEY (question_id);


--
-- Name: question question_personal_key; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question
    ADD CONSTRAINT question_personal_key UNIQUE (id, personal);


--
-- Name: question question_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question
    ADD CONSTRAINT question_pkey PRIMARY KEY (id);


--
-- Name: question question_shared_id_key; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question
    ADD CONSTRAINT question_shared_id_key UNIQUE (shared_id);


--
-- Name: realm_rank_canonical_state realm_rank_canonical_state_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.realm_rank_canonical_state
    ADD CONSTRAINT realm_rank_canonical_state_pkey PRIMARY KEY (partition_no);


--
-- Name: realm_rank_delivery realm_rank_delivery_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.realm_rank_delivery
    ADD CONSTRAINT realm_rank_delivery_pkey PRIMARY KEY (route, consumer, key);


--
-- Name: realm_rank_generation realm_rank_generation_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.realm_rank_generation
    ADD CONSTRAINT realm_rank_generation_pkey PRIMARY KEY (partition_no, question_id, population_id);


--
-- Name: realm_rank realm_rank_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.realm_rank
    ADD CONSTRAINT realm_rank_pkey PRIMARY KEY (partition_no, question_id, population_id, subject_id);


--
-- Name: source_classification_observation source_classification_observation_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_classification_observation
    ADD CONSTRAINT source_classification_observation_pkey PRIMARY KEY (route, subject_id, association_key, digest);


--
-- Name: source_classification_slot source_classification_slot_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_classification_slot
    ADD CONSTRAINT source_classification_slot_pkey PRIMARY KEY (route, subject_id, association_key);


--
-- Name: source_statistic_head source_statistic_head_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_statistic_head
    ADD CONSTRAINT source_statistic_head_pkey PRIMARY KEY (route, subject_id, source);


--
-- Name: source_statistic_observation source_statistic_observation_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_statistic_observation
    ADD CONSTRAINT source_statistic_observation_pkey PRIMARY KEY (route, subject_id, source, digest);


--
-- Name: source_statistic source_statistic_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_statistic
    ADD CONSTRAINT source_statistic_pkey PRIMARY KEY (route, subject_id, source);


--
-- Name: subject_home_prior_input subject_home_prior_input_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.subject_home_prior_input
    ADD CONSTRAINT subject_home_prior_input_pkey PRIMARY KEY (partition_no, population_route, question_id, population_id);


--
-- Name: vote vote_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.vote
    ADD CONSTRAINT vote_pkey PRIMARY KEY (route, voter_id, question_id, target_id);


--
-- Name: voter_realm voter_realm_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.voter_realm
    ADD CONSTRAINT voter_realm_pkey PRIMARY KEY (route, voter_id, realm_id);


--
-- Name: voter_state voter_state_pkey; Type: CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.voter_state
    ADD CONSTRAINT voter_state_pkey PRIMARY KEY (route, voter_id);


--
-- Name: aggregate_component_population_subject_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX aggregate_component_population_subject_idx ON rating.aggregate_component USING btree (question_id, population_id, target_id, route, shard) WHERE (count > 0);


--
-- Name: aggregate_component_target_population_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX aggregate_component_target_population_idx ON rating.aggregate_component USING btree (route, question_id, target_id, population_id, shard) WHERE (count > 0);


--
-- Name: classification_ballot_cleanup_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX classification_ballot_cleanup_idx ON rating.classification_ballot USING btree (route, actor_id, eligibility_generation, subject_id, association_id) WHERE (assessment IS NOT NULL);


--
-- Name: classification_contribution_actor_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX classification_contribution_actor_idx ON rating.classification_contribution USING btree (actor_id, route, subject_id, association_id);


--
-- Name: collection_change_after; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX collection_change_after ON rating.collection_change USING btree (population_id, stamp) INCLUDE (subject_id);


--
-- Name: collection_reset_after; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX collection_reset_after ON rating.collection_reset USING btree (scope, population_id, stamp);


--
-- Name: delivery_head; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX delivery_head ON rating.delivery USING btree (partition_no, consumer, "position", event_seq);


--
-- Name: delivery_lane_due; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX delivery_lane_due ON rating.delivery_lane USING btree (next_run, partition_no, consumer) WHERE (next_run IS NOT NULL);


--
-- Name: erasure_dispatch_due_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX erasure_dispatch_due_idx ON rating.erasure_dispatch USING btree (due, route, voter_id);


--
-- Name: erasure_page_due_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX erasure_page_due_idx ON rating.erasure_page USING btree (role_due, route, voter_id, page_id) WHERE (terminal AND (role_due IS NOT NULL));


--
-- Name: erasure_page_generation_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX erasure_page_generation_idx ON rating.erasure_page USING btree (role_generation, route, voter_id, page_id) WHERE (terminal AND (role_due IS NULL));


--
-- Name: erasure_page_pending_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX erasure_page_pending_idx ON rating.erasure_page USING btree (route, voter_id, page_id) WHERE (NOT terminal);


--
-- Name: population_total_delivery_pending_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX population_total_delivery_pending_idx ON rating.population_total_delivery USING btree (partition_no, population_id, serial) WHERE pending;


--
-- Name: population_total_epoch_check_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX population_total_epoch_check_idx ON rating.population_total_component USING btree (question_id, population_id, shard) WHERE needs_epoch_check;


--
-- Name: population_vote_counted_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX population_vote_counted_idx ON rating.population_vote USING btree (route, question_id, population_id, target_id, counting_key, at DESC, voter_id) WHERE (units IS NOT NULL);


--
-- Name: population_vote_erasure_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX population_vote_erasure_idx ON rating.population_vote USING btree (voter_id, route, question_id, population_id, target_id);


--
-- Name: population_vote_removal_erasure_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX population_vote_removal_erasure_idx ON rating.population_vote_removal USING btree (voter_id, route, question_id, population_id, target_id);


--
-- Name: population_vote_target_page_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX population_vote_target_page_idx ON rating.population_vote USING btree (route, population_id, target_id, question_id, voter_id);


--
-- Name: population_vote_target_voter_page_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX population_vote_target_voter_page_idx ON rating.population_vote USING btree (route, population_id, target_id, voter_id, question_id);


--
-- Name: public_figure_pending_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX public_figure_pending_idx ON rating.public_figure USING btree (partition_no, route, question_id, population_id, subject_id) WHERE (pending_position IS NOT NULL);


--
-- Name: public_figure_population_subject_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX public_figure_population_subject_idx ON rating.public_figure USING btree (partition_no, question_id, population_id, subject_id) WHERE (revision > 0);


--
-- Name: public_figure_prior_pending_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX public_figure_prior_pending_idx ON rating.public_figure USING btree (partition_no, route, question_id, population_id, subject_id) WHERE (pending_prior_generation IS NOT NULL);


--
-- Name: public_figure_rank_pending_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX public_figure_rank_pending_idx ON rating.public_figure USING btree (partition_no, question_id, population_id, question_identity, published_prior_generation, prior_epoch) WHERE ((pending_position IS NOT NULL) AND (score IS NOT NULL));


--
-- Name: question_global_directory_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX question_global_directory_idx ON rating.question USING btree (id) WHERE ((realm_id IS NULL) AND (NOT personal));


--
-- Name: question_label_author_erasure_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX question_label_author_erasure_idx ON rating.question_label_revision USING btree (author_id, erasure_home, question_id, revision);


--
-- Name: question_owner_erasure_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX question_owner_erasure_idx ON rating.question USING btree (owner_id, erasure_home, id) WHERE (NOT personal);


--
-- Name: question_personal_directory_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX question_personal_directory_idx ON rating.question USING btree (owner_id, personal_state, id) WHERE personal;


--
-- Name: question_personal_erasure_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX question_personal_erasure_idx ON rating.question USING btree (owner_id, id) WHERE personal;


--
-- Name: question_personal_name_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX question_personal_name_idx ON rating.question USING btree (owner_id, personal_state, "left"(lower(NORMALIZE(label, NFKC)), 64) COLLATE "C", id) WHERE personal;


--
-- Name: question_realm_directory_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX question_realm_directory_idx ON rating.question USING btree (realm_id, id);


--
-- Name: question_realm_name_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX question_realm_name_idx ON rating.question_label_head USING btree (realm_id, grain, "left"(lower(NORMALIZE(label, NFKC)), 64) COLLATE "C", question_id) WHERE (selectable AND (realm_id IS NOT NULL));


--
-- Name: question_work_name_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX question_work_name_idx ON rating.question_label_head USING btree ("left"(lower(NORMALIZE(label, NFKC)), 64) COLLATE "C", question_id) INCLUDE (realm_id) WHERE (selectable AND (realm_id IS NOT NULL) AND (grain = 'work'::text));


--
-- Name: realm_rank_delivery_erasure_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX realm_rank_delivery_erasure_idx ON rating.realm_rank_delivery USING btree ((key[1]), route, consumer, key);


--
-- Name: realm_rank_generation_population_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX realm_rank_generation_population_idx ON rating.realm_rank_generation USING btree (question_id, population_id, partition_no);


--
-- Name: realm_rank_local_scored_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX realm_rank_local_scored_idx ON rating.realm_rank USING btree (question_id, population_id, question_identity, prior_generation, prior_epoch, ((- score)), ((canonical_name IS NULL)), COALESCE(canonical_name, ''::text), subject_id);


--
-- Name: realm_rank_run_end_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX realm_rank_run_end_idx ON rating.realm_rank USING btree (partition_no, question_id, population_id, question_identity, prior_generation, prior_epoch, ((canonical_name IS NULL)), COALESCE(canonical_name, ''::text), subject_id) WHERE (NOT run_continues);


--
-- Name: realm_rank_score_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX realm_rank_score_idx ON rating.realm_rank USING btree (partition_no, question_id, population_id, question_identity, prior_generation, score DESC, subject_id DESC);


--
-- Name: realm_rank_scored_canonical_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX realm_rank_scored_canonical_idx ON rating.realm_rank USING btree (partition_no, question_id, population_id, question_identity, prior_generation, prior_epoch, ((- score)), ((canonical_name IS NULL)), COALESCE(canonical_name, ''::text), subject_id);


--
-- Name: source_statistic_observation_local_order_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE UNIQUE INDEX source_statistic_observation_local_order_idx ON rating.source_statistic_observation USING btree (route, subject_id, source, local_order DESC) WHERE (local_order IS NOT NULL);


--
-- Name: source_statistic_observation_seek_order_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE UNIQUE INDEX source_statistic_observation_seek_order_idx ON rating.source_statistic_observation USING btree (route, subject_id, source, seek_order DESC);


--
-- Name: vote_audience_current_page_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX vote_audience_current_page_idx ON rating.vote USING btree (route, voter_id, audience, question_id, target_id) INCLUDE (units, revision, changed_at, counted_target) WHERE ((units IS NOT NULL) AND (NOT personal));


--
-- Name: vote_counted_target_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE UNIQUE INDEX vote_counted_target_idx ON rating.vote USING btree (route, voter_id, question_id, counted_target) WHERE (counted_target IS NOT NULL);


--
-- Name: vote_own_current_page_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX vote_own_current_page_idx ON rating.vote USING btree (route, voter_id, question_id, target_id) INCLUDE (units, revision, changed_at, counted_target) WHERE ((units IS NOT NULL) AND (NOT personal));


--
-- Name: vote_personal_page_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX vote_personal_page_idx ON rating.vote USING btree (route, voter_id, question_id, target_id) WHERE personal;


--
-- Name: vote_personal_scores_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX vote_personal_scores_idx ON rating.vote USING btree (route, voter_id, question_id, units DESC, target_id DESC) WHERE (personal AND (units IS NOT NULL));


--
-- Name: vote_population_page_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX vote_population_page_idx ON rating.vote USING btree (route, voter_id, question_id, target_id) WHERE (NOT personal);


--
-- Name: vote_question_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX vote_question_idx ON rating.vote USING btree (question_id, personal);


--
-- Name: voter_realm_capped_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX voter_realm_capped_idx ON rating.voter_realm USING btree (route, voter_id, realm_id) WHERE (state <> 'uncounted'::text);


--
-- Name: voter_realm_waiting_idx; Type: INDEX; Schema: rating; Owner: -
--

CREATE INDEX voter_realm_waiting_idx ON rating.voter_realm USING btree (route, voter_id, joined_at, realm_id) WHERE (state = 'uncounted'::text);


--
-- Name: population_vote advance_deleted_merge_anchor; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER advance_deleted_merge_anchor BEFORE DELETE ON rating.population_vote FOR EACH ROW WHEN ((old.population_id = '00000000-0000-8000-8000-000000000000'::uuid)) EXECUTE FUNCTION rating.advance_deleted_merge_anchor();


--
-- Name: collection_change collection_rating_loss; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER collection_rating_loss AFTER DELETE OR UPDATE OF route, population_id, subject_id ON rating.collection_change FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.collection_change ENABLE ALWAYS TRIGGER collection_rating_loss;


--
-- Name: vote identity_rating_repair_later_vote; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER identity_rating_repair_later_vote AFTER INSERT OR UPDATE OF question_id, target_id ON rating.vote FOR EACH ROW WHEN ((NOT new.personal)) EXECUTE FUNCTION rating.touch_identity_rating_repair_later_vote();


--
-- Name: population_total_component population_total_delivery_writer; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER population_total_delivery_writer BEFORE INSERT OR UPDATE ON rating.population_total_component FOR EACH ROW EXECUTE FUNCTION rating.require_population_total_delivery();

ALTER TABLE rating.population_total_component ENABLE ALWAYS TRIGGER population_total_delivery_writer;


--
-- Name: public_figure public_figure_realm_rank; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER public_figure_realm_rank AFTER INSERT OR DELETE OR UPDATE ON rating.public_figure FOR EACH ROW EXECUTE FUNCTION rating.publish_realm_rank();


--
-- Name: question question_definition_immutable; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER question_definition_immutable BEFORE INSERT OR UPDATE ON rating.question FOR EACH ROW EXECUTE FUNCTION rating.keep_question_definition();


--
-- Name: question question_label_initial; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER question_label_initial AFTER INSERT ON rating.question FOR EACH ROW EXECUTE FUNCTION rating.initialize_question_label();


--
-- Name: question_label_revision question_label_revision_immutable; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER question_label_revision_immutable BEFORE INSERT OR UPDATE ON rating.question_label_revision FOR EACH ROW EXECUTE FUNCTION rating.keep_question_label_revision();


--
-- Name: collection_change rating_collection_change_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_change_truncate AFTER TRUNCATE ON rating.collection_change FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.collection_change ENABLE ALWAYS TRIGGER rating_collection_change_truncate;


--
-- Name: population_pending rating_collection_population_pending; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_population_pending AFTER INSERT OR DELETE OR UPDATE ON rating.population_pending FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.population_pending ENABLE ALWAYS TRIGGER rating_collection_population_pending;


--
-- Name: population_pending rating_collection_population_pending_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_population_pending_truncate AFTER TRUNCATE ON rating.population_pending FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.population_pending ENABLE ALWAYS TRIGGER rating_collection_population_pending_truncate;


--
-- Name: population_prior_epoch rating_collection_population_prior_epoch; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_population_prior_epoch AFTER INSERT OR DELETE OR UPDATE ON rating.population_prior_epoch FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.population_prior_epoch ENABLE ALWAYS TRIGGER rating_collection_population_prior_epoch;


--
-- Name: population_prior_epoch rating_collection_population_prior_epoch_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_population_prior_epoch_truncate AFTER TRUNCATE ON rating.population_prior_epoch FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.population_prior_epoch ENABLE ALWAYS TRIGGER rating_collection_population_prior_epoch_truncate;


--
-- Name: public_figure rating_collection_public_figure; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_public_figure AFTER INSERT OR DELETE OR UPDATE ON rating.public_figure FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_figure();

ALTER TABLE rating.public_figure ENABLE ALWAYS TRIGGER rating_collection_public_figure;


--
-- Name: public_figure rating_collection_public_figure_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_public_figure_truncate AFTER TRUNCATE ON rating.public_figure FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.public_figure ENABLE ALWAYS TRIGGER rating_collection_public_figure_truncate;


--
-- Name: question rating_collection_question; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_question AFTER INSERT OR DELETE OR UPDATE ON rating.question FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.question ENABLE ALWAYS TRIGGER rating_collection_question;


--
-- Name: question_label_head rating_collection_question_label_head; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_question_label_head AFTER INSERT OR DELETE OR UPDATE ON rating.question_label_head FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.question_label_head ENABLE ALWAYS TRIGGER rating_collection_question_label_head;


--
-- Name: question_label_head rating_collection_question_label_head_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_question_label_head_truncate AFTER TRUNCATE ON rating.question_label_head FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.question_label_head ENABLE ALWAYS TRIGGER rating_collection_question_label_head_truncate;


--
-- Name: question_lifecycle rating_collection_question_lifecycle; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_question_lifecycle AFTER INSERT OR DELETE OR UPDATE ON rating.question_lifecycle FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.question_lifecycle ENABLE ALWAYS TRIGGER rating_collection_question_lifecycle;


--
-- Name: question_lifecycle rating_collection_question_lifecycle_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_question_lifecycle_truncate AFTER TRUNCATE ON rating.question_lifecycle FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.question_lifecycle ENABLE ALWAYS TRIGGER rating_collection_question_lifecycle_truncate;


--
-- Name: question rating_collection_question_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_question_truncate AFTER TRUNCATE ON rating.question FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.question ENABLE ALWAYS TRIGGER rating_collection_question_truncate;


--
-- Name: realm_rank rating_collection_realm_rank; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_realm_rank AFTER INSERT OR DELETE OR UPDATE ON rating.realm_rank FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_figure();

ALTER TABLE rating.realm_rank ENABLE ALWAYS TRIGGER rating_collection_realm_rank;


--
-- Name: realm_rank_canonical_state rating_collection_realm_rank_canonical_state; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_realm_rank_canonical_state AFTER INSERT OR DELETE OR UPDATE ON rating.realm_rank_canonical_state FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.realm_rank_canonical_state ENABLE ALWAYS TRIGGER rating_collection_realm_rank_canonical_state;


--
-- Name: realm_rank_canonical_state rating_collection_realm_rank_canonical_state_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_realm_rank_canonical_state_truncate AFTER TRUNCATE ON rating.realm_rank_canonical_state FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.realm_rank_canonical_state ENABLE ALWAYS TRIGGER rating_collection_realm_rank_canonical_state_truncate;


--
-- Name: realm_rank_generation rating_collection_realm_rank_generation; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_realm_rank_generation AFTER INSERT OR DELETE OR UPDATE ON rating.realm_rank_generation FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.realm_rank_generation ENABLE ALWAYS TRIGGER rating_collection_realm_rank_generation;


--
-- Name: realm_rank_generation rating_collection_realm_rank_generation_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_realm_rank_generation_truncate AFTER TRUNCATE ON rating.realm_rank_generation FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.realm_rank_generation ENABLE ALWAYS TRIGGER rating_collection_realm_rank_generation_truncate;


--
-- Name: realm_rank rating_collection_realm_rank_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_realm_rank_truncate AFTER TRUNCATE ON rating.realm_rank FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.realm_rank ENABLE ALWAYS TRIGGER rating_collection_realm_rank_truncate;


--
-- Name: collection_reset rating_collection_reset_loss; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_reset_loss AFTER DELETE OR UPDATE OF partition_no, scope, population_id ON rating.collection_reset FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.collection_reset ENABLE ALWAYS TRIGGER rating_collection_reset_loss;


--
-- Name: collection_reset rating_collection_reset_truncate; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER rating_collection_reset_truncate AFTER TRUNCATE ON rating.collection_reset FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();

ALTER TABLE rating.collection_reset ENABLE ALWAYS TRIGGER rating_collection_reset_truncate;


--
-- Name: realm_rank realm_rank_canonical_name; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER realm_rank_canonical_name BEFORE INSERT OR UPDATE ON rating.realm_rank FOR EACH ROW EXECUTE FUNCTION rating.capture_realm_rank_canonical_name();


--
-- Name: realm_rank_generation realm_rank_publication_generation; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER realm_rank_publication_generation AFTER INSERT OR DELETE OR UPDATE ON rating.realm_rank_generation FOR EACH ROW EXECUTE FUNCTION rating.bump_realm_rank_publication_generation();


--
-- Name: vote shelf_score_vote_lock; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER shelf_score_vote_lock BEFORE INSERT OR DELETE OR UPDATE ON rating.vote FOR EACH ROW EXECUTE FUNCTION library.shelf_score_vote_lock();


--
-- Name: vote shelf_score_vote_sync; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER shelf_score_vote_sync AFTER INSERT OR DELETE OR UPDATE ON rating.vote FOR EACH ROW EXECUTE FUNCTION library.shelf_score_vote_sync();


--
-- Name: vote vote_initialize_counting; Type: TRIGGER; Schema: rating; Owner: -
--

CREATE TRIGGER vote_initialize_counting BEFORE INSERT OR UPDATE OF voter_id, question_id, target_id, personal, units ON rating.vote FOR EACH ROW EXECUTE FUNCTION rating.initialize_vote_counting();


--
-- Name: aggregate_component aggregate_component_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.aggregate_component
    ADD CONSTRAINT aggregate_component_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id);


--
-- Name: delivery delivery_original; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.delivery
    ADD CONSTRAINT delivery_original FOREIGN KEY (partition_no, "position", event_seq, consumer) REFERENCES core.history_event_consumer(partition_no, "position", event_seq, consumer);


--
-- Name: delivery delivery_schedule; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.delivery
    ADD CONSTRAINT delivery_schedule FOREIGN KEY (partition_no, consumer) REFERENCES rating.delivery_lane(partition_no, consumer);


--
-- Name: merge_anchor merge_anchor_delivery; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.merge_anchor
    ADD CONSTRAINT merge_anchor_delivery FOREIGN KEY (partition_no, "position", event_seq, consumer) REFERENCES rating.delivery(partition_no, "position", event_seq, consumer) ON DELETE CASCADE;


--
-- Name: merge_anchor merge_anchor_original; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.merge_anchor
    ADD CONSTRAINT merge_anchor_original FOREIGN KEY (route, question_id, population_id, target_id, voter_id) REFERENCES rating.population_vote(route, question_id, population_id, target_id, voter_id);


--
-- Name: population_prior_epoch population_prior_epoch_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_prior_epoch
    ADD CONSTRAINT population_prior_epoch_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id);


--
-- Name: population_prior_republish population_prior_republish_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_prior_republish
    ADD CONSTRAINT population_prior_republish_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id);


--
-- Name: population_total_component population_total_component_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_total_component
    ADD CONSTRAINT population_total_component_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id);


--
-- Name: population_vote population_vote_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.population_vote
    ADD CONSTRAINT population_vote_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id);


--
-- Name: public_figure public_figure_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.public_figure
    ADD CONSTRAINT public_figure_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id);


--
-- Name: question_label_head question_label_head_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question_label_head
    ADD CONSTRAINT question_label_head_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id) ON DELETE CASCADE;


--
-- Name: question_label_revision question_label_revision_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question_label_revision
    ADD CONSTRAINT question_label_revision_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id) ON DELETE CASCADE;


--
-- Name: question_lifecycle question_lifecycle_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.question_lifecycle
    ADD CONSTRAINT question_lifecycle_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id) ON DELETE CASCADE;


--
-- Name: source_classification_observation source_classification_observation_route_subject_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_classification_observation
    ADD CONSTRAINT source_classification_observation_route_subject_id_fkey FOREIGN KEY (route, subject_id) REFERENCES semantic.subject(route, subject_id);


--
-- Name: source_classification_slot source_classification_slot_route_subject_id_association_ke_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_classification_slot
    ADD CONSTRAINT source_classification_slot_route_subject_id_association_ke_fkey FOREIGN KEY (route, subject_id, association_key, digest) REFERENCES rating.source_classification_observation(route, subject_id, association_key, digest);


--
-- Name: source_classification_slot source_classification_slot_route_subject_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_classification_slot
    ADD CONSTRAINT source_classification_slot_route_subject_id_fkey FOREIGN KEY (route, subject_id) REFERENCES semantic.subject(route, subject_id);


--
-- Name: source_statistic_head source_statistic_head_route_subject_id_source_digest_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_statistic_head
    ADD CONSTRAINT source_statistic_head_route_subject_id_source_digest_fkey FOREIGN KEY (route, subject_id, source, digest) REFERENCES rating.source_statistic_observation(route, subject_id, source, digest);


--
-- Name: source_statistic_observation source_statistic_observation_route_subject_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_statistic_observation
    ADD CONSTRAINT source_statistic_observation_route_subject_id_fkey FOREIGN KEY (route, subject_id) REFERENCES semantic.subject(route, subject_id);


--
-- Name: source_statistic source_statistic_route_subject_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.source_statistic
    ADD CONSTRAINT source_statistic_route_subject_id_fkey FOREIGN KEY (route, subject_id) REFERENCES semantic.subject(route, subject_id);


--
-- Name: subject_home_prior_input subject_home_prior_input_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.subject_home_prior_input
    ADD CONSTRAINT subject_home_prior_input_question_id_fkey FOREIGN KEY (question_id) REFERENCES rating.question(shared_id);


--
-- Name: vote vote_question_id_fkey; Type: FK CONSTRAINT; Schema: rating; Owner: -
--

ALTER TABLE ONLY rating.vote
    ADD CONSTRAINT vote_question_id_fkey FOREIGN KEY (question_id, personal) REFERENCES rating.question(id, personal);


--
-- PostgreSQL database dump complete
--


