-- migrate:up
ALTER TABLE search.discovery_book_view
  ADD COLUMN privacy_head_lineage text,
  ADD COLUMN privacy_head_ranges bytea,
  ADD CONSTRAINT discovery_book_view_live_privacy_check CHECK (
    (privacy_head_lineage IS NULL AND privacy_head_ranges IS NULL)
    OR (privacy_baseline_root IS NOT NULL AND privacy_head_lineage IS NOT NULL
      AND privacy_head_ranges IS NOT NULL AND octet_length(privacy_head_ranges)=2048)
  );

-- The existing Source clock packs one UUID per 32-home range, in home order.
-- The caller must certify the original live heads in the same statement.
CREATE FUNCTION search.discovery_book_live_privacy()
RETURNS TABLE(lineage text,ranges bytea) LANGUAGE sql STABLE ROWS 1 AS $$
  SELECT core.subject_retention_store_v1()||'/'||restore.restore_generation::text,stamp.ranges
  FROM dbos.workflow_writer_fence_domain restore
  CROSS JOIN (
    SELECT string_agg(subject_pages,''::bytea ORDER BY lane) AS ranges
    FROM search.public_filter_repair_authority WHERE physical_target='@source'
    HAVING count(subject_pages)=4
  ) stamp
  WHERE restore.singleton
$$;

-- migrate:down
DROP FUNCTION search.discovery_book_live_privacy();
ALTER TABLE search.discovery_book_view DROP CONSTRAINT discovery_book_view_live_privacy_check,
  DROP COLUMN privacy_head_lineage, DROP COLUMN privacy_head_ranges;
