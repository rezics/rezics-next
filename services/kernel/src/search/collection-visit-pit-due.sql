-- Reclaim one due locator independently from result deletion. Persist
-- the retry delay before I/O, including a lost worker or failed receipt.
WITH candidates AS MATERIALIZED (
  SELECT episode FROM search.collection_visit_pit
  WHERE partition_no=0 AND prefix=:prefix::text AND due<=statement_timestamp()
  ORDER BY due,episode LIMIT 4
), original AS MATERIALIZED (
  SELECT p.episode FROM candidates c JOIN search.collection_visit_pit p
    ON p.partition_no=0 AND p.episode=c.episode
  WHERE p.prefix=:prefix AND p.due<=statement_timestamp()
  ORDER BY p.due,p.episode LIMIT 1 FOR UPDATE OF p SKIP LOCKED
)
UPDATE search.collection_visit_pit p
SET ticket=:ticket::uuid, due=clock_timestamp()+interval '5 seconds'
FROM original o WHERE p.partition_no=0 AND p.episode=o.episode
RETURNING p.episode, p.cluster_id, p.locator;
