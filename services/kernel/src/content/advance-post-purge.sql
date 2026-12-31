-- Only acknowledge a full page whose media discharges have completed. A
-- superseded worker cannot rewind another worker's acknowledgement.
UPDATE content.post p
SET purge_after_at = :at::text::timestamptz, purge_after_revision_id = :id::uuid
WHERE route = :route::integer AND post_id = :post_id::uuid
  AND availability = 'erased' AND purge_started_at IS NOT NULL AND NOT purge_completed
  AND COALESCE(purge_after_at, '-infinity') = :after_at::text::timestamptz
  AND COALESCE(purge_after_revision_id, post_id) = :after_id::uuid
  AND (:at::text::timestamptz, :id::uuid) > (:after_at::text::timestamptz, :after_id::uuid)
  AND EXISTS (
    SELECT 1 FROM content.revision r
    WHERE r.route = p.route AND r.post_id = p.post_id AND r.revision_id = :id::uuid
      AND r.recorded_at = :at::text::timestamptz AND r.availability = 'erased'
  );
