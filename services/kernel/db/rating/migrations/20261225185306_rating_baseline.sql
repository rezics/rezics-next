-- migrate:up
-- Resolve SQL function bodies after their tables and peer routines are installed.
SET LOCAL check_function_bodies = false;

CREATE SCHEMA rating;

CREATE FUNCTION rating.bump_realm_rank_publication_generation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM nextval('rating.realm_rank_publication_generation');
  RETURN NULL;
END;
$$;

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

CREATE FUNCTION rating.nonnegative_histogram(histogram_values bigint[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  SELECT cardinality(histogram_values) > 0
     AND array_position(histogram_values, NULL::bigint) IS NULL
     AND 0::bigint <= ALL(histogram_values)
$$;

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

CREATE FUNCTION rating.touch_identity_rating_repair_later_vote() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM semantic.mark_identity_rating_repair_later_vote(NEW.route / 16, NEW.voter_id, NEW.question_id, NEW.target_id);
  RETURN NEW;
END;
$$;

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
    CONSTRAINT aggregate_component_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT aggregate_component_shard_check CHECK ((shard BETWEEN 0 AND 15)),
    CONSTRAINT aggregate_component_sum_check CHECK ((sum >= 0)),
    CONSTRAINT aggregate_component_pkey PRIMARY KEY (route, question_id, population_id, target_id, shard)
);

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
    CONSTRAINT classification_aggregate_support_count_check CHECK ((support_count >= 0)),
    CONSTRAINT classification_aggregate_pkey PRIMARY KEY (route, subject_id, association_id, binding_hash)
);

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
    CONSTRAINT classification_aggregate_source_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT classification_aggregate_source_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT classification_aggregate_source_pkey PRIMARY KEY (route, subject_id, association_id, binding_hash, source_partition)
);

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
    CONSTRAINT classification_ballot_revision_check CHECK ((revision > 0)),
    CONSTRAINT classification_ballot_pkey PRIMARY KEY (route, actor_id, subject_id, association_id)
);

CREATE TABLE rating.classification_ballot_actor (
    route integer NOT NULL,
    actor_id uuid NOT NULL,
    eligible boolean NOT NULL,
    generation bigint NOT NULL,
    tombstoned boolean NOT NULL,
    cleanup_pending boolean NOT NULL,
    source_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    CONSTRAINT classification_ballot_actor_check CHECK ((route = ((get_byte(uuid_send(actor_id), 10) * 256) + get_byte(uuid_send(actor_id), 11)))),
    CONSTRAINT classification_ballot_actor_check1 CHECK (((NOT eligible) OR (NOT tombstoned))),
    CONSTRAINT classification_ballot_actor_generation_check CHECK ((generation > 0)),
    CONSTRAINT classification_ballot_actor_source_epoch_check CHECK ((source_epoch >= 0)),
    CONSTRAINT classification_ballot_actor_source_position_check CHECK ((source_position >= 0)),
    CONSTRAINT classification_ballot_actor_pkey PRIMARY KEY (route, actor_id)
);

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
    CONSTRAINT classification_contribution_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT classification_contribution_pkey PRIMARY KEY (route, subject_id, association_id, actor_route, actor_id)
);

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
    CONSTRAINT erasure_page_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT erasure_page_pkey PRIMARY KEY (route, voter_id, page_id)
);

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
    CONSTRAINT identity_repair_receipt_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT identity_repair_receipt_voter_route_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11)))),
    CONSTRAINT identity_repair_receipt_pkey PRIMARY KEY (route, voter_id, page_id)
);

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
    CONSTRAINT identity_work_frame_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT identity_work_frame_selected_check CHECK ((octet_length(jsonb_send(selected)) <= 65537)),
    CONSTRAINT identity_work_frame_state_check CHECK ((state = ANY (ARRAY['active'::text, 'complete'::text, 'cancelled'::text]))),
    CONSTRAINT identity_work_frame_voter_route_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11)))),
    CONSTRAINT identity_work_frame_pkey PRIMARY KEY (route, voter_id)
);

