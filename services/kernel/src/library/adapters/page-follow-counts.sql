SELECT COALESCE(sum(followers), 0)::text AS followers,
       COALESCE(sum(subscribers), 0)::text AS subscribers
FROM library.page_follow_count
WHERE target_id = :page::uuid;
