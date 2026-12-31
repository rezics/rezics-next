WITH page AS MATERIALIZED (
  SELECT version FROM content.interactive_decision
  WHERE route=:route::integer AND approval_id=:approval::uuid
  ORDER BY version LIMIT 48
)
DELETE FROM content.interactive_decision d USING page
WHERE d.route=:route AND d.approval_id=:approval AND d.version=page.version;
