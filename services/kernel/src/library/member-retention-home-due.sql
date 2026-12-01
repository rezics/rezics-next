-- member-retention: home-and-due-key seek
WITH input AS NOT MATERIALIZED (
  SELECT :partition_no::integer AS partition_no, :cutoff::timestamptz AS cutoff
)
SELECT p.write_state AS "writeState", due."purgeAfter", due.route, due."collectionId",
       due."memberId", due."deletionId"
FROM input JOIN core.partition AS p ON p.partition_no = input.partition_no
LEFT JOIN LATERAL (
  SELECT m.purge_after::text AS "purgeAfter", m.route, m.collection_id::text AS "collectionId",
         m.member_id::text AS "memberId", m.deletion_id::text AS "deletionId"
  FROM library.collection_member AS m
  WHERE p.write_state = 'active' AND m.partition_no = p.partition_no
    AND m.purge_after <= input.cutoff AND m.deletion_id IS NOT NULL
  ORDER BY m.purge_after, m.route, m.collection_id, m.member_id
  LIMIT 1
) AS due ON true;
