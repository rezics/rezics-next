/* semantic.native-keyed:4:11:2 */
WITH owner AS MATERIALIZED (
  SELECT r.partition_no,r.id,r.consumer_bootstrap,r.consumer_work IS NOT NULL AS busy
  FROM search.public_filter_registration r
  JOIN search.public_filter_target t USING(partition_no,physical_target)
  WHERE (r.partition_no,r.id,r.physical_target)=(0,:registration::text,:target::text)
    AND r.state='active' AND r.consumer=:consumer::text AND t.incarnation=:incarnation::text
), claimed AS (
  UPDATE search.public_filter_registration r
  SET consumer_work=:work::text,consumer_bootstrap=:bootstrap::text
  FROM owner o
  -- Never wait on the registration of an enrolling worker while holding its Source cut.
  WHERE (r.partition_no,r.id)=(o.partition_no,o.id) AND NOT o.busy AND o.consumer_bootstrap IS NULL
    AND r.state='active' AND r.consumer=:consumer AND r.consumer_work IS NULL AND r.consumer_bootstrap IS NULL
  RETURNING r.id
), admitted AS (
  SELECT id FROM claimed
  UNION ALL
  -- A concurrent opener already assigned this registration. Keep its advanced work.
  SELECT id FROM owner WHERE busy AND consumer_bootstrap=:bootstrap::text
)
INSERT INTO search.public_preparation AS stored
  (partition_no,prefix,id,kind,locator,due_at,expires_at)
SELECT 0,:prefix::text,:id::uuid,'repair',:locator::jsonb,:due_at::bigint,:expires_at::bigint FROM admitted
ON CONFLICT (partition_no,prefix,kind,(locator->>'key')) DO UPDATE SET id=stored.id
  WHERE stored.locator->'job'=EXCLUDED.locator->'job'
RETURNING id;
