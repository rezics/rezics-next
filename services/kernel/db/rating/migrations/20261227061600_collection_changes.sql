-- migrate:up
-- One latest key per standard figure, including pending, unscored and removed publications.
CREATE TABLE rating.collection_change (
    route integer NOT NULL,
    population_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    stamp bigint NOT NULL,
    CONSTRAINT collection_change_pkey PRIMARY KEY (route, population_id, subject_id),
    CONSTRAINT collection_change_route_check CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)),
    CONSTRAINT collection_change_stamp_check CHECK (stamp > 0)
);

CREATE INDEX collection_change_after ON rating.collection_change (population_id, stamp) INCLUDE (subject_id);

-- Each marker belongs to the writer's own home. 'standard' covers every order,
-- 'canonical' only Realm orders, 'population' only the given population.
CREATE TABLE rating.collection_reset (
    partition_no integer NOT NULL,
    scope text NOT NULL,
    population_id uuid NOT NULL,
    stamp bigint NOT NULL,
    CONSTRAINT collection_reset_pkey PRIMARY KEY (partition_no, scope, population_id),
    CONSTRAINT collection_reset_partition_check CHECK (partition_no BETWEEN 0 AND 4095),
    CONSTRAINT collection_reset_stamp_check CHECK (stamp > 0)
);

CREATE INDEX collection_reset_after ON rating.collection_reset (scope, population_id, stamp);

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

CREATE TRIGGER collection_rating_loss AFTER DELETE OR UPDATE OF route, population_id, subject_id ON rating.collection_change FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.collection_change ENABLE ALWAYS TRIGGER collection_rating_loss;

CREATE TRIGGER rating_collection_change_truncate AFTER TRUNCATE ON rating.collection_change FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.collection_change ENABLE ALWAYS TRIGGER rating_collection_change_truncate;

CREATE TRIGGER rating_collection_reset_loss AFTER DELETE OR UPDATE OF partition_no, scope, population_id ON rating.collection_reset FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.collection_reset ENABLE ALWAYS TRIGGER rating_collection_reset_loss;

CREATE TRIGGER rating_collection_reset_truncate AFTER TRUNCATE ON rating.collection_reset FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.collection_reset ENABLE ALWAYS TRIGGER rating_collection_reset_truncate;

CREATE TRIGGER rating_collection_population_pending AFTER INSERT OR DELETE OR UPDATE ON rating.population_pending FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.population_pending ENABLE ALWAYS TRIGGER rating_collection_population_pending;

CREATE TRIGGER rating_collection_population_pending_truncate AFTER TRUNCATE ON rating.population_pending FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.population_pending ENABLE ALWAYS TRIGGER rating_collection_population_pending_truncate;

CREATE TRIGGER rating_collection_population_prior_epoch AFTER INSERT OR DELETE OR UPDATE ON rating.population_prior_epoch FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.population_prior_epoch ENABLE ALWAYS TRIGGER rating_collection_population_prior_epoch;

CREATE TRIGGER rating_collection_population_prior_epoch_truncate AFTER TRUNCATE ON rating.population_prior_epoch FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.population_prior_epoch ENABLE ALWAYS TRIGGER rating_collection_population_prior_epoch_truncate;

CREATE TRIGGER rating_collection_public_figure AFTER INSERT OR DELETE OR UPDATE ON rating.public_figure FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_figure();
ALTER TABLE rating.public_figure ENABLE ALWAYS TRIGGER rating_collection_public_figure;

CREATE TRIGGER rating_collection_public_figure_truncate AFTER TRUNCATE ON rating.public_figure FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.public_figure ENABLE ALWAYS TRIGGER rating_collection_public_figure_truncate;

CREATE TRIGGER rating_collection_question AFTER INSERT OR DELETE OR UPDATE ON rating.question FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.question ENABLE ALWAYS TRIGGER rating_collection_question;

CREATE TRIGGER rating_collection_question_truncate AFTER TRUNCATE ON rating.question FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.question ENABLE ALWAYS TRIGGER rating_collection_question_truncate;

CREATE TRIGGER rating_collection_question_label_head AFTER INSERT OR DELETE OR UPDATE ON rating.question_label_head FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.question_label_head ENABLE ALWAYS TRIGGER rating_collection_question_label_head;

CREATE TRIGGER rating_collection_question_label_head_truncate AFTER TRUNCATE ON rating.question_label_head FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.question_label_head ENABLE ALWAYS TRIGGER rating_collection_question_label_head_truncate;

CREATE TRIGGER rating_collection_question_lifecycle AFTER INSERT OR DELETE OR UPDATE ON rating.question_lifecycle FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.question_lifecycle ENABLE ALWAYS TRIGGER rating_collection_question_lifecycle;

