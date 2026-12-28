INSERT INTO library.reading_declaration AS existing
  (route, subject_id, revision, source_partition, source_epoch, source_position)
VALUES (:route, :subject_id, :revision, :source_partition, :source_epoch, :source_position::text::bigint)
ON CONFLICT (route, subject_id) DO UPDATE
SET revision = EXCLUDED.revision, source_partition = EXCLUDED.source_partition,
    source_epoch = EXCLUDED.source_epoch, source_position = EXCLUDED.source_position
WHERE CASE WHEN EXCLUDED.source_partition = existing.source_partition
  THEN (EXCLUDED.source_epoch, EXCLUDED.source_position) > (existing.source_epoch, existing.source_position)
  ELSE EXCLUDED.revision > existing.revision END
RETURNING revision;
