-- member-retention: due-key seek
WITH input AS NOT MATERIALIZED (
  SELECT :partition_no::integer AS home, :cutoff::timestamptz AS cutoff,
         :page_limit::integer AS take, :after_purge_after::nullable(timestamptz) AS after_time,
         :after_route::nullable(integer) AS after_route, :after_collection_id::nullable(uuid) AS after_collection,
         :after_member_id::nullable(uuid) AS after_member
), due AS (
  (SELECT m.purge_after, m.route, m.collection_id, m.member_id, m.deletion_id
   FROM library.collection_member m CROSS JOIN input
   WHERE input.after_time IS NULL AND m.partition_no=input.home
     AND m.deletion_id IS NOT NULL AND m.purge_after<=input.cutoff
   ORDER BY m.purge_after,m.route,m.collection_id,m.member_id LIMIT (SELECT take FROM input))
  UNION ALL
  (SELECT m.purge_after, m.route, m.collection_id, m.member_id, m.deletion_id
   FROM library.collection_member m CROSS JOIN input
   WHERE input.after_time IS NOT NULL AND m.partition_no=input.home
     AND m.deletion_id IS NOT NULL AND m.purge_after<=input.cutoff
     AND (m.purge_after,m.route,m.collection_id,m.member_id)>
         (input.after_time,input.after_route,input.after_collection,input.after_member)
   ORDER BY m.purge_after,m.route,m.collection_id,m.member_id LIMIT (SELECT take FROM input))
)
SELECT purge_after::text AS "purgeAfter",route,collection_id::text AS "collectionId",
       member_id::text AS "memberId",deletion_id::text AS "deletionId"
FROM due ORDER BY due.purge_after,due.route,due.collection_id,due.member_id;