CREATE TABLE rating.population_pending (
    route integer NOT NULL,
    population_id uuid NOT NULL,
    pending_jobs integer NOT NULL,
    CONSTRAINT population_pending_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT population_pending_pending_jobs_check CHECK ((pending_jobs >= 0)),
    CONSTRAINT population_pending_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT population_pending_pkey PRIMARY KEY (route, population_id)
);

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
    CONSTRAINT population_prior_epoch_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT population_prior_epoch_start_count_check CHECK (((start_count IS NULL) OR (start_count >= 50))),
    CONSTRAINT population_prior_epoch_pkey PRIMARY KEY (route, question_id, population_id)
);

CREATE TABLE rating.population_prior_republish (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    generation bigint NOT NULL,
    after_subject_id uuid,
    CONSTRAINT population_prior_republish_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT population_prior_republish_generation_check CHECK ((generation >= 1)),
    CONSTRAINT population_prior_republish_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT population_prior_republish_pkey PRIMARY KEY (route, question_id, population_id)
);

CREATE TABLE rating.population_total_clock (
    partition_no integer NOT NULL,
    generation bigint NOT NULL,
    pending bigint NOT NULL,
    CONSTRAINT population_total_clock_generation_check CHECK ((generation > 0)),
    CONSTRAINT population_total_clock_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT population_total_clock_pending_check CHECK ((pending >= 0)),
    CONSTRAINT population_total_clock_pkey PRIMARY KEY (partition_no)
);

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
    CONSTRAINT population_total_component_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT population_total_component_shard_check CHECK ((shard BETWEEN 0 AND 15)),
    CONSTRAINT population_total_component_sum_check CHECK ((sum >= 0)),
    CONSTRAINT population_total_component_pkey PRIMARY KEY (route, question_id, population_id, shard)
);

CREATE TABLE rating.population_total_delivery (
    partition_no integer NOT NULL,
    population_id uuid NOT NULL,
    serial bigint NOT NULL,
    payload jsonb NOT NULL,
    pending boolean DEFAULT true NOT NULL,
    CONSTRAINT population_total_delivery_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT population_total_delivery_payload_check CHECK (((jsonb_typeof(payload) = 'object'::text) AND (octet_length((payload)::text) <= 65536))),
    CONSTRAINT population_total_delivery_serial_check CHECK ((serial > 0)),
    CONSTRAINT population_total_delivery_pkey PRIMARY KEY (partition_no, population_id, serial)
);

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
    CONSTRAINT population_total_inbox_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT population_total_inbox_serial_check CHECK ((serial > 0)),
    CONSTRAINT population_total_inbox_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT population_total_inbox_pkey PRIMARY KEY (route, population_id, source_partition, serial)
);

CREATE TABLE rating.population_total_received (
    route integer NOT NULL,
    partition_no integer GENERATED ALWAYS AS ((route >> 4)) STORED,
    population_id uuid NOT NULL,
    source_partition integer NOT NULL,
    serial bigint DEFAULT 0 NOT NULL,
    CONSTRAINT population_total_received_check CHECK ((route = ((get_byte(uuid_send(population_id), 10) * 256) + get_byte(uuid_send(population_id), 11)))),
    CONSTRAINT population_total_received_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT population_total_received_serial_check CHECK ((serial >= 0)),
    CONSTRAINT population_total_received_source_partition_check CHECK ((source_partition BETWEEN 0 AND 4095)),
    CONSTRAINT population_total_received_pkey PRIMARY KEY (route, population_id, source_partition)
);

CREATE TABLE rating.population_total_source (
    partition_no integer NOT NULL,
    population_id uuid NOT NULL,
    serial bigint NOT NULL,
    CONSTRAINT population_total_source_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT population_total_source_serial_check CHECK ((serial > 0)),
    CONSTRAINT population_total_source_pkey PRIMARY KEY (partition_no, population_id)
);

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
    CONSTRAINT population_vote_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT population_vote_units_check CHECK (((units IS NULL) OR (units BETWEEN 0 AND 4096))),
    CONSTRAINT population_vote_pkey PRIMARY KEY (route, question_id, population_id, target_id, voter_id)
);

