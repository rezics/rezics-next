-- Own-account repair commands are fenced by Access at T. A committed repair
-- already handed its obligation to Semantic in its committing transaction.
WITH owner AS (SELECT :route::integer AS route, :voter_id::uuid AS voter_id),
ballots AS MATERIALIZED (
  SELECT b.route,b.actor_id,b.subject_id,b.association_id
  FROM rating.classification_ballot b,owner i
  WHERE b.route=i.route AND b.actor_id=i.voter_id
  ORDER BY b.subject_id,b.association_id LIMIT 100 FOR UPDATE OF b
), removed AS (
  DELETE FROM rating.classification_ballot b USING ballots x
  WHERE (b.route,b.actor_id,b.subject_id,b.association_id)=(x.route,x.actor_id,x.subject_id,x.association_id)
  RETURNING 1
), receipts AS MATERIALIZED (
  SELECT b.route,b.voter_id,b.page_id FROM rating.identity_repair_receipt b,owner i
  WHERE b.route=i.route AND b.voter_id=i.voter_id
  ORDER BY b.page_id LIMIT 100 FOR UPDATE OF b
), retired AS (
  DELETE FROM rating.identity_repair_receipt b USING receipts x
  WHERE (b.route,b.voter_id,b.page_id)=(x.route,x.voter_id,x.page_id)
  RETURNING 1
), cancelled AS (
  DELETE FROM rating.identity_work_frame b USING owner i
  WHERE b.route=i.route AND b.voter_id=i.voter_id RETURNING 1
)
SELECT EXISTS(SELECT FROM removed) OR EXISTS(SELECT FROM retired) OR EXISTS(SELECT FROM cancelled) AS changed
LIMIT 1;
