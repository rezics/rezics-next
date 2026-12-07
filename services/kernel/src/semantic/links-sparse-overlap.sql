SELECT COALESCE(bool_or(matched.blocks), false) AS overlaps, count(matched.subject_id) = count(*) AS witnessed
FROM unnest(:subjects::uuid[]) AS wanted(subject_id)
LEFT JOIN LATERAL (
  SELECT prior.subject_id, prior.blocked_from IS NOT NULL OR EXISTS (
    SELECT FROM semantic.relation_publication_scan_deferred AS held
    WHERE (held.partition_no, held.origin_epoch, held.origin_position, held.deferred_position) =
          (prior.partition_no, prior.origin_epoch, prior.origin_position, prior.deferred_position)
  ) AS blocks FROM semantic.relation_publication_scan_subject AS prior
  WHERE (prior.partition_no, prior.origin_epoch, prior.origin_position, prior.subject_id)
    = (:partition::integer, :epoch::integer, :origin::text::bigint, wanted.subject_id)
  LIMIT 1
) AS matched ON true;