CREATE TABLE rating.population_vote_removal (
    route integer NOT NULL,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    target_id uuid NOT NULL,
    voter_id uuid NOT NULL,
    revision integer NOT NULL,
    CONSTRAINT population_vote_removal_check CHECK ((route = ((get_byte(uuid_send(target_id), 10) * 256) + get_byte(uuid_send(target_id), 11)))),
    CONSTRAINT population_vote_removal_revision_check CHECK ((revision >= 1)),
    CONSTRAINT population_vote_removal_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT population_vote_removal_pkey PRIMARY KEY (route, question_id, population_id, target_id, voter_id)
);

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
    CONSTRAINT public_figure_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT public_figure_pkey PRIMARY KEY (route, question_id, population_id, subject_id)
);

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
    CONSTRAINT question_personal_lifecycle_check CHECK (
      (personal AND personal_state IS NOT NULL AND personal_state IN ('active', 'retired')
        AND personal_lifecycle_revision IS NOT NULL AND personal_lifecycle_revision >= 1)
      OR (NOT personal AND personal_state IS NULL AND personal_lifecycle_revision IS NULL)
    ),
    -- Shared projections can reference only a population question. A private deletion
    -- has no referenced shared key and requires no probe of population histories.
    shared_id uuid GENERATED ALWAYS AS (CASE WHEN NOT personal THEN id END) STORED UNIQUE,
    CONSTRAINT question_personal_key UNIQUE (id, personal),
    CONSTRAINT question_personal_check CHECK (NOT personal OR (
      owner_id IS NOT NULL AND realm_id IS NULL AND meaning IS NOT NULL AND
      char_length(btrim(meaning)) BETWEEN 1 AND 2000 AND char_length(meaning) <= 2000 AND
      char_length(btrim(label)) > 0 AND grain = 'work' AND revision = 1 AND
      minimum_units = 0 AND maximum_units = 10 AND step_units = 1 AND
      get_byte(uuid_send(id),10) = get_byte(uuid_send(owner_id),10) AND
      get_byte(uuid_send(id),11) = get_byte(uuid_send(owner_id),11)
    )),
    CONSTRAINT question_check CHECK (((minimum_units >= 0) AND (maximum_units >= minimum_units) AND (step_units > 0))),
    CONSTRAINT question_check1 CHECK ((((maximum_units - minimum_units) % step_units) = 0)),
    CONSTRAINT question_grain_check CHECK ((grain = ANY (ARRAY['work'::text, 'release'::text, 'episode'::text, 'character'::text]))),
    CONSTRAINT question_label_check CHECK ((char_length(label) BETWEEN 1 AND 200)),
    CONSTRAINT question_realm_definition_check CHECK ((personal OR ((realm_id IS NULL) AND (meaning IS NULL)) OR ((realm_id IS NOT NULL) AND ((owner_id IS NOT NULL) OR owner_erased) AND (meaning IS NOT NULL) AND ((char_length(btrim(meaning)) >= 1) AND (char_length(btrim(meaning)) <= 2000)) AND ((char_length(btrim(label)) >= 1) AND (char_length(btrim(label)) <= 200)) AND (minimum_units >= 0) AND (maximum_units <= 4096) AND (maximum_units > minimum_units) AND (get_byte(uuid_send(id), 10) = get_byte(uuid_send(realm_id), 10)) AND (get_byte(uuid_send(id), 11) = get_byte(uuid_send(realm_id), 11))))),
    CONSTRAINT question_revision_check CHECK ((revision >= 1)),
    CONSTRAINT question_pkey PRIMARY KEY (id)
);

CREATE TABLE rating.question_label_head (
    question_id uuid NOT NULL,
    revision integer NOT NULL,
    label text NOT NULL,
    -- Only Realm heads participate in the current-caption directory.
    realm_id uuid,
    grain text,
    selectable boolean DEFAULT true NOT NULL,
    CONSTRAINT question_label_head_label_check CHECK (((char_length(label) BETWEEN 1 AND 200) AND (length(btrim(label)) > 0))),
    CONSTRAINT question_label_head_revision_check CHECK ((revision >= 1)),
    CONSTRAINT question_label_head_pkey PRIMARY KEY (question_id)
);

CREATE TABLE rating.question_label_revision (
    question_id uuid NOT NULL,
    revision integer NOT NULL,
    label text NOT NULL,
    author_id uuid,
    changed_at timestamp with time zone NOT NULL,
    author_erased boolean DEFAULT false NOT NULL,
    erasure_home integer GENERATED ALWAYS AS ((((get_byte(uuid_send(question_id), 10) * 256) + get_byte(uuid_send(question_id), 11)) / 16)) STORED,
    CONSTRAINT question_label_revision_author_check CHECK (((author_id IS NULL) = author_erased)),
    CONSTRAINT question_label_revision_label_check CHECK (((char_length(label) BETWEEN 1 AND 200) AND (length(btrim(label)) > 0))),
    CONSTRAINT question_label_revision_revision_check CHECK ((revision >= 2)),
    CONSTRAINT question_label_revision_pkey PRIMARY KEY (question_id, revision)
);

