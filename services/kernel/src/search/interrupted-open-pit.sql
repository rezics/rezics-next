-- A response can be lost between retaining a physical PIT and updating the
-- request's work. Count both candidates before testing expiry. Never choose
-- between two openings or borrow a sibling registration's receipt.
WITH originals AS MATERIALIZED (
  SELECT o.observation,o.queried,o.expires_at,o.consumer_work,o.consumer_bootstrap,o.prepared_rows
  FROM search.public_filter_observation o
  WHERE (o.partition_no,o.registration)=(:partition_no::integer,:registration::text)
    AND o.state='open' AND o.prepared_build IS NULL
    AND md5(o.covered)=md5(:covered::text) AND o.covered=:covered
  LIMIT 2
)
SELECT observation,queried FROM originals
WHERE (SELECT count(*) FROM originals)=1 AND expires_at<=:now_ms::bigint
  AND consumer_work IS NULL AND consumer_bootstrap IS NULL AND prepared_rows IS NULL
LIMIT 1;
