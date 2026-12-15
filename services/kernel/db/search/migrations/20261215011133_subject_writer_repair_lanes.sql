-- migrate:up
-- Subject writer enrollment is serialized against the physical winner check.
-- Unrelated homes that share one of the Discovery rank lanes need not contend
-- on a Subject writer clock. Other authorities retain their four-row cut.
CREATE FUNCTION search.public_filter_repair_lanes(target text) RETURNS integer
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT CASE WHEN target ~ 'subjects-g[1-9][0-9]*$' THEN 16 ELSE 4 END
$$;

ALTER TABLE search.public_filter_repair_authority
  DROP CONSTRAINT public_filter_repair_authority_lane_check,
  ADD CONSTRAINT public_filter_repair_authority_lane_check
  CHECK (lane>=0 AND lane<search.public_filter_repair_lanes(physical_target));

-- Expand only complete previous cuts. Their changed vector requires a new
-- winner pass. Never use this step to fill a missing old revision.
INSERT INTO search.public_filter_repair_authority(physical_target,lane)
SELECT physical_target, extra
FROM (SELECT physical_target FROM search.public_filter_repair_authority
      WHERE physical_target ~ 'subjects-g[1-9][0-9]*$'
      GROUP BY physical_target HAVING count(*)=4) previous
CROSS JOIN LATERAL generate_series(4,search.public_filter_repair_lanes(physical_target)-1) extra;

CREATE OR REPLACE FUNCTION search.advance_public_filter_repair_authority(target text, home integer) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO search.public_filter_repair_authority AS a(physical_target,lane,revision)
  VALUES (target,home%search.public_filter_repair_lanes(target),1)
  ON CONFLICT (physical_target,lane) DO UPDATE SET revision=a.revision+1
$$;

-- Sparse activation binds all global revisions and the physical writer.
-- A missing or repeated target must still make the witness incomplete.
CREATE OR REPLACE FUNCTION search.public_filter_ack_witness(targets text[]) RETURNS bytea LANGUAGE sql VOLATILE AS $$
  SELECT CASE WHEN count(*)=(
    SELECT sum(coalesce(search.public_filter_repair_lanes(t),4)) FROM unnest(targets) t
  ) THEN
    sha256(convert_to(jsonb_agg(jsonb_build_array(physical_target,lane,revision) ORDER BY physical_target,lane)::text,'UTF8')) END
  FROM (SELECT * FROM search.public_filter_repair_authority WHERE physical_target=ANY(targets)
    ORDER BY physical_target,lane FOR SHARE) locked
$$;

-- migrate:down
-- Fold every recorded increment back into the former lane. Overflow aborts
-- the downgrade to prevent revival of an old revision.
LOCK TABLE search.public_filter_repair_authority IN ACCESS EXCLUSIVE MODE;
WITH extra AS (
  DELETE FROM search.public_filter_repair_authority WHERE lane>=4
  RETURNING physical_target,lane,revision
)
INSERT INTO search.public_filter_repair_authority AS a(physical_target,lane,revision)
SELECT physical_target,lane%4,sum(revision)::bigint FROM extra
GROUP BY physical_target,lane%4
ON CONFLICT (physical_target,lane) DO UPDATE SET revision=a.revision+EXCLUDED.revision;

ALTER TABLE search.public_filter_repair_authority
  DROP CONSTRAINT public_filter_repair_authority_lane_check,
  ADD CONSTRAINT public_filter_repair_authority_lane_check CHECK (lane BETWEEN 0 AND 3);

CREATE OR REPLACE FUNCTION search.advance_public_filter_repair_authority(target text, home integer) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO search.public_filter_repair_authority AS a(physical_target,lane,revision) VALUES (target,home%4,1)
  ON CONFLICT (physical_target,lane) DO UPDATE SET revision=a.revision+1
$$;
CREATE OR REPLACE FUNCTION search.public_filter_ack_witness(targets text[]) RETURNS bytea LANGUAGE sql VOLATILE AS $$
  SELECT CASE WHEN count(*)=4*cardinality(targets) THEN
    sha256(convert_to(jsonb_agg(jsonb_build_array(physical_target,lane,revision) ORDER BY physical_target,lane)::text,'UTF8')) END
  FROM (SELECT * FROM search.public_filter_repair_authority WHERE physical_target=ANY(targets)
    ORDER BY physical_target,lane FOR SHARE) locked
$$;
DROP FUNCTION search.public_filter_repair_lanes(text);
