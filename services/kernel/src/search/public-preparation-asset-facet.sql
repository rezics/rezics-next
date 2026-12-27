/* semantic.native-keyed:3:9:1 */
-- The open observation fixes the expiry. A concurrent enrollment or value
-- delivery keeps its original revision, lease, due time and retry state.
INSERT INTO search.public_preparation
  (partition_no,prefix,id,kind,locator,due_at,expires_at)
SELECT 0,:prefix::text,:id::uuid,'repair',:locator::jsonb,:now_ms::bigint,o.expires_at
FROM search.public_filter_observation o
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
WHERE (o.partition_no,o.observation)=(0,:observation::text)
  AND o.queried=:queried::text AND o.state='open'
  AND o.expires_at>greatest(:now_ms,floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
  AND o.consumer_bootstrap=:bootstrap::text AND o.prepared_build=o.consumer_bootstrap
  AND o.prepared_generation=:generation::text::numeric AND o.consumer_work IS NOT NULL
  AND r.consumer_bootstrap=o.consumer_bootstrap AND r.consumer_work IS NULL
  AND r.state='active' AND r.consumer=:consumer::text
ON CONFLICT (partition_no,prefix,kind,(locator->>'key')) DO NOTHING
RETURNING id;
