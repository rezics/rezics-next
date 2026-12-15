WITH origin AS (
  SELECT :partition::integer AS partition_no, :epoch::integer AS origin_epoch,
         :position::text::bigint AS origin_position, :envelope_id::uuid AS envelope_id
)
INSERT INTO semantic.ordinary_link_delivery (
  partition_no, origin_epoch, origin_position, envelope_id, page_key,
  receiver_partition, receiver_epoch, receiver_position, receiver_transaction_id
)
SELECT origin.*, 'complete', home.partition_no, home.epoch, home.position + 1, :transaction_id::uuid
FROM origin JOIN core.partition AS home ON (home.partition_no, home.epoch) = (origin.partition_no, origin.origin_epoch)
WHERE home.write_state = 'active' AND NOT EXISTS (
  SELECT FROM unnest(:pages::text[]) AS expected(page_key)
  WHERE NOT EXISTS (
    SELECT FROM semantic.ordinary_link_delivery AS page
    JOIN semantic.erasure_source_commit AS native
      ON (native.partition_no, native.epoch, native.position, native.transaction_id) =
         (page.receiver_partition, page.receiver_epoch, coalesce(page.receiver_position,page.origin_position),
          coalesce(page.holder_original_v1,page.receiver_transaction_id))
     AND (page.holder_through IS NULL OR page.holder_through<=home.position)
    WHERE (page.partition_no, page.origin_epoch, page.origin_position, page.envelope_id, page.page_key) =
          (origin.partition_no, origin.origin_epoch, origin.origin_position, origin.envelope_id, expected.page_key)
  )
)
ON CONFLICT DO NOTHING
RETURNING page_key;
