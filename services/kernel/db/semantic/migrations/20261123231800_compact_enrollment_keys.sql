-- migrate:up
-- A complete group enrolls all its keys at one native generation per home.
-- Keep the home receipt once. The inverted directory stores 64 generation memberships per word.
ALTER TABLE semantic.public_filter_home_enrollment ADD COLUMN key_generation bigint
  CHECK (key_generation > 0 AND complete AND receipt IS NOT NULL);
CREATE UNIQUE INDEX public_filter_complete_key_generation
  ON semantic.public_filter_home_enrollment (partition_no,key_generation) WHERE key_generation IS NOT NULL;

CREATE TABLE semantic.public_filter_enrollment_word (
  partition_no integer NOT NULL REFERENCES core.partition(partition_no),
  input_key text COLLATE "C" NOT NULL,
  generation_block bigint NOT NULL CHECK (generation_block >= 0),
  members bit(64) NOT NULL CHECK (members <> 0::bit(64)),
  PRIMARY KEY (partition_no,input_key,generation_block)
) WITH (fillfactor=80);

-- The original edge FK and generation guard prevent removing a published receipt or
-- moving it to another key window. Apply the same protection to the shared encoding.
CREATE FUNCTION semantic.retain_complete_enrollment_keys() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' OR (OLD.partition_no,OLD.key_generation,OLD.bootstrap,OLD.registration_partition,OLD.registration)
    IS DISTINCT FROM (NEW.partition_no,NEW.key_generation,NEW.bootstrap,NEW.registration_partition,NEW.registration) THEN
    RAISE EXCEPTION 'Original Source key enrollment is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER public_filter_keep_complete_enrollment_keys BEFORE DELETE OR UPDATE OF
  partition_no,key_generation,bootstrap,registration_partition,registration ON semantic.public_filter_home_enrollment
  FOR EACH ROW WHEN (OLD.key_generation IS NOT NULL) EXECUTE FUNCTION semantic.retain_complete_enrollment_keys();

ALTER TABLE semantic.public_filter_key_enrollment RENAME TO public_filter_individual_key_enrollment;

-- Existing readers, including in-flight old workers, see exactly the original relation.
CREATE VIEW semantic.public_filter_key_enrollment AS
SELECT partition_no,input_key,registration_partition,registration,bootstrap,enrollment_generation
FROM semantic.public_filter_individual_key_enrollment
UNION ALL
SELECT h.partition_no,w.input_key,h.registration_partition,h.registration,h.bootstrap,h.key_generation
FROM semantic.public_filter_home_enrollment h
JOIN semantic.public_filter_enrollment_word w
  ON w.partition_no=h.partition_no AND w.generation_block=h.key_generation/64
  AND get_bit(w.members,(h.key_generation%64)::integer)=1;

-- Older and partial-page writers continue to append individual keys at their actual generation.
CREATE FUNCTION semantic.append_individual_enrollment_key() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER public_filter_append_individual_key INSTEAD OF INSERT ON semantic.public_filter_key_enrollment
  FOR EACH ROW EXECUTE FUNCTION semantic.append_individual_enrollment_key();

-- A page can straddle the stored tuple cursor and the captured upper cutoff. All interior
-- words contribute at least one generation. Each side of the merge has its own bounded seek.
CREATE FUNCTION semantic.public_filter_enrollment_page(
  home integer, wanted_key text, cutoff bigint, after_generation bigint, after_home integer,
  after_registration text, after_bootstrap uuid, page_size integer
) RETURNS TABLE(enrollment_generation bigint,registration_partition integer,registration text,bootstrap uuid)
LANGUAGE sql STABLE ROWS 100 AS $$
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
$$;

-- migrate:down
-- Materialize the exact relation before restoring individual native storage.
LOCK TABLE semantic.public_filter_privacy_head,semantic.public_filter_home_enrollment,
  semantic.public_filter_enrollment_word IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO semantic.public_filter_individual_key_enrollment
SELECT * FROM semantic.public_filter_key_enrollment WHERE (partition_no,bootstrap) IN
  (SELECT partition_no,bootstrap FROM semantic.public_filter_home_enrollment WHERE key_generation IS NOT NULL)
ON CONFLICT DO NOTHING;
DROP FUNCTION semantic.public_filter_enrollment_page(integer,text,bigint,bigint,integer,text,uuid,integer);
DROP VIEW semantic.public_filter_key_enrollment;
DROP FUNCTION semantic.append_individual_enrollment_key();
ALTER TABLE semantic.public_filter_individual_key_enrollment RENAME TO public_filter_key_enrollment;
DROP TRIGGER public_filter_keep_complete_enrollment_keys ON semantic.public_filter_home_enrollment;
DROP FUNCTION semantic.retain_complete_enrollment_keys();
DROP TABLE semantic.public_filter_enrollment_word;
ALTER TABLE semantic.public_filter_home_enrollment DROP COLUMN key_generation;
