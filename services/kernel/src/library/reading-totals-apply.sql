-- The conflict lock decides which source snapshot wins. Only that snapshot's
-- actual previous contribution can be subtracted from the shared shard.
WITH accepted AS (
  INSERT INTO library.reading_total_mirror AS mirror
    (route, subject_id, source_partition, source_epoch, revision, totals)
  VALUES (:route::integer, :subject_id::uuid, :source_partition::integer,
          :source_epoch::integer, :revision::text::bigint, :totals::jsonb)
  ON CONFLICT (route, subject_id, source_partition) DO UPDATE
  SET source_epoch = EXCLUDED.source_epoch, revision = EXCLUDED.revision, totals = EXCLUDED.totals
  WHERE (mirror.source_epoch, mirror.revision) < (EXCLUDED.source_epoch, EXCLUDED.revision)
  RETURNING old.totals AS previous, new.totals AS replacement
), applied AS (
  INSERT INTO library.reading_total_shard AS shard (route, subject_id, shard, totals)
  SELECT :route::integer, :subject_id::uuid, :source_partition::integer % 16, replacement
  FROM accepted WHERE true
  ON CONFLICT (route, subject_id, shard) DO UPDATE
  SET totals = library.replace_reading_counts(
    shard.totals, coalesce((SELECT previous FROM accepted), '{}'::jsonb), EXCLUDED.totals
  )
  RETURNING old.totals IS NULL AS created
)
SELECT created, (SELECT previous IS NOT NULL FROM accepted) AS replaced
FROM applied LIMIT 1;
