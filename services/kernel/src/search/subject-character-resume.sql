-- Hold the exact latest work through planning. A child can complete before
-- disclosure, so its window alone cannot authorize the next page.
SELECT o.observation
FROM search.public_filter_observation o
JOIN search.public_filter_execution e
  ON (e.partition_no,e.observation,e.id)=(o.partition_no,o.observation,:execution::text)
JOIN search.public_filter_coverage_page p
  ON (p.partition_no,p.id)=(e.partition_no,e.page_id)
WHERE (o.partition_no,o.observation)=(:home::integer,:observation::text)
  AND o.state='open' AND o.consumer_work=:work::text
  AND e.page_status='complete' AND e.page_raw>=:consumed::integer
  AND (p.observation,p.registration,p.tail)=(o.observation,o.registration,e.id)
  AND p.state='finished' AND p.pending IS NULL AND p.tail_consumed=:consumed
  AND p.charged=:candidates::integer AND p.rounds=:rounds::integer AND p.ceiling=:ceiling::integer
FOR UPDATE OF o;