CREATE TABLE rating.question_lifecycle (
    question_id uuid NOT NULL,
    revision integer NOT NULL,
    state text NOT NULL,
    CONSTRAINT question_lifecycle_revision_check CHECK ((revision BETWEEN 2 AND 2147483647)),
    CONSTRAINT question_lifecycle_state_check CHECK ((state = ANY (ARRAY['active'::text, 'retired'::text]))),
    CONSTRAINT question_lifecycle_pkey PRIMARY KEY (question_id)
);

CREATE TABLE rating.question_lifecycle_generation (
    realm_id uuid NOT NULL,
    generation bigint NOT NULL,
    label_generation bigint DEFAULT 0 NOT NULL,
    CONSTRAINT question_lifecycle_generation_generation_check CHECK (generation >= 0 AND label_generation >= 0),
    CONSTRAINT question_lifecycle_generation_pkey PRIMARY KEY (realm_id)
);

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
    CONSTRAINT realm_rank_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT realm_rank_pkey PRIMARY KEY (partition_no, question_id, population_id, subject_id)
);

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
    CONSTRAINT realm_rank_canonical_state_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT realm_rank_canonical_state_revision_check CHECK ((revision > 0)),
    CONSTRAINT realm_rank_canonical_state_pkey PRIMARY KEY (partition_no)
);

CREATE TABLE rating.realm_rank_delivery (
    route integer NOT NULL,
    consumer text NOT NULL,
    key uuid[] NOT NULL,
    epoch bigint NOT NULL,
    "position" bigint NOT NULL,
    revision integer NOT NULL,
    CONSTRAINT realm_rank_delivery_consumer_check CHECK ((consumer = ANY (ARRAY['membership'::text, 'eligibility'::text, 'aggregate'::text]))),
    CONSTRAINT realm_rank_delivery_epoch_check CHECK ((epoch > 0)),
    CONSTRAINT realm_rank_delivery_key_check CHECK (((cardinality(key) BETWEEN 1 AND 4) AND (array_position(key, NULL::uuid) IS NULL))),
    CONSTRAINT realm_rank_delivery_position_check CHECK (("position" > 0)),
    CONSTRAINT realm_rank_delivery_revision_check CHECK ((revision >= 0)),
    CONSTRAINT realm_rank_delivery_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT realm_rank_delivery_pkey PRIMARY KEY (route, consumer, key)
);

CREATE TABLE rating.realm_rank_generation (
    partition_no integer NOT NULL,
    question_id uuid NOT NULL,
    population_id uuid NOT NULL,
    generation bigint NOT NULL,
    CONSTRAINT realm_rank_generation_generation_check CHECK ((generation > 0)),
    CONSTRAINT realm_rank_generation_pkey PRIMARY KEY (partition_no, question_id, population_id)
);

CREATE SEQUENCE rating.realm_rank_publication_generation
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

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
    CONSTRAINT source_classification_observation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT source_classification_observation_pkey PRIMARY KEY (route, subject_id, association_key, digest)
);

