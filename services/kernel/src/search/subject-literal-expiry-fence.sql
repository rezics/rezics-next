-- The same observation lock serializes append and renewal. A concurrent seal wins
-- independently and the next delivery will see its terminal header.
WITH input AS (SELECT :proof::jsonb AS v), owned AS MATERIALIZED (
  SELECT o.observation
  FROM input i
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,i.v->>'registration')
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,(i.v->>'bootstrap')::uuid)
  JOIN core.partition h ON h.partition_no=b.partition_no AND h.epoch=b.owner_epoch
  JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,i.v->>'observation')
  WHERE h.write_state='active' AND h.moved_to IS NULL
    AND r.state='active' AND r.consumer_bootstrap=i.v->>'build' AND r.consumer_work=i.v->>'work'
    AND r.consumer=i.v->>'consumer' AND r.physical_target=:target::text
    AND b.snapshot_kind='prepared' AND b.publication_job IS NULL AND b.state='begun' AND b.queried IS NULL
    AND b.consumer=i.v->>'source' AND b.coverage_publication=(i.v->>'publication')::uuid
    AND o.registration=r.id AND o.queried=i.v->>'queried' AND o.covered=i.v->>'covered'
    AND o.prepared_build IS NULL AND o.stock_rank_execution IS NULL AND o.consumer_work IS NULL
    AND o.expires_at<=floor(extract(epoch FROM clock_timestamp())*1000)::bigint
    AND NOT EXISTS (
      SELECT FROM search.public_filter_prepared p
      WHERE (p.partition_no,p.registration,p.build,p.generation)=(0,r.id,r.consumer_bootstrap,1)
        AND (NOT p.literal_rank OR p.raw_exhausted OR p.rows<>i.v->>'reader')
    )
  FOR SHARE OF r,b,h FOR UPDATE OF o
)
UPDATE search.public_filter_observation o SET state=CASE WHEN o.state='closed' THEN 'closed' ELSE 'closing' END
FROM owned WHERE (o.partition_no,o.observation)=(0,owned.observation)
RETURNING o.observation;
