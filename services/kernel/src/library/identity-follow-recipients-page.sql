-- Seek both ordered native sources before merging. Old pairs can outlive a source row.
WITH source_page AS MATERIALIZED (
  SELECT s.partition_no AS owner_partition,s.account_id
  FROM library.follow_count_source s
  WHERE s.target_type='subject' AND s.target_id=$1
    AND (s.partition_no,s.account_id)>(
      COALESCE($4::integer,-1),COALESCE($5::uuid,'00000000-0000-0000-0000-000000000000'::uuid))
  ORDER BY s.partition_no,s.account_id
  LIMIT $6
), previous_page AS MATERIALIZED (
  SELECT ((get_byte(uuid_send(p.account_id),10)*256+get_byte(uuid_send(p.account_id),11)) >> 4) AS owner_partition,
         p.account_id
  FROM library.follow_count_pair p
  WHERE p.route=$2 AND p.target_type='subject' AND p.target_id=$3 AND p.original_id=$1
    AND (((get_byte(uuid_send(p.account_id),10)*256+get_byte(uuid_send(p.account_id),11)) >> 4),p.account_id)>(
      COALESCE($4::integer,-1),COALESCE($5::uuid,'00000000-0000-0000-0000-000000000000'::uuid))
  ORDER BY owner_partition,p.account_id
  LIMIT $6
)
SELECT owner_partition,account_id::text
FROM (SELECT * FROM source_page UNION SELECT * FROM previous_page) recipients
ORDER BY recipients.owner_partition,recipients.account_id
LIMIT $6;
