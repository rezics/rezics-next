WITH adjusted AS (
  INSERT INTO library.reading_total_source AS source (partition_no, subject_id, revision, totals)
  VALUES (:partition_no::integer, :subject_id::uuid, 1, :added::jsonb)
  ON CONFLICT (partition_no, subject_id) DO UPDATE
  SET revision = source.revision + 1,
      totals = library.replace_reading_counts(source.totals, :removed::jsonb, EXCLUDED.totals)
  RETURNING old.revision IS NULL AS created
)
SELECT created FROM adjusted LIMIT 1;