CREATE TABLE rating.source_classification_slot (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    association_key text NOT NULL,
    digest text,
    CONSTRAINT source_classification_slot_pkey PRIMARY KEY (route, subject_id, association_key)
);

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
    CONSTRAINT source_statistic_attribution_check CHECK ((char_length(attribution) BETWEEN 1 AND 2000)),
    CONSTRAINT source_statistic_check CHECK ((scale_max > scale_min)),
    CONSTRAINT source_statistic_check1 CHECK (((mean >= (scale_min)::numeric) AND (mean <= (scale_max)::numeric))),
    CONSTRAINT source_statistic_check2 CHECK ((route = ((get_byte(uuid_send(subject_id), 10) * 256) + get_byte(uuid_send(subject_id), 11)))),
    CONSTRAINT source_statistic_count_check CHECK ((count > 0)),
    CONSTRAINT source_statistic_figures_check CHECK (((figures IS NULL) OR ((source = 'bangumi'::text) AND (jsonb_typeof(figures) = 'object'::text) AND ((figures ->> 'schemaVersion'::text) = '1'::text) AND (octet_length((figures)::text) <= 4096)))),
    CONSTRAINT source_statistic_licence_check CHECK ((char_length(licence) BETWEEN 1 AND 1024)),
    CONSTRAINT source_statistic_observation_digest_check CHECK ((observation_digest ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT source_statistic_provider_check CHECK (((scale_max <= 4096) AND ((source = 'vndb'::text) OR ((scale_min = 0) AND (scale_max = 10) AND (source_record_id ~ '^[1-9][0-9]*$'::text) AND (length(source_record_id) <= 16) AND
CASE
    WHEN (source_record_id ~ '^[1-9][0-9]{0,15}$'::text) THEN ((source_record_id)::numeric <= ('9007199254740991'::bigint)::numeric)
    ELSE false
END)))),
    CONSTRAINT source_statistic_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT source_statistic_scale_min_check CHECK ((scale_min >= 0)),
    CONSTRAINT source_statistic_source_alias_check CHECK (((octet_length(source_alias) BETWEEN 1 AND 32) AND (source_alias ~ '^[a-z][a-z0-9_-]{0,31}$'::text) AND (source_alias !~ '[^a-z0-9_-]'::text))),
    CONSTRAINT source_statistic_source_check CHECK ((source = ANY (ARRAY['vndb'::text, 'bangumi'::text]))),
    CONSTRAINT source_statistic_source_record_id_check CHECK ((char_length(source_record_id) BETWEEN 1 AND 1024)),
    CONSTRAINT source_statistic_pkey PRIMARY KEY (route, subject_id, source)
);

CREATE TABLE rating.source_statistic_head (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    source text NOT NULL,
    digest text NOT NULL,
    last_order bigint DEFAULT 0 NOT NULL,
    last_seek_order bigint DEFAULT 0 NOT NULL,
    CONSTRAINT source_statistic_head_last_order_check CHECK ((last_order >= 0)),
    CONSTRAINT source_statistic_head_last_seek_order_check CHECK ((last_seek_order >= 0)),
    CONSTRAINT source_statistic_head_pkey PRIMARY KEY (route, subject_id, source)
);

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
    CONSTRAINT source_statistic_observation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT source_statistic_observation_seek_order_check CHECK ((seek_order > 0)),
    CONSTRAINT source_statistic_observation_source_alias_check CHECK (((source_alias ~ '^[a-z][a-z0-9_-]{0,31}$'::text) AND (source_alias !~ '[^a-z0-9_-]'::text))),
    CONSTRAINT source_statistic_observation_source_check CHECK ((source = ANY (ARRAY['vndb'::text, 'bangumi'::text]))),
    CONSTRAINT source_statistic_observation_source_record_id_check CHECK ((octet_length(source_record_id) BETWEEN 1 AND 1024)),
    CONSTRAINT source_statistic_observation_pkey PRIMARY KEY (route, subject_id, source, digest)
);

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
    CONSTRAINT subject_home_prior_input_partition_no_check CHECK ((partition_no BETWEEN 0 AND 4095)),
    CONSTRAINT subject_home_prior_input_population_route_check CHECK ((population_route BETWEEN 0 AND 65535)),
    CONSTRAINT subject_home_prior_input_status_check CHECK ((status = ANY (ARRAY['absent'::text, 'inactive'::text, 'active'::text]))),
    CONSTRAINT subject_home_prior_input_pkey PRIMARY KEY (partition_no, population_route, question_id, population_id)
);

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
    CONSTRAINT vote_personal_check CHECK (NOT personal OR (audience = 'private' AND counted_target IS NULL AND (units IS NULL OR units BETWEEN 0 AND 10))),
    CONSTRAINT vote_audience_check CHECK ((audience = ANY (ARRAY['private'::text, 'public'::text]))),
    CONSTRAINT vote_check CHECK ((route = ((get_byte(uuid_send(voter_id), 10) * 256) + get_byte(uuid_send(voter_id), 11)))),
    CONSTRAINT vote_counted_revision_check CHECK ((counted_revision >= 1)),
    CONSTRAINT vote_revision_check CHECK ((revision >= 1)),
    CONSTRAINT vote_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT vote_units_check CHECK (((units IS NULL) OR (units BETWEEN 0 AND 4096))),
    CONSTRAINT vote_pkey PRIMARY KEY (route, voter_id, question_id, target_id)
);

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
    CONSTRAINT voter_realm_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT voter_realm_state_check CHECK ((state = ANY (ARRAY['adding'::text, 'counted'::text, 'removing'::text, 'uncounted'::text]))),
    CONSTRAINT voter_realm_pkey PRIMARY KEY (route, voter_id, realm_id)
);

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
    CONSTRAINT voter_state_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT voter_state_state_check CHECK ((state = ANY (ARRAY['eligible'::text, 'leaving'::text, 'ineligible'::text, 'returning'::text]))),
    CONSTRAINT voter_state_pkey PRIMARY KEY (route, voter_id)
);

