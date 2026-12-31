-- An installed private page survives a subsequent rename or withdrawal.
-- Reject an unrelated original, a rewind or a move. A missing proof is
-- different from a page which has never been delivered.
SELECT origin_position::text, page_key,
  CASE WHEN d.receiver_position IS NOT NULL OR EXISTS (
    SELECT FROM semantic.erasure_source_commit c
    JOIN core.partition h USING(partition_no,epoch)
    WHERE (c.partition_no,c.epoch,c.position,c.transaction_id)=
          (d.partition_no,d.origin_epoch,d.origin_position,d.holder_original_v1)
      AND h.write_state='active' AND h.moved_to IS NULL AND h.position>=d.holder_through
  ) THEN d.envelope_id::text END AS envelope_id
FROM semantic.ordinary_link_delivery d
WHERE partition_no = :partition::integer AND origin_epoch = :epoch::integer
  AND origin_position BETWEEN :first::text::bigint AND :last::text::bigint
ORDER BY d.origin_position, d.page_key;
