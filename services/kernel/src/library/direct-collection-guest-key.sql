-- Only a locator for the native source fence. The decision reads the entire key again.
SELECT c.curator_account_id AS "curatorAccountId", c.revision, c.member_count AS "memberCount",
       extract(epoch FROM c.created_at)::text AS "createdAt", c.source_generation::text AS "sourceGeneration",
       p.write_state AS "homeState", p.epoch, p.position::text AS position
FROM library.collection c
JOIN core.partition p ON p.partition_no = (:route::integer / 16)
WHERE (c.route,c.collection_id) = (:route::integer,:collection_id::uuid)
  AND c.state = 'active' AND c.visibility = 'unlisted'
  AND c.membership_kind = 'curated' AND c.builtin_kind IS NULL
  AND c.member_count >= :minimum::integer
LIMIT 1;