-- Indexes
CREATE INDEX aggregate_component_population_subject_idx ON rating.aggregate_component (question_id, population_id, target_id, route, shard) WHERE (count > 0);

CREATE INDEX aggregate_component_target_population_idx ON rating.aggregate_component (route, question_id, target_id, population_id, shard) WHERE (count > 0);

CREATE INDEX classification_ballot_cleanup_idx ON rating.classification_ballot (route, actor_id, eligibility_generation, subject_id, association_id) WHERE (assessment IS NOT NULL);

CREATE INDEX classification_contribution_actor_idx ON rating.classification_contribution (actor_id, route, subject_id, association_id);

CREATE INDEX erasure_page_due_idx ON rating.erasure_page (role_due, route, voter_id, page_id) WHERE (terminal AND (role_due IS NOT NULL));

CREATE INDEX erasure_page_generation_idx ON rating.erasure_page (role_generation, route, voter_id, page_id) WHERE (terminal AND (role_due IS NULL));

CREATE INDEX erasure_page_pending_idx ON rating.erasure_page (route, voter_id, page_id) WHERE (NOT terminal);

CREATE INDEX population_total_delivery_pending_idx ON rating.population_total_delivery (partition_no, population_id, serial) WHERE pending;

CREATE INDEX population_total_epoch_check_idx ON rating.population_total_component (question_id, population_id, shard) WHERE needs_epoch_check;

CREATE INDEX population_vote_counted_idx ON rating.population_vote (route, question_id, population_id, target_id, counting_key, at DESC, voter_id) WHERE (units IS NOT NULL);

CREATE INDEX population_vote_erasure_idx ON rating.population_vote (voter_id, route, question_id, population_id, target_id);

CREATE INDEX population_vote_removal_erasure_idx ON rating.population_vote_removal (voter_id, route, question_id, population_id, target_id);

CREATE INDEX population_vote_target_page_idx ON rating.population_vote (route, population_id, target_id, question_id, voter_id);

CREATE INDEX population_vote_target_voter_page_idx ON rating.population_vote (route, population_id, target_id, voter_id, question_id);

CREATE INDEX public_figure_pending_idx ON rating.public_figure (partition_no, route, question_id, population_id, subject_id) WHERE (pending_position IS NOT NULL);

CREATE INDEX public_figure_population_subject_idx ON rating.public_figure (partition_no, question_id, population_id, subject_id) WHERE (revision > 0);

CREATE INDEX public_figure_prior_pending_idx ON rating.public_figure (partition_no, route, question_id, population_id, subject_id) WHERE (pending_prior_generation IS NOT NULL);

CREATE INDEX public_figure_rank_pending_idx ON rating.public_figure (partition_no, question_id, population_id, question_identity, published_prior_generation, prior_epoch) WHERE ((pending_position IS NOT NULL) AND (score IS NOT NULL));

CREATE INDEX question_label_author_erasure_idx ON rating.question_label_revision (author_id, erasure_home, question_id, revision);

CREATE INDEX question_owner_erasure_idx ON rating.question (owner_id, erasure_home, id) WHERE (NOT personal);

CREATE INDEX question_personal_directory_idx ON rating.question (owner_id, personal_state, id) WHERE personal;
CREATE INDEX question_personal_name_idx ON rating.question
    (owner_id, personal_state, (left(lower(normalize(label, NFKC)), 64) COLLATE "C"), id) WHERE personal;
