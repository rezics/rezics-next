-- Each (source partition, kind) appears once, including net-zero changes.
-- A missing source counter has no prior votes to subtract. Only its effective
-- change rolls up to the target, across every contributing source.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :target_id::uuid AS target_id
), steps AS MATERIALIZED (
  SELECT * FROM unnest(:partitions::integer[], :kinds::text[], :added::integer[],
                       :epochs::integer[], :positions::bigint[])
    AS d(source_partition, kind, added, source_epoch, source_position)
  ORDER BY d.source_partition, d.kind
), adjusted AS (
  INSERT INTO content.reaction_count AS counts
    (route, target_id, source_partition, kind, count, source_epoch, source_position)
  SELECT i.route, i.target_id, s.source_partition, s.kind, s.added, s.source_epoch, s.source_position
  FROM input i CROSS JOIN steps s ORDER BY s.source_partition, s.kind
  ON CONFLICT (route, target_id, source_partition, kind) DO UPDATE
  -- Use the same bounded source/kind map for signed changes.
  -- EXCLUDED.count is always non-negative for a genuinely missing row.
  SET count = counts.count + (:deltas::jsonb
      ->> (EXCLUDED.source_partition::text || ':' || EXCLUDED.kind))::integer,
    source_epoch = GREATEST(counts.source_epoch, EXCLUDED.source_epoch),
    source_position = CASE WHEN counts.source_epoch > EXCLUDED.source_epoch THEN counts.source_position
      WHEN counts.source_epoch < EXCLUDED.source_epoch THEN EXCLUDED.source_position
      ELSE GREATEST(counts.source_position, EXCLUDED.source_position) END
  RETURNING WITH (OLD AS previous, NEW AS current)
    current.source_partition, current.kind, current.count - COALESCE(previous.count, 0) AS delta
), by_kind AS MATERIALIZED (
  SELECT DISTINCT ON (a.kind) a.kind, (sum(a.delta) OVER (PARTITION BY a.kind))::integer AS delta,
         s.source_epoch, s.source_position
  FROM adjusted a JOIN steps s USING (source_partition, kind)
  ORDER BY a.kind, s.source_epoch DESC, s.source_position DESC
)
INSERT INTO content.reaction_total AS totals
  (route, target_id, kind, count, source_epoch, source_position)
SELECT i.route, i.target_id, k.kind, GREATEST(k.delta, 0), k.source_epoch, k.source_position
FROM input i CROSS JOIN by_kind k ORDER BY k.kind
ON CONFLICT (route, target_id, kind) DO UPDATE
SET count = totals.count + ((SELECT jsonb_object_agg(kind, delta) FROM by_kind) ->> EXCLUDED.kind)::integer,
    source_epoch = GREATEST(totals.source_epoch, EXCLUDED.source_epoch),
    source_position = CASE WHEN totals.source_epoch > EXCLUDED.source_epoch THEN totals.source_position
      WHEN totals.source_epoch < EXCLUDED.source_epoch THEN EXCLUDED.source_position
      ELSE GREATEST(totals.source_position, EXCLUDED.source_position) END
RETURNING totals.kind, (SELECT count(*)::integer FROM adjusted) AS sources;
