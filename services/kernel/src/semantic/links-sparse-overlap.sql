SELECT EXISTS (
  SELECT FROM unnest(:subjects::uuid[]) AS wanted(subject_id)
  CROSS JOIN LATERAL (
    SELECT FROM semantic.relation_publication_scan_subject AS prior
    WHERE (prior.partition_no, prior.origin_epoch, prior.origin_position, prior.subject_id)
      = (:partition::integer, :epoch::integer, :origin::text::bigint, wanted.subject_id)
    LIMIT 1
  ) AS matched
) AS overlaps;
