SELECT origin_position::text, envelope_id::text, page_key
FROM semantic.ordinary_link_delivery
WHERE partition_no = :partition::integer AND origin_epoch = :epoch::integer
  AND origin_position BETWEEN :first::text::bigint AND :last::text::bigint
ORDER BY origin_position, page_key;
