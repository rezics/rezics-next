WITH cleared AS (
  UPDATE content.interactive_submission SET
    author_principal_id=nullif(author_principal_id,:account::uuid),
    reviewer_id=nullif(reviewer_id,:account),reason=CASE WHEN reviewer_id=:account THEN NULL ELSE reason END
  WHERE route=:route::integer AND approval_id=:id::uuid AND (reviewer_id=:account OR author_principal_id=:account)
  RETURNING approval_id
), page AS MATERIALIZED (
  SELECT version FROM content.interactive_decision WHERE route=:route AND approval_id=:id AND reviewer_id=:account
  ORDER BY version LIMIT 48
), removed AS (
  UPDATE content.interactive_decision d SET reviewer_id=NULL,reason=NULL
  FROM page WHERE d.route=:route AND d.approval_id=:id AND d.version=page.version AND d.reviewer_id=:account
  RETURNING d.version
)
SELECT EXISTS(SELECT 1 FROM cleared) OR EXISTS(SELECT 1 FROM removed) AS changed;