CREATE INDEX question_personal_erasure_idx ON rating.question (owner_id, id) WHERE personal;
CREATE INDEX question_global_directory_idx ON rating.question (id) WHERE realm_id IS NULL AND NOT personal;
CREATE INDEX realm_rank_delivery_erasure_idx ON rating.realm_rank_delivery ((key[1]), route, consumer, key);

CREATE INDEX vote_question_idx ON rating.vote (question_id, personal);
CREATE INDEX vote_population_page_idx ON rating.vote (route, voter_id, question_id, target_id) WHERE NOT personal;
CREATE INDEX vote_personal_scores_idx ON rating.vote
    (route, voter_id, question_id, units DESC, target_id DESC) WHERE personal AND units IS NOT NULL;
CREATE INDEX vote_personal_page_idx ON rating.vote (route, voter_id, question_id, target_id) WHERE personal;

CREATE INDEX question_realm_directory_idx ON rating.question (realm_id, id);
CREATE INDEX question_realm_name_idx ON rating.question_label_head
    (realm_id, grain, (left(lower(normalize(label, NFKC)), 64) COLLATE "C"), question_id)
    WHERE selectable AND realm_id IS NOT NULL;
CREATE INDEX question_work_name_idx ON rating.question_label_head
    ((left(lower(normalize(label, NFKC)), 64) COLLATE "C"), question_id)
    INCLUDE (realm_id) WHERE selectable AND realm_id IS NOT NULL AND grain = 'work';

CREATE INDEX realm_rank_generation_population_idx ON rating.realm_rank_generation (question_id, population_id, partition_no);

CREATE INDEX realm_rank_local_scored_idx ON rating.realm_rank (question_id, population_id, question_identity, prior_generation, prior_epoch, ((- score)), ((canonical_name IS NULL)), COALESCE(canonical_name, ''::text), subject_id);

CREATE INDEX realm_rank_run_end_idx ON rating.realm_rank (partition_no, question_id, population_id, question_identity, prior_generation, prior_epoch, ((canonical_name IS NULL)), COALESCE(canonical_name, ''::text), subject_id) WHERE (NOT run_continues);

CREATE INDEX realm_rank_score_idx ON rating.realm_rank (partition_no, question_id, population_id, question_identity, prior_generation, score DESC, subject_id DESC);

CREATE INDEX realm_rank_scored_canonical_idx ON rating.realm_rank (partition_no, question_id, population_id, question_identity, prior_generation, prior_epoch, ((- score)), ((canonical_name IS NULL)), COALESCE(canonical_name, ''::text), subject_id);

CREATE UNIQUE INDEX source_statistic_observation_local_order_idx ON rating.source_statistic_observation (route, subject_id, source, local_order DESC) WHERE (local_order IS NOT NULL);

CREATE UNIQUE INDEX source_statistic_observation_seek_order_idx ON rating.source_statistic_observation (route, subject_id, source, seek_order DESC);

CREATE INDEX vote_audience_current_page_idx ON rating.vote (route, voter_id, audience, question_id, target_id) INCLUDE (units, revision, changed_at, counted_target) WHERE units IS NOT NULL AND NOT personal;

CREATE UNIQUE INDEX vote_counted_target_idx ON rating.vote (route, voter_id, question_id, counted_target) WHERE (counted_target IS NOT NULL);

CREATE INDEX vote_own_current_page_idx ON rating.vote (route, voter_id, question_id, target_id) INCLUDE (units, revision, changed_at, counted_target) WHERE units IS NOT NULL AND NOT personal;

CREATE INDEX voter_realm_capped_idx ON rating.voter_realm (route, voter_id, realm_id) WHERE (state <> 'uncounted'::text);

CREATE INDEX voter_realm_waiting_idx ON rating.voter_realm (route, voter_id, joined_at, realm_id) WHERE (state = 'uncounted'::text);

-- Initial state
INSERT INTO rating.question (id, revision, label, grain, minimum_units, maximum_units, step_units)
VALUES ('00000000-0000-7000-8000-000000000001', 1, 'How much did you like this work?', 'work', 0, 20, 1);

-- Triggers
CREATE TRIGGER identity_rating_repair_later_vote AFTER INSERT OR UPDATE OF question_id, target_id ON rating.vote
    FOR EACH ROW WHEN (NOT NEW.personal) EXECUTE FUNCTION rating.touch_identity_rating_repair_later_vote();

