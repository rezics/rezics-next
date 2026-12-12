-- One accepted actor slot moves at most one unit out and one in.
-- Inputs are distinct kinds in lock order. The total follows the actual
-- partition delta, including zero when a missing partition starts at zero.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :target_id::uuid AS target_id, :source_partition::integer AS source_partition,
         :source_epoch::integer AS source_epoch, :source_position::bigint AS source_position
), steps AS MATERIALIZED (
  SELECT kind, delta, ordinal FROM unnest(:kinds::text[], :deltas::integer[]) WITH ORDINALITY AS d(kind, delta, ordinal)
), adjusted AS (
  INSERT INTO content.reaction_count AS counts
    (route, target_id, source_partition, kind, count, source_epoch, source_position)
  SELECT i.route, i.target_id, i.source_partition, s.kind, GREATEST(s.delta, 0), i.source_epoch, i.source_position
  FROM input i CROSS JOIN steps s ORDER BY s.ordinal
  ON CONFLICT (route, target_id, source_partition, kind) DO UPDATE
  SET count = counts.count + CASE WHEN EXCLUDED.kind = (SELECT kind FROM steps WHERE delta = -1)
                                  THEN -1 ELSE EXCLUDED.count END,
      source_epoch = GREATEST(counts.source_epoch, EXCLUDED.source_epoch),
      source_position = CASE WHEN counts.source_epoch > EXCLUDED.source_epoch THEN counts.source_position
        WHEN counts.source_epoch < EXCLUDED.source_epoch THEN EXCLUDED.source_position
        ELSE GREATEST(counts.source_position, EXCLUDED.source_position) END
  RETURNING WITH (OLD AS previous, NEW AS current)
    current.kind, current.count - COALESCE(previous.count, 0) AS delta
)
INSERT INTO content.reaction_total AS totals
  (route, target_id, kind, count, source_epoch, source_position)
SELECT i.route, i.target_id, a.kind, GREATEST(a.delta, 0), i.source_epoch, i.source_position
FROM input i CROSS JOIN adjusted a JOIN steps s ON s.kind = a.kind ORDER BY s.ordinal
ON CONFLICT (route, target_id, kind) DO UPDATE
SET count = totals.count + CASE WHEN EXCLUDED.kind = (SELECT kind FROM adjusted WHERE delta = -1)
                                THEN -1 ELSE EXCLUDED.count END,
    source_epoch = GREATEST(totals.source_epoch, EXCLUDED.source_epoch),
    source_position = CASE WHEN totals.source_epoch > EXCLUDED.source_epoch THEN totals.source_position
      WHEN totals.source_epoch < EXCLUDED.source_epoch THEN EXCLUDED.source_position
      ELSE GREATEST(totals.source_position, EXCLUDED.source_position) END
RETURNING totals.kind;
