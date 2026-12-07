UPDATE semantic.relation_publication_scan_deferred AS deferred
SET checked_revision = deferred.wake_revision, requires_ordered = deferred.requires_ordered OR :ordered::boolean
WHERE (deferred.partition_no, deferred.origin_epoch, deferred.origin_position, deferred.deferred_position) =
      (:partition::integer, :epoch::integer, :origin::text::bigint, :candidate::text::bigint)
  AND deferred.wake_revision = :revision::text::bigint;
