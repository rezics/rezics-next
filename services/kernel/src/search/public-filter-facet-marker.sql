-- The registration owns this build. A replay can only reuse its original, active marker.
INSERT INTO search.public_filter_prepared
  (partition_no,registration,build,generation,rows,segment_state)
SELECT partition_no,id,:build::text,1,:marker::text,'facet'
FROM search.public_filter_registration
WHERE (partition_no,id)=(:partition_no::integer,:registration::text)
  AND consumer_bootstrap=:build AND consumer_work IS NOT NULL
  AND semantic.public_filter_native_json(definition::jsonb)#>>'{data,capture,facetPopulation}'=:property::text
ON CONFLICT (partition_no,registration,build,generation) DO UPDATE SET build=EXCLUDED.build
WHERE public_filter_prepared.state='active' AND public_filter_prepared.segment_state='facet'
  AND public_filter_prepared.rows=EXCLUDED.rows
RETURNING old.build IS NULL AS created;
