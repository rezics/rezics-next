SELECT publication.phase, source.usable, source.held_candidate IS NOT NULL AS withheld
FROM semantic.relation_publication_scan_deferred AS deferred
JOIN semantic.relation_publication AS publication
  ON (publication.partition_no, publication.origin_epoch, publication.origin_position) =
     (deferred.partition_no, deferred.origin_epoch, deferred.deferred_position)
CROSS JOIN LATERAL semantic.relation_publication_source_wait(publication.origin_input, publication.withdrawn_candidates) AS source
WHERE (deferred.partition_no, deferred.origin_epoch, deferred.origin_position, deferred.deferred_position) =
      (:partition::integer, :epoch::integer, :origin::text::bigint, :candidate::text::bigint)
  AND deferred.wake_revision = :revision::text::bigint AND deferred.wake_revision > deferred.checked_revision
  AND NOT deferred.requires_ordered LIMIT 1;