CREATE TRIGGER rating_collection_question_lifecycle_truncate AFTER TRUNCATE ON rating.question_lifecycle FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.question_lifecycle ENABLE ALWAYS TRIGGER rating_collection_question_lifecycle_truncate;

CREATE TRIGGER rating_collection_realm_rank AFTER INSERT OR DELETE OR UPDATE ON rating.realm_rank FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_figure();
ALTER TABLE rating.realm_rank ENABLE ALWAYS TRIGGER rating_collection_realm_rank;

CREATE TRIGGER rating_collection_realm_rank_truncate AFTER TRUNCATE ON rating.realm_rank FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.realm_rank ENABLE ALWAYS TRIGGER rating_collection_realm_rank_truncate;

CREATE TRIGGER rating_collection_realm_rank_canonical_state AFTER INSERT OR DELETE OR UPDATE ON rating.realm_rank_canonical_state FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.realm_rank_canonical_state ENABLE ALWAYS TRIGGER rating_collection_realm_rank_canonical_state;

CREATE TRIGGER rating_collection_realm_rank_canonical_state_truncate AFTER TRUNCATE ON rating.realm_rank_canonical_state FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.realm_rank_canonical_state ENABLE ALWAYS TRIGGER rating_collection_realm_rank_canonical_state_truncate;

CREATE TRIGGER rating_collection_realm_rank_generation AFTER INSERT OR DELETE OR UPDATE ON rating.realm_rank_generation FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.realm_rank_generation ENABLE ALWAYS TRIGGER rating_collection_realm_rank_generation;

CREATE TRIGGER rating_collection_realm_rank_generation_truncate AFTER TRUNCATE ON rating.realm_rank_generation FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE rating.realm_rank_generation ENABLE ALWAYS TRIGGER rating_collection_realm_rank_generation_truncate;

CREATE TRIGGER subject_collection_rating AFTER INSERT OR DELETE OR UPDATE OF partition_no, canonical_generation, canonical_count ON semantic.partition_subjects FOR EACH ROW EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE semantic.partition_subjects ENABLE ALWAYS TRIGGER subject_collection_rating;

CREATE TRIGGER subject_collection_rating_truncate AFTER TRUNCATE ON semantic.partition_subjects FOR EACH STATEMENT EXECUTE FUNCTION rating.capture_collection_reset();
ALTER TABLE semantic.partition_subjects ENABLE ALWAYS TRIGGER subject_collection_rating_truncate;

-- migrate:down
DROP TRIGGER collection_rating_loss ON rating.collection_change;
DROP TRIGGER rating_collection_change_truncate ON rating.collection_change;
DROP TRIGGER rating_collection_reset_loss ON rating.collection_reset;
DROP TRIGGER rating_collection_reset_truncate ON rating.collection_reset;
DROP TRIGGER rating_collection_population_pending ON rating.population_pending;
DROP TRIGGER rating_collection_population_pending_truncate ON rating.population_pending;
DROP TRIGGER rating_collection_population_prior_epoch ON rating.population_prior_epoch;
DROP TRIGGER rating_collection_population_prior_epoch_truncate ON rating.population_prior_epoch;
DROP TRIGGER rating_collection_public_figure ON rating.public_figure;
DROP TRIGGER rating_collection_public_figure_truncate ON rating.public_figure;
DROP TRIGGER rating_collection_question ON rating.question;
DROP TRIGGER rating_collection_question_truncate ON rating.question;
DROP TRIGGER rating_collection_question_label_head ON rating.question_label_head;
DROP TRIGGER rating_collection_question_label_head_truncate ON rating.question_label_head;
DROP TRIGGER rating_collection_question_lifecycle ON rating.question_lifecycle;
DROP TRIGGER rating_collection_question_lifecycle_truncate ON rating.question_lifecycle;
DROP TRIGGER rating_collection_realm_rank ON rating.realm_rank;
DROP TRIGGER rating_collection_realm_rank_truncate ON rating.realm_rank;
DROP TRIGGER rating_collection_realm_rank_canonical_state ON rating.realm_rank_canonical_state;
DROP TRIGGER rating_collection_realm_rank_canonical_state_truncate ON rating.realm_rank_canonical_state;
DROP TRIGGER rating_collection_realm_rank_generation ON rating.realm_rank_generation;
DROP TRIGGER rating_collection_realm_rank_generation_truncate ON rating.realm_rank_generation;
DROP TRIGGER subject_collection_rating ON semantic.partition_subjects;
DROP TRIGGER subject_collection_rating_truncate ON semantic.partition_subjects;
DROP FUNCTION rating.capture_collection_reset();
DROP FUNCTION rating.capture_collection_figure();
DROP FUNCTION rating.mark_collection_reset(integer, text, uuid);
DROP TABLE rating.collection_reset;
DROP TABLE rating.collection_change;
