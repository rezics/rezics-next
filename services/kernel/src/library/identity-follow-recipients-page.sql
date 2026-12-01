-- Seek both ordered native sources before merging. Old pairs can outlive a source row.
WITH input AS NOT MATERIALIZED (
  SELECT $1::uuid AS original,$2::integer AS previous_route,$3::uuid AS previous_target,
         COALESCE($4::integer,-1) AS after_partition,
         COALESCE($5::uuid,'00000000-0000-0000-0000-000000000000'::uuid) AS after_account,
         $6::bigint AS page_limit
), source_page AS MATERIALIZED (
  SELECT s.partition_no AS owner_partition,s.account_id
  FROM library.follow_count_source s,input i
  WHERE s.target_type='subject' AND s.target_id=i.original
    AND (s.partition_no,s.account_id)>(i.after_partition,i.after_account)
  ORDER BY s.partition_no,s.account_id
  LIMIT (SELECT page_limit FROM input)
), previous_page AS MATERIALIZED (
  SELECT ((get_byte(uuid_send(p.account_id),10)*256+get_byte(uuid_send(p.account_id),11)) >> 4) AS owner_partition,
         p.account_id
  FROM library.follow_count_pair p,input i
  WHERE p.route=i.previous_route AND p.target_type='subject' AND p.target_id=i.previous_target AND p.original_id=i.original
    AND (((get_byte(uuid_send(p.account_id),10)*256+get_byte(uuid_send(p.account_id),11)) >> 4),p.account_id)>(
      i.after_partition,i.after_account)
  ORDER BY owner_partition,p.account_id
  LIMIT (SELECT page_limit FROM input)
)
SELECT owner_partition,account_id::text
FROM (SELECT * FROM source_page UNION SELECT * FROM previous_page) recipients
ORDER BY recipients.owner_partition,recipients.account_id
LIMIT (SELECT page_limit FROM input);
