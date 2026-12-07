DELETE FROM semantic.relation_publication_scan_deferred AS deferred USING semantic.relation_publication AS publication
WHERE (deferred.partition_no, deferred.origin_epoch, deferred.origin_position, deferred.deferred_position) =
      (:partition::integer, :epoch::integer, :origin::text::bigint, :candidate::text::bigint)
  AND (publication.partition_no, publication.origin_epoch, publication.origin_position) =
      (deferred.partition_no, deferred.origin_epoch, deferred.deferred_position)
  AND publication.phase = 'complete';