CREATE TRIGGER population_total_delivery_writer BEFORE INSERT OR UPDATE ON rating.population_total_component
    FOR EACH ROW EXECUTE FUNCTION rating.require_population_total_delivery();

ALTER TABLE rating.population_total_component ENABLE ALWAYS TRIGGER population_total_delivery_writer;

CREATE TRIGGER public_figure_realm_rank AFTER INSERT OR DELETE OR UPDATE ON rating.public_figure
    FOR EACH ROW EXECUTE FUNCTION rating.publish_realm_rank();

CREATE TRIGGER question_definition_immutable BEFORE INSERT OR UPDATE ON rating.question
    FOR EACH ROW EXECUTE FUNCTION rating.keep_question_definition();

CREATE TRIGGER question_label_initial AFTER INSERT ON rating.question
    FOR EACH ROW EXECUTE FUNCTION rating.initialize_question_label();

CREATE TRIGGER question_label_revision_immutable BEFORE INSERT OR UPDATE ON rating.question_label_revision
    FOR EACH ROW EXECUTE FUNCTION rating.keep_question_label_revision();

CREATE TRIGGER realm_rank_canonical_name BEFORE INSERT OR UPDATE ON rating.realm_rank
    FOR EACH ROW EXECUTE FUNCTION rating.capture_realm_rank_canonical_name();

CREATE TRIGGER realm_rank_publication_generation AFTER INSERT OR DELETE OR UPDATE ON rating.realm_rank_generation
    FOR EACH ROW EXECUTE FUNCTION rating.bump_realm_rank_publication_generation();

CREATE TRIGGER vote_initialize_counting BEFORE INSERT OR UPDATE OF voter_id, question_id, target_id, personal, units ON rating.vote
    FOR EACH ROW EXECUTE FUNCTION rating.initialize_vote_counting();

-- Foreign keys
ALTER TABLE rating.aggregate_component
    ADD CONSTRAINT aggregate_component_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id);

ALTER TABLE rating.population_prior_epoch
    ADD CONSTRAINT population_prior_epoch_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id);

ALTER TABLE rating.population_prior_republish
    ADD CONSTRAINT population_prior_republish_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id);

ALTER TABLE rating.population_total_component
    ADD CONSTRAINT population_total_component_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id);

ALTER TABLE rating.population_vote
    ADD CONSTRAINT population_vote_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id);

ALTER TABLE rating.public_figure
    ADD CONSTRAINT public_figure_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id);

ALTER TABLE rating.question_label_head
    ADD CONSTRAINT question_label_head_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id) ON DELETE CASCADE;

ALTER TABLE rating.question_label_revision
    ADD CONSTRAINT question_label_revision_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id) ON DELETE CASCADE;

ALTER TABLE rating.question_lifecycle
    ADD CONSTRAINT question_lifecycle_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id) ON DELETE CASCADE;

ALTER TABLE rating.source_classification_observation
    ADD CONSTRAINT source_classification_observation_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE rating.source_classification_slot
    ADD CONSTRAINT source_classification_slot_route_subject_id_association_ke_fkey
    FOREIGN KEY (route, subject_id, association_key, digest)
    REFERENCES rating.source_classification_observation(route, subject_id, association_key, digest);

ALTER TABLE rating.source_classification_slot
    ADD CONSTRAINT source_classification_slot_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE rating.source_statistic_head
    ADD CONSTRAINT source_statistic_head_route_subject_id_source_digest_fkey
    FOREIGN KEY (route, subject_id, source, digest)
    REFERENCES rating.source_statistic_observation(route, subject_id, source, digest);

ALTER TABLE rating.source_statistic_observation
    ADD CONSTRAINT source_statistic_observation_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE rating.source_statistic
    ADD CONSTRAINT source_statistic_route_subject_id_fkey
    FOREIGN KEY (route, subject_id)
    REFERENCES semantic.subject(route, subject_id);

ALTER TABLE rating.subject_home_prior_input
    ADD CONSTRAINT subject_home_prior_input_question_id_fkey
    FOREIGN KEY (question_id)
    REFERENCES rating.question(shared_id);

ALTER TABLE rating.vote
    ADD CONSTRAINT vote_question_id_fkey
    FOREIGN KEY (question_id, personal)
    REFERENCES rating.question(id, personal);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
