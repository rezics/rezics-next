-- migrate:up
-- Each nonzero counter is a named choice from the closed feedback vocabulary.
-- A replacement subtracts exactly one previous contribution (a report at the
-- source, a partition summary at the receiver) before adding its successor.
CREATE FUNCTION library.replace_reading_counts(totals jsonb, removed jsonb, added jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT coalesce(jsonb_object_agg(metric, amount), '{}'::jsonb)
  FROM (
    SELECT metric, sum(delta) AS amount
    FROM (
      SELECT key AS metric, value::bigint AS delta FROM jsonb_each_text(totals)
      UNION ALL SELECT key, -value::bigint FROM jsonb_each_text(removed)
      UNION ALL SELECT key, value::bigint FROM jsonb_each_text(added)
    ) AS entries
    GROUP BY metric
    HAVING sum(delta) <> 0
  ) AS counts;
$$;

-- Empty totals retain their revision. A late worker must never replay a positive
-- replacement after the last reader has withdrawn.
CREATE TABLE library.reading_total_source (
  partition_no integer NOT NULL CHECK (partition_no BETWEEN 0 AND 4095),
  subject_id uuid NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  totals jsonb NOT NULL CHECK (jsonb_typeof(totals) = 'object' AND NOT (totals @? '$.* ? (@ <= 0 || @ > 9007199254740991)')),
  PRIMARY KEY (partition_no, subject_id)
);

CREATE TABLE library.reading_total_mirror (
  route integer NOT NULL CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)),
  subject_id uuid NOT NULL,
  source_partition integer NOT NULL CHECK (source_partition BETWEEN 0 AND 4095),
  source_epoch integer NOT NULL CHECK (source_epoch > 0),
  revision bigint NOT NULL CHECK (revision > 0),
  totals jsonb NOT NULL CHECK (jsonb_typeof(totals) = 'object'),
  PRIMARY KEY (route, subject_id, source_partition)
);

CREATE TABLE library.reading_total_shard (
  route integer NOT NULL CHECK (route = get_byte(uuid_send(subject_id), 10) * 256 + get_byte(uuid_send(subject_id), 11)),
  subject_id uuid NOT NULL,
  shard integer NOT NULL CHECK (shard BETWEEN 0 AND 15),
  totals jsonb NOT NULL CHECK (jsonb_typeof(totals) = 'object' AND NOT (totals @? '$.* ? (@ <= 0 || @ > 9007199254740991)')),
  PRIMARY KEY (route, subject_id, shard)
);

-- migrate:down
DROP TABLE library.reading_total_shard;
DROP TABLE library.reading_total_mirror;
DROP TABLE library.reading_total_source;
DROP FUNCTION library.replace_reading_counts(jsonb, jsonb, jsonb);
